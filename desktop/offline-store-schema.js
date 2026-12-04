/**
 * Offline SQLite WAL Schema & Read-Only Snapshot Sanitization (`desktop/offline-store-schema.js`)
 * Extracted from `desktop/local-sqlite-store.js` so all desktop modules stay strictly <= 500 lines.
 */

const ALLOWED_CATALOG_SNAPSHOT_KEYS = new Set([
  'categories',
  'products',
  'coupons',
  'shippingRates',
  'vipMembers',
  'activeShift',
  'posShifts',
  'posExpenses',
  'posRegisters',
  'prepMethods',
  'productAddons',
  'expenseCategories',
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

const SQLITE_SCHEMA_DDL = `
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
  CREATE TABLE IF NOT EXISTS offline_ops (
    idempotency_key TEXT PRIMARY KEY,
    op_type TEXT NOT NULL,
    client_shift_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    queued_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS offline_auth_cache (
    username TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS catalog_snapshots (
    id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );
`;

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

function sanitizeOfflineOpForDisk(op) {
  const { managerPin: _pin, employeePassword: _ep, password: _pw, ...safeTop } = op;
  const rawPayload =
    safeTop.payload && typeof safeTop.payload === 'object' ? { ...safeTop.payload } : {};
  delete rawPayload.managerPin;
  delete rawPayload.employeePassword;
  delete rawPayload.password;
  return {
    ...safeTop,
    payload: rawPayload,
  };
}

function sanitizeOfflineAuthEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const username = String(entry.username || '').trim().toLowerCase();
  if (!username) return null;
  const {
    password: _pw,
    passwordHash: _ph,
    managerPin: _mp,
    ...safe
  } = entry;
  return {
    username,
    displayName: String(safe.displayName || username).trim(),
    role: String(safe.role || 'cashier').trim(),
    staffId: safe.staffId ? String(safe.staffId).trim() : undefined,
    salt: safe.salt ? String(safe.salt).trim() : undefined,
    verifier: safe.verifier ? String(safe.verifier).trim() : undefined,
    cachedAt: safe.cachedAt || new Date().toISOString(),
  };
}

module.exports = {
  SQLITE_SCHEMA_DDL,
  sanitizeReadOnlyCatalogSnapshot,
  sanitizeOfflineOpForDisk,
  sanitizeOfflineAuthEntry,
};
