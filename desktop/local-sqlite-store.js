/**
 * Crash-Safe Offline Outbox Queue & Read-Only Catalog Snapshot for Electron Desktop POS
 * (`desktop/local-sqlite-store.js`)
 *
 * Permanent Governance Boundary (`AGENTS.md` §1):
 * - STRICTLY an Offline Outbox Queue (`offline_invoices`) + Read-Only Catalog Snapshot (`catalog_snapshots`).
 * - NEVER stores operational ledgers, historical orders, staff password hashes, treasury, or journal entries.
 * - Pending offline invoices replay into the server's unified sale command using `clientIdempotencyKey`.
 *
 * Storage Engine Priority:
 * 1. Native Node v22 `node:sqlite` (`DatabaseSync` with `PRAGMA journal_mode=WAL; synchronous=FULL`)
 * 2. Atomic Write-Ahead JSON Store (`tmp write + fsync + atomic rename`) fallback
 */

const fs = require('fs');
const path = require('path');

let nativeSqlite = null;
try {
  nativeSqlite = require('node:sqlite');
} catch {
  nativeSqlite = null;
}

const ALLOWED_CATALOG_SNAPSHOT_KEYS = new Set([
  'categories',
  'products',
  'coupons',
  'shippingRates',
  'vipMembers',
  'activeShift',
  'posRegisters',
  'prepMethods',
  'productAddons',
  'recentPosOrders',
  'posReturns',
  'offlinePinVerifier',
  'settings',
]);

const FORBIDDEN_SETTINGS_SECRET_KEYS = [
  'adminPassword',
  'supplierPassword',
  'cashierPassword',
  'accountantPassword',
  'riderPassword',
  'managerPin',
  'desktopBackupSecret',
  'metaCapiAccessToken',
  'telegramBotToken',
];

function sanitizeReadOnlyCatalogSnapshot(raw) {
  if (!raw || typeof raw !== 'object') {
    return { products: [], categories: [], coupons: [], vipMembers: [], readOnlySnapshot: true };
  }

  const sanitized = { readOnlySnapshot: true };
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_CATALOG_SNAPSHOT_KEYS.has(key)) continue;
    if (key === 'vipMembers' && Array.isArray(raw.vipMembers)) {
      sanitized.vipMembers = raw.vipMembers.map((m) => {
        if (!m || typeof m !== 'object') return m;
        const { pinHash: _ph, ...safeMember } = m;
        return safeMember;
      });
    } else if (key === 'settings' && raw.settings && typeof raw.settings === 'object') {
      const safeSettings = { ...raw.settings };
      for (const secretKey of FORBIDDEN_SETTINGS_SECRET_KEYS) {
        delete safeSettings[secretKey];
      }
      sanitized.settings = safeSettings;
    } else {
      sanitized[key] = raw[key];
    }
  }
  return sanitized;
}

