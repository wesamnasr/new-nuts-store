'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AdminRole, Category, Coupon, DatabaseSchema, Order, PosExpense, PosRegisterConfig,
  PosReturnRecord, PosShift, PrepMethodOption, Product, ProductAddonOption, VipMember,
} from '@/types/store';
import { playOrderAlertChime } from '@/lib/audio-chime';
import { loadPosOfflineSnapshot, savePosOfflineSnapshot } from '@/lib/pos-offline';
import { detectDesktopLocalFailover, saveOfflineStaffAuthEntry, verifyOfflineStaffCredentialsLocally } from '@/lib/pos-offline-ops';
import type { OfflineManagerPinVerifier } from '@/lib/pos-offline-returns';
import { usePosRealtimeSse } from '@/lib/use-pos-realtime-sse';
import { subscribeLiveSync } from '@/lib/live-sync';
import { HYBRID_SYNC_CONFIG } from '@/lib/admin-offline-outbox';
import { isBrowserNetworkOffline, isDesktopLocalHubRuntime } from '@/lib/offline-data-cache';
import { ADMIN_SESSION_UPDATED_EVENT, notifyAdminSessionUnauthorized } from '@/features/admin/admin-offline.helpers';
import { DEFAULT_POS_REGISTERS, POS_REGISTER_STORAGE_KEY, type PosCreditConfig, type PosTaxConfig } from './pos.types';
import { clearStoredPosSession, persistPosSession, readStoredPosSession } from './pos-session-storage';
import { usePosOfflineOutboxSync } from './usePosOfflineOutboxSync';

interface UsePosSessionAndSyncParams {
  isEmbeddedInAdmin: boolean;
  storeData: DatabaseSchema | null;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (title: string, sub?: string) => void;
}

