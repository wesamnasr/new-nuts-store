import type { StaffAccount, StaffRole } from '@/types/store';
import { hashPasswordScrypt } from '@/lib/auth';
import { validateNewStaffPassword } from '@/lib/password-hash';
import { CommandActor, CommandError } from './pipeline';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,40}$/;

const ROLE_CRED_SPECS = [
  { roleMatch: 'super_admin', userKey: 'adminUsername', passKey: 'adminPassword', defaultUser: 'admin', label: 'المدير العام' },
  { roleMatch: 'supplier', userKey: 'supplierUsername', passKey: 'supplierPassword', defaultUser: 'sup', label: 'مسؤول المشتريات والتوريد' },
  { roleMatch: 'cashier', userKey: 'cashierUsername', passKey: 'cashierPassword', defaultUser: 'cash', label: 'الكاشير' },
  { roleMatch: 'accountant', userKey: 'accountantUsername', passKey: 'accountantPassword', defaultUser: 'acc', label: 'المحاسب' },
] as const;

/**
 * Syncs role usernames & scrypt-hashed passwords submitted from Admin Settings -> Security
 * directly onto `db.staffAccounts` (creating the role account dynamically if previously deleted,
 * and never storing plaintext passwords in `db.settings`).
 */
export function applyPrimaryRoleCredentialsInTx(
  role: StaffRole,
  actor: CommandActor,
  incomingSettings: Record<string, unknown>,
  staffAccounts: StaffAccount[] | undefined,
  prevSettings?: Record<string, unknown>
): string[] {
  const updatedLabels: string[] = [];
  if (role !== 'super_admin' || actor.customRoleId || !Array.isArray(staffAccounts)) {
    return updatedLabels;
  }

  const nowIso = new Date().toISOString();
  for (const spec of ROLE_CRED_SPECS) {
    const rawUser =
      typeof incomingSettings[spec.userKey] === 'string'
        ? String(incomingSettings[spec.userKey]).trim()
        : '';
    const prevUser =
      typeof prevSettings?.[spec.userKey] === 'string'
        ? String(prevSettings[spec.userKey]).trim()
        : '';
    const rawPass =
      typeof incomingSettings[spec.passKey] === 'string'
        ? String(incomingSettings[spec.passKey]).trim()
        : '';
    if (!rawUser && !rawPass) continue;

    if (rawPass) {
      const passCheck = validateNewStaffPassword(rawPass);
      if (!passCheck.ok) {
        throw new CommandError(`كلمة مرور ${spec.label}: ${passCheck.error}`, 400);
      }
    }

    const matchRole = (r?: string) =>
      r === spec.roleMatch || (spec.roleMatch === 'super_admin' && r === 'admin');
    const target =
      staffAccounts.find((acc) => acc.isPrimary && matchRole(acc.role)) ||
      staffAccounts.find((acc) => acc.active !== false && matchRole(acc.role));

    if (!target) {
      if (!rawPass) continue;
      const desiredUser = rawUser || spec.defaultUser;
      if (!USERNAME_REGEX.test(desiredUser)) {
        throw new CommandError(
          `اسم مستخدم ${spec.label} يجب أن يتكون من 3 إلى 40 حرفاً إنجليزياً أو أرقاماً أو (_) فقط بدون مسافات`,
          400
        );
      }
      if (staffAccounts.some((acc) => acc.username.trim().toLowerCase() === desiredUser.toLowerCase())) {
        throw new CommandError(`اسم المستخدم «${desiredUser}» مستخدم بالفعل لحساب موظف آخر`, 409);
      }
      staffAccounts.push({
        id: `staff-primary-${spec.roleMatch}`,
        username: desiredUser,
        displayName: spec.label,
        role: spec.roleMatch,
        passwordHash: hashPasswordScrypt(rawPass),
        active: true,
        isPrimary: true,
        requiresPasswordChange: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      updatedLabels.push(`${spec.label} (إنشاء وتعيين كلمة المرور)`);
      continue;
    }

    let changed = false;
    const isIntentionalRename = Boolean(rawUser && rawUser !== prevUser && rawUser !== target.username);
    if (isIntentionalRename) {
      if (!USERNAME_REGEX.test(rawUser)) {
        throw new CommandError(
          `اسم مستخدم ${spec.label} يجب أن يتكون من 3 إلى 40 حرفاً إنجليزياً أو أرقاماً أو (_) فقط بدون مسافات`,
          400
        );
      }
      const collision = staffAccounts.find(
        (acc) => acc.id !== target.id && acc.username.trim().toLowerCase() === rawUser.toLowerCase()
      );
      if (collision) {
        throw new CommandError(`اسم المستخدم «${rawUser}» مستخدم بالفعل لحساب موظف آخر`, 409);
      }
      target.username = rawUser;
      changed = true;
    }

    if (rawPass) {
      target.passwordHash = hashPasswordScrypt(rawPass);
      target.requiresPasswordChange = false;
      delete target.settingsFingerprint;
      changed = true;
    }

    if (changed) {
      target.updatedAt = nowIso;
      updatedLabels.push(`${spec.label}${rawPass ? ' (كلمة المرور)' : ''}`);
    }
  }

  return updatedLabels;
}