class LocalOfflinePosStore {
  constructor(baseDir) {
    this.baseDir = baseDir;
    fs.mkdirSync(this.baseDir, { recursive: true });
    this.sqlitePath = path.join(this.baseDir, 'pos-offline.sqlite');
    this.walQueuePath = path.join(this.baseDir, 'offline-queue.wal.json');
    this.walReturnsPath = path.join(this.baseDir, 'offline-returns.wal.json');
    this.walSnapshotPath = path.join(this.baseDir, 'catalog-snapshot.wal.json');
    this.db = null;
    this.engine = 'atomic_wal_json';

    if (nativeSqlite && typeof nativeSqlite.DatabaseSync === 'function') {
      try {
        this.db = new nativeSqlite.DatabaseSync(this.sqlitePath);
        this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS offline_invoices (
            idempotency_key TEXT PRIMARY KEY,
            order_number TEXT NOT NULL,
            queued_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS offline_returns (
            idempotency_key TEXT PRIMARY KEY,
            return_number TEXT NOT NULL,
            order_number TEXT NOT NULL,
            queued_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS catalog_snapshots (
            id TEXT PRIMARY KEY,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
        `);
        this.engine = 'node_sqlite_wal';
      } catch (err) {
        console.warn('[Desktop OfflineStore] node:sqlite unavailable, using atomic WAL JSON:', err?.message);
        this.db = null;
        this.engine = 'atomic_wal_json';
      }
    }
  }

  _atomicWriteJson(filePath, obj) {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const serialized = JSON.stringify(obj, null, 2);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeSync(fd, serialized, 0, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, filePath);
  }

  _readJsonSafe(filePath, fallback) {
    try {
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
      }
    } catch {}
    return fallback;
  }

  getEngineInfo() {
    return {
      engine: this.engine,
      role: 'offline_outbox_only',
      dir: this.baseDir,
      pendingCount: this.listInvoices().length,
      pendingReturnsCount: this.listReturns().length,
    };
  }

  listInvoices() {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT payload_json FROM offline_invoices ORDER BY queued_at ASC')
        .all();
      return rows.map((r) => JSON.parse(r.payload_json));
    }
    const list = this._readJsonSafe(this.walQueuePath, []);
    return Array.isArray(list) ? list : [];
  }

  enqueueInvoice(invoice) {
    if (!invoice || typeof invoice !== 'object') return this.listInvoices();
    const key = String(
      invoice.clientIdempotencyKey || invoice.orderNumber || invoice.id || `off-${Date.now()}`
    ).trim();
    const orderNumber = String(invoice.orderNumber || key).trim();
    const queuedAt = invoice.queuedAt || new Date().toISOString();
    const normalized = {
      ...invoice,
      clientIdempotencyKey: key,
      orderNumber,
      queuedAt,
      outboxOnly: true,
    };

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO offline_invoices (idempotency_key, order_number, queued_at, payload_json)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(idempotency_key) DO UPDATE SET payload_json = excluded.payload_json`
        )
        .run(key, orderNumber, queuedAt, JSON.stringify(normalized));
      return this.listInvoices();
    }

    const list = this.listInvoices();
    const idx = list.findIndex(
      (q) => q.clientIdempotencyKey === key || q.orderNumber === orderNumber || q.id === invoice.id
    );
    if (idx >= 0) list[idx] = normalized;
    else list.push(normalized);
    this._atomicWriteJson(this.walQueuePath, list);
    return list;
  }

  removeInvoices(keysOrNumbers) {
    const targets = new Set((keysOrNumbers || []).map(String));
    if (targets.size === 0) return this.listInvoices();

    if (this.db) {
      const stmt = this.db.prepare(
        'DELETE FROM offline_invoices WHERE idempotency_key = ? OR order_number = ?'
      );
      for (const k of targets) {
        stmt.run(k, k);
      }
      return this.listInvoices();
    }

    const remaining = this.listInvoices().filter(
      (item) =>
        !targets.has(String(item.clientIdempotencyKey || '')) &&
        !targets.has(String(item.orderNumber || '')) &&
        !targets.has(String(item.id || ''))
    );
    this._atomicWriteJson(this.walQueuePath, remaining);
    return remaining;
  }

  clearInvoices() {
    if (this.db) {
      this.db.exec('DELETE FROM offline_invoices');
      return [];
    }
    this._atomicWriteJson(this.walQueuePath, []);
    return [];
  }

  listReturns() {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT payload_json FROM offline_returns ORDER BY queued_at ASC')
        .all();
      return rows.map((r) => JSON.parse(r.payload_json));
    }
    const list = this._readJsonSafe(this.walReturnsPath, []);
    return Array.isArray(list) ? list : [];
  }

  enqueueReturn(retRecord) {
    if (!retRecord || typeof retRecord !== 'object') return this.listReturns();
    const key = String(
      retRecord.clientIdempotencyKey || retRecord.returnNumber || retRecord.id || `ret-off-${Date.now()}`
    ).trim();
    const returnNumber = String(retRecord.returnNumber || key).trim();
    const orderNumber = String(retRecord.orderNumber || retRecord.orderId || '').trim();
    const queuedAt = retRecord.queuedAt || new Date().toISOString();
    // Never persist plaintext managerPin on disk
    const { managerPin: _stripPin, ...safeRet } = retRecord;
    const normalized = {
      ...safeRet,
      clientIdempotencyKey: key,
      returnNumber,
      orderNumber,
      queuedAt,
      outboxOnly: true,
    };

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO offline_returns (idempotency_key, return_number, order_number, queued_at, payload_json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(idempotency_key) DO UPDATE SET payload_json = excluded.payload_json`
        )
        .run(key, returnNumber, orderNumber, queuedAt, JSON.stringify(normalized));
      return this.listReturns();
    }

    const list = this.listReturns();
    const idx = list.findIndex(
      (q) => q.clientIdempotencyKey === key || q.returnNumber === returnNumber || q.id === retRecord.id
    );
    if (idx >= 0) list[idx] = normalized;
    else list.push(normalized);
    this._atomicWriteJson(this.walReturnsPath, list);
    return list;
  }

  removeReturns(keysOrNumbers) {
    const targets = new Set((keysOrNumbers || []).map(String));
    if (targets.size === 0) return this.listReturns();

    if (this.db) {
      const stmt = this.db.prepare(
        'DELETE FROM offline_returns WHERE idempotency_key = ? OR return_number = ?'
      );
      for (const k of targets) {
        stmt.run(k, k);
      }
      return this.listReturns();
    }

    const remaining = this.listReturns().filter(
      (item) =>
        !targets.has(String(item.clientIdempotencyKey || '')) &&
        !targets.has(String(item.returnNumber || '')) &&
        !targets.has(String(item.id || ''))
    );
    this._atomicWriteJson(this.walReturnsPath, remaining);
    return remaining;
  }

  clearReturns() {
    if (this.db) {
      this.db.exec('DELETE FROM offline_returns');
      return [];
    }
    this._atomicWriteJson(this.walReturnsPath, []);
    return [];
  }

  saveSnapshot(snapshot) {
    const nowIso = new Date().toISOString();
    const cleanCatalog = sanitizeReadOnlyCatalogSnapshot(snapshot);
    const payload = { ...cleanCatalog, id: 'active_snapshot', updatedAt: nowIso };
    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO catalog_snapshots (id, updated_at, payload_json)
           VALUES ('active_snapshot', ?, ?)
           ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, payload_json = excluded.payload_json`
        )
        .run(nowIso, JSON.stringify(payload));
      return { ok: true, updatedAt: nowIso };
    }
    this._atomicWriteJson(this.walSnapshotPath, payload);
    return { ok: true, updatedAt: nowIso };
  }

  loadSnapshot() {
    if (this.db) {
      const row = this.db
        .prepare("SELECT payload_json FROM catalog_snapshots WHERE id = 'active_snapshot' LIMIT 1")
        .get();
      return row ? JSON.parse(row.payload_json) : null;
    }
    return this._readJsonSafe(this.walSnapshotPath, null);
  }

  close() {
    if (this.db && typeof this.db.close === 'function') {
      try {
        this.db.close();
      } catch {}
      this.db = null;
    }
  }
}

module.exports = { LocalOfflinePosStore };
