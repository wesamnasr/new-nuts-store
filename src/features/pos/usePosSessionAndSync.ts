'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AdminRole,
  Category,
  Coupon,
  DatabaseSchema,
  Order,
  PosExpense,
  PosRegisterConfig,
  PosReturnRecord,
  PosShift,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  VipMember,
} from '@/types/store';
import { playOrderAlertChime } from '@/lib/audio-chime';
import {
  getPosOfflineQueue,
  hydratePosOfflineQueueFromDesktop,
  loadPosOfflineSnapshot,
  savePosOfflineSnapshot,
  syncPosOfflineQueue,
} from '@/lib/pos-offline';
import {
  DEFAULT_POS_REGISTERS,
  POS_REGISTER_STORAGE_KEY,
  type PosCreditConfig,
  type PosTaxConfig,
} from './pos.types';
import {
  clearStoredPosSession,
  persistPosSession,
  readStoredPosSession,
} from './pos-session-storage';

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

  // Network & Offline Outbox State
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  // Server POS State & Multi-Register Support
  const [posWorkMode, setPosWorkMode] = useState<'daily' | 'shift'>('daily');
  const [allowOutOfStockSale, setAllowOutOfStockSale] = useState(false);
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
    if (posToken) headers['Authorization'] = `Bearer ${posToken}`;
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
    if (snap.posRegisters?.length) setPosRegisters(snap.posRegisters);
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
        if (tokenToUse) headers['Authorization'] = `Bearer ${tokenToUse}`;
        const query = regToUse ? `?registerId=${encodeURIComponent(regToUse)}` : '';
        const res = await fetch(`/api/pos${query}`, { cache: 'no-store', headers });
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

  // Persist live catalog + POS state into IndexedDB
  useEffect(() => {
    if (!storeData?.products || storeData.products.length === 0) return;
    void savePosOfflineSnapshot({
      products: storeData.products,
      categories: storeData.categories || [],
      coupons: posCoupons.length > 0 ? posCoupons : storeData.coupons || [],
      vipMembers: posVipMembers.length > 0 ? posVipMembers : storeData.vipMembers || [],
      activeShift,
      posRegisters,
      settings: storeData.settings,
    });
  }, [
    storeData?.products,
    storeData?.categories,
    storeData?.coupons,
    storeData?.vipMembers,
    storeData?.settings,
    posCoupons,
    posVipMembers,
    activeShift,
    posRegisters,
  ]);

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

  const autoSyncedOnBootRef = useRef(false);

  const handleSyncOfflineQueue = useCallback(async () => {
    if (isSyncingOffline) return;
    const currentQueue = await hydratePosOfflineQueueFromDesktop();
    if (currentQueue.length === 0) {
      setOfflineQueueCount(0);
      return;
    }
    setIsSyncingOffline(true);
    try {
      const res = await syncPosOfflineQueue(posToken, {
        registerId: selectedRegisterId,
        shiftId: activeShift?.id,
      });
      if (res.success) {
        setOfflineQueueCount(res.remainingCount);
        await fetchPosData();
        await refreshStore();
        showToast(
          `تمت مزامنة ${res.syncedCount} فاتورة طوارئ بنجاح مع الخادم`,
          res.remainingCount > 0 ? `المتبقي: ${res.remainingCount}` : 'تم إفراغ طابور الطوارئ بالكامل'
        );
      } else {
        showToast('تعذر إتمام مزامنة بعض فواتير الطوارئ', res.error);
      }
    } catch (e: unknown) {
      showToast('خطأ في الاتصال أثناء المزامنة', e instanceof Error ? e.message : undefined);
    } finally {
      setIsSyncingOffline(false);
    }
  }, [isSyncingOffline, posToken, selectedRegisterId, activeShift?.id, fetchPosData, refreshStore, showToast]);

  // Auto-replay pending Desktop SQLite outbox invoices once authenticated & online on boot
  useEffect(() => {
    if (!posAuthenticated || !isOnline || offlineQueueCount <= 0 || isSyncingOffline) return;
    if (autoSyncedOnBootRef.current) return;
    autoSyncedOnBootRef.current = true;
    void handleSyncOfflineQueue();
  }, [posAuthenticated, isOnline, offlineQueueCount, isSyncingOffline, handleSyncOfflineQueue]);

  // Network listeners + desktop SQLite outbox hydration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    setOfflineQueueCount(getPosOfflineQueue().length);
    void hydratePosOfflineQueueFromDesktop().then((hydrated) => {
      setOfflineQueueCount(hydrated.length);
    });

    const handleOnline = () => {
      setIsOnline(true);
      const queueLen = getPosOfflineQueue().length;
      setOfflineQueueCount(queueLen);
      if (queueLen > 0) void handleSyncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setOfflineQueueCount(getPosOfflineQueue().length);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleSyncOfflineQueue]);

  // 20s background polling for incoming online orders & live shift updates
  useEffect(() => {
    if (!posAuthenticated || !isOnline) return;
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchPosData();
    }, 20000);
    return () => clearInterval(pollInterval);
  }, [posAuthenticated, isOnline, fetchPosData]);

  // Verify Cashier Session on Mount (with Offline Reload Resilience)
  useEffect(() => {
    const verifyPosSession = async () => {
      const stored = readStoredPosSession();
      const savedToken = stored.token;
      const savedRole = stored.role;
      const savedUsername = stored.username;
      try {
        const savedReg = localStorage.getItem(POS_REGISTER_STORAGE_KEY);
        if (savedReg && savedReg.trim()) setSelectedRegisterId(savedReg.trim());
        const headers: Record<string, string> = {};
        if (savedToken) {
          headers['Authorization'] = `Bearer ${savedToken}`;
          headers['x-admin-token'] = savedToken;
        }
        const res = await fetch('/api/admin/login', { headers, cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const verifiedRole: AdminRole = data.role || savedRole || 'cashier';
          const activeToken = data.token || savedToken;
          if (activeToken) {
            persistPosSession({ token: activeToken, role: verifiedRole, username: data.username });
          }
          if (
            verifiedRole === 'supplier' &&
            !data.permissions?.includes('cashier_portal') &&
            !window.location.pathname.startsWith('/admin')
          ) {
            window.location.replace('/supplier');
            return;
          }
          if (
            verifiedRole === 'accountant' &&
            !data.permissions?.includes('cashier_portal') &&
            !window.location.pathname.startsWith('/admin')
          ) {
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
            if (data.displayName || data.username) {
              setPosStaffDisplayName(data.displayName || data.username);
            }
            if (data.username) setPosStaffUsername(String(data.username).trim());
            setPosAuthenticated(true);
            setPosAuthChecking(false);
            void refreshStore({ force: true });
            void fetchPosData(activeToken);
          }
        } else {
          clearStoredPosSession();
          setPosAuthenticated(false);
        }
      } catch {
        if (savedToken && (!savedRole || savedRole === 'cashier' || savedRole === 'super_admin')) {
          setPosToken(savedToken);
          setPosRole(savedRole || 'cashier');
          if (savedUsername) {
            setPosStaffDisplayName(savedUsername);
            setPosStaffUsername(savedUsername);
          }
          setPosAuthenticated(true);
          await hydrateOfflineSnapshot();
        } else {
          setPosAuthenticated(false);
        }
      } finally {
        setPosAuthChecking(false);
      }
    };
    void verifyPosSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePosLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosLoginError('');
    if (!posLoginUsername.trim() || !posLoginPassword.trim()) {
      setPosLoginError('يرجى إدخال اسم المستخدم وكلمة المرور');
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
        expiresAt: data.expiresAt,
        includePosSessionKeys: true,
      });
      if (role === 'supplier') {
        window.location.href = '/admin?tab=supply_invoices';
        return;
      }
      if (role === 'accountant') {
        window.location.href = '/admin';
        return;
      }
      if ((role === 'super_admin' || role === 'admin') && !isEmbeddedInAdmin) {
        window.location.href = '/admin?tab=overview';
        return;
      }
      if (role === 'delivery_rider') {
        setPosLoginError('عزل الأدوار: هذا الحساب غير مصرح له بفتح شاشة الكاشير');
        return;
      }
      setPosToken(data.token);
      setPosRole(role);
      if (data.displayName || data.username) setPosStaffDisplayName(data.displayName || data.username);
      if (data.username || posLoginUsername.trim()) {
        setPosStaffUsername(String(data.username || posLoginUsername).trim());
      }
      setPosAuthenticated(true);
      setPosLoginPassword('');
      void fetchPosData(data.token);
      showToast(`تم فتح نقطة بيع الكاشير بنجاح (${data.username || role})`);
    } catch {
      setPosLoginError('تعذر الاتصال بالخادم');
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
    posLoginPassword, setPosLoginPassword, posLoginError, isOnline, offlineQueueCount,
    setOfflineQueueCount, isSyncingOffline, posWorkMode, allowOutOfStockSale, selectedRegisterId,
    posRegisters, activeShift, openShifts, posShifts, posExpenses, posPrepMethods, posProductAddons,
    posExpenseCategories, posReturns, posCoupons, posVipMembers, blindCloseActive,
    suggestedOpeningFloat, maxCashierExpenseWithoutPin, requireElectronicPaymentRef, creditConfig,
    taxConfig, recentPosOrders, onlineQueueOrders, availableRiders, getPosAuthHeaders,
    fetchPosData, handleSelectRegisterId, handleSyncOfflineQueue, handlePosLogin, handlePosLogout,
  };
}
