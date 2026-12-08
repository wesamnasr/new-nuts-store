'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { broadcastLiveSync, subscribeLiveSync } from '@/lib/live-sync';
import type { AdminPermissionId, AdminRole, Category, DatabaseSchema, Product, SupplyInvoice } from '@/types/store';
import { hasRolePermission } from '@/lib/permissions';
import { saveOfflineStaffAuthEntry } from '@/lib/pos-offline-ops';
import { commitCatalogBatchOrQueueOffline } from '@/lib/catalog-offline-outbox';
import {
  isAppOfflineNow, markNetworkConnectivityState, OFFLINE_MIRROR_KEYS,
  prefetchAdminOfflineMirrorOnce, readOfflineCache, writeOfflineCache,
} from '@/lib/offline-data-cache';
import { syncAllOfflineQueuesUnified } from '@/lib/admin-offline-outbox';
import {
  ADMIN_SESSION_UNAUTHORIZED_EVENT, ADMIN_SESSION_UPDATED_EVENT,
  clearAllAdminSessionStorage, isLikelyOfflineError, notifyAdminSessionUnauthorized,
  persistAdminSessionStorage, queueOfflineStoreUpdate, queueOfflineSupplyReview,
  readStoredAdminToken, recheckAdminSessionOn401, tryOfflineAdminLogin, tryRestoreOfflineAdminSession,
} from './admin-offline.helpers';
import { updateUrlQueryParams } from '@/lib/url-sync';
import { getDefaultTabForRole, getRequestedTabFromUrl, type AdminTab } from './admin.constants';

interface UseAdminSessionParams {
  storeData: DatabaseSchema | null;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  applyStoreSnapshot: (snapshot: DatabaseSchema) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  onInitialTabResolved: (tab: AdminTab) => void;
}

