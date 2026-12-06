'use client';

import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAudioMuted, playOrderAlertChime, toggleAudioMuted } from '@/lib/audio-chime';
import { ensureFreshDesktopLaunchSession } from '@/lib/offline-data-cache';
import type { Order, OrderStatus } from '@/types/store';

export type RiderFilterTab =
  | 'all'
  | 'bandar_fast'
  | 'villages_scheduled'
  | 'delivered'
  | 'failed';

export interface RiderStatusExtraPayload {
  riderPaymentMethod?: 'cod' | 'instapay' | 'vodafone_cash';
  riderPaymentRef?: string;
  cashCollected?: number;
  riderNotes?: string;
  deliveryFailureReason?: string;
}

export function useRiderPortal() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [riderInfo, setRiderInfo] = useState<{
    staffId?: string;
    username?: string;
    displayName?: string;
  } | null>(null);

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [orders, setOrders] = useState<Order[]>([]);
  const [isAudioMutedState, setIsAudioMutedState] = useState(false);
  const prevOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitialFetchRef = useRef<boolean>(true);

  useEffect(() => {
    setIsAudioMutedState(isAudioMuted());
  }, []);

  const [stats, setStats] = useState({
    totalAssigned: 0,
    pendingDelivery: 0,
    deliveredToday: 0,
    failedDeliveries: 0,
    totalCodToCollect: 0,
    unsettledCodBalance: 0,
    settledCodTotal: 0,
    unsettledOrdersCount: 0,
  });
  const [activeTab, setActiveTab] = useState<RiderFilterTab>('all');
  const [deliveringOrderId, setDeliveringOrderId] = useState<string | null>(null);
  const [doorPaymentMethod, setDoorPaymentMethod] = useState<'cod' | 'instapay' | 'vodafone_cash'>(
    'cod'
  );
  const [doorPaymentRef, setDoorPaymentRef] = useState<string>('');
  const [doorCashInput, setDoorCashInput] = useState<number>(0);
  const [doorNotes, setDoorNotes] = useState<string>('');
  const [failingOrderId, setFailingOrderId] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<string>('العميل لا يرد على الهاتف');
  const [failureCustomNote, setFailureCustomNote] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const fetchRiderOrders = useCallback(
    async (tokenOverride?: string) => {
      let savedToken = tokenOverride || '';
      if (!savedToken && typeof window !== 'undefined') {
        ensureFreshDesktopLaunchSession();
        savedToken =
          sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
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
      }
      if (!savedToken) {
        setIsAuthenticated(false);
        return;
      }

      setLoading(true);
      setFeedback(null);
      try {
        const reqHeaders: Record<string, string> = {
          Authorization: `Bearer ${savedToken}`,
          'x-admin-token': savedToken,
        };
        const res = await fetch(
          `/api/rider/orders?type=${activeTab}&q=${encodeURIComponent(searchQuery)}`,
          { headers: reqHeaders, cache: 'no-store' }
        );
        if (res.status === 401) {
          setIsAuthenticated(false);
          return;
        }
        if (res.status === 403) {
          try {
            const sessionRes = await fetch('/api/admin/login', { cache: 'no-store' });
            if (sessionRes.ok) {
              const sessionData = await sessionRes.json();
              if (sessionData.role === 'cashier') {
                window.location.replace('/pos');
                return;
              }
              if (sessionData.role === 'supplier') {
                window.location.replace('/supplier');
                return;
              }
              if (sessionData.role === 'accountant') {
                window.location.replace('/admin');
                return;
              }
            }
          } catch {}
          const data = await res.json().catch(() => ({}));
          setLoginError(data.error || 'عزل الأدوار: بوابة المندوب مخصصة لمناديب التوصيل فقط');
          setIsAuthenticated(false);
          return;
        }
        const data = await res.json();
        if (data.success) {
          setIsAuthenticated(true);
          const incoming: Order[] = data.orders || [];
          if (!isInitialFetchRef.current) {
            const newlyAssigned = incoming.filter(
              (o: Order) =>
                !prevOrderIdsRef.current.has(o.id) &&
                (o.status === 'pending' ||
                  o.status === 'confirmed' ||
                  o.status === 'roasting_packing' ||
                  o.status === 'shipped')
            );
            if (newlyAssigned.length > 0) {
              playOrderAlertChime();
              setFeedback({
                type: 'success',
                text: `تم إسناد طلب جديد لك: ${newlyAssigned[0].orderNumber} (العميل: ${newlyAssigned[0].customerName})`,
              });
            }
          }
          isInitialFetchRef.current = false;
          prevOrderIdsRef.current = new Set(incoming.map((o: Order) => o.id));
          setOrders(incoming);
          if (data.stats) setStats(data.stats);
          if (data.rider) setRiderInfo(data.rider);
        }
      } catch {
        setFeedback({ type: 'error', text: 'فشل الاتصال بالخادم — يرجى التحقق من الشبكة' });
      } finally {
        setLoading(false);
      }
    },
    [activeTab, searchQuery]
  );

  useEffect(() => {
    fetchRiderOrders();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchRiderOrders();
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchRiderOrders]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = usernameInput.trim();
    const trimmedPass = passwordInput.trim();

    if (!trimmedUser || !trimmedPass) {
      setLoginError('يرجى إدخال اسم المستخدم وكلمة المرور');
      return;
    }
    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password: trimmedPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
      } else {
        if (data.token) {
          sessionStorage.setItem('admin_token', data.token);
          localStorage.setItem('admin_token', data.token);
          localStorage.setItem(
            'nuts_admin_session',
            JSON.stringify({
              token: data.token,
              expiresAt: data.expiresAt || Date.now() + 24 * 60 * 60 * 1000,
              role: data.role,
              username: data.username,
            })
          );
        }
        if (data.role === 'delivery_rider' || data.role === 'super_admin' || data.role === 'admin') {
          setIsAuthenticated(true);
          setRiderInfo({
            staffId: data.staffId,
            username: data.username,
            displayName: data.displayName,
          });
          await fetchRiderOrders(data.token);
        } else if (data.redirectTo) {
          window.location.replace(data.redirectTo);
        } else if (data.role === 'cashier') {
          window.location.replace('/pos');
        } else if (data.role === 'supplier') {
          window.location.replace('/supplier');
        } else if (data.role === 'accountant') {
          window.location.replace('/admin');
        } else {
          setLoginError('عزل الأدوار: هذا الحساب غير مصرح له بالدخول كبوابة مندوب توصيل');
        }
      }
    } catch {
      setLoginError('حدث خطأ أثناء تسجيل الدخول');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    sessionStorage.removeItem('admin_token');
    localStorage.removeItem('admin_token');
    localStorage.removeItem('nuts_admin_session');
    setIsAuthenticated(false);
    setOrders([]);
    setRiderInfo(null);
  };

  const handleUpdateStatus = async (
    order: Order,
    newStatus: OrderStatus,
    extraPayload?: RiderStatusExtraPayload
  ) => {
    setActionLoadingId(order.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/rider/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          status: newStatus,
          cashCollected:
            extraPayload?.cashCollected !== undefined
              ? extraPayload.cashCollected
              : newStatus === 'delivered' && order.paymentMethod === 'cod'
                ? order.total
                : undefined,
          riderPaymentMethod: extraPayload?.riderPaymentMethod,
          riderPaymentRef: extraPayload?.riderPaymentRef,
          riderNotes: extraPayload?.riderNotes,
          deliveryFailureReason: extraPayload?.deliveryFailureReason,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'فشل تحديث حالة الطلب' });
      } else {
        setDeliveringOrderId(null);
        setFailingOrderId(null);
        setDoorPaymentRef('');
        setDoorNotes('');
        setFailureCustomNote('');
        setFeedback({
          type: 'success',
          text:
            newStatus === 'delivered'
              ? `تم تأكيد تسليم الطلب #${order.orderNumber} بنجاح`
              : newStatus === 'delivery_failed'
                ? `تم تسجيل تعذر تسليم الطلب #${order.orderNumber} وإبلاغ الكاشير`
                : `تم استلام الطلب #${order.orderNumber} وجاري التوصيل للعميل`,
        });
        await fetchRiderOrders();
      }
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء تحديث حالة الطلب' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleAudio = () => setIsAudioMutedState(toggleAudioMuted());

  return {
    isAuthenticated, riderInfo, usernameInput, setUsernameInput, passwordInput, setPasswordInput,
    loginLoading, loginError, orders, isAudioMutedState, handleToggleAudio, stats,
    activeTab, setActiveTab, deliveringOrderId, setDeliveringOrderId,
    doorPaymentMethod, setDoorPaymentMethod, doorPaymentRef, setDoorPaymentRef,
    doorCashInput, setDoorCashInput, doorNotes, setDoorNotes,
    failingOrderId, setFailingOrderId, failureReason, setFailureReason,
    failureCustomNote, setFailureCustomNote, searchQuery, setSearchQuery,
    loading, actionLoadingId, feedback, expandedOrderId, setExpandedOrderId,
    fetchRiderOrders, handleLogin, handleLogout, handleUpdateStatus,
  };
}
