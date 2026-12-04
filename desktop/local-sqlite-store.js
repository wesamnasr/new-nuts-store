/**
 * Crash-Safe Offline Outbox Queue & Read-Only Catalog Snapshot for Electron Desktop POS
 * (`desktop/local-sqlite-store.js`)
 *
 * Permanent Governance Boundary (`AGENTS.md` §1):
 * - STRICTLY an Offline Outbox Queue (`offline_invoices`, `offline_returns`, `offline_ops`),
 *   salted non-plaintext offline staff verifiers (`offline_auth_cache`), and Read-Only Catalog Snapshot.
 * - NEVER stores operational ledgers, historical orders, plaintext passwords/PINs, or journal entries.
 * - Pending offline operations replay into the server's unified commands using `clientIdempotencyKey`.
 *
 * Storage Engine Priority:
 * 1. Native Node v22 `node:sqlite` (`DatabaseSync` with `PRAGMA journal_mode=WAL; synchronous=FULL`)
 * 2. Atomic Write-Ahead JSON Store (`tmp write + fsync + atomic rename`) fallback
 */

const fs = require('fs');
const path = require('path');
const {
  SQLITE_SCHEMA_DDL,
  sanitizeReadOnlyCatalogSnapshot,
  sanitizeOfflineOpForDisk,
  sanitizeOfflineAuthEntry,
} = require('./offline-store-schema');

let nativeSqlite = null;
try {
  nativeSqlite = require('node:sqlite');
} catch {
  nativeSqlite = null;
}

class LocalOfflinePosStore {
  constructor(baseDir) {
    this.baseDir = baseDir;
    fs.mkdirSync(this.baseDir, { recursive: true });
    this.sqlitePath = path.join(this.baseDir, 'pos-offline.sqlite');
    this.walQueuePath = path.join(this.baseDir, 'offline-queue.wal.json');
    this.walReturnsPath = path.join(this.baseDir, 'offline-returns.wal.json');
    this.walOpsPath = path.join(this.baseDir, 'offline-ops.wal.json');
    this.walAuthPath = path.join(this.baseDir, 'offline-auth.wal.json');
    this.walSnapshotPath = path.join(this.baseDir, 'catalog-snapshot.wal.json');
    this.db = null;
    this.engine = 'atomic_wal_json';

    if (nativeSqlite && typeof nativeSqlite.DatabaseSync === 'function') {
      try {
        this.db = new nativeSqlite.DatabaseSync(this.sqlitePath);
        this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
        this.db.exec(SQLITE_SCHEMA_DDL);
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
    const pendingCount = this.listInvoices().length;
    const pendingReturnsCount = this.listReturns().length;
    const pendingOpsCount = this.listOps().length;
    return {
      engine: this.engine,
      role: 'offline_outbox_only',
      dir: this.baseDir,
      pendingCount,
      pendingReturnsCount,
      pendingOpsCount,
      totalPendingCount: pendingCount + pendingReturnsCount + pendingOpsCount,
    };
  }

  // -------------------- Offline Invoices --------------------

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
      for (const k of targets) stmt.run(k, k);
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

  // -------------------- Offline Returns --------------------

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
      for (const k of targets) stmt.run(k, k);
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

  // -------------------- Offline Shift / Expense / Drawer Ops --------------------

  listOps() {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT payload_json FROM offline_ops ORDER BY created_at ASC, queued_at ASC')
        .all();
      return rows.map((r) => JSON.parse(r.payload_json));
    }
    const list = this._readJsonSafe(this.walOpsPath, []);
    return Array.isArray(list) ? list : [];
  }

  enqueueOp(opRecord) {
    if (!opRecord || typeof opRecord !== 'object') return this.listOps();
    const safeOp = sanitizeOfflineOpForDisk(opRecord);
    const key = String(safeOp.clientIdempotencyKey || safeOp.id || `op-off-${Date.now()}`).trim();
    const opType = String(safeOp.opType || 'add_expense').trim();
    const clientShiftId = String(safeOp.clientShiftId || '').trim();
    const createdAt = safeOp.createdAt || new Date().toISOString();
    const queuedAt = safeOp.queuedAt || new Date().toISOString();
    const normalized = {
      ...safeOp,
      id: safeOp.id || key,
      clientIdempotencyKey: key,
      opType,
      clientShiftId,
      createdAt,
      queuedAt,
      outboxOnly: true,
    };

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO offline_ops (idempotency_key, op_type, client_shift_id, created_at, queued_at, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(idempotency_key) DO UPDATE SET payload_json = excluded.payload_json`
        )
        .run(key, opType, clientShiftId, createdAt, queuedAt, JSON.stringify(normalized));
      return this.listOps();
    }

    const list = this.listOps();
    const idx = list.findIndex((o) => o.clientIdempotencyKey === key || o.id === normalized.id);
    if (idx >= 0) list[idx] = normalized;
    else list.push(normalized);
    this._atomicWriteJson(this.walOpsPath, list);
    return list;
  }

  removeOps(keysOrIds) {
    const targets = new Set((keysOrIds || []).map(String));
    if (targets.size === 0) return this.listOps();

    if (this.db) {
      const stmt = this.db.prepare('DELETE FROM offline_ops WHERE idempotency_key = ?');
      for (const k of targets) stmt.run(k);
      return this.listOps();
    }

    const remaining = this.listOps().filter(
      (item) =>
        !targets.has(String(item.clientIdempotencyKey || '')) &&
        !targets.has(String(item.id || ''))
    );
    this._atomicWriteJson(this.walOpsPath, remaining);
    return remaining;
  }

  clearOps() {
    if (this.db) {
      this.db.exec('DELETE FROM offline_ops');
      return [];
    }
    this._atomicWriteJson(this.walOpsPath, []);
    return [];
  }

  // -------------------- Salted Offline Staff Auth Cache (Zero Plaintext) --------------------

  listOfflineAuthEntries() {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT payload_json FROM offline_auth_cache ORDER BY updated_at DESC')
        .all();
      return rows.map((r) => JSON.parse(r.payload_json));
    }
    const list = this._readJsonSafe(this.walAuthPath, []);
    return Array.isArray(list) ? list : [];
  }

  saveOfflineAuthEntry(rawEntry) {
    const clean = sanitizeOfflineAuthEntry(rawEntry);
    if (!clean) return this.listOfflineAuthEntries();
    const nowIso = new Date().toISOString();
    const merged = { ...clean, cachedAt: nowIso };

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO offline_auth_cache (username, updated_at, payload_json)
           VALUES (?, ?, ?)
           ON CONFLICT(username) DO UPDATE SET updated_at = excluded.updated_at, payload_json = excluded.payload_json`
        )
        .run(merged.username, nowIso, JSON.stringify(merged));
      return this.listOfflineAuthEntries();
    }

    const list = this.listOfflineAuthEntries().filter((e) => e.username !== merged.username);
    list.unshift(merged);
    this._atomicWriteJson(this.walAuthPath, list);
    return list;
  }

  getLastOfflineAuthEntry() {
    const list = this.listOfflineAuthEntries();
    return list.length > 0 ? list[0] : null;
  }

  // -------------------- Read-Only Catalog Snapshot --------------------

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
