import type { AdminRole } from '@/types/store';
import { ensureFreshDesktopLaunchSession } from '@/lib/offline-data-cache';
import { ADMIN_SESSION_STORAGE_KEY } from './pos.types';

export interface StoredAdminSession {
  token: string;
  role?: AdminRole;
  username: string;
  displayName?: string;
  isExpired?: boolean;
}

export function readStoredPosSession(options?: { allowExpired?: boolean }): StoredAdminSession {
  ensureFreshDesktopLaunchSession();
  const allowExpired = Boolean(options?.allowExpired);
  let token = '';
  let role: AdminRole | undefined;
  let username = '';
  let displayName = '';
  let isExpired = false;
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const notExpired = parsed?.expiresAt ? Number(parsed.expiresAt) > Date.now() : true;
      if (parsed?.token && (notExpired || allowExpired)) {
        token = parsed.token;
        role = parsed.role;
        username = parsed.username || '';
        displayName = parsed.displayName || parsed.username || '';
        isExpired = !notExpired;
      }
    }
    if (!token) {
      token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
    }
  } catch {}
  return { token, role, username, displayName, isExpired };
}

export function persistPosSession(params: {
  token: string;
  role: AdminRole;
  username?: string;
  displayName?: string;
  expiresAt?: number;
  includePosSessionKeys?: boolean;
}) {
  const { token, role, username, displayName, expiresAt, includePosSessionKeys } = params;
  try {
    sessionStorage.setItem('admin_token', token);
    localStorage.setItem('admin_token', token);
    localStorage.setItem(
      ADMIN_SESSION_STORAGE_KEY,
      JSON.stringify({
        token,
        expiresAt: expiresAt || Date.now() + 24 * 60 * 60 * 1000,
        role,
        username,
        displayName: displayName || username,
      })
    );
    if (includePosSessionKeys) {
      sessionStorage.setItem('hafsa_pos_token_v1', token);
      sessionStorage.setItem('hafsa_pos_role_v1', role);
    }
  } catch {}
}

export function clearStoredPosSession() {
  try {
    localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    localStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('hafsa_pos_token_v1');
    sessionStorage.removeItem('hafsa_pos_role_v1');
  } catch {}
}
