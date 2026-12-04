import crypto from 'crypto';
import type { DatabaseSchema } from '@/types/store';
import { getResolvedManagerPin } from '@/lib/defaults';
import { appendAuditLog } from '@/lib/audit-log';
import { countRecentAuditFailures } from '@/lib/security';
import { withDbTransaction } from '@/lib/db';

export const MANAGER_PIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const MANAGER_PIN_MAX_ATTEMPTS = 5;

const globalPinStore = globalThis as unknown as {
  __mizanManagerPinFailures?: Map<string, number[]>;
};

function getPinFailureMap(): Map<string, number[]> {
  if (!globalPinStore.__mizanManagerPinFailures) {
    globalPinStore.__mizanManagerPinFailures = new Map<string, number[]>();
  }
  return globalPinStore.__mizanManagerPinFailures;
}

function getMemoryFailureCount(key: string, now: number): number {
  const map = getPinFailureMap();
  const prev = map.get(key) || [];
  const fresh = prev.filter((ts) => now - ts <= MANAGER_PIN_LOCKOUT_WINDOW_MS);
  if (fresh.length !== prev.length) {
    if (fresh.length === 0) map.delete(key);
    else map.set(key, fresh);
  }
  return fresh.length;
}

function recordMemoryFailure(key: string, now: number): number {
  const map = getPinFailureMap();
  const prev = (map.get(key) || []).filter((ts) => now - ts <= MANAGER_PIN_LOCKOUT_WINDOW_MS);
  prev.push(now);
  map.set(key, prev);
  return prev.length;
}

export interface ManagerPinActorContext {
  username?: string;
  displayName?: string;
  role?: string;
  ipAddress?: string;
  contextLabel?: string;
}

export interface ManagerPinVerificationResult {
  ok: boolean;
  status?: number;
  error?: string;
  remainingAttempts?: number;
}

/**
 * Constant-time Manager PIN verifier with 5-failure / 15-minute lockout
 * backed by BOTH synchronous memory tracking (survives 403 transaction rollbacks)
 * AND committed auditLogs (survives serverless cold starts).
 */
export function verifyManagerPinWithLockout(
  db: DatabaseSchema,
  suppliedPinRaw: unknown,
  actor: ManagerPinActorContext
): ManagerPinVerificationResult {
  const now = Date.now();
  const actorKey = (actor.username || actor.ipAddress || 'unknown').trim() || 'unknown';
  const hasRealIp = Boolean(actor.ipAddress && actor.ipAddress !== 'local');

  const dbFailures = countRecentAuditFailures(
    db,
    'manager_pin_failed',
    MANAGER_PIN_LOCKOUT_WINDOW_MS,
    (log) =>
      log.actorUsername === actorKey ||
      (hasRealIp && log.ipAddress === actor.ipAddress)
  );
  const memFailures = Math.max(
    getMemoryFailureCount(`user:${actorKey}`, now),
    hasRealIp ? getMemoryFailureCount(`ip:${actor.ipAddress}`, now) : 0
  );
  const recentFailures = Math.max(dbFailures, memFailures);

  if (recentFailures >= MANAGER_PIN_MAX_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      error:
        'تم إيقاف محاولات إدخال كود المدير مؤقتاً لمدة 15 دقيقة بعد 5 محاولات خاطئة متتالية لحماية النظام.',
      remainingAttempts: 0,
    };
  }

  const expectedPin = getResolvedManagerPin(db.settings);
  const suppliedPin = String(suppliedPinRaw || '').trim();
  const a = Buffer.from(suppliedPin, 'utf8');
  const b = Buffer.from(expectedPin, 'utf8');
  const isMatch =
    suppliedPin.length > 0 &&
    a.length === b.length &&
    crypto.timingSafeEqual(a, b);

  if (!isMatch) {
    recordMemoryFailure(`user:${actorKey}`, now);
    if (hasRealIp && actor.ipAddress) {
      recordMemoryFailure(`ip:${actor.ipAddress}`, now);
    }

    const auditEntry = {
      action: 'manager_pin_failed' as const,
      actorUsername: actorKey,
      actorDisplayName: actor.displayName || actorKey,
      actorRole: actor.role || 'cashier',
      targetType: 'manager_pin',
      targetId: actor.contextLabel || 'verify',
      summary: `محاولة كود مدير خاطئ (${actor.contextLabel || 'تحقق صلاحية'}) — المحاولة ${recentFailures + 1} من ${MANAGER_PIN_MAX_ATTEMPTS}`,
      ipAddress: actor.ipAddress,
    };

    // Persist audit failure in a detached post-mutex commit so outer 403 rollbacks cannot erase it
    appendAuditLog(db, auditEntry);
    setImmediate(() => {
      void withDbTransaction((liveDb) => {
        appendAuditLog(liveDb, auditEntry);
        return true;
      }).catch(() => {});
    });

    const remaining = Math.max(0, MANAGER_PIN_MAX_ATTEMPTS - (recentFailures + 1));
    return {
      ok: false,
      status: 403,
      error:
        remaining > 0
          ? `كود المدير السري غير صحيح (متبقي ${remaining} محاولات قبل الإيقاف المؤقت)`
          : 'كود المدير السري غير صحيح — تم إيقاف المحاولات لمدة 15 دقيقة لحماية النظام',
      remainingAttempts: remaining,
    };
  }

  return { ok: true };
}

/**
 * Generates a one-way salted SHA-256 verifier for offline POS Manager PIN checks.
 * Sent ONLY to authenticated POS terminals in `GET /api/pos` — NEVER leaks the plaintext PIN.
 */
export function computeOfflineManagerPinVerifier(db: DatabaseSchema): {
  salt: string;
  verifier: string;
} {
  const seed =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'hafsa-roastery-offline-pin-v1';
  const salt = crypto
    .createHash('sha256')
    .update(`hafsa-offline-pin-salt:${seed}`)
    .digest('hex')
    .slice(0, 24);
  const expectedPin = getResolvedManagerPin(db.settings);
  const verifier = crypto
    .createHash('sha256')
    .update(`${salt}:${expectedPin}`)
    .digest('hex');
  return { salt, verifier };
}

/**
 * Constant-time verification of a browser-computed one-way `offlinePinDigest`
 * when replaying queued offline cashier returns.
 */
export function verifyOfflineManagerPinDigest(
  db: DatabaseSchema,
  suppliedDigestRaw: unknown
): boolean {
  const supplied = String(suppliedDigestRaw || '').trim().toLowerCase();
  if (supplied.length !== 64) return false;
  const { verifier } = computeOfflineManagerPinVerifier(db);
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(verifier.toLowerCase(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Generates a purpose-scoped, salted one-way SHA-256 verifier for offline POS login
 * & offline shift-opening verification during multi-day / 30+ day internet outages.
 * Computed ONLY during an already-authenticated login — NEVER leaks plaintext passwords or scrypt hashes.
 */
export function computeOfflineStaffPasswordVerifier(
  username: string,
  plainPassword: string
): { salt: string; verifier: string } {
  const seed =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'hafsa-roastery-offline-staff-v1';
  const cleanUser = String(username || '').trim().toLowerCase();
  const salt = crypto
    .createHash('sha256')
    .update(`hafsa-offline-staff-salt:${seed}:${cleanUser}`)
    .digest('hex')
    .slice(0, 24);
  const verifier = crypto
    .createHash('sha256')
    .update(`${salt}:${cleanUser}:${String(plainPassword || '')}`)
    .digest('hex');
  return { salt, verifier };
}
