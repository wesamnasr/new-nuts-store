'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  DatabaseSchema,
  Product,
  WeightVariant,
  RoastOption,
  CartItem,
  Coupon,
  CustomMixItem,
  StoreThemeConfig,
  BoxSlotSelection,
  CustomCoffeeBlendSpec,
  VipMember,
  FlashPromotion,
  PartitionedBoxSize,
} from '@/types/store';
import type { CmsPreviewStoreOverride } from '@/features/storefront/cms/preview-protocol';
import { getResolvedThemeConfig, getSafeImageUrl, STORE_THEMES, stripUiEmojis } from '@/lib/defaults';
import { PARTITIONED_BOX_PRESETS } from '@/lib/pricing';
import { getResolvedPartitionedBoxPresets } from '@/lib/dynamic-storefront';
import { validateEgyptianPhone } from '@/lib/validation';
import { updateUrlQueryParams, useBrowserUrlSync } from '@/lib/url-sync';
import { getPosOfflineQueue, POS_OFFLINE_QUEUE_STORAGE_KEY } from '@/lib/pos-offline';
import {
  getPosOfflineReturnsQueue,
  OFFLINE_OUTBOX_CHANGED_EVENT,
  POS_OFFLINE_RETURNS_STORAGE_KEY,
} from '@/lib/pos-offline-returns';
import {
  mergeOrdersWithOfflineOutbox,
  mergeReturnsWithOfflineOutbox,
} from '@/lib/pos-offline-state';
import {
  ADMIN_OFFLINE_OUTBOX_KEY,
  getAdminOfflineOutbox,
} from '@/lib/admin-offline-outbox';
import {
  getPosOfflineOpsQueue,
  POS_OFFLINE_OPS_STORAGE_KEY,
} from '@/lib/pos-offline-ops';
import { projectStoreWithAdminOfflineOutbox } from '@/lib/admin-offline-projection';
import { notifyAdminSessionUnauthorized } from '@/features/admin/admin-offline.helpers';

interface ToastMessage {
  id: string;
  title: string;
  subtitle?: string;
  showCartButton?: boolean;
}

export interface PixelEventLog {
  id: string;
  timestamp: string;
  platform: 'Meta Pixel' | 'TikTok Pixel' | 'Both';
  eventName: string;
  details: string;
}

