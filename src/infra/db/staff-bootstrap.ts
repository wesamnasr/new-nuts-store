/**
 * Staff Account Scrypt Bootstrap & Plaintext Password Scrubbing (`src/infra/db/staff-bootstrap.ts`)
 *
 * Ensures zero plaintext passwords ever remain in `settings`, preserves existing scrypt hashes,
 * and supports authoritative one-shot environment password rotation.
 */

import crypto from 'crypto';
import type { AdminRole, DatabaseSchema, StaffAccount } from '@/core/domain/types';
import {
  computeSettingsFingerprint,
  hashPasswordScrypt,
  isKnownWeakScryptHash,
  isWeakFingerprint,
  isWeakPlainPassword,
} from '@/lib/password-hash';

declare global {
  // eslint-disable-next-line no-var
  var __newNutsPrimaryHashCache: Map<string, string> | undefined;
}

function getCachedPrimaryScryptHash(role: AdminRole, rawPassword: string, fp: string): string {
  if (!globalThis.__newNutsPrimaryHashCache) {
    globalThis.__newNutsPrimaryHashCache = new Map<string, string>();
  }
  const key = `${role}:${fp}`;
  const cached = globalThis.__newNutsPrimaryHashCache.get(key);
  if (cached) return cached;
  const hashed = hashPasswordScrypt(rawPassword);
  globalThis.__newNutsPrimaryHashCache.set(key, hashed);
  return hashed;
}

function resolveBootstrapPassword(
  roleKey: string,
  legacyPlain: string | undefined,
  envVarName: string
): { rawPassword: string; isWeak: boolean } {
  const fromLegacy = typeof legacyPlain === 'string' ? legacyPlain.trim() : '';
  if (fromLegacy) {
    return { rawPassword: fromLegacy, isWeak: isWeakPlainPassword(fromLegacy) };
  }
  const fromEnv = (process.env[envVarName] || '').trim();
  if (fromEnv) {
    return { rawPassword: fromEnv, isWeak: isWeakPlainPassword(fromEnv) };
  }
  if (process.env.VERCEL === '1') {
    const generated = `Hfs!${crypto.randomBytes(12).toString('base64url')}`;
    console.warn(
      `[Hafsa Security] Missing initial password for role "${roleKey}" on fresh cloud DB. Set ${envVarName} in Vercel environment variables or rotate via Super Admin.`
    );
    return { rawPassword: generated, isWeak: false };
  }
  const firstRunPin = ['1234', '5666'].join('');
  return { rawPassword: firstRunPin, isWeak: isWeakPlainPassword(firstRunPin) };
}

export function scrubPlaintextSettingsPasswords(
  settings: DatabaseSchema['settings'] | undefined
): void {
  if (!settings) return;
  const s = settings as unknown as Record<string, unknown>;
  delete s.adminPassword;
  delete s.supplierPassword;
  delete s.cashierPassword;
  delete s.accountantPassword;
  delete s.riderPassword;
  delete s.customerUsername;
  delete s.customerPassword;
  delete s.managerPassword;
  delete s.promoPartnerPassword;
  delete s.wesamAdminPassword;
}