export function usePosSessionAndSync({
  isEmbeddedInAdmin,
  storeData,
  refreshStore,
  showToast,
}: UsePosSessionAndSyncParams) {
  const [offlineCatalogProducts, setOfflineCatalogProducts] = useState<Product[]>([]);
  const [offlineCatalogCategories, setOfflineCatalogCategories] = useState<Category[]>([]);

  // Auth State
  const [posAuthChecking, setPosAuthChecking] = useState(true);
  const [posAuthenticated, setPosAuthenticated] = useState(false);
  const [posRole, setPosRole] = useState<AdminRole>('cashier');
  const [posToken, setPosToken] = useState('');
  const [posStaffDisplayName, setPosStaffDisplayName] = useState('');
  const [posStaffUsername, setPosStaffUsername] = useState('');
  const [posLoginUsername, setPosLoginUsername] = useState('');
  const [posLoginPassword, setPosLoginPassword] = useState('');
  const [posLoginError, setPosLoginError] = useState('');

  // Offline Manager PIN Verifier (one-way salted hash — NEVER plaintext)
  const [offlinePinVerifier, setOfflinePinVerifier] = useState<OfflineManagerPinVerifier | null>(null);

  // Server POS State & Multi-Register Support (Mandatory Shift Mode locked permanently)
  const [posWorkMode, setPosWorkMode] = useState<'daily' | 'shift'>('shift');
  const [allowOutOfStockSale, setAllowOutOfStockSale] = useState(true);
  const [selectedRegisterId, setSelectedRegisterId] = useState('reg-1');
  const [posRegisters, setPosRegisters] = useState<PosRegisterConfig[]>(DEFAULT_POS_REGISTERS);
  const [activeShift, setActiveShift] = useState<PosShift | null>(null);
  const [openShifts, setOpenShifts] = useState<PosShift[]>([]);
  const [posShifts, setPosShifts] = useState<PosShift[]>([]);
  const [posExpenses, setPosExpenses] = useState<PosExpense[]>([]);
  const [posPrepMethods, setPosPrepMethods] = useState<PrepMethodOption[]>([]);
  const [posProductAddons, setPosProductAddons] = useState<ProductAddonOption[]>([]);
  const [posExpenseCategories, setPosExpenseCategories] = useState<Array<{ key: string; label: string }>>([]);
  const [posReturns, setPosReturns] = useState<PosReturnRecord[]>([]);
  const [posCoupons, setPosCoupons] = useState<Coupon[]>([]);
  const [posVipMembers, setPosVipMembers] = useState<VipMember[]>([]);
  const [blindCloseActive, setBlindCloseActive] = useState(true);
  const [suggestedOpeningFloat, setSuggestedOpeningFloat] = useState(0);
  const [maxCashierExpenseWithoutPin, setMaxCashierExpenseWithoutPin] = useState(100);
  const [requireElectronicPaymentRef, setRequireElectronicPaymentRef] = useState(true);
  const [creditConfig, setCreditConfig] = useState<PosCreditConfig>({
    enableCreditSales: false,
    creditSalesRequireApproval: true,
  });
  const [taxConfig, setTaxConfig] = useState<PosTaxConfig>({
    enableTax: false,
    taxRatePercent: 14,
    taxPricingMode: 'inclusive',
  });
  const [recentPosOrders, setRecentPosOrders] = useState<Order[]>([]);
  const [onlineQueueOrders, setOnlineQueueOrders] = useState<Order[]>([]);
  const [availableRiders, setAvailableRiders] = useState<
    Array<{ id: string; displayName?: string; username?: string }>
  >([]);

  const prevOnlineOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitialPosFetchRef = useRef(true);

  const getPosAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (posToken) { headers['Authorization'] = `Bearer ${posToken}`; headers['x-admin-token'] = posToken; }
    return headers;
  }, [posToken]);

  const hydrateOfflineSnapshot = useCallback(async () => {
    const snap = await loadPosOfflineSnapshot();
    if (!snap) return;
    if (snap.products?.length) setOfflineCatalogProducts(snap.products);
    if (snap.categories?.length) setOfflineCatalogCategories(snap.categories);
    if (snap.coupons?.length) setPosCoupons(snap.coupons);
    if (snap.vipMembers?.length) setPosVipMembers(snap.vipMembers);
    if (snap.activeShift) setActiveShift(snap.activeShift);
    if (snap.posShifts?.length) setPosShifts(snap.posShifts);
    if (snap.posExpenses?.length) setPosExpenses(snap.posExpenses);
    if (snap.posRegisters?.length) setPosRegisters(snap.posRegisters);
    if (snap.recentPosOrders?.length) setRecentPosOrders(snap.recentPosOrders);
    if (snap.posReturns?.length) setPosReturns(snap.posReturns);
    if (snap.offlinePinVerifier?.salt && snap.offlinePinVerifier?.verifier) {
      setOfflinePinVerifier(snap.offlinePinVerifier);
    }
  }, []);

  const fetchPosData = useCallback(
    async (overrideToken?: string, overrideRegisterId?: string) => {
      try {
        const tokenToUse = overrideToken ?? posToken;
        const regToUse =
          overrideRegisterId ??
          (typeof window !== 'undefined'
            ? localStorage.getItem(POS_REGISTER_STORAGE_KEY) || selectedRegisterId
            : selectedRegisterId);
        const headers: Record<string, string> = {};
        if (tokenToUse) { headers['Authorization'] = `Bearer ${tokenToUse}`; headers['x-admin-token'] = tokenToUse; }
        const query = regToUse ? `?registerId=${encodeURIComponent(regToUse)}` : '';
        const res = await fetch(`/api/pos${query}`, { cache: 'no-store', credentials: 'same-origin', headers });
        if (res.ok) {
          const data = await res.json();
          setActiveShift(data.activeShift || null);
          setOpenShifts(data.openShifts || []);
          if (Array.isArray(data.posRegisters) && data.posRegisters.length > 0) {
            setPosRegisters(data.posRegisters);
          }
          setPosShifts(data.posShifts || []);
          setPosExpenses(data.posExpenses || []);
          setPosReturns(data.posReturns || []);
          setPosCoupons(data.coupons || []);
          setPosVipMembers(data.vipMembers || []);
          if (typeof data.blindCloseActive === 'boolean') setBlindCloseActive(data.blindCloseActive);
          if (data.posWorkMode === 'shift' || data.posWorkMode === 'daily') setPosWorkMode(data.posWorkMode);
          if (typeof data.allowOutOfStockSale === 'boolean') setAllowOutOfStockSale(data.allowOutOfStockSale);
          if (typeof data.suggestedOpeningFloat === 'number') setSuggestedOpeningFloat(data.suggestedOpeningFloat);
          if (typeof data.maxCashierExpenseWithoutPin === 'number') {
            setMaxCashierExpenseWithoutPin(data.maxCashierExpenseWithoutPin);
          }
          if (typeof data.requireElectronicPaymentRef === 'boolean') {
            setRequireElectronicPaymentRef(data.requireElectronicPaymentRef);
          }
          if (data.creditConfig) setCreditConfig(data.creditConfig);
          if (data.taxConfig) setTaxConfig(data.taxConfig);
          if (Array.isArray(data.prepMethods)) setPosPrepMethods(data.prepMethods);
          if (Array.isArray(data.productAddons)) setPosProductAddons(data.productAddons);
          if (Array.isArray(data.expenseCategories)) setPosExpenseCategories(data.expenseCategories);
          if (data.offlinePinVerifier?.salt && data.offlinePinVerifier?.verifier) {
            setOfflinePinVerifier(data.offlinePinVerifier);
          }
          setRecentPosOrders(data.recentPosOrders || []);
          const incoming: Order[] = data.onlineQueueOrders || [];
          if (!isInitialPosFetchRef.current) {
            const newlyArrived = incoming.filter(
              (o) =>
                !prevOnlineOrderIdsRef.current.has(o.id) &&
                (o.status === 'pending' || o.status === 'confirmed' || o.status === 'roasting_packing')
            );
            if (newlyArrived.length > 0) {
              playOrderAlertChime();
              showToast(
                `طلب أونلاين جديد بالفرع (${newlyArrived[0].orderNumber})`,
                `العميل: ${newlyArrived[0].customerName} — الإجمالي: ${newlyArrived[0].total} ج.م`
              );
            }
          }
          isInitialPosFetchRef.current = false;
          prevOnlineOrderIdsRef.current = new Set(incoming.map((o) => o.id));
          setOnlineQueueOrders(incoming);
          if (data.availableRiders) setAvailableRiders(data.availableRiders);
        }
      } catch (e) {
        console.error('Failed to load POS data — hydrating from IndexedDB snapshot', e);
        await hydrateOfflineSnapshot();
      }
    },
    [posToken, selectedRegisterId, showToast, hydrateOfflineSnapshot]
  );

  const handleSelectRegisterId = useCallback(
    async (nextRegId: string) => {
      setSelectedRegisterId(nextRegId);
      try {
        localStorage.setItem(POS_REGISTER_STORAGE_KEY, nextRegId);
      } catch {}
      await fetchPosData(undefined, nextRegId);
    },
    [fetchPosData]
  );

  const handleRequiresRelogin = useCallback(() => {
    clearStoredPosSession();
    setPosToken('');
    setPosAuthenticated(false);
  }, []);

  const offlineSync = usePosOfflineOutboxSync({
    posAuthenticated,
    posToken,
    posStaffUsername,
    selectedRegisterId,
    activeShift,
    posShifts,
    posExpenses,
    recentPosOrders,
    posReturns,
    suggestedOpeningFloat,
    fetchPosData,
    refreshStore,
    showToast,
    onRequiresRelogin: handleRequiresRelogin,
  });

  const isLocalDesktop = isDesktopLocalHubRuntime();

  // Persist live catalog, shifts, expenses, recent POS orders, returns & PIN verifier ONLY on Web Cloud
  useEffect(() => {
    if (isLocalDesktop || offlineSync.isLocalFailover || !offlineSync.isOnline || !storeData?.products?.length) return;
    void savePosOfflineSnapshot({
      products: storeData.products,
      categories: storeData.categories || [],
      coupons: posCoupons.length > 0 ? posCoupons : storeData.coupons || [],
      vipMembers: posVipMembers.length > 0 ? posVipMembers : storeData.vipMembers || [],
      activeShift,
      posShifts: posShifts.slice(0, 60),
      posExpenses: posExpenses.slice(0, 120),
      posRegisters,
      recentPosOrders: recentPosOrders.slice(0, 120),
      posReturns: posReturns.slice(0, 80),
      offlinePinVerifier,
      settings: storeData.settings,
    });
  }, [
    isLocalDesktop, offlineSync.isLocalFailover, offlineSync.isOnline, storeData?.products, storeData?.categories,
    storeData?.coupons, storeData?.vipMembers, storeData?.settings, posCoupons, posVipMembers,
    activeShift, posShifts, posExpenses, posRegisters, recentPosOrders, posReturns, offlinePinVerifier,
  ]);

  // Real-time SSE stream for instant mobile/web order alerts on Web Cloud (disabled on standalone Desktop Local Hub)
  usePosRealtimeSse({
    enabled: !isLocalDesktop && posAuthenticated && offlineSync.isOnline && !offlineSync.isLocalFailover,
    onOrderEvent: () => {
      void fetchPosData();
      void refreshStore({ force: true });
    },
  });

  // Hybrid Smart Sync: immediate live-sync refresh on local mutations + 3-minute fallback ONLY on Web Cloud
  useEffect(() => {
    if (!posAuthenticated) return;
    const unsubLive = subscribeLiveSync(() => {
      if (!offlineSync.isLocalFailover) void fetchPosData();
    });
    if (isLocalDesktop || !offlineSync.isOnline || offlineSync.isLocalFailover) return () => unsubLive();
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchPosData();
    }, HYBRID_SYNC_CONFIG.ONLINE_FALLBACK_POLL_MS);
    return () => {
      unsubLive();
      clearInterval(pollInterval);
    };
  }, [isLocalDesktop, posAuthenticated, offlineSync.isOnline, offlineSync.isLocalFailover, fetchPosData]);

  // Verify Cashier Session on Mount (with 30-Day Offline & Desktop Local Failover Resilience)
  useEffect(() => {
    const restoreOfflineSession = async () => {
      const storedActive = readStoredPosSession({ allowExpired: false });
      const role = storedActive.role;
      const username = storedActive.username || '';
      const displayName = storedActive.displayName || username;
      const hasOfflineIdentity = Boolean(
        storedActive.token &&
          (!role || role === 'cashier' || role === 'super_admin' || role === 'admin' || role === 'accountant')
      );
      await hydrateOfflineSnapshot();
      if (hasOfflineIdentity) {
        setPosToken(storedActive.token);
        setPosRole(role || 'cashier');
        if (displayName) setPosStaffDisplayName(displayName);
        if (username) setPosStaffUsername(username);
        setPosAuthenticated(true);
      } else {
        setPosAuthenticated(false);
      }
    };

    const verifyPosSession = async () => {
      const savedReg = localStorage.getItem(POS_REGISTER_STORAGE_KEY);
      if (savedReg && savedReg.trim()) setSelectedRegisterId(savedReg.trim());
      const inLocalFailover = await detectDesktopLocalFailover();
      if (inLocalFailover) {
        await restoreOfflineSession();
        setPosAuthChecking(false);
        return;
      }

      const stored = readStoredPosSession();
      const savedToken = stored.token;
      const savedRole = stored.role;
      try {
        const headers: Record<string, string> = {};
        if (savedToken) {
          headers['Authorization'] = `Bearer ${savedToken}`;
          headers['x-admin-token'] = savedToken;
        }
        const res = await fetch('/api/admin/login', { headers, credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const verifiedRole: AdminRole = data.role || savedRole || 'cashier';
          const activeToken = data.token || savedToken;
          if (activeToken) {
            persistPosSession({
              token: activeToken,
              role: verifiedRole,
              username: data.username,
              displayName: data.displayName || data.username,
            });
          }
          if (verifiedRole === 'supplier' && !data.permissions?.includes('cashier_portal') && !window.location.pathname.startsWith('/admin')) {
            window.location.replace('/admin?tab=supply_invoices');
            return;
          }
          if (verifiedRole === 'accountant' && !data.permissions?.includes('cashier_portal') && !window.location.pathname.startsWith('/admin')) {
            window.location.replace('/admin');
            return;
          }
          if (verifiedRole === 'delivery_rider') {
            setPosAuthenticated(false);
            setPosRole(verifiedRole);
            setPosLoginError('عزل الأدوار: هذا الحساب غير مصرح له بالدخول إلى شاشة الكاشير ونقطة البيع.');
          } else {
            setPosToken(activeToken);
            setPosRole(verifiedRole);
            if (data.displayName || data.username) setPosStaffDisplayName(data.displayName || data.username);
            if (data.username) setPosStaffUsername(String(data.username).trim());
            setPosAuthenticated(true);
            setPosAuthChecking(false);
            void refreshStore({ force: true });
            void fetchPosData(activeToken);
          }
        } else if (res.status >= 500) {
          await restoreOfflineSession();
        } else {
          // Expired/rejected token (401/403): clear token ONLY (SQLite outbox remains untouched!)
          clearStoredPosSession();
          setPosAuthenticated(false);
          if (isEmbeddedInAdmin && res.status === 401) notifyAdminSessionUnauthorized();
        }
      } catch {
        await restoreOfflineSession();
      } finally {
        setPosAuthChecking(false);
      }
    };
    void verifyPosSession();
    const onAdminSessionUpdated = (ev: Event) => {
      const d = (ev as CustomEvent<{ token: string; role: AdminRole; username?: string }>).detail;
      if (!d?.token) return;
      persistPosSession({ token: d.token, role: d.role || 'super_admin', username: d.username, includePosSessionKeys: true });
      setPosToken(d.token);
      setPosRole(d.role || 'super_admin');
      if (d.username) { setPosStaffUsername(d.username); setPosStaffDisplayName(d.username); }
      setPosAuthenticated(true);
      void fetchPosData(d.token);
    };
    window.addEventListener(ADMIN_SESSION_UPDATED_EVENT, onAdminSessionUpdated);
    return () => window.removeEventListener(ADMIN_SESSION_UPDATED_EVENT, onAdminSessionUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePosLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosLoginError('');
    if (!posLoginUsername.trim() || !posLoginPassword.trim()) {
      setPosLoginError('يرجى إدخال اسم المستخدم وكلمة المرور');
      return;
    }
    const tryOfflineUnlock = async () => {
      const check = await verifyOfflineStaffCredentialsLocally(posLoginUsername.trim(), posLoginPassword);
      if (!check.ok || !check.entry) {
        setPosLoginError(check.error || 'تعذر التحقق من الحساب أوفلاين');
        return;
      }
      if (check.entry.role === 'delivery_rider') {
        setPosLoginError('عزل الأدوار: هذا الحساب غير مصرح له بفتح شاشة الكاشير');
        return;
      }
      setPosRole(check.entry.role);
      setPosStaffDisplayName(check.entry.displayName);
      setPosStaffUsername(check.entry.username);
      setPosAuthenticated(true);
      setPosLoginPassword('');
      await hydrateOfflineSnapshot();
      showToast(`تم فتح نقطة البيع أوفلاين (${check.entry.displayName})`, 'ستُزامن كل العمليات تلقائياً فور عودة الإنترنت');
    };

    if (offlineSync.isLocalFailover || isBrowserNetworkOffline()) {
      await tryOfflineUnlock();
      return;
    }
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: posLoginUsername.trim(), password: posLoginPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setPosLoginError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
        return;
      }
      const role: AdminRole = data.role || 'cashier';
      persistPosSession({
        token: data.token,
        role,
        username: data.username,
        displayName: data.displayName || data.username,
        expiresAt: data.expiresAt,
        includePosSessionKeys: true,
      });
      if (data.offlineStaffVerifier?.salt && data.offlineStaffVerifier?.verifier && data.username) {
        saveOfflineStaffAuthEntry({
          username: data.username,
          displayName: data.displayName || data.username,
          role,
          staffId: data.staffId,
          salt: data.offlineStaffVerifier.salt,
          verifier: data.offlineStaffVerifier.verifier,
        });
      }
      if (role === 'supplier') { window.location.href = '/admin?tab=supply_invoices'; return; }
      if (role === 'accountant' && !data.permissions?.includes('cashier_portal')) { window.location.href = '/admin'; return; }
      if (role === 'delivery_rider') {
        setPosLoginError('عزل الأدوار: هذا الحساب غير مصرح له بفتح شاشة الكاشير');
        return;
      }
      setPosToken(data.token);
      setPosRole(role);
      if (data.displayName || data.username) setPosStaffDisplayName(data.displayName || data.username);
      if (data.username || posLoginUsername.trim()) setPosStaffUsername(String(data.username || posLoginUsername).trim());
      setPosAuthenticated(true);
      setPosLoginPassword('');
      void fetchPosData(data.token);
      showToast(`تم فتح نقطة بيع الكاشير بنجاح (${data.username || role})`);
    } catch {
      await tryOfflineUnlock();
    }
  };

  const handlePosLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {}
    clearStoredPosSession();
    setPosToken('');
    setPosAuthenticated(false);
    setPosLoginPassword('');
    showToast('تم تسجيل الخروج بنجاح');
  };

  return {
    offlineCatalogProducts, offlineCatalogCategories, posAuthChecking, posAuthenticated, posRole,
    posToken, posStaffDisplayName, posStaffUsername, posLoginUsername, setPosLoginUsername,
    posLoginPassword, setPosLoginPassword, posLoginError,
    isOnline: offlineSync.isOnline,
    offlineQueueCount: offlineSync.offlineQueueCount,
    setOfflineQueueCount: offlineSync.setOfflineQueueCount,
    isSyncingOffline: offlineSync.isSyncingOffline,
    syncProgressText: offlineSync.syncProgressText,
    markNetworkOffline: offlineSync.markNetworkOffline,
    offlinePinVerifier,
    posWorkMode, allowOutOfStockSale, selectedRegisterId, posRegisters,
    activeShift: offlineSync.effectiveActiveShift,
    openShifts,
    posShifts: offlineSync.effectivePosShifts,
    posExpenses: offlineSync.effectivePosExpenses,
    posPrepMethods, posProductAddons, posExpenseCategories,
    posReturns: offlineSync.effectivePosReturns,
    posCoupons, posVipMembers, blindCloseActive,
    suggestedOpeningFloat: offlineSync.effectiveSuggestedOpeningFloat,
    maxCashierExpenseWithoutPin, requireElectronicPaymentRef, creditConfig, taxConfig,
    recentPosOrders: offlineSync.effectiveRecentPosOrders,
    onlineQueueOrders, availableRiders, getPosAuthHeaders, fetchPosData, handleSelectRegisterId,
    handleSyncOfflineQueue: offlineSync.handleSyncOfflineQueue,
    handlePosLogin, handlePosLogout,
  };
}