export function useAdminSession({ storeData, refreshStore, applyStoreSnapshot, showToast, onInitialTabResolved }: UseAdminSessionParams) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [adminToken, setAdminToken] = useState('');
  const [currentRole, setCurrentRole] = useState<AdminRole>('super_admin');
  const [currentCustomRoleId, setCurrentCustomRoleId] = useState('');
  const [currentCustomRoleName, setCurrentCustomRoleName] = useState('');
  const [currentUsername, setCurrentUsername] = useState('');
  const [currentDisplayName, setCurrentDisplayName] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [unauthorizedAccess, setUnauthorizedAccess] = useState<{ role: AdminRole; message: string; returnHref: string; returnLabel: string } | null>(null);

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [supplyInvoices, setSupplyInvoices] = useState<SupplyInvoice[]>([]);
  const [loadingSupplyInvoices, setLoadingSupplyInvoices] = useState(false);
  const [invoiceReviewNotes, setInvoiceReviewNotes] = useState<Record<string, string>>({});
  const [actionLoadingInvoiceId, setActionLoadingInvoiceId] = useState<string | null>(null);

  const fetchSupplyInvoices = useCallback(
    async (tokenOverride?: string) => {
      const activeTok = tokenOverride || adminToken;
      if (!activeTok) return;
      try {
        setLoadingSupplyInvoices(true);
        const res = await fetch('/api/supply-invoices', {
          headers: { Authorization: `Bearer ${activeTok}`, 'x-admin-token': activeTok },
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.ok) {
          markNetworkConnectivityState(true);
          const data = await res.json();
          const list: SupplyInvoice[] = Array.isArray(data.invoices) ? data.invoices : [];
          setSupplyInvoices(list);
          void writeOfflineCache(OFFLINE_MIRROR_KEYS.SUPPLY_INVOICES, list);
        } else if (res.status === 401) {
          notifyAdminSessionUnauthorized();
        }
      } catch (err) {
        if (isLikelyOfflineError(err)) {
          markNetworkConnectivityState(false);
          const cached = await readOfflineCache<SupplyInvoice[]>(OFFLINE_MIRROR_KEYS.SUPPLY_INVOICES);
          if (Array.isArray(cached)) setSupplyInvoices(cached);
        } else {
          console.error('Failed to load supply invoices', err);
        }
      } finally {
        setLoadingSupplyInvoices(false);
      }
    },
    [adminToken]
  );

  const resolveLandingTab = useCallback(
    (
      resolvedRole: AdminRole,
      resolvedCustomRoleId: string,
      serverPerms: AdminPermissionId[]
    ): AdminTab => {
      const requestedUrlTab = getRequestedTabFromUrl();
      const isRequestedAllowed =
        requestedUrlTab &&
        (requestedUrlTab === 'permissions'
          ? !resolvedCustomRoleId && resolvedRole === 'super_admin'
          : (!resolvedCustomRoleId && (resolvedRole === 'super_admin' || resolvedRole === 'admin')) ||
            serverPerms.includes(requestedUrlTab as AdminPermissionId) ||
            hasRolePermission(
              resolvedRole,
              requestedUrlTab as AdminPermissionId,
              storeData?.settings,
              resolvedCustomRoleId || undefined
            ));
      const fallbackDefaultTab: AdminTab = resolvedCustomRoleId
        ? ((serverPerms[0] as AdminTab) || getDefaultTabForRole(resolvedRole))
        : getDefaultTabForRole(resolvedRole);
      return isRequestedAllowed
        ? requestedUrlTab
        : !resolvedCustomRoleId &&
            resolvedRole === 'accountant' &&
            !hasRolePermission('accountant', fallbackDefaultTab as AdminPermissionId, storeData?.settings)
          ? 'accounting_portal'
          : fallbackDefaultTab;
    },
    [storeData?.settings]
  );

  useEffect(() => {
    let isMounted = true;
    const checkSession = async () => {
      try {
        const savedToken = readStoredAdminToken();
        const headers: Record<string, string> = savedToken
          ? { Authorization: `Bearer ${savedToken}`, 'x-admin-token': savedToken }
          : {};
        const res = await fetch('/api/admin/login', { method: 'GET', headers, credentials: 'same-origin', cache: 'no-store' });

        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && isMounted) {
            const resolvedRole: AdminRole = data.role || 'super_admin';
            const activeToken = data.token || savedToken || '';
            if (activeToken) {
              persistAdminSessionStorage({ token: activeToken, role: resolvedRole, username: data.username || currentUsername, displayName: data.displayName || currentDisplayName });
            }
            const resolvedCustomRoleId = typeof data.customRoleId === 'string' ? data.customRoleId : '';
            const resolvedCustomRoleName = typeof data.customRoleName === 'string' ? data.customRoleName : '';
            if (!resolvedCustomRoleId && resolvedRole === 'cashier') {
              setCurrentRole(resolvedRole);
              setUnauthorizedAccess({
                role: resolvedRole,
                message: 'عذراً، ليس لديك صلاحيات للوصول إلى لوحة الإدارة — حسابك مخصص لشاشة الكاشير (نقطة البيع) فقط.',
                returnHref: '/pos',
                returnLabel: 'العودة إلى شاشة الكاشير (POS)',
              });
              setIsAuthenticated(true);
              setAuthLoading(false);
              return;
            }
            if (!resolvedCustomRoleId && resolvedRole === 'delivery_rider') {
              setCurrentRole(resolvedRole);
              setUnauthorizedAccess({
                role: resolvedRole,
                message: 'عذراً، ليس لديك صلاحيات للوصول إلى لوحة الإدارة — حسابك مخصص لبوابة التوصيل فقط.',
                returnHref: '/rider',
                returnLabel: 'العودة إلى بوابة التوصيل',
              });
              setIsAuthenticated(true);
              setAuthLoading(false);
              return;
            }
            setCurrentRole(resolvedRole);
            setCurrentCustomRoleId(resolvedCustomRoleId);
            setCurrentCustomRoleName(resolvedCustomRoleName);
            if (data.username) setCurrentUsername(data.username);
            if (data.displayName) setCurrentDisplayName(data.displayName);
            const serverPerms: AdminPermissionId[] = Array.isArray(data.permissions) ? data.permissions : [];
            const initialTab = resolveLandingTab(resolvedRole, resolvedCustomRoleId, serverPerms);
            onInitialTabResolved(initialTab);
            updateUrlQueryParams({ tab: initialTab }, { replace: true });
            setIsAuthenticated(true);
            if (activeToken) setAdminToken(activeToken);
            setAuthLoading(false);
            markNetworkConnectivityState(true);
            void refreshStore();
            void fetchSupplyInvoices(activeToken);
            void prefetchAdminOfflineMirrorOnce(activeToken, resolvedRole);
            return;
          }
        }

        if (res.status >= 500) throw new TypeError('Transient server outage');
        if (isMounted) {
          clearAllAdminSessionStorage(false);
          setAdminToken('');
          setIsAuthenticated(false);
        }
      } catch (e) {
        if (isLikelyOfflineError(e)) {
          const restored = await tryRestoreOfflineAdminSession();
          if (restored && isMounted) {
            setAdminToken(restored.token);
            setCurrentRole(restored.role);
            setCurrentUsername(restored.username);
            onInitialTabResolved(resolveLandingTab(restored.role, '', []));
            setSupplyInvoices(restored.cachedSupplyInvoices);
            setIsAuthenticated(true);
            return;
          }
        }
        if (isMounted) setIsAuthenticated(false);
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    };
    void checkSession();
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshStore]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ token: string; role: AdminRole; username?: string; displayName?: string }>).detail;
      if (!detail?.token) return;
      setAdminToken(detail.token);
      setCurrentRole(detail.role || 'super_admin');
      if (detail.username) setCurrentUsername(detail.username);
      if (detail.displayName) setCurrentDisplayName(detail.displayName);
      setLoginError('');
      setUnauthorizedAccess(null);
      setIsAuthenticated(true);
      void fetchSupplyInvoices(detail.token);
    };
    const onUnauthorized = () => {
      void recheckAdminSessionOn401().then((res) => {
        if (!res.valid) {
          clearAllAdminSessionStorage(false);
          setAdminToken('');
          setIsAuthenticated(false);
          setLoginError('انتهت صلاحية الجلسة أو تم تحديث بيانات الحساب — يرجى تسجيل الدخول مجدداً');
        } else if (res.token) {
          setAdminToken(res.token);
        }
      });
    };
    window.addEventListener(ADMIN_SESSION_UPDATED_EVENT, onUpdated);
    window.addEventListener(ADMIN_SESSION_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(ADMIN_SESSION_UPDATED_EVENT, onUpdated);
      window.removeEventListener(ADMIN_SESSION_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [fetchSupplyInvoices]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setUnauthorizedAccess(null);
    if (!loginUsername.trim() || !loginPassword.trim()) { setLoginError('يرجى إدخال اسم المستخدم وكلمة المرور'); return; }
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.token) {
        const resolvedRole: AdminRole = data.role || 'super_admin';
        persistAdminSessionStorage({ token: data.token, role: resolvedRole, username: data.username, displayName: data.displayName, expiresAt: data.expiresAt });
        if (data.offlineStaffVerifier?.salt && data.offlineStaffVerifier?.verifier && data.username) {
          saveOfflineStaffAuthEntry({
            username: data.username, displayName: data.displayName || data.username,
            role: resolvedRole, staffId: data.staffId,
            salt: data.offlineStaffVerifier.salt, verifier: data.offlineStaffVerifier.verifier,
          });
        }
        const resolvedCustomRoleId = typeof data.customRoleId === 'string' ? data.customRoleId : '';
        const resolvedCustomRoleName = typeof data.customRoleName === 'string' ? data.customRoleName : '';
        if (!resolvedCustomRoleId && resolvedRole === 'cashier') {
          window.location.href = '/pos';
          return;
        }
        if (resolvedRole === 'delivery_rider') {
          setLoginError('عزل الأدوار: حساب مندوب التوصيل غير مصرح له بالدخول إلى لوحة الإدارة');
          return;
        }
        setAdminToken(data.token);
        setCurrentRole(resolvedRole);
        setCurrentCustomRoleId(resolvedCustomRoleId);
        setCurrentCustomRoleName(resolvedCustomRoleName);
        if (data.username) setCurrentUsername(data.username);
        if (data.displayName) setCurrentDisplayName(data.displayName);
        const serverPerms: AdminPermissionId[] = Array.isArray(data.permissions) ? data.permissions : [];
        const initialTab = resolveLandingTab(resolvedRole, resolvedCustomRoleId, serverPerms);
        onInitialTabResolved(initialTab);
        updateUrlQueryParams({ tab: initialTab }, { replace: true });
        setIsAuthenticated(true);
        setLoginPassword('');
        markNetworkConnectivityState(true);
        void refreshStore();
        void fetchSupplyInvoices(data.token);
        void prefetchAdminOfflineMirrorOnce(data.token, resolvedRole);
        showToast(data.message || `تم تسجيل الدخول بنجاح (${data.username || resolvedRole})`);
      } else {
        setLoginError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        const offLogin = await tryOfflineAdminLogin(loginUsername, loginPassword);
        if (offLogin.ok) {
          setAdminToken(offLogin.token);
          setCurrentRole(offLogin.role);
          setCurrentUsername(offLogin.username);
          if (offLogin.displayName) setCurrentDisplayName(offLogin.displayName);
          onInitialTabResolved(resolveLandingTab(offLogin.role, '', []));
          setSupplyInvoices(offLogin.cachedSupplyInvoices);
          setIsAuthenticated(true);
          setLoginPassword('');
          return;
        }
        setLoginError(offLogin.error);
      } else {
        setLoginError('فشل الاتصال بالخادم. يرجى المحاولة لاحقاً');
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {}
    clearAllAdminSessionStorage(true);
    setAdminToken('');
    setUnauthorizedAccess(null);
    setIsAuthenticated(false);
    await refreshStore();
    showToast('تم تسجيل الخروج بنجاح');
  };

  const updateStorePayload = async (
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
        headers['x-admin-token'] = adminToken;
      }
      if (isAppOfflineNow()) {
        return queueOfflineStoreUpdate({ payload, successMsg, storeData, applyStoreSnapshot, showToast });
      }
      const res = await fetch('/api/store', { method: 'PUT', headers, body: JSON.stringify(payload) });
      if (res.ok) {
        markNetworkConnectivityState(true);
        const rotatedToken = res.headers.get('x-new-admin-token');
        if (rotatedToken) { setAdminToken(rotatedToken); sessionStorage.setItem('admin_token', rotatedToken); }
        const savedSnapshot = await res.json().catch(() => null);
        if (savedSnapshot && Array.isArray(savedSnapshot.products)) applyStoreSnapshot(savedSnapshot);
        await refreshStore({ force: true });
        broadcastLiveSync('inventory');
        showToast(successMsg);
        return true;
      } else if (res.status === 401) {
        showToast('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً', 'error');
        setIsAuthenticated(false);
        sessionStorage.removeItem('admin_token');
        return false;
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'تعذر حفظ التغييرات، يرجى المحاولة مجدداً', 'error');
        return false;
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        return queueOfflineStoreUpdate({ payload, successMsg, storeData, applyStoreSnapshot, showToast });
      }
      showToast('حدث خطأ أثناء حفظ التغييرات', 'error');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveCatalogImportBatch = async (
    allMergedProducts: Product[],
    touchedProducts: Product[],
    categories: Category[],
    successMsg: string,
    source: 'excel_import' | 'rapid_barcode' | 'product_edit' = 'excel_import'
  ): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await commitCatalogBatchOrQueueOffline({
        touchedProducts: touchedProducts.length > 0 ? touchedProducts : allMergedProducts,
        allMergedProducts,
        categories,
        token: adminToken,
        source,
      });
      if (!res.ok) {
        if (res.unauthorized) {
          setIsAuthenticated(false);
          sessionStorage.removeItem('admin_token');
        }
        showToast(res.error, 'error');
        return false;
      }
      if (res.mode === 'online') {
        if (res.snapshot && Array.isArray((res.snapshot as unknown as DatabaseSchema).products)) {
          applyStoreSnapshot(res.snapshot as unknown as DatabaseSchema);
        }
        await refreshStore({ force: true });
        broadcastLiveSync('inventory');
        showToast(successMsg);
        return true;
      }
      if (storeData) applyStoreSnapshot({ ...storeData, products: allMergedProducts });
      showToast(`تم حفظ ${res.queuedProductsCount} منتج محلياً — سيتم الرفع التلقائي للسحابة فور عودة الاتصال`);
      return true;
    } finally { savingRef.current = false; setSaving(false); }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    const tryAutoSync = () => {
      if (isAppOfflineNow()) return;
      void syncAllOfflineQueuesUnified(adminToken).then((res) => {
        if (res.totalSynced > 0) {
          void refreshStore({ force: true });
          void fetchSupplyInvoices(adminToken);
          broadcastLiveSync('all');
          showToast(`تم رفع ومزامنة ${res.totalSynced} عملية محفوظة محلياً إلى السحابة تلقائياً`);
        }
      });
    };
    tryAutoSync();
    const unsubLive = subscribeLiveSync(() => {
      if (!isAppOfflineNow()) void fetchSupplyInvoices(adminToken);
    });
    window.addEventListener('online', tryAutoSync);
    return () => {
      unsubLive();
      window.removeEventListener('online', tryAutoSync);
    };
  }, [isAuthenticated, adminToken, refreshStore, fetchSupplyInvoices, showToast]);

  const handleReviewSupplyInvoice = async (invoiceId: string, status: 'approved' | 'rejected') => {
    const adminNotes = (invoiceReviewNotes[invoiceId] || '').trim() || undefined;
    try {
      setActionLoadingInvoiceId(invoiceId);
      if (isAppOfflineNow()) {
        queueOfflineSupplyReview({ invoiceId, status, adminNotes, supplyInvoices, setSupplyInvoices, showToast });
        return;
      }
      const res = await fetch('/api/supply-invoices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminToken },
        body: JSON.stringify({ invoiceId, status, adminNotes }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || (status === 'approved' ? 'تم اعتماد فاتورة التوريد وإضافة الكميات للمخزون وتحديث التكلفة بنجاح' : 'تم رفض فاتورة التوريد دون تعديل المخزون'));
        await fetchSupplyInvoices();
        await refreshStore({ force: true });
        broadcastLiveSync(status === 'approved' ? 'all' : 'supply');
      } else {
        showToast(data.error || 'فشل تحديث حالة الفاتورة', 'error');
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        queueOfflineSupplyReview({ invoiceId, status, adminNotes, supplyInvoices, setSupplyInvoices, showToast });
      } else {
        showToast('حدث خطأ أثناء معالجة الفاتورة', 'error');
      }
    } finally {
      setActionLoadingInvoiceId(null);
    }
  };

  return {
    isAuthenticated, authLoading, adminToken, currentRole, currentCustomRoleId,
    currentCustomRoleName, currentUsername, currentDisplayName, loginUsername, setLoginUsername,
    loginPassword, setLoginPassword, loginError, loginSubmitting, unauthorizedAccess,
    saving, savingRef, supplyInvoices, setSupplyInvoices, loadingSupplyInvoices,
    invoiceReviewNotes, setInvoiceReviewNotes, actionLoadingInvoiceId,
    handleLogin, handleLogout, updateStorePayload, saveCatalogImportBatch,
    fetchSupplyInvoices, handleReviewSupplyInvoice,
  };
}