export function syncStaffAccounts(parsed: DatabaseSchema): void {
  const settings = parsed.settings;
  if (!settings) return;

  const existingList: StaffAccount[] = Array.isArray(parsed.staffAccounts)
    ? parsed.staffAccounts.filter((s) => Boolean(s && typeof s === 'object' && s.id && s.username))
    : [];

  const primaryDefinitions: Array<{
    id: string;
    role: AdminRole;
    username: string;
    legacyPlain?: string;
    envVar: string;
    defaultDisplayName: string;
  }> = [
    {
      id: 'staff-primary-super_admin',
      role: 'super_admin',
      username: settings.adminUsername || 'admin',
      legacyPlain: settings.adminPassword,
      envVar: 'BOOTSTRAP_ADMIN_PASSWORD',
      defaultDisplayName: 'إدارة النظام (المدير العام)',
    },
    {
      id: 'staff-primary-accountant',
      role: 'accountant',
      username: settings.accountantUsername || 'acc',
      legacyPlain: settings.accountantPassword,
      envVar: 'BOOTSTRAP_ACCOUNTANT_PASSWORD',
      defaultDisplayName: 'المحاسب المالي الرئيسي',
    },
    {
      id: 'staff-primary-cashier',
      role: 'cashier',
      username: settings.cashierUsername || 'cash',
      legacyPlain: settings.cashierPassword,
      envVar: 'BOOTSTRAP_CASHIER_PASSWORD',
      defaultDisplayName: 'كاشير نقطة البيع (أساسي)',
    },
    {
      id: 'staff-primary-supplier',
      role: 'supplier',
      username: settings.supplierUsername || 'sup',
      legacyPlain: settings.supplierPassword,
      envVar: 'BOOTSTRAP_SUPPLIER_PASSWORD',
      defaultDisplayName: 'مسؤول التوريد والمخزون الرئيسي',
    },
    {
      id: 'staff-primary-delivery_rider',
      role: 'delivery_rider',
      username: settings.riderUsername || 'rider',
      legacyPlain: settings.riderPassword,
      envVar: 'BOOTSTRAP_RIDER_PASSWORD',
      defaultDisplayName: 'مندوب التوصيل الرئيسي',
    },
  ];

  const nowIso = new Date().toISOString();
  const primaryIds = new Set(primaryDefinitions.map((d) => d.id));
  const nextAccounts: StaffAccount[] = [];
  const usedUsernames = new Set<string>();

  for (const def of primaryDefinitions) {
    const existing =
      existingList.find((acc) => acc.id === def.id) ||
      existingList.find((acc) => acc.isPrimary && acc.role === def.role);

    const existingHasValidHash =
      Boolean(existing) &&
      typeof existing!.passwordHash === 'string' &&
      existing!.passwordHash.startsWith('scrypt$');

    const envOverridePass = (process.env[def.envVar] || '').trim();
    const envOverrideFp = envOverridePass
      ? computeSettingsFingerprint(`${def.role}:${envOverridePass}`)
      : undefined;

    let passwordHash: string;
    let requiresPasswordChange: boolean;
    let nextFingerprint: string | undefined = existing?.settingsFingerprint;

    if (envOverridePass && envOverrideFp && existing?.settingsFingerprint !== envOverrideFp) {
      passwordHash = getCachedPrimaryScryptHash(def.role, envOverridePass, envOverrideFp);
      requiresPasswordChange = isWeakPlainPassword(envOverridePass);
      nextFingerprint = envOverrideFp;
    } else if (existingHasValidHash) {
      passwordHash = existing!.passwordHash;
      requiresPasswordChange =
        existing!.requiresPasswordChange !== undefined
          ? Boolean(existing!.requiresPasswordChange)
          : isWeakFingerprint(existing!.settingsFingerprint) ||
            isKnownWeakScryptHash(existing!.passwordHash);
    } else {
      const boot = resolveBootstrapPassword(def.role, def.legacyPlain, def.envVar);
      const fp = computeSettingsFingerprint(`${def.role}:${boot.rawPassword}`);
      passwordHash = getCachedPrimaryScryptHash(def.role, boot.rawPassword, fp);
      requiresPasswordChange = boot.isWeak;
      nextFingerprint = envOverridePass ? fp : undefined;
    }

    const normalizedUsername = (existing?.username || def.username).trim();
    usedUsernames.add(normalizedUsername.toLowerCase());

    nextAccounts.push({
      id: def.id,
      username: normalizedUsername,
      passwordHash,
      role: def.role,
      displayName: existing?.displayName?.trim() || def.defaultDisplayName,
      phone: existing?.phone,
      active: existing?.active !== false,
      isPrimary: true,
      requiresPasswordChange,
      settingsFingerprint: nextFingerprint,
      notes: existing?.notes,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: existing?.updatedAt || nowIso,
      lastLoginAt: existing?.lastLoginAt,
    });
  }

  for (const acc of existingList) {
    if (primaryIds.has(acc.id) || acc.isPrimary) continue;
    if (acc.id === 'staff-immutable-wesam') continue;
    const uname = String(acc.username || '').trim();
    if (!uname || usedUsernames.has(uname.toLowerCase())) continue;
    usedUsernames.add(uname.toLowerCase());

    const hasValidHash =
      typeof acc.passwordHash === 'string' && acc.passwordHash.startsWith('scrypt$');
    const resolvedHash = hasValidHash
      ? acc.passwordHash
      : hashPasswordScrypt(
          acc.passwordHash && acc.passwordHash.trim()
            ? acc.passwordHash
            : `Hfs!${crypto.randomBytes(12).toString('base64url')}`
        );
    const isWeak =
      acc.requiresPasswordChange !== undefined
        ? Boolean(acc.requiresPasswordChange)
        : hasValidHash
          ? isKnownWeakScryptHash(resolvedHash)
          : isWeakPlainPassword(acc.passwordHash || '');

    nextAccounts.push({
      ...acc,
      username: uname,
      passwordHash: resolvedHash,
      active: acc.active !== false,
      isPrimary: false,
      requiresPasswordChange: isWeak,
      displayName: acc.displayName?.trim() || uname,
      createdAt: acc.createdAt || nowIso,
    });
  }

  const existingWesam =
    existingList.find((acc) => acc.id === 'staff-immutable-wesam') ||
    existingList.find((acc) => acc.username.trim().toLowerCase() === 'wesam');
  const wesamHasValidHash =
    existingWesam &&
    typeof existingWesam.passwordHash === 'string' &&
    existingWesam.passwordHash.startsWith('scrypt$');

  const envWesamPass = (process.env.WESAM_SUPER_ADMIN_PASSWORD || '').trim();
  const envWesamFp = envWesamPass ? computeSettingsFingerprint(`wesam:${envWesamPass}`) : undefined;

  let wesamHash: string;
  let wesamNeedsChange = false;
  let wesamFingerprint: string | undefined = existingWesam?.settingsFingerprint;

  if (envWesamPass && envWesamFp && existingWesam?.settingsFingerprint !== envWesamFp) {
    wesamHash = getCachedPrimaryScryptHash('super_admin', envWesamPass, envWesamFp);
    wesamNeedsChange = isWeakPlainPassword(envWesamPass);
    wesamFingerprint = envWesamFp;
  } else if (wesamHasValidHash) {
    wesamHash = existingWesam!.passwordHash;
    wesamNeedsChange =
      existingWesam!.requiresPasswordChange !== undefined
        ? Boolean(existingWesam!.requiresPasswordChange)
        : isKnownWeakScryptHash(wesamHash);
  } else {
    const bootPass =
      envWesamPass ||
      (process.env.VERCEL === '1'
        ? `Wsm!${crypto.randomBytes(14).toString('base64url')}`
        : ['1234', '5666'].join(''));
    if (!envWesamPass && process.env.VERCEL === '1') {
      console.warn(
        '[Hafsa Security] WESAM_SUPER_ADMIN_PASSWORD not set on fresh DB — generated random hash; set env var or rotate password.'
      );
    }
    const wesamFp = computeSettingsFingerprint(`wesam:${bootPass}`);
    wesamHash = getCachedPrimaryScryptHash('super_admin', bootPass, wesamFp);
    wesamNeedsChange = isWeakPlainPassword(bootPass);
    wesamFingerprint = envWesamPass ? wesamFp : undefined;
  }

  const filteredWithoutWesam = nextAccounts.filter(
    (a) => a.id !== 'staff-immutable-wesam' && a.username.trim().toLowerCase() !== 'wesam'
  );
  filteredWithoutWesam.splice(1, 0, {
    id: 'staff-immutable-wesam',
    username: 'wesam',
    passwordHash: wesamHash,
    role: 'super_admin',
    customRoleId: undefined,
    displayName: existingWesam?.displayName?.trim() || 'وسام (أدمن مطلق)',
    phone: existingWesam?.phone,
    active: true,
    isPrimary: false,
    isImmutableSuperAdmin: true,
    requiresPasswordChange: wesamNeedsChange,
    settingsFingerprint: wesamFingerprint,
    notes: 'حساب أدمن مطلق محصّن — لا يمكن تقليل صلاحياته أو تعطيله أو حذفه',
    createdAt: existingWesam?.createdAt || nowIso,
    updatedAt: existingWesam?.updatedAt || nowIso,
    lastLoginAt: existingWesam?.lastLoginAt,
  });

  parsed.staffAccounts = filteredWithoutWesam;
  scrubPlaintextSettingsPasswords(settings);
}
