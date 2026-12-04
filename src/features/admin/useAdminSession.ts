'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { broadcastLiveSync } from '@/lib/live-sync';
import type {
  AdminPermissionId,
  AdminRole,
  Category,
  DatabaseSchema,
  Product,
  SupplyInvoice,
} from '@/types/store';
import { hasRolePermission } from '@/lib/permissions';
import { saveOfflineStaffAuthEntry } from '@/lib/pos-offline-ops';
import {
  commitCatalogBatchOrQueueOffline,
  syncPendingCatalogBatches,
} from '@/lib/catalog-offline-outbox';
import { updateUrlQueryParams } from '@/lib/url-sync';
import {
  getDefaultTabForRole,
  getRequestedTabFromUrl,
  type AdminTab,
} from './admin.constants';

interface UseAdminSessionParams {
  storeData: DatabaseSchema | null;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  applyStoreSnapshot: (snapshot: DatabaseSchema) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  onInitialTabResolved: (tab: AdminTab) => void;
}

export function useAdminSession({
  storeData,
  refreshStore,
  applyStoreSnapshot,
  showToast,
  onInitialTabResolved,
}: UseAdminSessionParams) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [adminToken, setAdminToken] = useState('');
  const [currentRole, setCurrentRole] = useState<AdminRole>('super_admin');
  const [currentCustomRoleId, setCurrentCustomRoleId] = useState('');
  const [currentCustomRoleName, setCurrentCustomRoleName] = useState('');
  const [currentUsername, setCurrentUsername] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [unauthorizedAccess, setUnauthorizedAccess] = useState<{
    role: AdminRole;
    message: string;
    returnHref: string;
    returnLabel: string;
  } | null>(null);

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
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          setSupplyInvoices(Array.isArray(data.invoices) ? data.invoices : []);
        }
      } catch (err) {
        console.error('Failed to load supply invoices', err);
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
        ((!resolvedCustomRoleId && (resolvedRole === 'super_admin' || resolvedRole === 'admin')) ||
          (requestedUrlTab !== 'permissions' &&
            (serverPerms.includes(requestedUrlTab as AdminPermissionId) ||
              hasRolePermission(
                resolvedRole,
                requestedUrlTab as AdminPermissionId,
                storeData?.settings,
                resolvedCustomRoleId || undefined
              ))));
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
        let savedToken = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token');
        if (!savedToken) {
          try {
            const raw = localStorage.getItem('nuts_admin_session');
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed?.token && (parsed?.expiresAt ? parsed.expiresAt > Date.now() : true)) {
                savedToken = parsed.token;
              }
            }
          } catch {}
        }

        const headers: Record<string, string> = {};
        if (savedToken) {
          headers['Authorization'] = `Bearer ${savedToken}`;
          headers['x-admin-token'] = savedToken;
        }
        const res = await fetch('/api/admin/login', { method: 'GET', headers, cache: 'no-store' });

        if (res.ok) {
          const data = await res.json();
          if (data.authenticated && isMounted) {
            const resolvedRole: AdminRole = data.role || 'super_admin';
            const activeToken = data.token || savedToken || '';
            if (activeToken) {
              sessionStorage.setItem('admin_token', activeToken);
              localStorage.setItem('admin_token', activeToken);
              localStorage.setItem(
                'nuts_admin_session',
                JSON.stringify({
                  token: activeToken,
                  expiresAt: Date.now() + 24 * 60 * 60 * 1000,
                  role: resolvedRole,
                  username: data.username || currentUsername,
                })
              );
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
            const serverPerms: AdminPermissionId[] = Array.isArray(data.permissions) ? data.permissions : [];
            const initialTab = resolveLandingTab(resolvedRole, resolvedCustomRoleId, serverPerms);
            onInitialTabResolved(initialTab);
            updateUrlQueryParams({ tab: initialTab }, { replace: true });
            setIsAuthenticated(true);
            if (activeToken) setAdminToken(activeToken);
            setAuthLoading(false);
            void refreshStore();
            void fetchSupplyInvoices(activeToken);
            return;
          }
        }

        if (isMounted) {
          sessionStorage.removeItem('admin_token');
          sessionStorage.removeItem('hafsa_pos_token_v1');
          sessionStorage.removeItem('hafsa_pos_role_v1');
          localStorage.removeItem('nuts_admin_session');
          localStorage.removeItem('admin_token');
          setAdminToken('');
          setIsAuthenticated(false);
        }
      } catch (e) {
        console.error('Session verification network error (preserving offline token):', e);
        if (isMounted) {
          setIsAuthenticated(false);
        }
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    };
    void checkSession();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshStore]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setUnauthorizedAccess(null);
    if (!loginUsername.trim() || !loginPassword.trim()) {
      setLoginError('يرجى إدخال اسم المستخدم وكلمة المرور');
      return;
    }
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.token) {
        const resolvedRole: AdminRole = data.role || 'super_admin';
        sessionStorage.setItem('admin_token', data.token);
        localStorage.setItem('admin_token', data.token);
        localStorage.setItem(
          'nuts_admin_session',
          JSON.stringify({
            token: data.token,
            expiresAt: data.expiresAt || Date.now() + 24 * 60 * 60 * 1000,
            role: resolvedRole,
            username: data.username,
          })
        );
        sessionStorage.setItem('hafsa_pos_token_v1', data.token);
        sessionStorage.setItem('hafsa_pos_role_v1', resolvedRole);
        if (data.offlineStaffVerifier?.salt && data.offlineStaffVerifier?.verifier && data.username) {
          saveOfflineStaffAuthEntry({
            username: data.username,
            displayName: data.displayName || data.username,
            role: resolvedRole,
            staffId: data.staffId,
            salt: data.offlineStaffVerifier.salt,
            verifier: data.offlineStaffVerifier.verifier,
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
        const serverPerms: AdminPermissionId[] = Array.isArray(data.permissions) ? data.permissions : [];
        const initialTab = resolveLandingTab(resolvedRole, resolvedCustomRoleId, serverPerms);
        onInitialTabResolved(initialTab);
        updateUrlQueryParams({ tab: initialTab }, { replace: true });
        setIsAuthenticated(true);
        setLoginPassword('');
        void refreshStore();
        void fetchSupplyInvoices(data.token);
        showToast(data.message || `تم تسجيل الدخول بنجاح (${data.username || resolvedRole})`);
      } else {
        setLoginError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }
    } catch {
      setLoginError('فشل الاتصال بالخادم. يرجى المحاولة لاحقاً');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {}
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('hafsa_pos_token_v1');
    sessionStorage.removeItem('hafsa_pos_role_v1');
    localStorage.removeItem('nuts_admin_session');
    localStorage.removeItem('admin_token');
    localStorage.removeItem('customer_auth_session');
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
      const res = await fetch('/api/store', { method: 'PUT', headers, body: JSON.stringify(payload) });
      if (res.ok) {
        const rotatedToken = res.headers.get('x-new-admin-token');
        if (rotatedToken) {
          setAdminToken(rotatedToken);
          sessionStorage.setItem('admin_token', rotatedToken);
        }
        const savedSnapshot = await res.json().catch(() => null);
        if (savedSnapshot && Array.isArray(savedSnapshot.products)) {
          applyStoreSnapshot(savedSnapshot);
        }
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
    } catch {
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
      void syncPendingCatalogBatches(adminToken).then((res) => {
        if (res.success && res.syncedProductsCount > 0) {
          void refreshStore({ force: true });
          broadcastLiveSync('inventory');
          showToast(`تم رفع ومزامنة ${res.syncedProductsCount} منتج محفوظ محلياً إلى السحابة تلقائياً`);
        }
      });
    };
    tryAutoSync();
    window.addEventListener('online', tryAutoSync);
    return () => window.removeEventListener('online', tryAutoSync);
  }, [isAuthenticated, adminToken, refreshStore, showToast]);

  const handleReviewSupplyInvoice = async (invoiceId: string, status: 'approved' | 'rejected') => {
    try {
      setActionLoadingInvoiceId(invoiceId);
      const note = invoiceReviewNotes[invoiceId] || '';
      const res = await fetch('/api/supply-invoices', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-admin-token': adminToken,
        },
        body: JSON.stringify({ invoiceId, status, adminNotes: note.trim() || undefined }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(
          status === 'approved'
            ? 'تم اعتماد فاتورة التوريد وإضافة الكميات للمخزون وتحديث التكلفة بنجاح'
            : 'تم رفض فاتورة التوريد دون تعديل المخزون'
        );
        await fetchSupplyInvoices();
        await refreshStore({ force: true });
        broadcastLiveSync('supply');
      } else {
        showToast(data.error || 'فشل تحديث حالة الفاتورة', 'error');
      }
    } catch {
      showToast('حدث خطأ أثناء معالجة الفاتورة', 'error');
    } finally {
      setActionLoadingInvoiceId(null);
    }
  };

  return {
    isAuthenticated,
    authLoading,
    adminToken,
    currentRole,
    currentCustomRoleId,
    currentCustomRoleName,
    currentUsername,
    loginUsername,
    setLoginUsername,
    loginPassword,
    setLoginPassword,
    loginError,
    loginSubmitting,
    unauthorizedAccess,
    saving,
    savingRef,
    supplyInvoices,
    setSupplyInvoices,
    loadingSupplyInvoices,
    invoiceReviewNotes,
    setInvoiceReviewNotes,
    actionLoadingInvoiceId,
    handleLogin,
    handleLogout,
    updateStorePayload,
    saveCatalogImportBatch,
    fetchSupplyInvoices,
    handleReviewSupplyInvoice,
  };
}
