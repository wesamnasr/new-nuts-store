import crypto from 'crypto';

export function hashPasswordScrypt(plainPassword: string): string {
  if (plainPassword.startsWith('scrypt$') && plainPassword.split('$').length === 3) {
    return plainPassword;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordConstantTime(
  candidatePassword: string,
  storedPassword: string
): boolean {
  if (!candidatePassword || !storedPassword) return false;
  if (storedPassword.startsWith('scrypt$')) {
    const parts = storedPassword.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(candidatePassword, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  }
  const candHash = crypto.createHash('sha256').update(candidatePassword).digest();
  const storedHash = crypto.createHash('sha256').update(storedPassword).digest();
  return crypto.timingSafeEqual(candHash, storedHash);
}

export function computeSettingsFingerprint(secret: string): string {
  return crypto.createHash('sha256').update(String(secret || '')).digest('hex').slice(0, 24);
}

const WEAK_PLAIN_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '000000',
  '111111',
  '654321',
  'admin',
  'admin123',
  'admin1234',
  'password',
  'password123',
  'qwerty',
  'qwerty123',
  'cashier',
  'supplier',
  'accountant',
  'rider',
  'hafsa123',
]);

const WEAK_PASSWORD_FINGERPRINTS = new Set(
  Array.from(WEAK_PLAIN_PASSWORDS).map((p) => computeSettingsFingerprint(p))
);

declare global {
  // eslint-disable-next-line no-var
  var __hafsaWeakHashCheckCache: Map<string, boolean> | undefined;
}

export function isWeakPlainPassword(rawPassword: string): boolean {
  const clean = String(rawPassword || '').trim();
  if (clean.length < 8) return true;
  if (WEAK_PLAIN_PASSWORDS.has(clean.toLowerCase())) return true;
  if (/^(\d)\1+$/.test(clean)) return true;
  return false;
}

export function isWeakFingerprint(fp: string | undefined): boolean {
  if (!fp) return false;
  return WEAK_PASSWORD_FINGERPRINTS.has(fp);
}

/**
 * Memoized one-time check to flag legacy accounts still using '123456' or trivial defaults
 * without re-running scrypt on every DB normalization.
 */
export function isKnownWeakScryptHash(passwordHash: string | undefined): boolean {
  if (!passwordHash || !passwordHash.startsWith('scrypt$')) return false;
  if (!globalThis.__hafsaWeakHashCheckCache) {
    globalThis.__hafsaWeakHashCheckCache = new Map<string, boolean>();
  }
  const cached = globalThis.__hafsaWeakHashCheckCache.get(passwordHash);
  if (cached !== undefined) return cached;

  const isWeak =
    verifyPasswordConstantTime('123456', passwordHash) ||
    verifyPasswordConstantTime('admin', passwordHash) ||
    verifyPasswordConstantTime('12345678', passwordHash);

  if (globalThis.__hafsaWeakHashCheckCache.size > 200) {
    globalThis.__hafsaWeakHashCheckCache.clear();
  }
  globalThis.__hafsaWeakHashCheckCache.set(passwordHash, isWeak);
  return isWeak;
}

export function validateNewStaffPassword(
  rawPassword: string
): { ok: true } | { ok: false; error: string } {
  const clean = String(rawPassword || '').trim();
  if (clean.length < 8) {
    return {
      ok: false,
      error: 'كلمة المرور يجب ألا تقل عن 8 أحرف أو أرقام ورموز لحماية الحساب',
    };
  }
  if (isWeakPlainPassword(clean)) {
    return {
      ok: false,
      error: 'كلمة المرور ضعيفة أو شائعة جداً (مثل 123456 أو admin) — يرجى اختيار كلمة مرور أقوى',
    };
  }
  return { ok: true };
}