interface StoreContextType {
  storeData: DatabaseSchema | null;
  loading: boolean;
  isLoading: boolean;
  refreshStore: (options?: { force?: boolean }) => Promise<void>;
  applyStoreSnapshot: (data: DatabaseSchema) => void;
  themeConfig: StoreThemeConfig;
  setThemeOverride: (override: Partial<StoreThemeConfig> | null) => void;
  setPreviewStoreOverride: (override: CmsPreviewStoreOverride | null) => void;
  cart: CartItem[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean, silent?: boolean) => void;
  addToCart: (
    product: Product,
    weight: WeightVariant,
    roast: RoastOption | string,
    quantity?: number,
    workerNotes?: string
  ) => void;
  addCustomBoxToCart: (
    boxSizeGrams: 500 | 1000 | 2000,
    breakdown: CustomMixItem[],
    totalPrice: number
  ) => void;
  addPartitionedBoxToCart: (
    presetId: PartitionedBoxSize,
    slotsOrPresetName: BoxSlotSelection[] | string,
    priceOrSlotsCount?: number,
    quantityOrTotalWeightGrams?: number,
    maybeSlots?: BoxSlotSelection[],
    maybeProtectedPrice?: number
  ) => void;
  addCoffeeBlendToCart: (spec: CustomCoffeeBlendSpec, unitPrice: number, quantity?: number) => void;
  addFlashPromoToCart: (
    promoOrId: FlashPromotion | string,
    title?: string,
    promoPrice?: number,
    image?: string
  ) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  removeFromCart: (cartItemId: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartCount: number;
  appliedCoupon: Coupon | null;
  applyCouponCode: (code: string) => { success: boolean; message: string };
  removeCoupon: () => void;
  discountAmount: number;
  activeVipPhone: string;
  setActiveVipPhone: (phone: string) => void;
  activeVipMember: VipMember | null;
  useVipWalletInCheckout: boolean;
  setUseVipWalletInCheckout: (val: boolean) => void;
  selectedProductModal: Product | null;
  setSelectedProductModal: (product: Product | null) => void;
  toasts: ToastMessage[];
  showToast: (title: string, subtitle?: string, showCartButton?: boolean) => void;
  trackPixelEvent: (
    eventName: string,
    details?: string | Record<string, any>,
    options?: { eventID?: string }
  ) => void;
  pixelEvents: PixelEventLog[];
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'new_nuts_cart_v1';
const VIP_PHONE_STORAGE_KEY = 'hafsa_vip_phone_v1';
const PIXEL_LOG_STORAGE_KEY = 'hafsa_pixel_events_v1';
const THEME_OVERRIDE_KEY = 'new_nuts_theme_override_v1';
const PUBLIC_STORE_CACHE_KEY = 'new_nuts_public_cache_v1';
const FOCUS_FETCH_COOLDOWN_MS = 45000;
import {
  STORE_SYNC_STORAGE_KEY,
  subscribeLiveSync,
} from '@/lib/live-sync';
import {
  ensureFreshDesktopLaunchSession,
  isAppOfflineNow,
  isDesktopLocalHubRuntime,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  sanitizeStoreSnapshotForOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';
export { STORE_SYNC_STORAGE_KEY };

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [storeData, setStoreData] = useState<DatabaseSchema | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const lastFetchTimeRef = React.useRef<number>(0);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState<boolean>(false);
  const [isCartOpen, setIsCartOpenState] = useState<boolean>(false);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [activeVipPhone, setActiveVipPhoneState] = useState<string>('');
  const [fetchedPublicVipMember, setFetchedPublicVipMember] = useState<VipMember | null>(null);
  const [useVipWalletInCheckout, setUseVipWalletInCheckout] = useState<boolean>(false);
  const [selectedProductModal, setSelectedProductModalState] = useState<Product | null>(null);
  const [previewStoreOverride, setPreviewStoreOverrideState] =
    useState<CmsPreviewStoreOverride | null>(null);
  const setPreviewStoreOverride = useCallback(
    (override: CmsPreviewStoreOverride | null) => {
      setPreviewStoreOverrideState(override);
    },
    []
  );

  const setIsCartOpen = useCallback((open: boolean, silent = false) => {
    setIsCartOpenState(open);
    if (!silent) {
      updateUrlQueryParams({ cart: open ? 'open' : null }, { replace: true });
    }
  }, []);

  const setSelectedProductModal = useCallback((product: Product | null) => {
    setSelectedProductModalState(product);
    updateUrlQueryParams({
      quickView: product ? product.slug || product.id : null,
      qvWeight: null,
      qvRoast: null,
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !storeData?.products) return;
    const params = new URLSearchParams(window.location.search);
    const qvParam = params.get('quickView');
    if (qvParam) {
      const matched = storeData.products.find(
        (p) => p.slug === qvParam || p.id === qvParam
      );
      if (matched) setSelectedProductModalState(matched);
    }
  }, [storeData?.products]);

  useBrowserUrlSync((params) => {
    const cartParam = params.get('cart');
    setIsCartOpenState(cartParam === 'open');

    const qvParam = params.get('quickView');
    if (!qvParam) {
      setSelectedProductModalState(null);
    } else if (storeData?.products) {
      const matched = storeData.products.find(
        (p) => p.slug === qvParam || p.id === qvParam
      );
      if (matched) {
        setSelectedProductModalState(matched);
      }
    }
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pixelEvents, setPixelEvents] = useState<PixelEventLog[]>([]);
  const [themeOverrideState, setThemeOverrideState] = useState<Partial<StoreThemeConfig> | null>(null);
  const [offlineOutboxRev, setOfflineOutboxRev] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setOfflineOutboxRev((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === POS_OFFLINE_QUEUE_STORAGE_KEY ||
        e.key === POS_OFFLINE_RETURNS_STORAGE_KEY ||
        e.key === ADMIN_OFFLINE_OUTBOX_KEY ||
        e.key === POS_OFFLINE_OPS_STORAGE_KEY
      ) {
        bump();
      }
    };
    window.addEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(OFFLINE_OUTBOX_CHANGED_EVENT, bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const effectiveStoreData = React.useMemo<DatabaseSchema | null>(() => {
    if (!storeData) return null;
    if (typeof window === 'undefined') return storeData;
    const offInvoices = getPosOfflineQueue();
    const offReturns = getPosOfflineReturnsQueue();
    const adminOutbox = getAdminOfflineOutbox();
    const posOps = getPosOfflineOpsQueue();
    const hasPosSales = offInvoices.length > 0 || offReturns.length > 0;
    const hasAdminOrPosOps = adminOutbox.length > 0 || posOps.some((op) => op.opType === 'add_expense');
    if (!hasPosSales && !hasAdminOrPosOps) return storeData;

    const withPos = hasPosSales
      ? {
          ...storeData,
          orders: mergeOrdersWithOfflineOutbox(storeData.orders || [], offInvoices, offReturns),
          posReturns: mergeReturnsWithOfflineOutbox(storeData.posReturns || [], offReturns),
        }
      : storeData;

    return hasAdminOrPosOps
      ? projectStoreWithAdminOfflineOutbox(withPos, adminOutbox, posOps)
      : withPos;
  }, [storeData, offlineOutboxRev]);

  const resolvedStoreData = React.useMemo<DatabaseSchema | null>(() => {
    if (!previewStoreOverride) return effectiveStoreData;
    const base = effectiveStoreData || ({} as DatabaseSchema);
    return {
      ...base,
      settings: {
        ...(base.settings || {}),
        ...previewStoreOverride.settings,
        themeConfig: previewStoreOverride.themeConfig,
      },
      products: previewStoreOverride.products,
      categories: previewStoreOverride.categories,
      shippingRates: previewStoreOverride.shippingRates,
    };
  }, [effectiveStoreData, previewStoreOverride]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((title: string, subtitle?: string, showCartButton = false) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => {
      // Deduplicate identical consecutive messages and cap at max 2 crisp pills
      const deduped = prev.filter((t) => t.title !== title);
      return [...deduped.slice(-1), { id, title, subtitle, showCartButton }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const trackPixelEvent = useCallback(
    (
      eventName: string,
      details: string | Record<string, any> = '',
      options?: { eventID?: string }
    ) => {
      const detailsStr =
        typeof details === 'string' ? details : JSON.stringify(details);
      const logItem: PixelEventLog = {
        id: `px-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('ar-EG'),
        platform: 'Both',
        eventName,
        details: detailsStr,
      };
      setPixelEvents((prev) => {
        const updated = [logItem, ...prev.slice(0, 29)];
        try {
          localStorage.setItem(PIXEL_LOG_STORAGE_KEY, JSON.stringify(updated));
        } catch {}
        return updated;
      });

      if (typeof window !== 'undefined') {
        try {
          const w = window as any;
          const payload = typeof details === 'object' ? details : { details };
          const hasFbq = typeof w.fbq === 'function';
          const hasTtq = typeof w.ttq?.track === 'function';
          if (hasFbq) {
            if (options?.eventID) {
              w.fbq('track', eventName, payload, { eventID: options.eventID });
            } else {
              w.fbq('track', eventName, payload);
            }
          }
          if (hasTtq) {
            w.ttq.track(eventName, payload);
          }
          // Buffer early events (e.g. ViewContent on direct ad landing) so MarketingPixels
          // flushes them as soon as async DB pixel IDs finish initializing.
          if (!hasFbq || !hasTtq) {
            const queue: Array<{
              eventName: string;
              payload: Record<string, any>;
              eventID?: string;
              sentMeta: boolean;
              sentTiktok: boolean;
              ts: number;
            }> = (w.__hafsaPendingPixelEvents = w.__hafsaPendingPixelEvents || []);
            queue.push({
              eventName,
              payload,
              eventID: options?.eventID,
              sentMeta: hasFbq,
              sentTiktok: hasTtq,
              ts: Date.now(),
            });
            if (queue.length > 25) queue.splice(0, queue.length - 25);
          }
        } catch {}
      }
    },
    []
  );

  const inFlightRefreshRef = React.useRef<{ key: string; promise: Promise<void> } | null>(null);

  const applyStoreSnapshot = useCallback((data: DatabaseSchema) => {
    if (!data) return;
    lastFetchTimeRef.current = Date.now();
    setStoreData(data);
    // Auto-prune stale/deleted catalog items from localStorage cart so checkout never hits 400
    if (Array.isArray(data.products) && data.products.length > 0) {
      const validIds = new Set(data.products.map((p) => p.id));
      setCart((prev) => {
        if (!Array.isArray(prev) || prev.length === 0) return prev;
        const cleaned = prev.filter((item) => {
          if (
            item.isCustomMix ||
            item.isPartitionedBox ||
            item.isCoffeeBlend ||
            item.isFlashPromo ||
            String(item.productId || '').startsWith('flash-promo-') ||
            String(item.productId || '').startsWith('custom-') ||
            String(item.productId || '').startsWith('box-') ||
            String(item.productId || '').startsWith('blend-')
          ) {
            return true;
          }
          return validIds.has(item.productId);
        });
        return cleaned.length === prev.length ? prev : cleaned;
      });
    }
    setThemeOverrideState(null);
    setLoading(false);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORE_SYNC_STORAGE_KEY, String(Date.now()));
      } catch {}
      const hasStaffSession = Boolean(
        sessionStorage.getItem('admin_token') ||
          sessionStorage.getItem('hafsa_pos_token_v1') ||
          localStorage.getItem('admin_token') ||
          localStorage.getItem('nuts_admin_session')
      );
      if (hasStaffSession && !isDesktopLocalHubRuntime()) {
        void writeOfflineCache(
          OFFLINE_MIRROR_KEYS.STAFF_STORE,
          sanitizeStoreSnapshotForOfflineCache(data)
        );
      }
    }
  }, []);

  const refreshStore = useCallback(async (options?: { force?: boolean }) => {
    const force = Boolean(options?.force);
    let savedToken = '';
    if (typeof window !== 'undefined') {
      try {
        ensureFreshDesktopLaunchSession();
        savedToken =
          sessionStorage.getItem('admin_token') ||
          sessionStorage.getItem('hafsa_pos_token_v1') ||
          localStorage.getItem('admin_token') ||
          '';
        if (!savedToken) {
          const rawSession = localStorage.getItem('nuts_admin_session');
          if (rawSession) {
            const parsed = JSON.parse(rawSession);
            if (parsed?.token && (!parsed.expiresAt || Number(parsed.expiresAt) > Date.now())) {
              savedToken = String(parsed.token);
            }
          }
        }
      } catch {}
    }

    const pathnameNow = typeof window !== 'undefined' ? window.location.pathname || '' : '';
    const viewParam =
      savedToken && (pathnameNow === '/pos' || pathnameNow.startsWith('/pos/'))
        ? 'pos_catalog'
        : savedToken && (pathnameNow === '/admin' || pathnameNow.startsWith('/admin/'))
          ? 'admin_slim'
          : '';
    const reqKey = savedToken ? `staff:${viewParam}:${savedToken.slice(-16)}` : 'public';
    if (inFlightRefreshRef.current && inFlightRefreshRef.current.key === reqKey) {
      return inFlightRefreshRef.current.promise;
    }

    const task = (async () => {
      try {
        lastFetchTimeRef.current = Date.now();
        const headers: Record<string, string> = {};
        const hasStaffToken = Boolean(savedToken);
        if (savedToken) {
          headers['Authorization'] = `Bearer ${savedToken}`;
          headers['x-admin-token'] = savedToken;
        }
        const bustCache = hasStaffToken || force;
        const qsParts: string[] = [];
        if (viewParam) qsParts.push(`view=${viewParam}`);
        if (bustCache) qsParts.push(`_t=${Date.now()}`);
        const url = qsParts.length > 0 ? `/api/store?${qsParts.join('&')}` : '/api/store';
        const res = await fetch(url, {
          cache: bustCache ? 'no-store' : 'default',
          headers,
        });
        if (res.ok) {
          markNetworkConnectivityState(true);
          const isPublicFallback = res.headers.get('x-hafsa-projection') === 'public';
          const data: DatabaseSchema = await res.json();
          if (hasStaffToken && isPublicFallback) {
            setStoreData((prev) =>
              prev
                ? {
                    ...data,
                    orders: prev.orders || [],
                    posShifts: prev.posShifts || [],
                    posExpenses: prev.posExpenses || [],
                    posReturns: prev.posReturns || [],
                    supplyInvoices: prev.supplyInvoices || [],
                    supplierPayments: prev.supplierPayments || [],
                    supplyReturns: prev.supplyReturns || [],
                    treasuryTransactions: prev.treasuryTransactions || [],
                    inventoryAdjustments: prev.inventoryAdjustments || [],
                    roastingBatches: prev.roastingBatches || [],
                    partnerWithdrawals: prev.partnerWithdrawals || [],
                    vipMembers: prev.vipMembers || [],
                  }
                : data
            );
            if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
              notifyAdminSessionUnauthorized();
            }
          } else {
            setStoreData(data);
          }
    // Auto-prune stale/deleted catalog items from localStorage cart so checkout never hits 400
    if (Array.isArray(data.products) && data.products.length > 0) {
      const validIds = new Set(data.products.map((p) => p.id));
      setCart((prev) => {
        if (!Array.isArray(prev) || prev.length === 0) return prev;
        const cleaned = prev.filter((item) => {
          if (
            item.isCustomMix ||
            item.isPartitionedBox ||
            item.isCoffeeBlend ||
            item.isFlashPromo ||
            String(item.productId || '').startsWith('flash-promo-') ||
            String(item.productId || '').startsWith('custom-') ||
            String(item.productId || '').startsWith('box-') ||
            String(item.productId || '').startsWith('blend-')
          ) {
            return true;
          }
          return validIds.has(item.productId);
        });
        return cleaned.length === prev.length ? prev : cleaned;
      });
    }
          setThemeOverrideState(null);
          if (typeof window !== 'undefined' && !isDesktopLocalHubRuntime()) {
            if (hasStaffToken && !isPublicFallback) {
              void writeOfflineCache(
                OFFLINE_MIRROR_KEYS.STAFF_STORE,
                sanitizeStoreSnapshotForOfflineCache(data)
              );
            } else if (!hasStaffToken) {
              try {
                const serialized = JSON.stringify(data);
                sessionStorage.setItem(PUBLIC_STORE_CACHE_KEY, serialized);
                localStorage.setItem(PUBLIC_STORE_CACHE_KEY, serialized);
              } catch {}
            }
          }
        }
      } catch (error) {
        if (isLikelyOfflineError(error)) {
          markNetworkConnectivityState(false);
          const mirrored = await readOfflineCache<DatabaseSchema>(
            OFFLINE_MIRROR_KEYS.STAFF_STORE
          );
          if (mirrored?.products?.length) {
            setStoreData((prev) => prev || mirrored);
          }
        } else {
          console.error('Error loading store data:', error);
        }
      } finally {
        setLoading(false);
        if (inFlightRefreshRef.current?.key === reqKey) {
          inFlightRefreshRef.current = null;
        }
      }
    })();

    inFlightRefreshRef.current = { key: reqKey, promise: task };
    return task;
  }, []);

  useEffect(() => {
    let hydratedStaffMirror = false;
    const isLocalDesktop = isDesktopLocalHubRuntime();
    if (!isLocalDesktop) {
      try {
        const hasStaffSession = Boolean(
          sessionStorage.getItem('admin_token') ||
            sessionStorage.getItem('hafsa_pos_token_v1') ||
            localStorage.getItem('admin_token') ||
            localStorage.getItem('nuts_admin_session')
        );
        if (hasStaffSession) {
          hydratedStaffMirror = true;
          void readOfflineCache<DatabaseSchema>(OFFLINE_MIRROR_KEYS.STAFF_STORE).then((mirrored) => {
            if (mirrored?.products?.length) {
              setStoreData((prev) => {
                if (!prev) return mirrored;
                // Prefer full staff mirror over stripped public cache if orders/shifts are missing
                if (!prev.orders?.length && mirrored.orders?.length) return mirrored;
                return prev;
              });
              setLoading(false);
            }
          });
        }
        const cachedPublic =
          sessionStorage.getItem(PUBLIC_STORE_CACHE_KEY) ||
          localStorage.getItem(PUBLIC_STORE_CACHE_KEY);
        if (cachedPublic) {
          const parsedCache = JSON.parse(cachedPublic) as DatabaseSchema;
          if (parsedCache?.products?.length) {
            setStoreData((prev) => prev || parsedCache);
            if (!hydratedStaffMirror) setLoading(false);
          }
        }
      } catch {}
    }
    refreshStore();
    try {
      sessionStorage.removeItem(THEME_OVERRIDE_KEY);
      const savedCart = localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) {
        const parsedCart = JSON.parse(savedCart);
        if (Array.isArray(parsedCart)) {
          setCart(parsedCart);
        }
      }
      setCartHydrated(true);
      const savedVipPhone = localStorage.getItem(VIP_PHONE_STORAGE_KEY);
      if (savedVipPhone) {
        setActiveVipPhoneState(savedVipPhone);
      }
      const savedPixels = localStorage.getItem(PIXEL_LOG_STORAGE_KEY);
      if (savedPixels) {
        setPixelEvents(JSON.parse(savedPixels));
      }
    } catch (e) {
      console.error('Failed to load state from storage', e);
    } finally {
      setCartHydrated(true);
    }

    const unsubscribeLiveSync = subscribeLiveSync(() => {
      if (!isAppOfflineNow()) void refreshStore({ force: true });
    });
    const handleWindowFocus = () => {
      if (isDesktopLocalHubRuntime() || isAppOfflineNow()) return;
      if (Date.now() - lastFetchTimeRef.current > FOCUS_FETCH_COOLDOWN_MS) {
        void refreshStore({ force: true });
      }
    };
    const handleVisibilityChange = () => {
      if (isDesktopLocalHubRuntime() || isAppOfflineNow()) return;
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastFetchTimeRef.current > FOCUS_FETCH_COOLDOWN_MS
      ) {
        void refreshStore({ force: true });
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      unsubscribeLiveSync();
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshStore]);

  const setActiveVipPhone = useCallback((phone: string) => {
    const validated = validateEgyptianPhone(phone);
    const clean = validated.isValid ? validated.normalized : phone.trim();
    setActiveVipPhoneState(clean);
    try {
      if (clean) {
        localStorage.setItem(VIP_PHONE_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(VIP_PHONE_STORAGE_KEY);
      }
    } catch {}
  }, []);

  const normalizedActiveVipPhone = React.useMemo(() => {
    if (!activeVipPhone) return '';
    const validated = validateEgyptianPhone(activeVipPhone);
    return validated.isValid ? validated.normalized : '';
  }, [activeVipPhone]);

  const storeHasActiveVipMember = Boolean(
    normalizedActiveVipPhone &&
      storeData?.vipMembers?.some((m) => m.phone === normalizedActiveVipPhone)
  );

  useEffect(() => {
    if (!normalizedActiveVipPhone || storeHasActiveVipMember) {
      setFetchedPublicVipMember(null);
      return;
    }

    const controller = new AbortController();
    fetch(`/api/vip?phone=${encodeURIComponent(normalizedActiveVipPhone)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data?.found && data?.member) {
          setFetchedPublicVipMember(data.member as VipMember);
        } else {
          setFetchedPublicVipMember(null);
        }
      })
      .catch(() => {
        // Ignore abort / transient offline errors
      });

    return () => controller.abort();
  }, [normalizedActiveVipPhone, storeHasActiveVipMember, storeData?.orders?.length]);

  const activeVipMember = React.useMemo(() => {
    if (!activeVipPhone) return null;
    const validated = validateEgyptianPhone(activeVipPhone);
    const target = validated.isValid ? validated.normalized : activeVipPhone.trim();
    const raw =
      storeData?.vipMembers?.find((m) => m.phone === target) ||
      (fetchedPublicVipMember && fetchedPublicVipMember.phone === target
        ? fetchedPublicVipMember
        : null);
    if (!raw) return null;
    const balance = raw.pointsBalance ?? raw.walletBalance ?? 0;
    const name = raw.customerName || raw.name || 'عميل VIP';
    return {
      ...raw,
      name,
      customerName: name,
      walletBalance: balance,
      pointsBalance: balance,
      qrCodeValue: raw.qrCodeValue || raw.membershipCode || `HAFSA-VIP-${raw.phone}`,
    };
  }, [activeVipPhone, storeData?.vipMembers, fetchedPublicVipMember]);

  const setThemeOverride = useCallback((override: Partial<StoreThemeConfig> | null) => {
    setThemeOverrideState((prev) => {
      if (override === null) {
        try {
          sessionStorage.removeItem(THEME_OVERRIDE_KEY);
        } catch {}
        return null;
      }
      let merged: Partial<StoreThemeConfig> = { ...(prev || {}), ...override };
      if (
        override.themeId &&
        !override.heroLayout &&
        !override.navbarStyle &&
        !override.cardStyle &&
        !override.borderRadius
      ) {
        const preset = STORE_THEMES.find((t) => t.id === override.themeId);
        if (preset) {
          merged = {
            ...merged,
            themeId: preset.id,
            ...preset.defaults,
          };
        }
      }
      return merged;
    });
  }, []);

  const themeConfig: StoreThemeConfig = React.useMemo(() => {
    if (previewStoreOverride?.themeConfig) {
      return previewStoreOverride.themeConfig;
    }
    const base = getResolvedThemeConfig(resolvedStoreData?.settings);
    if (!themeOverrideState) return base;
    return {
      ...base,
      ...themeOverrideState,
    };
  }, [previewStoreOverride, resolvedStoreData?.settings, themeOverrideState]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      const preset = STORE_THEMES.find((t) => t.id === themeConfig.themeId);
      root.setAttribute('data-theme', themeConfig.themeId);
      root.setAttribute('data-mode', preset?.isDark ? 'dark' : 'light');
      root.setAttribute('data-radius', themeConfig.borderRadius);
      root.setAttribute('data-card-style', themeConfig.cardStyle);
      root.setAttribute('data-navbar-style', themeConfig.navbarStyle);
      root.setAttribute('data-hero-layout', themeConfig.heroLayout);
    }
  }, [themeConfig]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      console.error('Failed to save cart', e);
    }
  }, [cart, cartHydrated]);

  const addToCart = (
    product: Product,
    weight: WeightVariant,
    roast: RoastOption | string,
    quantity = 1,
    workerNotes?: string
  ) => {
    const notesSuffix = workerNotes?.trim() ? `-${workerNotes.trim()}` : '';
    const cartItemId = `${product.id}-${weight.id}-${roast}${notesSuffix}`;
    setCart((prev) => {
      const existingIndex = prev.findIndex((item) => item.cartItemId === cartItemId);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartItemId,
          productId: product.id,
          productName: product.name,
          productImage: getSafeImageUrl(product.image),
          weightId: weight.id,
          weightLabel: weight.label,
          roastOption: roast,
          unitPrice: weight.price,
          quantity,
          workerNotes: workerNotes?.trim() || undefined,
        },
      ];
    });
    trackPixelEvent('AddToCart', {
      value: weight.price * quantity,
      currency: 'EGP',
      content_ids: [product.id],
      content_name: product.name,
      content_type: 'product',
      num_items: quantity,
    });
    showToast(`تمت إضافة "${product.name}" إلى السلة`, `${weight.label} • ${roast}`, true);
  };

  const addCustomBoxToCart = (
    boxSizeGrams: 500 | 1000 | 2000,
    breakdown: CustomMixItem[],
    totalPrice: number
  ) => {
    const sizeLabel = boxSizeGrams >= 1000 ? `${boxSizeGrams / 1000} كجم` : `${boxSizeGrams} جم`;
    const cartItemId = `custom-box-${boxSizeGrams}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newCartItem: CartItem = {
      cartItemId,
      productId: `custom-box-${boxSizeGrams}`,
      productName: `علبة مشكلة مخصصة (${sizeLabel})`,
      productImage: getSafeImageUrl(breakdown[0]?.productImage),
      weightId: `w-${boxSizeGrams}`,
      weightLabel: sizeLabel,
      roastOption: 'تشكيلة فاخرة',
      unitPrice: totalPrice,
      quantity: 1,
      isCustomMix: true,
      boxCapacityGrams: boxSizeGrams,
      customBreakdown: breakdown,
    };

    setCart((prev) => [...prev, newCartItem]);
    trackPixelEvent('AddToCart', {
      value: totalPrice,
      currency: 'EGP',
      content_ids: [newCartItem.productId],
      content_name: newCartItem.productName,
      content_type: 'product',
      num_items: 1,
    });
    showToast(
      `تمت إضافة العلبة المشكلة (${sizeLabel}) إلى السلة`,
      `${breakdown.length} أصناف • ${totalPrice} ج.م`,
      true
    );
  };

  const addPartitionedBoxToCart = (
    presetId: PartitionedBoxSize,
    slotsOrPresetName: BoxSlotSelection[] | string,
    priceOrSlotsCount?: number,
    quantityOrTotalWeightGrams = 1,
    maybeSlots?: BoxSlotSelection[],
    maybeProtectedPrice?: number
  ) => {
    const resolvedPresets = getResolvedPartitionedBoxPresets(resolvedStoreData?.settings);
    const preset =
      resolvedPresets[presetId] || PARTITIONED_BOX_PRESETS.roqan_4;

    let slots: BoxSlotSelection[] = [];
    let presetName = preset.title || preset.name;
    let slotsCount: 4 | 6 = preset.slotsCount;
    let totalWeightGrams = preset.approximateTotalGrams || preset.totalWeightGrams;
    let protectedPrice = preset.basePrice;
    let quantity = 1;

    if (Array.isArray(slotsOrPresetName)) {
      slots = slotsOrPresetName;
      protectedPrice = Number(priceOrSlotsCount) || preset.basePrice;
      quantity = Number(quantityOrTotalWeightGrams) || 1;
    } else {
      presetName = slotsOrPresetName || presetName;
      slotsCount = (priceOrSlotsCount as 4 | 6) || preset.slotsCount;
      totalWeightGrams = Number(quantityOrTotalWeightGrams) || preset.totalWeightGrams;
      slots = maybeSlots || [];
      protectedPrice = Number(maybeProtectedPrice) || preset.basePrice;
    }

    const cartItemId = `partitioned-box-${presetId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const breakdown: CustomMixItem[] = slots.map((s, idx) => ({
      productId: s.productId,
      productName: s.productName,
      productImage: s.productImage,
      roastOption: s.roastOption,
      percentage: Math.round((100 / slotsCount) * 10) / 10,
      weightGrams: s.weightGrams || s.slotGrams || preset.slotWeightGrams,
      priceContribution: s.priceContribution || Math.round(protectedPrice / slotsCount),
      slotNumber: s.slotNumber || s.slotIndex || idx + 1,
      slotTitle: s.slotTitle || `الخانة ${idx + 1}`,
    }));

    const newCartItem: CartItem = {
      cartItemId,
      productId:
        presetId === 'roqan_4'
          ? 'prod-box-roqan-125'
          : presetId === 'family_6'
            ? 'prod-box-family-250'
            : 'prod-royal-mix-1',
      productName: `${presetName} — تصميمك الخاص`,
      productImage: getSafeImageUrl(slots[0]?.productImage || '/images/products/royal-mix.jpg'),
      weightId: presetId,
      weightLabel: `${slotsCount} خانات (~${totalWeightGrams} جم)`,
      roastOption: 'تشكيلة فاخرة',
      unitPrice: protectedPrice,
      quantity,
      isPartitionedBox: true,
      partitionedBoxSize: presetId,
      partitionedSlots: slots,
      boxPresetId: presetId,
      boxSlotsCount: slotsCount,
      boxSlots: slots,
      customBreakdown: breakdown,
    };

    setCart((prev) => [...prev, newCartItem]);
    trackPixelEvent('AddToCart', {
      value: protectedPrice * quantity,
      currency: 'EGP',
      content_ids: [newCartItem.productId],
      content_name: newCartItem.productName,
      content_type: 'product',
      num_items: quantity,
    });
    showToast(
      `تمت إضافة "${presetName}" للسلة`,
      `${slotsCount} خانات مختارة على ذوقك • ${protectedPrice} ج.م`,
      true
    );
  };

  const addCoffeeBlendToCart = (
    spec: CustomCoffeeBlendSpec,
    unitPrice: number,
    quantity = 1
  ) => {
    const weightLabel = spec.weightLabel || `${spec.weightGrams} جم`;
    const cartItemId = `coffee-blend-${spec.weightGrams}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newCartItem: CartItem = {
      cartItemId,
      productId: 'prod-hafsa-turkish-coffee-1',
      productName: spec.customBlendName
        ? `توليفة "${spec.customBlendName}" الخاصة (${weightLabel})`
        : `توليفة القهوة الخاصة (${weightLabel})`,
      productImage: '/images/products/hazelnut.jpg',
      weightId: `w-${spec.weightGrams}`,
      weightLabel,
      roastOption: `${spec.roastLevel} • ${spec.spicing}`,
      unitPrice,
      quantity,
      workerNotes: spec.baristaLabel,
      isCoffeeBlend: true,
      coffeeBlendSpec: spec,
    };

    setCart((prev) => [...prev, newCartItem]);
    trackPixelEvent('AddToCart', {
      value: unitPrice * quantity,
      currency: 'EGP',
      content_ids: [newCartItem.productId],
      content_name: newCartItem.productName,
      content_type: 'product',
      num_items: quantity,
    });
    showToast(
      `تم تجهيز ملصق المطحنة وإضافة توليفتك للسلة`,
      `${spec.roastLevel} • ${spec.spicing} • ${unitPrice} ج.م`,
      true
    );
  };

  const addFlashPromoToCart = (
    promoOrId: FlashPromotion | string,
    title?: string,
    promoPrice?: number,
    image?: string
  ) => {
    let promoId = '';
    let promoTitle = '';
    let finalPrice = 0;
    let promoImg = '/images/products/royal-mix.jpg';
    let workerNotes = 'عرض باقة توفير المحمصة';

    if (typeof promoOrId === 'string') {
      promoId = promoOrId;
      promoTitle = stripUiEmojis(title || 'باقة العرض الترويجي الخاص');
      finalPrice = Number(promoPrice) || 199;
      promoImg = getSafeImageUrl(image);
    } else {
      promoId = promoOrId.id;
      promoTitle = stripUiEmojis(promoOrId.title);
      finalPrice = promoOrId.promoPrice;
      promoImg = getSafeImageUrl(promoOrId.image);
      if (promoOrId.items && promoOrId.items.length > 0) {
        workerNotes = `محتويات العرض: ${promoOrId.items
          .map((i) => `${i.productName} (${i.weightLabel}) × ${i.quantity}`)
          .join(' + ')}`;
      } else if (promoOrId.bundleItemsSummary) {
        workerNotes = `محتويات العرض: ${promoOrId.bundleItemsSummary}`;
      }
    }

    const cartItemId = `flash-promo-${promoId}`;

    setCart((prev) => {
      const existing = prev.findIndex((i) => i.cartItemId === cartItemId);
      if (existing > -1) {
        const updated = [...prev];
        updated[existing] = {
          ...updated[existing],
          quantity: updated[existing].quantity + 1,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartItemId,
          productId: promoId,
          productName: promoTitle,
          productImage: promoImg,
          weightId: promoId,
          weightLabel: 'باقة توفير',
          roastOption: 'تشكيلة فاخرة',
          unitPrice: finalPrice,
          quantity: 1,
          workerNotes,
        },
      ];
    });
    trackPixelEvent('AddToCart', {
      value: finalPrice,
      currency: 'EGP',
      content_ids: [promoId],
      content_name: promoTitle,
      content_type: 'product',
      num_items: 1,
    });
    showToast(`تمت إضافة "${promoTitle}" للسلة`, `سعر العرض: ${finalPrice} ج.م`, true);
  };

  const updateQuantity = (cartItemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(cartItemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.cartItemId === cartItemId ? { ...item, quantity } : item))
    );
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
  };

  const cartSubtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    if (appliedCoupon && cartSubtotal < appliedCoupon.minOrderAmount) {
      const code = appliedCoupon.code;
      const minAmount = appliedCoupon.minOrderAmount;
      setAppliedCoupon(null);
      showToast(
        `تم إلغاء كود الخصم (${code})`,
        `قيمة السلة (${cartSubtotal} ج.م) أقل من الحد الأدنى للكوبون (${minAmount} ج.م)`
      );
    }
  }, [cartSubtotal, appliedCoupon, showToast]);

  const applyCouponCode = (code: string): { success: boolean; message: string } => {
    if (!storeData) return { success: false, message: 'جاري تحميل البيانات...' };
    const cleanCode = code.trim().toUpperCase();
    const coupon = storeData.coupons.find(
      (c) => c.code.toUpperCase() === cleanCode && c.active
    );

    if (!coupon) {
      return { success: false, message: 'كود الخصم غير صحيح أو منتهي الصلاحية' };
    }

    if (cartSubtotal < coupon.minOrderAmount) {
      return {
        success: false,
        message: `الحد الأدنى لاستخدام هذا الكود هو ${coupon.minOrderAmount} ج.م`,
      };
    }

    setAppliedCoupon(coupon);
    showToast(`تم تفعيل كود الخصم ${coupon.code}`, stripUiEmojis(coupon.description));
    return { success: true, message: `تم تطبيق الخصم: ${stripUiEmojis(coupon.description)}` };
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
  };

  const discountAmount = React.useMemo(() => {
    if (!appliedCoupon) return 0;
    if (cartSubtotal < appliedCoupon.minOrderAmount) return 0;
    if (appliedCoupon.discountType === 'percentage') {
      return Math.round((cartSubtotal * appliedCoupon.value) / 100);
    }
    return Math.min(appliedCoupon.value, cartSubtotal);
  }, [appliedCoupon, cartSubtotal]);

  return (
    <StoreContext.Provider
      value={{
        storeData: resolvedStoreData,
        loading,
        isLoading: loading,
        refreshStore,
        applyStoreSnapshot,
        themeConfig,
        setThemeOverride,
        setPreviewStoreOverride,
        cart,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        addCustomBoxToCart,
        addPartitionedBoxToCart,
        addCoffeeBlendToCart,
        addFlashPromoToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        cartSubtotal,
        cartCount,
        appliedCoupon,
        applyCouponCode,
        removeCoupon,
        discountAmount,
        activeVipPhone,
        setActiveVipPhone,
        activeVipMember,
        useVipWalletInCheckout,
        setUseVipWalletInCheckout,
        selectedProductModal,
        setSelectedProductModal,
        toasts,
        showToast,
        trackPixelEvent,
        pixelEvents,
      }}
    >
      {children}
      {/* Sleek Floating Notification Pill (Positioned below POS/Storefront top bar so it never blocks navigation) */}
      <div
        dir="rtl"
        style={{ top: '58px' }}
        className="fixed top-[58px] left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-24px)] max-w-md flex flex-col items-center gap-2 pointer-events-none"
      >
        {toasts.map((toast) => {
          const isErrorToast =
            toast.subtitle === 'error' ||
            /خطأ|فشل|تعذر|غير مصرح|انتهت صلاحية|لا يمكن|غير صالح/.test(toast.title);
          const cleanSubtitle =
            toast.subtitle && toast.subtitle !== 'error' && toast.subtitle !== 'success'
              ? stripUiEmojis(toast.subtitle)
              : '';
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto w-full sm:w-auto sm:min-w-[280px] max-w-md px-4 py-2.5 rounded-2xl shadow-xl border flex items-center justify-between gap-3 backdrop-blur-md transition-all ${
                isErrorToast
                  ? 'bg-[#FFF5F5]/95 text-[#8A1C1C] border-rose-300'
                  : 'bg-[#231710]/95 text-[#FAF6F0] border-[#D4AF37]/45'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isErrorToast ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-cairo font-bold text-xs sm:text-[13px] leading-snug">
                    {stripUiEmojis(toast.title)}
                  </p>
                  {cleanSubtitle && (
                    <p
                      className={`text-[11px] mt-0.5 truncate ${
                        isErrorToast ? 'text-rose-700' : 'text-[#E6DDD0]/85'
                      }`}
                    >
                      {cleanSubtitle}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {toast.showCartButton && (
                  <button
                    type="button"
                    onClick={() => setIsCartOpen(true)}
                    className="min-h-[32px] text-[11px] bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black px-3 py-1 rounded-xl shrink-0 transition cursor-pointer"
                  >
                    عرض السلة
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="إغلاق التنبيه"
                  className={`p-1 rounded-lg transition cursor-pointer ${
                    isErrorToast
                      ? 'text-rose-600 hover:bg-rose-100'
                      : 'text-white/60 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
}
