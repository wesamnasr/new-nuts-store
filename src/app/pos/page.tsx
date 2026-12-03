'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Scale,
  Coffee,
  Gift,
  Receipt,
  Wallet,
  Truck,
  ArrowRight,
  ShoppingBag,
  ChevronDown,
  LogOut,
  RefreshCw,
  WifiOff,
  Volume2,
  VolumeX,
  Printer,
  Maximize2,
  Minimize2,
  GripVertical,
  Plus,
  X,
  Monitor,
  Lock,
} from 'lucide-react';
import { playOrderAlertChime, isAudioMuted, toggleAudioMuted } from '@/lib/audio-chime';
import { useStore } from '@/context/StoreContext';
import {
  AdminRole,
  CartItem,
  Category,
  Coupon,
  Order,
  OrderStatus,
  PaymentMethod,
  PosExpense,
  PosOrderType,
  PosPaymentSplit,
  PosRegisterConfig,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  VipMember,
} from '@/types/store';
import {
  calculateVipCashback,
  isUnitProduct,
  mapPhysicalScannerKeyToAscii,
  normalizeBarcodeScanInput,
  parseScaleBarcode,
} from '@/lib/pricing';
import {
  formatCategoryName,
  getCityName,
  getCurrencySymbol,
  getResolvedFeatureFlags,
  getSafeImageUrl,
} from '@/lib/defaults';
import { validateCoupon, validateEgyptianPhone } from '@/lib/validation';
import { calculateOrderTaxBreakdown } from '@/lib/tax';
import SupermarketReceiptModal, {
  StickerPreviewData,
} from '@/components/SupermarketReceiptModal';
import PosActiveInvoiceSidebar, {
  HeldPosInvoice,
  DEFAULT_POS_CART_WIDTH,
  MIN_POS_CART_WIDTH,
  MAX_POS_CART_WIDTH,
} from '@/components/pos/PosActiveInvoiceSidebar';
import PosDirectSalesPage from '@/components/pos/PosDirectSalesPage';
import PosBoxesPage from '@/components/pos/PosBoxesPage';
import PosCoffeeBlendPage from '@/components/pos/PosCoffeeBlendPage';
import PosInvoicesTablePage from '@/components/pos/PosInvoicesTablePage';
import PosShiftSummaryPage from '@/components/pos/PosShiftSummaryPage';
import PosOnlineOrdersPage from '@/components/pos/PosOnlineOrdersPage';
import ManagerPinModal from '@/components/pos/ManagerPinModal';
import { openCashDrawerDirect } from '@/lib/escpos-printer';
import {
  CUSTOMER_DISPLAY_CHANNEL,
  CUSTOMER_DISPLAY_STORAGE_KEY,
  CustomerDisplaySnapshot,
} from '@/lib/customer-display';
import {
  updateUrlQueryParams,
  useBrowserUrlSync,
} from '@/lib/url-sync';
import {
  getPosOfflineQueue,
  enqueuePosOfflineInvoice,
  syncPosOfflineQueue,
  savePosOfflineSnapshot,
  loadPosOfflineSnapshot,
  hydratePosOfflineQueueFromDesktop,
} from '@/lib/pos-offline';

const ADMIN_SESSION_STORAGE_KEY = 'nuts_admin_session';
const HELD_INVOICES_STORAGE_KEY = 'nuts_pos_held_invoices';
const POS_ACTIVE_CART_STORAGE_KEY = 'mizan_pos_active_cart_v1';
const POS_CART_WIDTH_STORAGE_KEY = 'nuts_pos_cart_width';
const POS_SPLIT_PCT_STORAGE_KEY = 'mizan_pos_catalog_split_pct';
const POS_REGISTER_STORAGE_KEY = 'mizan_pos_register_id';
const POS_AUTO_PRINT_STORAGE_KEY = 'mizan_pos_auto_print';

export type PosPageId =
  | 'direct_sales'
  | 'boxes'
  | 'coffee_blend'
  | 'invoices_table'
  | 'shift_summary'
  | 'online_orders';

export default function HafsaPosCashierPage() {
  const pathname = usePathname();
  const isEmbeddedInAdmin = pathname?.startsWith('/admin') ?? false;
  const syncPosUrl = useCallback(
    (updates: Record<string, string | null>) => {
      updateUrlQueryParams(
        isEmbeddedInAdmin ? { tab: 'cashier_portal', subtab: null, ...updates } : updates
      );
    },
    [isEmbeddedInAdmin]
  );
  const { storeData, refreshStore, showToast } = useStore();
  const [offlineCatalogProducts, setOfflineCatalogProducts] = useState<Product[]>([]);
  const [offlineCatalogCategories, setOfflineCatalogCategories] = useState<Category[]>([]);
  const rawProductsSource =
    storeData?.products && storeData.products.length > 0
      ? storeData.products
      : offlineCatalogProducts;
  const products = rawProductsSource.filter((p) => p.showInPos !== false);
  const categories =
    storeData?.categories && storeData.categories.length > 0
      ? storeData.categories
      : offlineCatalogCategories;
  const promotions = storeData?.promotions || [];
  const settings = storeData?.settings;
  const featureFlags = getResolvedFeatureFlags(settings);
  const currency = getCurrencySymbol(settings);
  const cityName = getCityName(settings);
  const storeName = settings?.storeName || 'محمصة حفصة للبن والمكسرات';

  // Cashier & Staff Role Isolation Auth State
  const [posAuthChecking, setPosAuthChecking] = useState<boolean>(true);
  const [posAuthenticated, setPosAuthenticated] = useState<boolean>(false);
  const [posRole, setPosRole] = useState<AdminRole>('cashier');
  const [posToken, setPosToken] = useState<string>('');
  const [posStaffDisplayName, setPosStaffDisplayName] = useState<string>('');
  const [posStaffUsername, setPosStaffUsername] = useState<string>('');
  const [posLoginUsername, setPosLoginUsername] = useState<string>('');
  const [posLoginPassword, setPosLoginPassword] = useState<string>('');
  const [posLoginError, setPosLoginError] = useState<string>('');

  // Quick Cashier Screen Lock (Ctrl+L) — locks terminal without losing active cart or shift
  const [posScreenLocked, setPosScreenLocked] = useState<boolean>(false);
  const [unlockUsername, setUnlockUsername] = useState<string>('');
  const [unlockPassword, setUnlockPassword] = useState<string>('');
  const [unlockError, setUnlockError] = useState<string>('');
  const [unlockLoading, setUnlockLoading] = useState<boolean>(false);

  // Cashier is strictly isolated from wholesale raw costs and net profits
  const canSeeProfits = posRole === 'super_admin' || posRole === 'accountant';

  // POS Emergency Offline Queue & Network Resilience
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState<boolean>(false);
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState<boolean>(false);

  // Task 7: Daily Work Mode vs Mandatory Shift Mode Gate State
  const [posWorkMode, setPosWorkMode] = useState<'daily' | 'shift'>('daily');
  const [allowOutOfStockSale, setAllowOutOfStockSale] = useState<boolean>(false);
  const [gateEmpName, setGateEmpName] = useState<string>('');
  const [gateEmpUsername, setGateEmpUsername] = useState<string>('');
  const [gateEmpPassword, setGateEmpPassword] = useState<string>('');
  const [gateOpeningCash, setGateOpeningCash] = useState<string>('0');
  const [gateShiftPeriod, setGateShiftPeriod] = useState<
    'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
  >('الوردية الصباحية');
  const [gateError, setGateError] = useState<string>('');

  // 6-Page POS Navigation State + Internal Sub-Sections State
  const [activePage, setActivePage] = useState<PosPageId>('direct_sales');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [boxTab, setBoxTab] = useState<'ready' | 'touch_builder'>('ready');
  const [coffeeTab, setCoffeeTab] = useState<'ready' | 'custom_bag'>('ready');
  const [invoiceSourceFilter, setInvoiceSourceFilter] = useState<
    'all_pos' | 'counter_takeaway' | 'glass_bar_dine_in' | 'phone_delivery' | 'online' | 'all'
  >('all_pos');
  const [onlineDeliveryFilter, setOnlineDeliveryFilter] = useState<
    'all' | 'bandar_fast' | 'villages_scheduled' | 'governorate_shipping' | 'store_pickup'
  >('all');

  useBrowserUrlSync((params) => {
    const pg = params.get('posPage') as PosPageId | null;
    if (
      pg &&
      [
        'direct_sales',
        'boxes',
        'coffee_blend',
        'invoices_table',
        'shift_summary',
        'online_orders',
      ].includes(pg)
    ) {
      setActivePage(pg);
    } else if (!pg) {
      setActivePage('direct_sales');
    }

    const sub = params.get('posSub');
    if (pg === 'boxes' && (sub === 'ready' || sub === 'touch_builder')) {
      setBoxTab(sub);
    } else if (pg === 'coffee_blend' && (sub === 'ready' || sub === 'custom_bag')) {
      setCoffeeTab(sub);
    } else if (
      pg === 'invoices_table' &&
      sub &&
      ['all_pos', 'counter_takeaway', 'glass_bar_dine_in', 'phone_delivery', 'online', 'all'].includes(
        sub
      )
    ) {
      setInvoiceSourceFilter(sub as any);
    } else if (
      pg === 'online_orders' &&
      sub &&
      ['all', 'bandar_fast', 'villages_scheduled', 'governorate_shipping', 'store_pickup'].includes(sub)
    ) {
      setOnlineDeliveryFilter(sub as any);
    } else if (!pg || pg === 'direct_sales') {
      setSelectedCategoryId(sub || 'all');
    }
  });

  // POS Server State & Multi-Register Support
  const [selectedRegisterId, setSelectedRegisterId] = useState<string>('reg-1');
  const [posRegisters, setPosRegisters] = useState<PosRegisterConfig[]>([
    { id: 'reg-1', name: 'ماكينة كاشير 1 (الرئيسية)', active: true },
    { id: 'reg-2', name: 'ماكينة كاشير 2 (الفرعية)', active: true },
  ]);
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
  const [lookedUpVipMember, setLookedUpVipMember] = useState<VipMember | null>(null);
  const [blindCloseActive, setBlindCloseActive] = useState<boolean>(true);
  const [suggestedOpeningFloat, setSuggestedOpeningFloat] = useState<number>(0);
  const [maxCashierExpenseWithoutPin, setMaxCashierExpenseWithoutPin] = useState<number>(100);
  const [requireElectronicPaymentRef, setRequireElectronicPaymentRef] = useState<boolean>(true);
  const [creditConfig, setCreditConfig] = useState<{
    enableCreditSales: boolean;
    creditSalesRequireApproval: boolean;
  }>({ enableCreditSales: false, creditSalesRequireApproval: true });
  const [taxConfig, setTaxConfig] = useState<{
    enableTax: boolean;
    taxRatePercent: number;
    taxPricingMode: 'inclusive' | 'exclusive';
    taxRegistrationNumber?: string;
  }>({ enableTax: false, taxRatePercent: 14, taxPricingMode: 'inclusive' });
  const [recentPosOrders, setRecentPosOrders] = useState<Order[]>([]);
  const [onlineQueueOrders, setOnlineQueueOrders] = useState<Order[]>([]);
  const [isPosAudioMuted, setIsPosAudioMuted] = useState(false);
  const [isPosAutoPrint, setIsPosAutoPrint] = useState(false);
  const [isAdminFocusMode, setIsAdminFocusMode] = useState(false);
  const [catalogWidthPct, setCatalogWidthPct] = useState<number>(58);
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [showQuickAddProduct, setShowQuickAddProduct] = useState<boolean>(false);
  const [quickProdName, setQuickProdName] = useState<string>('');
  const [quickProdCategoryId, setQuickProdCategoryId] = useState<string>('');
  const [quickProdSellingMode, setQuickProdSellingMode] = useState<'weight' | 'unit'>('weight');
  const [quickProdUnitLabel, setQuickProdUnitLabel] = useState<string>('قطعة');
  const [quickProdPrice, setQuickProdPrice] = useState<string>('');
  const [quickProdCost, setQuickProdCost] = useState<string>('');
  const [quickProdStock, setQuickProdStock] = useState<string>('50');
  const [quickProdBarcode, setQuickProdBarcode] = useState<string>('');
  const [quickProdSaving, setQuickProdSaving] = useState<boolean>(false);
  const [lastScanNotice, setLastScanNotice] = useState<{
    ok: boolean;
    title: string;
    subtitle: string;
  } | null>(null);
  const lastScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOnlineOrderIdsRef = useRef<Set<string>>(new Set());
  const isInitialPosFetchRef = useRef<boolean>(true);

  useEffect(() => {
    try {
      const savedPct = Number(localStorage.getItem(POS_SPLIT_PCT_STORAGE_KEY));
      if (Number.isFinite(savedPct) && savedPct >= 28 && savedPct <= 72) {
        setCatalogWidthPct(Math.round(savedPct));
      }
    } catch {}
  }, []);

  const updateCatalogSplitPct = useCallback((nextPct: number) => {
    const clamped = Math.min(72, Math.max(28, Math.round(nextPct)));
    setCatalogWidthPct(clamped);
    try {
      localStorage.setItem(POS_SPLIT_PCT_STORAGE_KEY, String(clamped));
    } catch {}
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMouseMove = (e: MouseEvent) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      // RTL: Catalog is on the RIGHT, Invoice is on the LEFT
      const pctFromRight = ((rect.right - e.clientX) / rect.width) * 100;
      updateCatalogSplitPct(pctFromRight);
    };
    const handleMouseUp = () => {
      setIsDraggingSplit(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplit, updateCatalogSplitPct]);

  const handleOpenQuickAddProductModal = useCallback(() => {
    setQuickProdName('');
    setQuickProdCategoryId(categories[0]?.id || '');
    setQuickProdSellingMode('weight');
    setQuickProdUnitLabel('قطعة');
    setQuickProdPrice('');
    setQuickProdCost('');
    setQuickProdStock('50');
    setQuickProdBarcode('');
    setShowQuickAddProduct(true);
  }, [categories]);

  const handleSaveQuickProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickProdName.trim();
    const numericPrice = Number(quickProdPrice);
    if (!cleanName || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      showToast('بيانات غير مكتملة', 'يرجى إدخال اسم المنتج وسعر بيع صحيح أكبر من صفر');
      return;
    }
    setQuickProdSaving(true);
    try {
      const stockNum = Math.max(0, Number(quickProdStock) || 0);
      const costNum =
        quickProdCost.trim() !== '' && Number.isFinite(Number(quickProdCost))
          ? Math.max(0, Number(quickProdCost))
          : Math.round(numericPrice * 0.72);
      const newId = `prod-pos-${Date.now()}`;
      const catId = quickProdCategoryId || categories[0]?.id || 'cat-general';
      const newProduct: Product =
        quickProdSellingMode === 'unit'
          ? {
              id: newId,
              slug: newId,
              name: cleanName,
              subtitle: quickProdUnitLabel.trim() || 'قطعة',
              categoryId: catId,
              description: '',
              image: '/images/products/royal-mix.jpg',
              origin: 'مختار بعناية',
              nutritionalHighlight: '',
              caloriesPer100g: 0,
              proteinPer100g: '0g',
              sellingMode: 'unit',
              unitLabel: quickProdUnitLabel.trim() || 'قطعة',
              unitPrice: numericPrice,
              unitCost: costNum,
              pricePerKg: numericPrice,
              costPerKg: costNum,
              weights: [
                {
                  id: 'u-1',
                  label: quickProdUnitLabel.trim() || 'قطعة',
                  weightGrams: 1000,
                  grams: 1000,
                  unitsCount: 1,
                  price: numericPrice,
                },
              ],
              roastOptions: [],
              inStock: stockNum > 0,
              featured: false,
              stockKg: stockNum,
              showInPos: true,
              showOnline: true,
              rating: 5,
              reviewsCount: 0,
              barcode: normalizeBarcodeScanInput(quickProdBarcode).trim() || undefined,
            }
          : {
              id: newId,
              slug: newId,
              name: cleanName,
              subtitle: 'تحميص يومي طازج',
              categoryId: catId,
              description: '',
              image: '/images/products/royal-mix.jpg',
              origin: 'نخب أول',
              nutritionalHighlight: '',
              caloriesPer100g: 0,
              proteinPer100g: '0g',
              sellingMode: 'weight',
              pricePerKg: numericPrice,
              costPerKg: costNum,
              weights: [
                { id: 'w-125', label: 'ثمن 125 جم', weightGrams: 125, grams: 125, price: Math.round(numericPrice * 0.125) },
                { id: 'w-250', label: 'ربع 250 جم', weightGrams: 250, grams: 250, price: Math.round(numericPrice * 0.25) },
                { id: 'w-500', label: 'نصف 500 جم', weightGrams: 500, grams: 500, price: Math.round(numericPrice * 0.5) },
                { id: 'w-1000', label: 'كيلو 1000 جم', weightGrams: 1000, grams: 1000, price: Math.round(numericPrice) },
              ],
              roastOptions: ['محمص مملح', 'محمص بدون ملح', 'نيء طبيعي'],
              inStock: stockNum > 0,
              featured: false,
              stockKg: stockNum,
              showInPos: true,
              showOnline: true,
              rating: 5,
              reviewsCount: 0,
              barcode: normalizeBarcodeScanInput(quickProdBarcode).trim() || undefined,
            };

      const res = await fetch('/api/store', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(posToken ? { Authorization: `Bearer ${posToken}` } : {}),
        },
        body: JSON.stringify({
          products: [newProduct, ...rawProductsSource],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر إضافة المنتج', data?.error || 'تأكد من صلاحيات تعديل المنتجات');
        return;
      }
      await refreshStore({ force: true });
      setShowQuickAddProduct(false);
      showToast('تمت إضافة المنتج بنجاح', `أصبح "${cleanName}" جاهزاً للبيع فوراً في الكاشير`);
    } catch {
      showToast('خطأ في الاتصال أثناء حفظ المنتج');
    } finally {
      setQuickProdSaving(false);
    }
  };

  const toggleAdminFocusMode = useCallback(() => {
    setIsAdminFocusMode((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!showQuickAddProduct) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowQuickAddProduct(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showQuickAddProduct]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isEmbeddedInAdmin) return;
    window.dispatchEvent(
      new CustomEvent('hafsa:admin-pos-focus', { detail: { focus: isAdminFocusMode } })
    );
  }, [isAdminFocusMode, isEmbeddedInAdmin]);

  const flashScanNotice = useCallback(
    (notice: { ok: boolean; title: string; subtitle: string }) => {
      setLastScanNotice(notice);
      if (lastScanTimerRef.current) clearTimeout(lastScanTimerRef.current);
      lastScanTimerRef.current = setTimeout(() => {
        setLastScanNotice(null);
      }, 4500);
    },
    []
  );

  useEffect(() => {
    setIsPosAudioMuted(isAudioMuted());
    try {
      setIsPosAutoPrint(localStorage.getItem(POS_AUTO_PRINT_STORAGE_KEY) === '1');
    } catch {}
  }, []);
  const [availableRiders, setAvailableRiders] = useState<Array<{ id: string; displayName?: string; username?: string }>>([]);
  const [posLoading, setPosLoading] = useState<boolean>(false);

  // Current Active POS Invoice Cart State (shared across Direct Sales, Boxes, Coffee Blend)
  const [posItems, setPosItems] = useState<CartItem[]>([]);
  const [posOrderType, setPosOrderType] = useState<PosOrderType>('counter_takeaway');
  const [chairNumber, setChairNumber] = useState<1 | 2 | 3 | 4>(1);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [invoiceNotes, setInvoiceNotes] = useState<string>('');
  const [cashierDiscount, setCashierDiscount] = useState<number>(0);
  const [couponCode, setCouponCode] = useState<string>('');
  const [useVipWallet, setUseVipWallet] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [paymentSplits, setPaymentSplits] = useState<PosPaymentSplit[]>([]);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [cashTenderedInput, setCashTenderedInput] = useState<number | ''>('');

  // Held / Parked Invoices State
  const [heldInvoices, setHeldInvoices] = useState<HeldPosInvoice[]>([]);

  // Resizable Cart Sidebar Width State (Default 290px, user-adjustable)
  const [cartWidth, setCartWidth] = useState<number>(DEFAULT_POS_CART_WIDTH);

  // Slim POS Top Bar Dropdown State ("Hick's Law" 4-Choice Navigation)
  const [openNavMenu, setOpenNavMenu] = useState<null | 'boxes_coffee' | 'invoices_online'>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openNavMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (topBarRef.current && !topBarRef.current.contains(e.target as Node)) {
        setOpenNavMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenNavMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openNavMenu]);

  // Printable Receipt / Sticker / Z-Report / Return Modal State
  const [printedOrder, setPrintedOrder] = useState<Order | null>(null);
  const [printedOrderIsReprint, setPrintedOrderIsReprint] = useState<boolean>(false);
  const [printedShift, setPrintedShift] = useState<PosShift | null>(null);
  const [printedReturn, setPrintedReturn] = useState<PosReturnRecord | null>(null);
  const [initialReturnOrder, setInitialReturnOrder] = useState<Order | null>(null);
  const [stickerPreviewItem, setStickerPreviewItem] =
    useState<StickerPreviewData | null>(null);
  const [printMode, setPrintMode] = useState<'receipt' | 'sticker' | 'zreport' | 'return' | 'prep_ticket'>('receipt');

  // Manager PIN Orchestration, Manual Discount Approval & Manual Drawer Audit State
  const [approvedDiscountPin, setApprovedDiscountPin] = useState<string>('');
  const [manualDiscountReason, setManualDiscountReason] = useState<string>('');
  const [showManualDiscountModal, setShowManualDiscountModal] = useState<boolean>(false);
  const [draftManualDiscount, setDraftManualDiscount] = useState<string>('');
  const [draftManualDiscountReason, setDraftManualDiscountReason] = useState<string>('');
  const [showManualDrawerReasonModal, setShowManualDrawerReasonModal] = useState<boolean>(false);
  const [manualDrawerReason, setManualDrawerReason] = useState<string>('');
  const [posPinChallenge, setPosPinChallenge] = useState<{
    title: string;
    subtitle: string;
    actionLabel: string;
    onVerify: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  } | null>(null);
  const [posPinError, setPosPinError] = useState<string | null>(null);
  const [posPinLoading, setPosPinLoading] = useState<boolean>(false);
  const cartHydratedRef = useRef<boolean>(false);

  // Load Held Invoices, Active Cart Recovery, Preferred Register & Cart Width from localStorage
  useEffect(() => {
    try {
      const savedReg = localStorage.getItem(POS_REGISTER_STORAGE_KEY);
      if (savedReg && savedReg.trim()) {
        setSelectedRegisterId(savedReg.trim());
      }
      const raw = localStorage.getItem(HELD_INVOICES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHeldInvoices(parsed);
      }
      const rawCart = localStorage.getItem(POS_ACTIVE_CART_STORAGE_KEY);
      if (rawCart) {
        const parsedCart = JSON.parse(rawCart);
        if (Array.isArray(parsedCart) && parsedCart.length > 0) {
          setPosItems(parsedCart);
        }
      }
      const savedWidth = Number(localStorage.getItem(POS_CART_WIDTH_STORAGE_KEY));
      if (
        !Number.isNaN(savedWidth) &&
        savedWidth >= MIN_POS_CART_WIDTH &&
        savedWidth <= MAX_POS_CART_WIDTH
      ) {
        setCartWidth(savedWidth);
      }
    } catch {}
    cartHydratedRef.current = true;
  }, []);

  // Auto-persist active cart items to localStorage (survives accidental reload / power blip)
  useEffect(() => {
    if (!cartHydratedRef.current) return;
    try {
      if (posItems.length > 0) {
        localStorage.setItem(POS_ACTIVE_CART_STORAGE_KEY, JSON.stringify(posItems));
      } else {
        localStorage.removeItem(POS_ACTIVE_CART_STORAGE_KEY);
      }
    } catch {}
  }, [posItems]);

  const handleChangeCartWidth = useCallback((nextWidth: number) => {
    const clamped = Math.min(
      MAX_POS_CART_WIDTH,
      Math.max(MIN_POS_CART_WIDTH, Math.round(nextWidth))
    );
    setCartWidth(clamped);
    try {
      localStorage.setItem(POS_CART_WIDTH_STORAGE_KEY, String(clamped));
    } catch {}
  }, []);

  const saveHeldInvoices = (next: HeldPosInvoice[]) => {
    setHeldInvoices(next);
    try {
      localStorage.setItem(HELD_INVOICES_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  // Web Audio Chime for Cashier Actions & Alerts (Single shared AudioContext prevents memory leak)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playCashierBeep = useCallback((freq = 880, duration = 0.15) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {}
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
        if (tokenToUse) {
          headers['Authorization'] = `Bearer ${tokenToUse}`;
        }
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
          if (typeof data.blindCloseActive === 'boolean') {
            setBlindCloseActive(data.blindCloseActive);
          }
          if (data.posWorkMode === 'shift' || data.posWorkMode === 'daily') {
            setPosWorkMode(data.posWorkMode);
          }
          if (typeof data.allowOutOfStockSale === 'boolean') {
            setAllowOutOfStockSale(data.allowOutOfStockSale);
          }
          if (typeof data.suggestedOpeningFloat === 'number') {
            setSuggestedOpeningFloat(data.suggestedOpeningFloat);
            setGateOpeningCash((prev) => (prev === '0' ? String(data.suggestedOpeningFloat) : prev));
          }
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
          const incoming = data.onlineQueueOrders || [];
          if (!isInitialPosFetchRef.current) {
            const newlyArrived = incoming.filter(
              (o: Order) =>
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
          prevOnlineOrderIdsRef.current = new Set(incoming.map((o: Order) => o.id));
          setOnlineQueueOrders(incoming);
          if (data.availableRiders) setAvailableRiders(data.availableRiders);
        }
      } catch (e) {
        console.error('Failed to load POS data — hydrating from IndexedDB snapshot', e);
        const snap = await loadPosOfflineSnapshot();
        if (snap) {
          if (snap.products?.length) setOfflineCatalogProducts(snap.products);
          if (snap.categories?.length) setOfflineCatalogCategories(snap.categories);
          if (snap.coupons?.length) setPosCoupons(snap.coupons);
          if (snap.vipMembers?.length) setPosVipMembers(snap.vipMembers);
          if (snap.activeShift) setActiveShift(snap.activeShift);
          if (snap.posRegisters?.length) setPosRegisters(snap.posRegisters);
        }
      }
    },
    [posToken, selectedRegisterId, showToast]
  );

  // Persist live catalog + POS state into IndexedDB whenever online data updates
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

  const handleSyncOfflineQueue = useCallback(async () => {
    if (isSyncingOffline) return;
    const currentQueue = getPosOfflineQueue();
    if (currentQueue.length === 0) {
      setOfflineQueueCount(0);
      return;
    }
    setIsSyncingOffline(true);
    try {
      const res = await syncPosOfflineQueue(posToken);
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
    } catch (e: any) {
      showToast('خطأ في الاتصال أثناء المزامنة', e?.message);
    } finally {
      setIsSyncingOffline(false);
    }
  }, [isSyncingOffline, posToken, fetchPosData, refreshStore, showToast]);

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
      if (queueLen > 0) {
        handleSyncOfflineQueue();
      }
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

  // 20-second background polling for incoming online orders & live shift/register updates
  useEffect(() => {
    if (!posAuthenticated || !isOnline) return;
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchPosData();
    }, 20000);
    return () => clearInterval(pollInterval);
  }, [posAuthenticated, isOnline, fetchPosData]);

  // Listen for desktop shortcut manual drawer requests so they always go through Manager PIN + audit
  useEffect(() => {
    if (!posAuthenticated || typeof window === 'undefined') return;
    const onDesktopDrawerReq = (ev: Event) => {
      ev.preventDefault();
      setManualDrawerReason('');
      setShowManualDrawerReasonModal(true);
    };
    window.addEventListener('mizan:request-manual-drawer-open', onDesktopDrawerReq);
    return () => window.removeEventListener('mizan:request-manual-drawer-open', onDesktopDrawerReq);
  }, [posAuthenticated]);

  // Verify Cashier Session on Mount (with Offline Reload Resilience via IndexedDB)
  useEffect(() => {
    const verifyPosSession = async () => {
      let savedToken = '';
      let savedRole: AdminRole | undefined;
      let savedUsername = '';
      try {
        const raw = localStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed?.token && (parsed?.expiresAt ? parsed.expiresAt > Date.now() : true)) {
              savedToken = parsed.token;
              savedRole = parsed.role;
              savedUsername = parsed.username || '';
            }
          } catch {}
        }
        if (!savedToken) {
          savedToken =
            sessionStorage.getItem('admin_token') ||
            localStorage.getItem('admin_token') ||
            '';
        }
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
            sessionStorage.setItem('admin_token', activeToken);
            localStorage.setItem('admin_token', activeToken);
            localStorage.setItem(
              ADMIN_SESSION_STORAGE_KEY,
              JSON.stringify({
                token: activeToken,
                expiresAt: Date.now() + 24 * 60 * 60 * 1000,
                role: verifiedRole,
                username: data.username,
              })
            );
          }
          if (verifiedRole === 'supplier' && !data.permissions?.includes('cashier_portal') && !window.location.pathname.startsWith('/admin')) {
            window.location.replace('/supplier');
            return;
          }
          if (verifiedRole === 'accountant' && !data.permissions?.includes('cashier_portal') && !window.location.pathname.startsWith('/admin')) {
            window.location.replace('/admin');
            return;
          }
          if (verifiedRole === 'delivery_rider') {
            setPosAuthenticated(false);
            setPosRole(verifiedRole);
            setPosLoginError(
              'عزل الأدوار: هذا الحساب غير مصرح له بالدخول إلى شاشة الكاشير ونقطة البيع.'
            );
          } else {
            setPosToken(activeToken);
            setPosRole(verifiedRole);
            if (data.displayName || data.username) {
              setPosStaffDisplayName(data.displayName || data.username);
            }
            if (data.username) {
              setPosStaffUsername(String(data.username).trim());
            }
            setPosAuthenticated(true);
            setPosAuthChecking(false);
            void refreshStore({ force: true });
            void fetchPosData(activeToken);
          }
        } else {
          sessionStorage.removeItem('admin_token');
          localStorage.removeItem('admin_token');
          localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
          setPosAuthenticated(false);
        }
      } catch {
        // Offline reload resilience: keep valid non-expired cashier/admin session active & load IndexedDB snapshot
        if (
          savedToken &&
          (!savedRole || savedRole === 'cashier' || savedRole === 'super_admin')
        ) {
          setPosToken(savedToken);
          setPosRole(savedRole || 'cashier');
          if (savedUsername) {
            setPosStaffDisplayName(savedUsername);
            setPosStaffUsername(savedUsername);
          }
          setPosAuthenticated(true);
          const snap = await loadPosOfflineSnapshot();
          if (snap) {
            if (snap.products?.length) setOfflineCatalogProducts(snap.products);
            if (snap.categories?.length) setOfflineCatalogCategories(snap.categories);
            if (snap.coupons?.length) setPosCoupons(snap.coupons);
            if (snap.vipMembers?.length) setPosVipMembers(snap.vipMembers);
            if (snap.activeShift) setActiveShift(snap.activeShift);
            if (snap.posRegisters?.length) setPosRegisters(snap.posRegisters);
          }
        } else {
          setPosAuthenticated(false);
        }
      } finally {
        setPosAuthChecking(false);
      }
    };
    verifyPosSession();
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
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          username: posLoginUsername.trim(),
          password: posLoginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setPosLoginError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
        return;
      }
      const role: AdminRole = data.role || 'cashier';
      localStorage.setItem(
        ADMIN_SESSION_STORAGE_KEY,
        JSON.stringify({
          token: data.token,
          expiresAt: data.expiresAt || Date.now() + 24 * 60 * 60 * 1000,
          role,
          username: data.username,
        })
      );
      sessionStorage.setItem('admin_token', data.token);
      localStorage.setItem('admin_token', data.token);
      sessionStorage.setItem('hafsa_pos_token_v1', data.token);
      sessionStorage.setItem('hafsa_pos_role_v1', role);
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
      if (data.displayName || data.username) {
        setPosStaffDisplayName(data.displayName || data.username);
      }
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
    localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    localStorage.removeItem('admin_token');
    sessionStorage.removeItem('admin_token');
    sessionStorage.removeItem('hafsa_pos_token_v1');
    sessionStorage.removeItem('hafsa_pos_role_v1');
    setPosToken('');
    setPosAuthenticated(false);
    setPosLoginPassword('');
    showToast('تم تسجيل الخروج بنجاح');
  };

  // Single-phone VIP lookup when cashier session does not receive bulk vipMembers
  useEffect(() => {
    if (!posAuthenticated) return;
    const trimmed = customerPhone.trim();
    if (!trimmed) {
      setLookedUpVipMember(null);
      return;
    }
    const check = validateEgyptianPhone(trimmed);
    if (!check.isValid) {
      setLookedUpVipMember(null);
      return;
    }
    const pool = posVipMembers.length > 0 ? posVipMembers : storeData?.vipMembers || [];
    if (pool.some((m) => m.phone === check.normalized)) {
      setLookedUpVipMember(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/vip?phone=${encodeURIComponent(check.normalized)}`, {
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setLookedUpVipMember(data?.member || null);
        }
      } catch {}
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerPhone, posAuthenticated, posVipMembers, storeData?.vipMembers]);

  // Lookup VIP Member by phone (prefers live POS endpoint vipMembers, falls back to single-phone lookup)
  const matchedVipMember: VipMember | null = useMemo(() => {
    const pool = posVipMembers.length > 0 ? posVipMembers : storeData?.vipMembers || [];
    if (!customerPhone.trim()) return null;
    const check = validateEgyptianPhone(customerPhone);
    const target = check.isValid ? check.normalized : customerPhone.trim();
    const found =
      pool.find((m) => m.phone === target || m.membershipCode === customerPhone.trim()) ||
      (lookedUpVipMember &&
      (lookedUpVipMember.phone === target || lookedUpVipMember.membershipCode === customerPhone.trim())
        ? lookedUpVipMember
        : null);
    if (!found) return null;
    const bal = found.pointsBalance ?? found.walletBalance ?? 0;
    return {
      ...found,
      pointsBalance: bal,
      walletBalance: bal,
      customerName: found.customerName || found.name || 'عميل VIP',
    };
  }, [customerPhone, posVipMembers, storeData?.vipMembers, lookedUpVipMember]);

  // Auto-fill customer name when VIP member is matched
  useEffect(() => {
    if (matchedVipMember && !customerName) {
      setCustomerName(matchedVipMember.customerName || matchedVipMember.name || '');
    }
  }, [matchedVipMember, customerName]);

  // Add Item to POS Invoice
  const addPosItem = useCallback(
    (item: CartItem) => {
      playCashierBeep(960, 0.1);
      setPosItems((prev) => {
        const idx = prev.findIndex((i) => i.cartItemId === item.cartItemId);
        if (idx > -1) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            quantity: updated[idx].quantity + item.quantity,
          };
          return updated;
        }
        return [...prev, item];
      });
    },
    [playCashierBeep]
  );

  // Hold / Park Current Invoice
  const handleHoldCurrentInvoice = () => {
    if (posItems.length === 0) return;
    const label =
      customerName.trim() ||
      customerPhone.trim() ||
      (posOrderType === 'glass_bar_dine_in'
        ? `البار كرسي ${chairNumber}`
        : `فاتورة معلقة #${heldInvoices.length + 1}`);

    const newHeld: HeldPosInvoice = {
      id: `held-${Date.now()}`,
      label,
      createdAt: new Date().toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      items: posItems,
      posOrderType,
      chairNumber,
      customerPhone,
      customerName,
      deliveryAddress,
      invoiceNotes,
      cashierDiscount,
      couponCode: couponCode || undefined,
    };

    saveHeldInvoices([newHeld, ...heldInvoices]);
    setPosItems([]);
    setCustomerPhone('');
    setCustomerName('');
    setDeliveryAddress('');
    setInvoiceNotes('');
    setCashierDiscount(0);
    setCouponCode('');
    setUseVipWallet(false);
    setPaymentSplits([]);
    setCashTenderedInput('');
    showToast(`تم تعليق "${label}" مؤقتاً`, 'يمكنك استرجاعها في أي وقت بضغطة واحدة');
  };

  const handleRestoreHeldInvoice = (id: string) => {
    const target = heldInvoices.find((h) => h.id === id);
    if (!target) return;
    setPosItems(target.items);
    setPosOrderType(target.posOrderType);
    setChairNumber(target.chairNumber);
    setCustomerPhone(target.customerPhone);
    setCustomerName(target.customerName);
    setDeliveryAddress(target.deliveryAddress);
    setInvoiceNotes(target.invoiceNotes);
    setCashierDiscount(target.cashierDiscount);
    setCouponCode(target.couponCode || '');
    saveHeldInvoices(heldInvoices.filter((h) => h.id !== id));
    showToast(`تم استرجاع "${target.label}" إلى الفاتورة النشطة`);
  };

  const logPosException = useCallback(
    (exceptionType: 'cart_item_removed' | 'held_invoice_deleted', details: string, amount?: number) => {
      if (!posAuthenticated || !isOnline) return;
      void fetch('/api/pos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(posToken ? { Authorization: `Bearer ${posToken}` } : {}),
        },
        body: JSON.stringify({
          action: 'log_pos_exception',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          exceptionType,
          details,
          amount,
        }),
      }).catch(() => {});
    },
    [posAuthenticated, isOnline, posToken, selectedRegisterId, activeShift?.id]
  );

  const handleDeleteHeldInvoice = (id: string) => {
    const target = heldInvoices.find((h) => h.id === id);
    if (target) {
      const estTotal = (target.items || []).reduce((s, it) => s + it.unitPrice * it.quantity, 0);
      logPosException(
        'held_invoice_deleted',
        `حذف فاتورة معلقة «${target.label}» (${target.items.length} أصناف)`,
        estTotal
      );
    }
    saveHeldInvoices(heldInvoices.filter((h) => h.id !== id));
  };

  // Invoice Totals, Coupon, Optional VAT & Profit Margin Calculation
  const posSubtotal = useMemo(
    () => posItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
    [posItems]
  );

  const posRawCostTotal = useMemo(
    () =>
      posItems.reduce((sum, i) => {
        const unitCost = i.rawCostEgp || Math.round(i.unitPrice * 0.7);
        return sum + unitCost * i.quantity;
      }, 0),
    [posItems]
  );

  const activeCouponsList = useMemo(
    () =>
      posCoupons.length > 0
        ? posCoupons
        : (storeData?.coupons || []).filter((c) => c.active),
    [posCoupons, storeData?.coupons]
  );

  const couponValidation = useMemo(() => {
    if (!couponCode.trim()) {
      return { isValid: false, discountAmount: 0, error: '' };
    }
    const clean = couponCode.trim().toUpperCase();
    const matched = activeCouponsList.find((c) => c.code.toUpperCase() === clean);
    const res = validateCoupon(matched, posSubtotal);
    return {
      isValid: res.isValid,
      discountAmount: res.isValid ? res.discountAmount : 0,
      error: res.isValid ? '' : res.error || 'كود الكوبون غير صالح',
    };
  }, [couponCode, activeCouponsList, posSubtotal]);

  const baseBandarShipping = settings?.bandarShippingCost ?? 20;
  const freeShipThreshold = settings?.freeShippingThreshold ?? 500;
  const posShipping =
    posOrderType === 'phone_delivery'
      ? posSubtotal >= freeShipThreshold
        ? 0
        : baseBandarShipping
      : 0;
  const manualSafeDiscount = Math.max(0, Math.min(posSubtotal, Number(cashierDiscount) || 0));
  const safeDiscount = Math.max(
    0,
    Math.min(posSubtotal, manualSafeDiscount + couponValidation.discountAmount)
  );

  const posTaxBreakdown = useMemo(
    () =>
      calculateOrderTaxBreakdown(
        posItems,
        storeData?.products || [],
        safeDiscount,
        settings
      ),
    [posItems, storeData?.products, safeDiscount, settings]
  );

  const totalBeforeVipWallet = Math.max(
    0,
    Math.round((posSubtotal - safeDiscount + posShipping + posTaxBreakdown.totalAddition) * 100) /
      100
  );

  const vipWalletRedeemable = useMemo(() => {
    if (paymentMethod === 'split') return 0;
    if (!useVipWallet || !matchedVipMember) return 0;
    return Math.min(matchedVipMember.pointsBalance || 0, totalBeforeVipWallet);
  }, [paymentMethod, useVipWallet, matchedVipMember, totalBeforeVipWallet]);

  const posNetTotal = Math.max(
    0,
    Math.round((totalBeforeVipWallet - vipWalletRedeemable) * 100) / 100
  );
  const posNetProfit = Math.round(
    posNetTotal - (posTaxBreakdown.taxEnabled ? posTaxBreakdown.taxAmount : 0) - posShipping - posRawCostTotal
  );
  const posProfitMargin =
    posNetTotal > 0 ? Math.round((posNetProfit / posNetTotal) * 1000) / 10 : 0;

  const posVipCashbackEarned = useMemo(() => {
    if (paymentMethod === 'credit') return 0;
    const eligible = Math.max(0, posSubtotal - safeDiscount - vipWalletRedeemable);
    return calculateVipCashback(
      eligible,
      settings?.vipMinOrderForCashback || 150,
      settings?.vipCashbackPercent || 5
    );
  }, [paymentMethod, posSubtotal, safeDiscount, vipWalletRedeemable, settings]);

  const effectiveCashTendered =
    cashTenderedInput === ''
      ? posNetTotal
      : Math.max(0, Number(cashTenderedInput) || 0);
  const changeDue = Math.max(0, effectiveCashTendered - posNetTotal);

  // Live Customer Facing Display (/pos/customer-display) Broadcaster
  const customerDisplayChannelRef = useRef<BroadcastChannel | null>(null);
  const broadcastCustomerDisplay = useCallback((payload: CustomerDisplaySnapshot) => {
    try {
      if (typeof window === 'undefined') return;
      if (!customerDisplayChannelRef.current && typeof BroadcastChannel !== 'undefined') {
        customerDisplayChannelRef.current = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      }
      customerDisplayChannelRef.current?.postMessage(payload);
      localStorage.setItem(CUSTOMER_DISPLAY_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      try {
        customerDisplayChannelRef.current?.close();
      } catch {}
      customerDisplayChannelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!posAuthenticated) return;
    const snap: CustomerDisplaySnapshot = {
      status: posItems.length > 0 ? 'active' : 'idle',
      storeName,
      currency,
      items: posItems.map((it) => ({
        name: it.productName,
        weightLabel: it.weightLabel,
        roastOption: it.roastOption,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        lineTotal: Math.round(it.unitPrice * it.quantity * 100) / 100,
      })),
      subtotal: posSubtotal,
      discount: safeDiscount,
      vipRedeemed: vipWalletRedeemable,
      shipping: posShipping,
      taxAmount: posTaxBreakdown.taxEnabled ? posTaxBreakdown.taxAmount : 0,
      netTotal: posNetTotal,
      vipCashbackEarned: posVipCashbackEarned,
      customerName: customerName.trim() || undefined,
      updatedAt: Date.now(),
    };
    broadcastCustomerDisplay(snap);
  }, [
    posAuthenticated,
    storeName,
    currency,
    posItems,
    posSubtotal,
    safeDiscount,
    vipWalletRedeemable,
    posShipping,
    posTaxBreakdown.taxEnabled,
    posTaxBreakdown.taxAmount,
    posNetTotal,
    posVipCashbackEarned,
    customerName,
    broadcastCustomerDisplay,
  ]);

  const getPosAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (posToken) {
      headers['Authorization'] = `Bearer ${posToken}`;
    }
    return headers;
  };

  // Issue & Print POS Invoice (with synchronous ref lock to prevent double-click / double-F12)
  const completingInvoiceRef = useRef<boolean>(false);
  const handleCompletePosInvoice = async (
    overridePaymentMethod?: PaymentMethod,
    extraAuth?: {
      managerPin?: string;
      allowOutOfStockOverride?: boolean;
      clientOrderId?: string;
      clientOrderNumber?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (completingInvoiceRef.current) return { ok: false, error: 'جارٍ إصدار الفاتورة بالفعل' };
    if (posItems.length === 0) {
      showToast('الفاتورة فارغة، أضف صنفاً واحداً على الأقل');
      return { ok: false, error: 'الفاتورة فارغة' };
    }
    completingInvoiceRef.current = true;
    try {
      const chosenPaymentMethod: PaymentMethod =
        typeof overridePaymentMethod === 'string' ? overridePaymentMethod : paymentMethod;
      const currentlyOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const selectedRegObj = posRegisters.find((r) => r.id === selectedRegisterId);
      const clientOrderId =
        extraAuth?.clientOrderId ||
        `pos-ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isWhatsappOrder = posOrderType === 'whatsapp_online';
      const deterministicSuffix = Math.random().toString(36).slice(2, 8).toUpperCase();
      const clientOrderNumber =
        extraAuth?.clientOrderNumber ||
        `${isWhatsappOrder ? 'WA-' : 'POS-'}${deterministicSuffix}`;

      const saveOfflineFallback = () => {
        const isWhatsappOffline = posOrderType === 'whatsapp_online';
        const offlineOrderNumber = clientOrderNumber;
        const offlineOrder: Order = {
          id: clientOrderId,
          orderNumber: offlineOrderNumber,
          orderSource: isWhatsappOffline ? 'online' : 'pos',
          posOrderType,
          chairNumber: posOrderType === 'glass_bar_dine_in' ? chairNumber : undefined,
          registerId: selectedRegisterId,
          registerName: selectedRegObj?.name,
          shiftId: activeShift?.id,
          cashierId: posStaffDisplayName || 'pos-cashier',
          cashierName: posStaffDisplayName || 'كاشير الفرع',
          customerName: customerName.trim() || 'عميل الفرع المباشر',
          customerPhone: customerPhone.trim() || '01000000000',
          governorate: `${cityName} — الفرع الرئيسي`,
          address:
            deliveryAddress.trim() ||
            (isWhatsappOffline
              ? `طلب واتساب / سوشيال أونلاين — ${cityName}`
              : 'استلام فوري من كاشير المحل'),
          notes: invoiceNotes.trim() ? `[أوفلاين] ${invoiceNotes.trim()}` : '[أوفلاين]',
          deliveryMethod:
            posOrderType === 'phone_delivery' || isWhatsappOffline
              ? 'bandar_fast'
              : 'store_pickup',
          items: [...posItems],
          subtotal: posSubtotal,
          shippingCost: posShipping,
          discountAmount: safeDiscount,
          couponCode: couponValidation.isValid ? couponCode.trim().toUpperCase() : undefined,
          vipRedeemedAmount: 0,
          vipWalletRedeemed: 0,
          vipCashbackEarned: posVipCashbackEarned,
          ...(posTaxBreakdown.taxEnabled
            ? {
                taxAmount: posTaxBreakdown.taxAmount,
                taxRatePercent: posTaxBreakdown.taxRatePercent,
                taxInclusive: posTaxBreakdown.taxInclusive,
              }
            : {}),
          total: posNetTotal,
          cashTendered: chosenPaymentMethod === 'cod' ? effectiveCashTendered : undefined,
          changeDue: chosenPaymentMethod === 'cod' ? changeDue : 0,
          paymentMethod: chosenPaymentMethod,
          ...(chosenPaymentMethod === 'split' ? { paymentSplits } : {}),
          paymentReference: paymentReference.trim() || undefined,
          clientIdempotencyKey: clientOrderId,
          status:
            posOrderType === 'phone_delivery' || isWhatsappOffline
              ? 'confirmed'
              : 'delivered',
          createdAt: new Date().toISOString(),
        };

        enqueuePosOfflineInvoice(offlineOrder);
        setOfflineQueueCount(getPosOfflineQueue().length);
        playCashierBeep(1046.5, 0.25);
        setPrintedOrder(offlineOrder);
        setPrintedOrderIsReprint(false);
        setStickerPreviewItem(null);
        setPrintedShift(null);
        setPrintedReturn(null);
        setPrintMode('receipt');
        setPosItems([]);
        setCashierDiscount(0);
        setApprovedDiscountPin('');
        setManualDiscountReason('');
        setCouponCode('');
        setPaymentSplits([]);
        setPaymentReference('');
        setCustomerPhone('');
        setCustomerName('');
        setDeliveryAddress('');
        setCashTenderedInput('');
        setInvoiceNotes('');
        setUseVipWallet(false);
        setPaymentMethod('cod');
        setPosOrderType('counter_takeaway');
        showToast(
          `وضع الطوارئ (أوفلاين): تم حفظ الفاتورة ${offlineOrderNumber} محلياً وجاهزة للطباعة`,
          `سيتم ترحيل الفاتورة تلقائياً بنفس الرقم عند عودة الاتصال بالإنترنت`
        );
      };

      if (currentlyOffline) {
        saveOfflineFallback();
        setPosLoading(false);
        return { ok: true };
      }

      setPosLoading(true);
      const abortCtrl = new AbortController();
      const timeoutId = setTimeout(() => abortCtrl.abort(), 6000);
      try {
        const res = await fetch('/api/pos', {
          method: 'POST',
          headers: getPosAuthHeaders(),
          signal: abortCtrl.signal,
          body: JSON.stringify({
            action: 'create_invoice',
            clientOrderId,
            clientOrderNumber,
            registerId: selectedRegisterId,
            registerName: selectedRegObj?.name,
            cashierName: posStaffDisplayName || undefined,
            items: posItems,
            posOrderType,
            chairNumber: posOrderType === 'glass_bar_dine_in' ? chairNumber : undefined,
            customerPhone: customerPhone.trim() || undefined,
            customerName: customerName.trim() || undefined,
            address: deliveryAddress.trim() || undefined,
            notes: invoiceNotes.trim() || undefined,
            discountAmount: manualSafeDiscount,
            manualDiscountReason: manualDiscountReason || undefined,
            managerPin: extraAuth?.managerPin || approvedDiscountPin || undefined,
            allowOutOfStockOverride: extraAuth?.allowOutOfStockOverride || undefined,
            couponCode: couponValidation.isValid ? couponCode.trim().toUpperCase() : undefined,
            shippingCost: posShipping,
            useVipWallet,
            paymentMethod: chosenPaymentMethod,
            paymentSplits: chosenPaymentMethod === 'split' ? paymentSplits : undefined,
            paymentReference: paymentReference.trim() || undefined,
            cashTendered: chosenPaymentMethod === 'cod' ? effectiveCashTendered : undefined,
          }),
        });
        clearTimeout(timeoutId);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data.requiresManagerPinForOverride && !extraAuth?.allowOutOfStockOverride) {
            setPosPinError(null);
            setPosPinChallenge({
              title: 'اعتماد بيع كمية تفوق المخزون المسجل',
              subtitle:
                data.error ||
                'الكمية المطلوبة أكبر من رصيد المخزن الحالي — أدخل كود المدير السري للاستثناء الفوري وتوثيق السبب في سجل الرقابة.',
              actionLabel: 'اعتماد البيع وإصدار الفاتورة',
              onVerify: async (pin) => {
                return await handleCompletePosInvoice(chosenPaymentMethod, {
                  managerPin: pin,
                  allowOutOfStockOverride: true,
                  clientOrderId,
                  clientOrderNumber,
                });
              },
            });
            return { ok: false, error: data.error };
          }
          if (data.requiresManagerPin && !extraAuth?.managerPin) {
            setPosPinError(null);
            setPosPinChallenge({
              title: 'اعتماد خصم الفاتورة بكود المدير السري',
              subtitle: data.error || 'يرجى إدخال كود المدير السري لاعتماد الخصم اليدوي.',
              actionLabel: 'اعتماد وإصدار الفاتورة',
              onVerify: async (pin) => {
                return await handleCompletePosInvoice(chosenPaymentMethod, {
                  managerPin: pin,
                  clientOrderId,
                  clientOrderNumber,
                });
              },
            });
            return { ok: false, error: data.error };
          }
          showToast('تعذر إصدار الفاتورة', data.error);
          return { ok: false, error: data.error || 'تعذر إصدار الفاتورة' };
        } else {
          playCashierBeep(1046.5, 0.25);
          broadcastCustomerDisplay({
            status: 'completed',
            storeName,
            currency,
            items: [],
            subtotal: data.order.subtotal || posSubtotal,
            discount: data.order.discountAmount || 0,
            vipRedeemed: data.order.vipWalletRedeemed || 0,
            shipping: data.order.shippingCost || 0,
            taxAmount: data.order.taxAmount || 0,
            netTotal: data.order.total,
            vipCashbackEarned: data.order.vipCashbackEarned || 0,
            customerName: data.order.customerName,
            lastCompletedOrderNumber: data.order.orderNumber,
            lastCompletedTotal: data.order.total,
            lastChangeDue: data.order.changeDue || 0,
            updatedAt: Date.now(),
          });
          setPrintedOrder(data.order);
          setPrintedOrderIsReprint(false);
          setStickerPreviewItem(null);
          setPrintedShift(null);
          setPrintedReturn(null);
          setPrintMode('receipt');
          setPosItems([]);
          setCashierDiscount(0);
          setApprovedDiscountPin('');
          setManualDiscountReason('');
          setCouponCode('');
          setPaymentSplits([]);
          setPaymentReference('');
          setCustomerPhone('');
          setCustomerName('');
          setDeliveryAddress('');
          setPaymentMethod('cod');
          setCashTenderedInput('');
          setInvoiceNotes('');
          setUseVipWallet(false);
          setPosOrderType('counter_takeaway');
          showToast(
            `تم إصدار الفاتورة ${data.order.orderNumber} بنجاح`,
            `الإجمالي: ${data.order.total} ج.م • الباقي للعميل: ${data.order.changeDue || 0} ج.م`
          );
          // Refresh POS & global store state non-blockingly so receipt printing & USB Wi-Fi feel instant
          void fetchPosData();
          void refreshStore();
          return { ok: true };
        }
      } catch {
        clearTimeout(timeoutId);
        // Network failure or USB Wi-Fi hang fallback
        saveOfflineFallback();
        return { ok: true };
      } finally {
        setPosLoading(false);
      }
    } finally {
      completingInvoiceRef.current = false;
    }
  };

  // Global HID Barcode Scanner Listener (Works anywhere without focusing input)
  // + POS Keyboard Shortcuts: F2 (Search), F4 (Quick Cash Checkout / Invoices), F8 (Hold), Esc (Close)
  const hidBufferRef = useRef<string>('');
  const hidLastKeyAtRef = useRef<number>(0);
  const hidIdleFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!posAuthenticated) return;

    const processHidScannedCode = (rawInput: string) => {
      const rawScanned = (rawInput || '').trim();
      const scanned = normalizeBarcodeScanInput(rawScanned);
      if (!scanned) return;

      // Check if scanned barcode is an existing POS / Store invoice number -> open Return modal
      const cleanUpper = scanned.replace(/^\*|\*$/g, '').toUpperCase();
      const allKnownOrders = [...recentPosOrders, ...onlineQueueOrders];
      const matchedOrder = allKnownOrders.find(
        (o) =>
          o.orderNumber.toUpperCase() === cleanUpper ||
          o.id.toUpperCase() === cleanUpper
      );
      if (matchedOrder) {
        playCashierBeep(880, 0.14);
        setInitialReturnOrder(matchedOrder);
        setActivePage('invoices_table');
        showToast(
          `تم مسح باركود الفاتورة #${matchedOrder.orderNumber}`,
          'تم فتح نافذة الاسترجاع السريع للفاتورة'
        );
        return;
      }

      // Parse universal Egyptian scale barcode/QR (Prefix 20-29, 4/5-digit PLU, 12-18 digits) or item SKU/EAN
      const parsed = parseScaleBarcode(rawScanned || scanned, products);
      if (parsed) {
        const { product, calc, barcodeKind } = parsed;
        const isDeterministicSku = barcodeKind === 'sku' || isUnitProduct(product);
        const weightId = isUnitProduct(product) ? 'u-1' : `scale-${calc.weightGrams}`;
        const cartItemId = isDeterministicSku
          ? `pos-sku-${product.id}-${weightId}`
          : `pos-hid-${product.id}-${calc.weightGrams}-${calc.unitPrice}-${Date.now()}`;

        addPosItem({
          cartItemId,
          productId: product.id,
          productName: product.name,
          productImage: getSafeImageUrl(product.image),
          weightId,
          weightLabel: calc.weightLabel,
          roastOption: product.roastOptions?.[0] || '',
          unitPrice: calc.unitPrice,
          quantity: 1,
          rawCostEgp: calc.rawCostEgp,
          customWeightGrams: calc.weightGrams,
          barcodeLabel: calc.barcodeLabel,
        });
        flashScanNotice({
          ok: true,
          title: `تم مسح: ${product.name}`,
          subtitle: `${calc.weightLabel} • ${calc.unitPrice} ${currency}`,
        });
        showToast(
          `تمت إضافة "${product.name}" بالماسح`,
          `${calc.weightLabel} • ${calc.unitPrice} ${currency}`
        );
      } else {
        playCashierBeep(320, 0.25);
        flashScanNotice({
          ok: false,
          title: 'كود غير معروف',
          subtitle: scanned || rawScanned,
        });
        showToast('باركود غير معروف', `لم يتم العثور على الصنف: ${scanned || rawScanned}`);
      }
    };

    const handleGlobalPosKeys = (e: KeyboardEvent) => {
      // 1. Escape: close any open print/return modal or clear HID buffer
      if (e.key === 'Escape') {
        hidBufferRef.current = '';
        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        if (printedOrder || printedReturn || stickerPreviewItem || printedShift) {
          e.preventDefault();
          setPrintedOrder(null);
          setPrintedReturn(null);
          setStickerPreviewItem(null);
          setPrintedShift(null);
          if (printMode === 'zreport' || printMode === 'return') setPrintMode('receipt');
          return;
        }
      }

      // 1.5 Quick Cashier Screen Lock (Ctrl+L — works in Arabic & English keyboard layouts)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyL' || e.key.toLowerCase() === 'l')) {
        e.preventDefault();
        setUnlockError('');
        setUnlockPassword('');
        setPosScreenLocked(true);
        return;
      }

      if (posScreenLocked) return;

      // 2. Function Key Shortcuts
      if (e.key === 'F1') {
        e.preventDefault();
        setActivePage('direct_sales');
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setActivePage('direct_sales');
        setTimeout(() => {
          const searchEl = document.getElementById('pos-search-input') as HTMLInputElement | null;
          if (searchEl) {
            searchEl.focus();
            searchEl.select();
          }
        }, 40);
        return;
      }
      if (e.key === 'F3') {
        if (featureFlags.enableCoffeeBlender) {
          e.preventDefault();
          setActivePage('coffee_blend');
        } else if (featureFlags.enableCustomBoxes) {
          e.preventDefault();
          setActivePage('boxes');
        }
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (posItems.length > 0 && !posLoading) {
          setPaymentMethod('cod');
          void handleCompletePosInvoice('cod');
        } else {
          setActivePage('invoices_table');
        }
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setActivePage('shift_summary');
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        setActivePage('online_orders');
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        handleHoldCurrentInvoice();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (posItems.length > 0 && !posLoading) {
          void handleCompletePosInvoice();
        }
        return;
      }

      // 3. Global HID USB/Bluetooth Barcode Scanner Detector
      // Layout-independent (uses physical e.code so Windows Arabic keyboard never corrupts barcodes)
      // Relaxed timing windows for Windows/Electron USB scanners + Tab/Enter + idle auto-flush for suffix-less scanners!
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const targetId = target?.id || '';
      if (targetId === 'pos-barcode-input' || targetId === 'pos-search-input') {
        return;
      }
      const isEditableField =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      const delta = now - hidLastKeyAtRef.current;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const rawScanned = hidBufferRef.current.trim();
        hidBufferRef.current = '';
        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        const scanned = normalizeBarcodeScanInput(rawScanned);
        const minLen = isEditableField ? 6 : 4;
        const maxEnterDelta = isEditableField ? 220 : 500;

        if (scanned.length >= minLen && delta < maxEnterDelta) {
          e.preventDefault();
          e.stopPropagation();

          // If focus was accidentally inside a numeric/text input while the scanner fired,
          // strip the injected trailing barcode characters from that input!
          if (isEditableField && target instanceof HTMLInputElement && target.type !== 'password') {
            const curVal = target.value || '';
            if (curVal.length >= rawScanned.length) {
              const cleanedVal = curVal.slice(0, Math.max(0, curVal.length - rawScanned.length));
              const nativeSetter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype,
                'value'
              )?.set;
              if (nativeSetter) {
                nativeSetter.call(target, cleanedVal);
                target.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
            target.blur();
          }

          processHidScannedCode(rawScanned);
        }
        return;
      }

      const mappedChar = mapPhysicalScannerKeyToAscii(e);
      if (mappedChar) {
        const resetThreshold = isEditableField ? 120 : 350;
        if (delta > resetThreshold) {
          hidBufferRef.current = mappedChar;
        } else {
          hidBufferRef.current += mappedChar;
        }
        hidLastKeyAtRef.current = now;

        // Auto-flush support for USB/wireless scanners that have Enter/Tab suffix disabled
        // (Only outside editable fields, once a full 12-18 digit scale/EAN barcode is collected)
        if (hidIdleFlushTimerRef.current) {
          clearTimeout(hidIdleFlushTimerRef.current);
          hidIdleFlushTimerRef.current = null;
        }
        if (!isEditableField) {
          const snapshot = hidBufferRef.current;
          if (/^\d{12,18}$/.test(normalizeBarcodeScanInput(snapshot))) {
            hidIdleFlushTimerRef.current = setTimeout(() => {
              if (hidBufferRef.current === snapshot) {
                hidBufferRef.current = '';
                processHidScannedCode(snapshot);
              }
            }, 220);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalPosKeys);
    return () => {
      window.removeEventListener('keydown', handleGlobalPosKeys);
      if (hidIdleFlushTimerRef.current) {
        clearTimeout(hidIdleFlushTimerRef.current);
        hidIdleFlushTimerRef.current = null;
      }
    };
  }, [
    posAuthenticated,
    posScreenLocked,
    printedOrder,
    printedReturn,
    stickerPreviewItem,
    printedShift,
    printMode,
    featureFlags.enableCoffeeBlender,
    featureFlags.enableCustomBoxes,
    posItems,
    posLoading,
    recentPosOrders,
    onlineQueueOrders,
    products,
    addPosItem,
    playCashierBeep,
    showToast,
    flashScanNotice,
    currency,
  ]);

  // Shift, Return, Debt & Expense Handlers
  const handleOpenNewShift = async (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: { employeeUsername?: string; employeePassword?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    setPosLoading(true);
    try {
      const selectedRegObj = posRegisters.find((r) => r.id === selectedRegisterId);
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'open_shift',
          registerId: selectedRegisterId,
          registerName: selectedRegObj?.name,
          cashierName,
          shiftPeriod,
          openingCash,
          cupsOpeningCount,
          packagingOpeningCounts,
          employeeUsername: credentials?.employeeUsername,
          employeePassword: credentials?.employeePassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        showToast('تم فتح وردية الكاشير الجديدة بنجاح');
        return { ok: true };
      } else {
        showToast('تعذر فتح الوردية', data.error);
        return { ok: false, error: data.error || 'تعذر فتح الوردية' };
      }
    } finally {
      setPosLoading(false);
    }
  };

  const handleCloseShift = async (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>
  ) => {
    setPosLoading(true);
    try {
      // Guard: auto-sync any queued emergency offline invoices BEFORE closing the shift
      const pendingOffline = getPosOfflineQueue();
      if (pendingOffline.length > 0) {
        const syncRes = await syncPosOfflineQueue(posToken);
        setOfflineQueueCount(syncRes.remainingCount);
        if (!syncRes.success || syncRes.remainingCount > 0) {
          showToast(
            `يوجد ${syncRes.remainingCount || pendingOffline.length} فاتورة طوارئ لم تتم مزامنتها بعد`,
            'يرجى التأكد من اتصال الإنترنت ومزامنة فواتير الطوارئ أولاً حتى تتطابق عهدة الدرج بدقة'
          );
          return;
        }
      }

      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'close_shift',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          actualClosingCash,
          notes,
          cupsActualRemaining,
          floatCarriedForward,
          packagingActualCounts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        setPrintedShift(data.closedShift || activeShift);
        setPrintedOrder(null);
        setStickerPreviewItem(null);
        setPrintedReturn(null);
        setPrintMode('zreport');
        showToast('تم تقفيل الوردية وتوريد الحصيلة للخزينة وإصدار Z-Report');
      } else {
        showToast('تعذر تقفيل الوردية', data.error);
      }
    } finally {
      setPosLoading(false);
    }
  };

  const handleAddExpense = async (
    title: string,
    amount: number,
    category: string,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    // Open Manager PIN prompt proactively BEFORE sending POST when cashier exceeds threshold (prevents wasted 403 & PIN attempt burn)
    if (!managerPin && !canSeeProfits && amount > maxCashierExpenseWithoutPin) {
      setPosPinError(null);
      setPosPinChallenge({
        title: 'اعتماد مصروف يتجاوز سقف الكاشير',
        subtitle: `المصروف بقيمة ${amount} ${currency} يتجاوز حد الصرف المباشر (${maxCashierExpenseWithoutPin} ${currency}) ويتطلب كود المدير السري.`,
        actionLabel: 'اعتماد وتسجيل المصروف',
        onVerify: async (pin) => {
          return await handleAddExpense(title, amount, category, pin);
        },
      });
      return { ok: false };
    }

    setPosLoading(true);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'add_expense',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          title,
          amount,
          category,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        showToast('تم تسجيل المصروف وخصمه من النقدية المتوقعة بالدرج');
        return { ok: true };
      }
      if (data.requiresManagerPin && !managerPin) {
        setPosPinError(null);
        setPosPinChallenge({
          title: 'اعتماد مصروف يتجاوز سقف الكاشير',
          subtitle:
            data.error ||
            `المصروف بقيمة ${amount} ${currency} يتجاوز حد الصرف المباشر (${maxCashierExpenseWithoutPin} ${currency}) ويتطلب كود المدير السري.`,
          actionLabel: 'اعتماد وتسجيل المصروف',
          onVerify: async (pin) => {
            return await handleAddExpense(title, amount, category, pin);
          },
        });
        return { ok: false, error: data.error };
      }
      showToast('تعذر تسجيل المصروف', data.error || 'تأكد من وجود وردية مفتوحة');
      return { ok: false, error: data.error || 'تعذر تسجيل المصروف' };
    } finally {
      setPosLoading(false);
    }
  };

  const executeCashMovement = async (
    payload: { movementType: 'cash_drop' | 'cash_topup'; amount: number; reason: string },
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    setPosLoading(true);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'cash_movement',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          ...payload,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر تنفيذ حركة النقدية', data.error || 'تحقق من الصلاحية وكود المدير');
        return { ok: false, error: data.error || 'تعذر تنفيذ حركة النقدية' };
      }
      playCashierBeep(900, 0.16);
      await fetchPosData();
      showToast(
        payload.movementType === 'cash_drop'
          ? `تم توريد ${payload.amount} ${currency} للخزينة الرئيسية`
          : `تم استلام وتغذية الدرج بمبلغ ${payload.amount} ${currency}`,
        payload.reason
      );
      return { ok: true };
    } finally {
      setPosLoading(false);
    }
  };

  const handleCashMovement = async (payload: {
    movementType: 'cash_drop' | 'cash_topup';
    amount: number;
    reason: string;
  }) => {
    if (!canSeeProfits) {
      setPosPinError(null);
      setPosPinChallenge({
        title:
          payload.movementType === 'cash_drop'
            ? 'اعتماد توريد نقدية للخزينة (سحب فائض)'
            : 'اعتماد تغذية درج الكاشير بفكة',
        subtitle: `المبلغ: ${payload.amount} ${currency} • السبب: ${payload.reason}`,
        actionLabel: 'اعتماد الحركة الآن',
        onVerify: async (pin) => await executeCashMovement(payload, pin),
      });
      return;
    }
    await executeCashMovement(payload);
  };

  const handleCorrectPaymentMethod = async (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
    managerPin?: string;
  }): Promise<boolean> => {
    setPosLoading(true);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'correct_payment_method',
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر تعديل طريقة الدفع', data.error || 'تحقق من كود المدير وحالة الوردية');
        return false;
      }
      playCashierBeep(920, 0.15);
      await fetchPosData();
      await refreshStore();
      showToast('تم تعديل طريقة الدفع وتحديث عهدة الوردية بنجاح');
      return true;
    } catch {
      showToast('خطأ في الاتصال أثناء تعديل طريقة الدفع');
      return false;
    } finally {
      setPosLoading(false);
    }
  };

  const executeManualDrawerOpen = async (
    reason: string,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'authorize_manual_drawer_open',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          reason,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذر اعتماد فتح الدرج اليدوي' };
      }
      const desk =
        typeof window !== 'undefined'
          ? (window as unknown as {
              mizanDesktop?: {
                openCashDrawer?: (p?: { printerName?: string }) => Promise<{ ok: boolean }>;
              };
            }).mizanDesktop
          : undefined;
      if (desk?.openCashDrawer) {
        await desk.openCashDrawer({});
      } else {
        await openCashDrawerDirect().catch(() => {});
      }
      showToast('تم فتح الدرج اليدوي وتوثيق السبب في سجل الرقابة', reason);
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم لتوثيق فتح الدرج' };
    }
  };

  const handleRequestManualDrawerOpen = () => {
    setManualDrawerReason('');
    setShowManualDrawerReasonModal(true);
  };

  const handleReprintPrinted = (order: Order) => {
    void fetch('/api/pos', {
      method: 'POST',
      headers: getPosAuthHeaders(),
      body: JSON.stringify({
        action: 'log_receipt_reprint',
        orderId: order.id,
      }),
    }).catch(() => {});
  };

  const handleCreatePosReturn = async (payload: {
    orderId: string;
    items: PosReturnItem[];
    refundMethod: PosReturnRecord['refundMethod'];
    reason?: string;
    customerPhone?: string;
    managerPin?: string;
  }): Promise<PosReturnRecord | null> => {
    setPosLoading(true);
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'create_return',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر اعتماد المرتجع', data.error || 'تحقق من البيانات والوردية المفتوحة');
        return null;
      }
      playCashierBeep(660, 0.2);
      await fetchPosData();
      await refreshStore();
      showToast(
        `تم اعتماد المرتجع ${data.returnRecord.returnNumber} بنجاح`,
        `إجمالي المسترد للعميل: ${data.returnRecord.totalRefundAmount} ج.م`
      );
      return data.returnRecord as PosReturnRecord;
    } catch {
      showToast('خطأ في الاتصال بالخادم أثناء تنفيذ المرتجع');
      return null;
    } finally {
      setPosLoading(false);
    }
  };

  const handleCollectCustomerDebt = async (
    phone: string,
    amount: number,
    method: PaymentMethod
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'collect_customer_debt',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          phone,
          amount,
          paymentMethod: method,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('تعذر تحصيل المديونية', data.error);
        return false;
      }
      playCashierBeep(1040, 0.2);
      await fetchPosData();
      await refreshStore();
      showToast(
        `تم تحصيل ${data.paidAmount} ج.م من مديونية العميل بنجاح`,
        `المتبقي على العميل: ${data.remainingDebt} ج.م`
      );
      return true;
    } catch {
      showToast('خطأ في الاتصال أثناء تحصيل المديونية');
      return false;
    }
  };

  const executeUpdateOnlineOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    managerPin?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'update_order_status',
          orderId,
          status,
          managerPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPosData();
        await refreshStore();
        showToast(`تم تحديث حالة الطلب إلى ${status}`);
        return { ok: true };
      }
      showToast('تعذر تحديث حالة الطلب', data.error);
      return { ok: false, error: data.error || 'تعذر تحديث حالة الطلب' };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم' };
    }
  };

  const handleUpdateOnlineOrderStatus = async (orderId: string, status: OrderStatus) => {
    if (status === 'cancelled' && !canSeeProfits) {
      setPosPinError(null);
      setPosPinChallenge({
        title: 'اعتماد إلغاء الطلب بكود المدير السري',
        subtitle: 'إلغاء الطلب ورد مخزونه ومستحقاته يتطلب إدخال كود المدير السري.',
        actionLabel: 'اعتماد الإلغاء الآن',
        onVerify: async (pin) => await executeUpdateOnlineOrderStatus(orderId, status, pin),
      });
      return;
    }
    await executeUpdateOnlineOrderStatus(orderId, status);
  };

  const handleAssignOnlineOrderRider = async (
    orderId: string,
    riderId: string,
    riderName: string
  ) => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'assign_rider',
          orderId,
          riderId,
          riderName,
        }),
      });
      if (res.ok) {
        await fetchPosData();
        await refreshStore();
        showToast(
          riderId
            ? `تم إسناد الطلب للمندوب (${riderName})`
            : 'تم إلغاء إسناد المندوب من الطلب'
        );
      }
    } catch {}
  };

  const handleSettleRiderCod = async (payload: {
    orderId?: string;
    settleAll?: boolean;
  }) => {
    try {
      const res = await fetch('/api/pos', {
        method: 'POST',
        headers: getPosAuthHeaders(),
        body: JSON.stringify({
          action: 'settle_rider_cod',
          registerId: selectedRegisterId,
          shiftId: activeShift?.id,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('تعذر توريد عهدة المندوب بالدرج', data?.error || 'تأكد من وجود وردية مفتوحة');
        return;
      }
      playCashierBeep(1040, 0.2);
      await fetchPosData();
      await refreshStore();
      showToast(
        `تم استلام وتوريد ${data.settledAmount} ج.م (${data.settledCount} طلب) في درج الكاشير`,
        'تم تحديث النقدية المتوقعة بالدرج وتصفية عهدة المندوب'
      );
    } catch {
      showToast('خطأ في الاتصال أثناء توريد عهدة المندوب');
    }
  };

  const handleManualOrInputScan = useCallback(
    (rawCode: string): boolean => {
      const trimmed = (rawCode || '').trim();
      if (!trimmed) return false;

      const normalized = normalizeBarcodeScanInput(trimmed);
      const cleanUpper = (normalized || trimmed).replace(/^\*|\*$/g, '').toUpperCase();
      const allKnownOrders = [...recentPosOrders, ...onlineQueueOrders];
      const matchedOrder = allKnownOrders.find(
        (o) =>
          o.orderNumber.toUpperCase() === cleanUpper || o.id.toUpperCase() === cleanUpper
      );
      if (matchedOrder) {
        playCashierBeep(880, 0.14);
        setInitialReturnOrder(matchedOrder);
        setActivePage('invoices_table');
        flashScanNotice({
          ok: true,
          title: `فاتورة مرتجع #${matchedOrder.orderNumber}`,
          subtitle: 'تم فتح نافذة الاسترجاع',
        });
        showToast(
          `تم مسح باركود الفاتورة #${matchedOrder.orderNumber}`,
          'تم فتح نافذة الاسترجاع السريع للفاتورة'
        );
        return true;
      }

      const parsed = parseScaleBarcode(trimmed, products);
      if (!parsed) {
        playCashierBeep(320, 0.25);
        flashScanNotice({
          ok: false,
          title: 'كود غير معروف',
          subtitle: trimmed,
        });
        showToast('كود غير معروف', `لم يتم العثور على صنف مطابق لـ: ${trimmed}`);
        return false;
      }

      const { product, calc, barcodeKind } = parsed;
      const isDeterministicSku = barcodeKind === 'sku' || isUnitProduct(product);
      const weightId = isUnitProduct(product) ? 'u-1' : `scale-${calc.weightGrams}`;
      const cartItemId = isDeterministicSku
        ? `pos-sku-${product.id}-${weightId}`
        : `pos-bc-${product.id}-${calc.weightGrams}-${calc.unitPrice}-${Date.now()}`;

      addPosItem({
        cartItemId,
        productId: product.id,
        productName: product.name,
        productImage: getSafeImageUrl(product.image),
        weightId,
        weightLabel: calc.weightLabel,
        roastOption: product.roastOptions?.[0] || '',
        unitPrice: calc.unitPrice,
        quantity: 1,
        rawCostEgp: calc.rawCostEgp,
        customWeightGrams: calc.weightGrams,
        barcodeLabel: calc.barcodeLabel,
      });
      flashScanNotice({
        ok: true,
        title: `تم مسح: ${product.name}`,
        subtitle: `${calc.weightLabel} • ${calc.unitPrice} ${currency}`,
      });
      return true;
    },
    [
      recentPosOrders,
      onlineQueueOrders,
      products,
      addPosItem,
      playCashierBeep,
      showToast,
      flashScanNotice,
      currency,
    ]
  );

  const handleOpenStickerModal = (sticker: StickerPreviewData) => {
    setStickerPreviewItem(sticker);
    setPrintedOrder(null);
    setPrintedShift(null);
    setPrintedReturn(null);
    setPrintMode('sticker');
  };

  const handleOpenOrderReceiptModal = (order: Order) => {
    setPrintedOrder(order);
    setPrintedOrderIsReprint(true);
    setStickerPreviewItem(null);
    setPrintedShift(null);
    setPrintedReturn(null);
    setPrintMode('receipt');
  };

  const handleOpenPrepTicketModal = (order: Order) => {
    setPrintedOrder(order);
    setPrintedOrderIsReprint(false);
    setStickerPreviewItem(null);
    setPrintedShift(null);
    setPrintedReturn(null);
    setPrintMode('prep_ticket');
  };

  const handleOpenShiftZReportModal = (shift: PosShift) => {
    setPrintedShift(shift);
    setPrintedOrder(null);
    setStickerPreviewItem(null);
    setPrintedReturn(null);
    setPrintMode('zreport');
  };

  const handleOpenReturnReceiptModal = (ret: PosReturnRecord) => {
    setPrintedReturn(ret);
    setPrintedOrder(null);
    setStickerPreviewItem(null);
    setPrintedShift(null);
    setPrintMode('return');
  };

  // Whether the current page is one of the 3 selling pages that show the persistent left invoice sidebar
  const isSellingPage =
    activePage === 'direct_sales' ||
    activePage === 'boxes' ||
    activePage === 'coffee_blend';

  const pendingOnlineCount = useMemo(
    () =>
      onlineQueueOrders.filter(
        (o) =>
          o.status === 'pending' ||
          o.status === 'confirmed' ||
          o.status === 'roasting_packing'
      ).length,
    [onlineQueueOrders]
  );

  if (posAuthChecking) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#231710] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-white border border-[#E8E0D5] text-[#9A6836] flex items-center justify-center mx-auto">
            <Scale className="w-5 h-5" />
          </div>
          <p className="font-cairo font-medium text-sm text-[#6B5A4E]">
            جاري التحقق من صلاحية الكاشير وعزل الأدوار...
          </p>
        </div>
      </div>
    );
  }

  if (!posAuthenticated) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#231710] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white text-[#231710] rounded-2xl border border-[#E8E0D5] p-6 sm:p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] flex items-center justify-center mx-auto">
              <Scale className="w-5 h-5" />
            </div>
            <h1 className="font-cairo font-bold text-xl text-[#231710]">
              نقطة البيع والكاشير — {storeName}
            </h1>
            <p className="text-xs text-[#6B5A4E] leading-relaxed">
              تسجيل دخول الكاشير ونقطة البيع المباشرة
            </p>
          </div>

          <form onSubmit={handlePosLogin} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1.5">
                اسم المستخدم
              </label>
              <input
                type="text"
                value={posLoginUsername}
                onChange={(e) => setPosLoginUsername(e.target.value)}
                placeholder="أدخل اسم المستخدم"
                className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1.5">
                كلمة المرور
              </label>
              <input
                type="password"
                value={posLoginPassword}
                onChange={(e) => setPosLoginPassword(e.target.value)}
                placeholder="أدخل كلمة المرور"
                className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition"
              />
            </div>

            {posLoginError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium p-3 rounded-xl">
                {posLoginError}
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-sm py-3 rounded-xl transition cursor-pointer"
            >
              تسجيل الدخول
            </button>
          </form>

          <div className="pt-4 border-t border-[#E8E0D5] flex items-center justify-between text-xs font-medium text-[#6B5A4E]">
            <Link href="/" className="hover:text-[#231710] transition">
              العودة للمتجر
            </Link>
            <Link href="/admin" className="hover:text-[#231710] transition">
              لوحة الإدارة
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isBoxesOrCoffeeActive = activePage === 'boxes' || activePage === 'coffee_blend';
  const isInvoicesOrOnlineActive = activePage === 'invoices_table' || activePage === 'online_orders';
  const showBoxesOrCoffeeChoice = featureFlags.enableCustomBoxes || featureFlags.enableCoffeeBlender;
  const effectivePosWorkMode: 'daily' | 'shift' =
    settings?.posWorkMode === 'shift' || settings?.posWorkMode === 'daily'
      ? settings.posWorkMode
      : posWorkMode;
  const effectiveAllowOutOfStockSale =
    typeof settings?.allowOutOfStockSale === 'boolean'
      ? settings.allowOutOfStockSale
      : allowOutOfStockSale;
  const showOfflineBanner = (!isOnline || offlineQueueCount > 0) && !offlineBannerDismissed;
  const isShiftGateLocked = effectivePosWorkMode === 'shift' && !activeShift;

  return (
    <div className={isEmbeddedInAdmin ? 'bg-[#F1F5F9] text-slate-900 pb-4' : 'min-h-screen bg-[#F1F5F9] text-slate-900 pb-6'}>
      <div className="flex flex-col print:hidden">
        {/* =================================================================== */}
        {/* CLEAN EXECUTIVE WHITE POS TOP BAR (Square POS High-Contrast Style)  */}
        {/* =================================================================== */}
        <header
          ref={topBarRef}
          className={
            isEmbeddedInAdmin
              ? 'bg-white text-slate-900 border-b border-slate-200 px-2 sm:px-3 py-1.5 relative z-30 rounded-t-xl'
              : 'sticky top-0 z-30 bg-white text-slate-900 border-b border-slate-200 px-2.5 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
          }
        >
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5">
            {/* Right Side: Compact Brand + Desktop RTL Menus + 4 Primary Navigation Choices */}
            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              {!isEmbeddedInAdmin && (
                <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200">
                  <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src={getSafeImageUrl('/images/brand/hafsa-sticker-gold.png')}
                      alt={storeName}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="font-cairo font-extrabold text-xs text-slate-900 max-w-[115px] truncate hidden 2xl:inline">
                    كاشير {storeName}
                  </span>
                </div>
              )}

              {/* Choice 1: البيع المباشر */}
              <button
                type="button"
                onClick={() => {
                  setOpenNavMenu(null);
                  setActivePage('direct_sales');
                  syncPosUrl({ posPage: null, posSub: null });
                }}
                title="البيع المباشر (F1)"
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
                  activePage === 'direct_sales'
                    ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Scale className="w-4 h-4 shrink-0" />
                <span>البيع المباشر</span>
              </button>

              {/* Choice 2: البوكسات والبن ▾ */}
              {showBoxesOrCoffeeChoice && (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={openNavMenu === 'boxes_coffee'}
                    onClick={() =>
                      setOpenNavMenu((prev) =>
                        prev === 'boxes_coffee' ? null : 'boxes_coffee'
                      )
                    }
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
                      isBoxesOrCoffeeActive
                        ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
                    }`}
                  >
                    <Gift className="w-4 h-4 shrink-0" />
                    <span>البوكسات والبن</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        openNavMenu === 'boxes_coffee' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {openNavMenu === 'boxes_coffee' && (
                    <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-2xl border border-[#E8E0D5] shadow-xl p-1.5 z-50 space-y-1">
                      {featureFlags.enableCustomBoxes && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage('boxes');
                              setBoxTab('ready');
                              setOpenNavMenu(null);
                              syncPosUrl({ posPage: 'boxes', posSub: 'ready' });
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                              activePage === 'boxes' && boxTab === 'ready'
                                ? 'bg-[#231710] text-white'
                                : 'text-[#231710] hover:bg-[#FAF6F0]'
                            }`}
                          >
                            <Gift className="w-4 h-4 shrink-0 text-[#9A6836]" />
                            <span>{featureFlags.boxesModuleLabel || 'البوكسات'} — الجاهزة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage('boxes');
                              setBoxTab('touch_builder');
                              setOpenNavMenu(null);
                              syncPosUrl({
                                posPage: 'boxes',
                                posSub: 'touch_builder',
                              });
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                              activePage === 'boxes' && boxTab === 'touch_builder'
                                ? 'bg-[#231710] text-white'
                                : 'text-[#231710] hover:bg-[#FAF6F0]'
                            }`}
                          >
                            <Gift className="w-4 h-4 shrink-0 text-[#9A6836]" />
                            <span>تكوين بوكس باللمس</span>
                          </button>
                        </>
                      )}

                      {featureFlags.enableCoffeeBlender && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage('coffee_blend');
                              setCoffeeTab('ready');
                              setOpenNavMenu(null);
                              syncPosUrl({
                                posPage: 'coffee_blend',
                                posSub: 'ready',
                              });
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                              activePage === 'coffee_blend' && coffeeTab === 'ready'
                                ? 'bg-[#231710] text-white'
                                : 'text-[#231710] hover:bg-[#FAF6F0]'
                            }`}
                          >
                            <Coffee className="w-4 h-4 shrink-0 text-[#9A6836]" />
                            <span>{featureFlags.blenderModuleLabel || 'توليفة البن'} — الجاهز</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePage('coffee_blend');
                              setCoffeeTab('custom_bag');
                              setOpenNavMenu(null);
                              syncPosUrl({
                                posPage: 'coffee_blend',
                                posSub: 'custom_bag',
                              });
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-cairo font-bold flex items-center gap-2 transition cursor-pointer text-right ${
                              activePage === 'coffee_blend' && coffeeTab === 'custom_bag'
                                ? 'bg-[#231710] text-white'
                                : 'text-[#231710] hover:bg-[#FAF6F0]'
                            }`}
                          >
                            <Coffee className="w-4 h-4 shrink-0 text-[#9A6836]" />
                            <span>خلط توليفة مخصوصة</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Choice 3: الفواتير والأونلاين ▾ */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={openNavMenu === 'invoices_online'}
                  onClick={() =>
                    setOpenNavMenu((prev) =>
                      prev === 'invoices_online' ? null : 'invoices_online'
                    )
                  }
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
                    isInvoicesOrOnlineActive
                      ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                      : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  <Receipt className="w-4 h-4 shrink-0" />
                  <span>الفواتير والأونلاين</span>
                  {pendingOnlineCount > 0 && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full font-bold tabular-nums bg-rose-600 text-white leading-none">
                      {pendingOnlineCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      openNavMenu === 'invoices_online' ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {openNavMenu === 'invoices_online' && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePage('invoices_table');
                        setOpenNavMenu(null);
                        syncPosUrl({ posPage: 'invoices_table', posSub: null });
                      }}
                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                        activePage === 'invoices_table'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Receipt className="w-4 h-4 shrink-0 text-slate-500" />
                        <span>الفواتير والمرتجعات</span>
                      </span>
                      <span className="text-[11px] text-slate-400">F4</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivePage('online_orders');
                        setOpenNavMenu(null);
                        syncPosUrl({ posPage: 'online_orders', posSub: null });
                      }}
                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                        activePage === 'online_orders'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="w-4 h-4 shrink-0 text-slate-500" />
                        <span>طلبات الأونلاين</span>
                      </span>
                      {pendingOnlineCount > 0 ? (
                        <span className="text-[11px] px-2 py-0.5 rounded-full font-bold tabular-nums bg-rose-50 text-rose-700 border border-rose-200">
                          {pendingOnlineCount}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">F6</span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Choice 4: الوردية والدرج */}
              <button
                type="button"
                onClick={() => {
                  setOpenNavMenu(null);
                  setActivePage('shift_summary');
                  syncPosUrl({ posPage: 'shift_summary', posSub: null });
                }}
                title="الوردية والدرج (F5)"
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 transition cursor-pointer border ${
                  activePage === 'shift_summary'
                    ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-4 h-4 shrink-0" />
                <span>الوردية والدرج</span>
              </button>

              {featureFlags.showCustomerDisplayBtn !== false && (
                <button
                  type="button"
                  onClick={() => {
                    window.open(
                      '/pos/customer-display',
                      'mizan_customer_display',
                      'width=1024,height=720,menubar=no,toolbar=no,location=no,status=no'
                    );
                  }}
                  title="فتح شاشة عرض العميل اللحظية على شاشة ثانية أو تابلت"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-cairo font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Monitor className="w-4 h-4 shrink-0 text-slate-500" />
                  <span className="hidden xl:inline">شاشة العميل</span>
                </button>
              )}

              {(!isOnline || offlineQueueCount > 0) && offlineBannerDismissed && (
                <button
                  type="button"
                  onClick={() => setOfflineBannerDismissed(false)}
                  title="إظهار تفاصيل وضع الأوفلاين والمزامنة"
                  className="min-h-[36px] px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <WifiOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>{offlineQueueCount > 0 ? `أوفلاين (${offlineQueueCount})` : 'أوفلاين'}</span>
                </button>
              )}
            </div>

            {/* Left Side: Width Presets, Add Product, Single Bell, Auto-Print, Shift Cash, Focus Mode */}
            <div className="flex flex-wrap items-center gap-1.5">
              {activePage === 'direct_sales' && (
                <div
                  title="تحكم سريع في عرض منطقة المنتجات والفاتورة"
                  className="hidden lg:flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5"
                >
                  {[
                    { pct: 38, label: 'فاتورة عريضة' },
                    { pct: 50, label: '50 / 50' },
                    { pct: 62, label: 'منتجات عريضة' },
                  ].map((opt) => (
                    <button
                      key={opt.pct}
                      type="button"
                      onClick={() => updateCatalogSplitPct(opt.pct)}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                        Math.abs(catalogWidthPct - opt.pct) <= 4
                          ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {activePage !== 'direct_sales' && (posRole === 'super_admin' || posRole === 'admin') && (
                <button
                  type="button"
                  onClick={handleOpenQuickAddProductModal}
                  title="إضافة منتج جديد مباشرة من شاشة الكاشير"
                  className="min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold bg-blue-700 hover:bg-blue-800 text-white flex items-center gap-1 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة منتج</span>
                </button>
              )}

              {/* Show bell button ONLY when standalone OR in Admin Focus Mode (prevents duplicate bell in Admin) */}
              {(!isEmbeddedInAdmin || isAdminFocusMode) && (
                <button
                  type="button"
                  onClick={() => {
                    const next = toggleAudioMuted();
                    setIsPosAudioMuted(next);
                  }}
                  title={isPosAudioMuted ? 'تفعيل جرس تنبيهات الطلبات' : 'كتم جرس تنبيهات الطلبات'}
                  className={`min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-semibold transition flex items-center gap-1.5 cursor-pointer border ${
                    isPosAudioMuted
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {isPosAudioMuted ? (
                    <VolumeX className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {isPosAudioMuted ? 'الصوت مكتوم' : 'الجرس نشط'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const next = !isPosAutoPrint;
                  setIsPosAutoPrint(next);
                  try {
                    localStorage.setItem(POS_AUTO_PRINT_STORAGE_KEY, next ? '1' : '0');
                  } catch {}
                }}
                title={
                  isPosAutoPrint
                    ? 'الطباعة التلقائية فور البيع مفعّلة — اضغط للتحويل إلى المعاينة والطباعة اليدوية'
                    : 'تفعيل الطباعة التلقائية فور إتمام الفاتورة'
                }
                className={`min-h-[38px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  isPosAutoPrint
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                }`}
              >
                <Printer
                  className={`w-4 h-4 shrink-0 ${
                    isPosAutoPrint ? 'text-blue-700' : 'text-slate-500'
                  }`}
                />
                <span className="hidden md:inline">
                  {isPosAutoPrint ? 'طباعة تلقائية' : 'طباعة يدوية'}
                </span>
              </button>

              {activeShift ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpenNavMenu(null);
                    setActivePage('shift_summary');
                    syncPosUrl({ posPage: 'shift_summary', posSub: null });
                  }}
                  title={
                    blindCloseActive && !canSeeProfits
                      ? `وردية مفتوحة نشطة (${activeShift.shiftNumber})`
                      : `درج الوردية: ${activeShift.expectedCashInDrawer} ${currency}`
                  }
                  className="min-h-[38px] bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg py-1.5 px-3 text-xs font-cairo font-extrabold flex items-center gap-1.5 cursor-pointer transition tabular-nums"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                  {blindCloseActive && !canSeeProfits ? (
                    <span>وردية نشطة • {activeShift.shiftNumber}</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline text-emerald-800">درج الوردية:</span>
                      <span>
                        {activeShift.expectedCashInDrawer} {currency}
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpenNavMenu(null);
                    setActivePage('shift_summary');
                    syncPosUrl({ posPage: 'shift_summary', posSub: null });
                  }}
                  className="min-h-[38px] bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-cairo font-extrabold py-1.5 px-3 rounded-lg flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Wallet className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>افتح وردية</span>
                </button>
              )}

              {!isSellingPage && posItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenNavMenu(null);
                    setActivePage('direct_sales');
                    syncPosUrl({ posPage: null, posSub: null });
                  }}
                  className="min-h-[38px] bg-blue-700 hover:bg-blue-800 text-white py-1.5 px-3 rounded-lg text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    الفاتورة ({posNetTotal} {currency})
                  </span>
                </button>
              )}

              {isEmbeddedInAdmin && (
                <button
                  type="button"
                  onClick={toggleAdminFocusMode}
                  title={
                    isAdminFocusMode
                      ? 'إظهار القائمة الجانبية للوحة الإدارة'
                      : 'وضع ملء الشاشة (إخفاء قائمة الإدارة)'
                  }
                  className={`min-h-[36px] py-1.5 px-2.5 rounded-lg text-xs font-cairo font-semibold flex items-center gap-1.5 cursor-pointer transition border ${
                    isAdminFocusMode
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {isAdminFocusMode ? (
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  )}
                  <span className="hidden md:inline">
                    {isAdminFocusMode ? 'إظهار القائمة' : 'ملء الشاشة'}
                  </span>
                </button>
              )}

              {!isEmbeddedInAdmin && canSeeProfits && (
                <Link
                  href="/admin"
                  title="لوحة الإدارة"
                  className="min-h-[38px] py-1.5 px-3 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 flex items-center gap-1.5 transition"
                >
                  <span>الإدارة</span>
                  <ArrowRight className="w-3.5 h-3.5 rotate-180 shrink-0 text-slate-500" />
                </Link>
              )}

              {!isEmbeddedInAdmin && (
                <button
                  type="button"
                  onClick={handlePosLogout}
                  title="خروج الكاشير"
                  className="min-h-[38px] py-1.5 px-3 rounded-lg text-xs font-cairo font-bold bg-white hover:bg-rose-50 text-rose-700 border border-slate-300 hover:border-rose-200 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">خروج</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* =================================================================== */}
        {/* MAIN WORKSPACE CONTENT: SELLING PAGES (WITH RESIZABLE CART)         */}
        {/* =================================================================== */}
        <main className="flex-1 min-w-0 w-full px-3 sm:px-4 pt-2 space-y-2">
          {/* POS EMERGENCY OFFLINE QUEUE STATUS BANNER (DISMISSIBLE — Task 6) */}
          {showOfflineBanner && (
            <div className="bg-amber-50/95 text-amber-950 rounded-xl px-3 py-1.5 border border-amber-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="font-cairo font-bold text-[11px] sm:text-xs text-amber-950 truncate">
                  {!isOnline
                    ? 'وضع أوفلاين (البيع والطباعة مستمران محلياً — الترحيل تلقائي عند عودة الإنترنت)'
                    : `طابور الطوارئ: ${offlineQueueCount} فواتير محلية بانتظار المزامنة`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {offlineQueueCount > 0 && (
                  <button
                    type="button"
                    disabled={isSyncingOffline}
                    onClick={handleSyncOfflineQueue}
                    className="min-h-[28px] bg-[#231710] text-white hover:bg-[#3A271C] font-cairo font-bold text-[11px] px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncingOffline ? 'animate-spin' : ''}`} />
                    <span>{isSyncingOffline ? 'جارٍ المزامنة...' : `مزامنة الآن (${offlineQueueCount})`}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOfflineBannerDismissed(true)}
                  title="إخفاء شريط وضع الأوفلاين لتوسيع مساحة الشاشة"
                  className="p-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer transition"
                  aria-label="إغلاق تنبيه الأوفلاين"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Task 7: Mandatory Shift-Open Gate when Shift Mode is enabled & no open shift exists */}
          {isShiftGateLocked ? (
            <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border border-slate-200 shadow-lg p-6 space-y-4">
              <div className="text-center space-y-1.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="font-cairo font-black text-lg text-slate-900">
                  نظام الورديات مفعّل — افتح وردية للبدء
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  لا يمكن فتح الكاشير أو إصدار أي فاتورة إلا بعد فتح وردية باسم الموظف والمبلغ الافتتاحي بالدرج وكلمة المرور الخاصة به.
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setGateError('');
                  if (!gateEmpName.trim() && !gateEmpUsername.trim()) {
                    setGateError('يرجى إدخال اسم الموظف أو اسم المستخدم');
                    return;
                  }
                  if (!gateEmpPassword.trim()) {
                    setGateError('يرجى إدخال كلمة مرور الموظف للتحقق');
                    return;
                  }
                  const res = await handleOpenNewShift(
                    gateEmpName.trim() || posStaffDisplayName || gateEmpUsername.trim(),
                    gateShiftPeriod,
                    Math.max(0, Number(gateOpeningCash) || 0),
                    0,
                    undefined,
                    {
                      employeeUsername: gateEmpUsername.trim() || gateEmpName.trim(),
                      employeePassword: gateEmpPassword,
                    }
                  );
                  if (res?.ok) {
                    setGateEmpPassword('');
                    setGateError('');
                  } else if (res?.error) {
                    setGateError(res.error);
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">اسم الموظف في الوردية</label>
                  <input
                    type="text"
                    value={gateEmpName}
                    onChange={(e) => setGateEmpName(e.target.value)}
                    placeholder={posStaffDisplayName || 'اكتب اسم الموظف...'}
                    className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">اسم المستخدم / الكود</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={gateEmpUsername}
                      onChange={(e) => setGateEmpUsername(e.target.value)}
                      placeholder="مثال: cash"
                      className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">كلمة مرور الموظف</label>
                    <input
                      type="password"
                      dir="ltr"
                      value={gateEmpPassword}
                      onChange={(e) => setGateEmpPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      المبلغ الافتتاحي بالدرج ({currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={gateOpeningCash}
                      onChange={(e) => setGateOpeningCash(e.target.value)}
                      className="w-full min-h-[40px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-xs font-bold tabular-nums outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">فترة الوردية</label>
                    <select
                      value={gateShiftPeriod}
                      onChange={(e) =>
                        setGateShiftPeriod(
                          e.target.value as 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل'
                        )
                      }
                      className="w-full min-h-[40px] bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
                    >
                      <option value="الوردية الصباحية">الوردية الصباحية</option>
                      <option value="الوردية المسائية">الوردية المسائية</option>
                      <option value="وردية اليوم الكامل">وردية اليوم الكامل</option>
                    </select>
                  </div>
                </div>

                {gateError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-xs font-bold">
                    {gateError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={posLoading}
                  className="w-full min-h-[44px] bg-blue-700 hover:bg-blue-800 text-white font-cairo font-extrabold text-sm rounded-xl cursor-pointer transition disabled:opacity-50"
                >
                  {posLoading ? 'جارٍ التحقق وفتح الوردية...' : 'فتح الوردية والبدء في الكاشير'}
                </button>
              </form>
            </div>
          ) : isSellingPage ? (
            activePage === 'direct_sales' ? (
              /* RESIZABLE SPLIT: PRODUCTS CATALOG (RIGHT) + DRAG HANDLE + STICKY INVOICE PANEL (LEFT) */
              <div
                ref={splitContainerRef}
                className={`flex flex-col lg:flex-row gap-2.5 lg:gap-0 items-start ${
                  isDraggingSplit ? 'select-none cursor-ew-resize' : ''
                }`}
              >
                {/* RIGHT PANEL: Products Quick Catalog (Search -> Categories -> Weights -> Grid) */}
                <div
                  style={{ '--pos-catalog-w': `${catalogWidthPct}%` } as React.CSSProperties}
                  className="w-full lg:w-[var(--pos-catalog-w)] min-w-0 lg:pl-1.5"
                >
                  <PosDirectSalesPage
                    products={products}
                    categories={categories}
                    canSeeProfits={canSeeProfits}
                    onAddPosItem={addPosItem}
                    onPrintSticker={handleOpenStickerModal}
                    showToast={showToast}
                    playCashierBeep={playCashierBeep}
                    selectedCategoryId={selectedCategoryId}
                    onSelectCategoryId={setSelectedCategoryId}
                    enableWeightScale={featureFlags.enableWeightScale}
                    currencySymbol={currency}
                    prepMethods={posPrepMethods}
                    productAddons={posProductAddons}
                    canAddProduct={posRole === 'super_admin' || posRole === 'admin'}
                    onOpenQuickAddProduct={handleOpenQuickAddProductModal}
                    allowOutOfStockSale={effectiveAllowOutOfStockSale}
                  />
                </div>

                {/* CENTER INTERACTIVE DRAG-TO-RESIZE DIVIDER (Desktop lg+) */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="سحب لتغيير عرض منطقة المنتجات ومنطقة الفاتورة"
                  title="اسحب لتغيير عرض منطقة المنتجات والفاتورة — انقر مرتين للتوسيط 50/50"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsDraggingSplit(true);
                  }}
                  onDoubleClick={() => updateCatalogSplitPct(50)}
                  className={`hidden lg:flex flex-col items-center justify-center w-3 shrink-0 self-stretch cursor-ew-resize group z-20`}
                >
                  <div
                    className={`sticky top-1/2 -translate-y-1/2 w-2.5 h-20 rounded-full border flex items-center justify-center transition ${
                      isDraggingSplit
                        ? 'bg-[#231710] text-white border-[#231710] scale-110 shadow'
                        : 'bg-white text-[#8C7A6B] border-[#E0D5C6] group-hover:bg-[#231710] group-hover:text-white group-hover:border-[#231710]'
                    }`}
                  >
                    <GripVertical className="w-3 h-3" />
                  </div>
                </div>

                {/* LEFT PANEL (FIXED STICKY ON FULL-PAGE SCROLL): Live Invoice Register + Smart Checkout */}
                <div
                  style={{ '--pos-invoice-w': `${100 - catalogWidthPct}%` } as React.CSSProperties}
                  className={`w-full lg:w-[var(--pos-invoice-w)] min-w-0 lg:pr-1.5 lg:sticky ${
                    isEmbeddedInAdmin && !isAdminFocusMode ? 'lg:top-[64px]' : 'lg:top-[52px]'
                  } z-10`}
                >
                  <PosActiveInvoiceSidebar
                    posItems={posItems}
                    setPosItems={setPosItems}
                    posOrderType={posOrderType}
                    setPosOrderType={setPosOrderType}
                    chairNumber={chairNumber}
                    setChairNumber={setChairNumber}
                    customerPhone={customerPhone}
                    setCustomerPhone={setCustomerPhone}
                    customerName={customerName}
                    setCustomerName={setCustomerName}
                    deliveryAddress={deliveryAddress}
                    setDeliveryAddress={setDeliveryAddress}
                    invoiceNotes={invoiceNotes}
                    setInvoiceNotes={setInvoiceNotes}
                    cashierDiscount={cashierDiscount}
                    setCashierDiscount={setCashierDiscount}
                    couponCode={couponCode}
                    setCouponCode={setCouponCode}
                    couponDiscount={couponValidation.discountAmount}
                    couponError={couponValidation.error}
                    coupons={activeCouponsList}
                    useVipWallet={useVipWallet}
                    setUseVipWallet={setUseVipWallet}
                    paymentMethod={paymentMethod}
                    setPaymentMethod={setPaymentMethod}
                    paymentSplits={paymentSplits}
                    setPaymentSplits={setPaymentSplits}
                    paymentReference={paymentReference}
                    setPaymentReference={setPaymentReference}
                    cashTenderedInput={cashTenderedInput}
                    setCashTenderedInput={setCashTenderedInput}
                    matchedVipMember={matchedVipMember}
                    creditConfig={creditConfig}
                    taxConfig={taxConfig}
                    posTaxAmount={posTaxBreakdown.taxAmount}
                    onCollectCustomerDebt={handleCollectCustomerDebt}
                    posSubtotal={posSubtotal}
                    posShipping={posShipping}
                    vipWalletRedeemable={vipWalletRedeemable}
                    posNetTotal={posNetTotal}
                    posRawCostTotal={posRawCostTotal}
                    posNetProfit={posNetProfit}
                    posProfitMargin={posProfitMargin}
                    posVipCashbackEarned={posVipCashbackEarned}
                    changeDue={changeDue}
                    canSeeProfits={canSeeProfits}
                    posLoading={posLoading}
                    onCompleteInvoice={handleCompletePosInvoice}
                    onPrintItemSticker={handleOpenStickerModal}
                    heldInvoices={heldInvoices}
                    onHoldCurrentInvoice={handleHoldCurrentInvoice}
                    onRestoreHeldInvoice={handleRestoreHeldInvoice}
                    onDeleteHeldInvoice={handleDeleteHeldInvoice}
                    cartWidth={cartWidth}
                    onChangeCartWidth={handleChangeCartWidth}
                    embeddedInAdmin={isEmbeddedInAdmin && !isAdminFocusMode}
                    hasOfflineBanner={showOfflineBanner}
                    showWhatsappChannel={featureFlags.showWhatsappPosChannel !== false}
                    showGlassBarChannel={featureFlags.showGlassBarPosChannel !== false}
                    showVipClub={featureFlags.enableVipWallet !== false}
                    onScanCode={handleManualOrInputScan}
                    lastScanNotice={lastScanNotice}
                    currencySymbol={currency}
                    vipMinOrder={settings?.vipMinOrderForCashback || 150}
                    requireElectronicPaymentRef={requireElectronicPaymentRef}
                    onRequestManualDiscount={() => {
                      setDraftManualDiscount(cashierDiscount > 0 ? String(cashierDiscount) : '');
                      setDraftManualDiscountReason(manualDiscountReason || '');
                      setShowManualDiscountModal(true);
                    }}
                    onItemRemovedFromCart={(removed) =>
                      logPosException(
                        'cart_item_removed',
                        `حذف صنف «${removed.productName}» (${removed.quantity}× ${removed.unitPrice} ${currency}) من السلة`,
                        removed.unitPrice * removed.quantity
                      )
                    }
                  />
                </div>
              </div>
            ) : (
              /* BOXES & COFFEE BLEND TOUCH STUDIOS (RIGHT) + STICKY REGISTER (LEFT) */
              <div className="flex flex-col lg:flex-row gap-3 items-start">
                <div className="flex-1 min-w-0 w-full">
                  {activePage === 'boxes' && (
                    <PosBoxesPage
                      products={products}
                      promotions={promotions}
                      canSeeProfits={canSeeProfits}
                      onAddPosItem={addPosItem}
                      onPrintSticker={handleOpenStickerModal}
                      showToast={showToast}
                      boxTab={boxTab}
                      onChangeBoxTab={setBoxTab}
                    />
                  )}

                  {activePage === 'coffee_blend' && (
                    <PosCoffeeBlendPage
                      products={products}
                      canSeeProfits={canSeeProfits}
                      onAddPosItem={addPosItem}
                      onPrintSticker={handleOpenStickerModal}
                      showToast={showToast}
                      coffeeTab={coffeeTab}
                      onChangeCoffeeTab={setCoffeeTab}
                    />
                  )}
                </div>

                <div
                  className={`w-full lg:w-[44%] lg:shrink-0 min-w-0 lg:sticky ${
                    isEmbeddedInAdmin && !isAdminFocusMode ? 'lg:top-[64px]' : 'lg:top-[52px]'
                  } z-10`}
                >
                  <PosActiveInvoiceSidebar
                    posItems={posItems}
                    setPosItems={setPosItems}
                    posOrderType={posOrderType}
                    setPosOrderType={setPosOrderType}
                    chairNumber={chairNumber}
                    setChairNumber={setChairNumber}
                    customerPhone={customerPhone}
                    setCustomerPhone={setCustomerPhone}
                    customerName={customerName}
                    setCustomerName={setCustomerName}
                    deliveryAddress={deliveryAddress}
                    setDeliveryAddress={setDeliveryAddress}
                    invoiceNotes={invoiceNotes}
                    setInvoiceNotes={setInvoiceNotes}
                    cashierDiscount={cashierDiscount}
                    setCashierDiscount={setCashierDiscount}
                    couponCode={couponCode}
                    setCouponCode={setCouponCode}
                    couponDiscount={couponValidation.discountAmount}
                    couponError={couponValidation.error}
                    coupons={activeCouponsList}
                    useVipWallet={useVipWallet}
                    setUseVipWallet={setUseVipWallet}
                    paymentMethod={paymentMethod}
                    setPaymentMethod={setPaymentMethod}
                    paymentSplits={paymentSplits}
                    setPaymentSplits={setPaymentSplits}
                    paymentReference={paymentReference}
                    setPaymentReference={setPaymentReference}
                    cashTenderedInput={cashTenderedInput}
                    setCashTenderedInput={setCashTenderedInput}
                    matchedVipMember={matchedVipMember}
                    creditConfig={creditConfig}
                    taxConfig={taxConfig}
                    posTaxAmount={posTaxBreakdown.taxAmount}
                    onCollectCustomerDebt={handleCollectCustomerDebt}
                    posSubtotal={posSubtotal}
                    posShipping={posShipping}
                    vipWalletRedeemable={vipWalletRedeemable}
                    posNetTotal={posNetTotal}
                    posRawCostTotal={posRawCostTotal}
                    posNetProfit={posNetProfit}
                    posProfitMargin={posProfitMargin}
                    posVipCashbackEarned={posVipCashbackEarned}
                    changeDue={changeDue}
                    canSeeProfits={canSeeProfits}
                    posLoading={posLoading}
                    onCompleteInvoice={handleCompletePosInvoice}
                    onPrintItemSticker={handleOpenStickerModal}
                    heldInvoices={heldInvoices}
                    onHoldCurrentInvoice={handleHoldCurrentInvoice}
                    onRestoreHeldInvoice={handleRestoreHeldInvoice}
                    onDeleteHeldInvoice={handleDeleteHeldInvoice}
                    cartWidth={cartWidth}
                    onChangeCartWidth={handleChangeCartWidth}
                    embeddedInAdmin={isEmbeddedInAdmin && !isAdminFocusMode}
                    hasOfflineBanner={showOfflineBanner}
                    showWhatsappChannel={featureFlags.showWhatsappPosChannel !== false}
                    showGlassBarChannel={featureFlags.showGlassBarPosChannel !== false}
                    showVipClub={featureFlags.enableVipWallet !== false}
                    onScanCode={handleManualOrInputScan}
                    lastScanNotice={lastScanNotice}
                    currencySymbol={currency}
                    vipMinOrder={settings?.vipMinOrderForCashback || 150}
                    requireElectronicPaymentRef={requireElectronicPaymentRef}
                    onRequestManualDiscount={() => {
                      setDraftManualDiscount(cashierDiscount > 0 ? String(cashierDiscount) : '');
                      setDraftManualDiscountReason(manualDiscountReason || '');
                      setShowManualDiscountModal(true);
                    }}
                    onItemRemovedFromCart={(removed) =>
                      logPosException(
                        'cart_item_removed',
                        `حذف صنف «${removed.productName}» (${removed.quantity}× ${removed.unitPrice} ${currency}) من السلة`,
                        removed.unitPrice * removed.quantity
                      )
                    }
                  />
                </div>
              </div>
            )
          ) : (
            /* FULL-WIDTH WORKSPACE FOR INVOICES TABLE, SHIFT SUMMARY & ONLINE ORDERS */
            <div>
              {activePage === 'invoices_table' && (
                <PosInvoicesTablePage
                  recentPosOrders={recentPosOrders}
                  onlineQueueOrders={onlineQueueOrders}
                  posShifts={posShifts}
                  activeShift={activeShift}
                  posReturns={posReturns}
                  canSeeProfits={canSeeProfits}
                  requireManagerPin={!canSeeProfits}
                  onReprintOrder={handleOpenOrderReceiptModal}
                  onPrintReturnReceipt={handleOpenReturnReceiptModal}
                  onCreateReturn={handleCreatePosReturn}
                  onCorrectPaymentMethod={handleCorrectPaymentMethod}
                  initialReturnOrder={initialReturnOrder}
                  onClearInitialReturnOrder={() => setInitialReturnOrder(null)}
                  onRefresh={() => fetchPosData()}
                  sourceFilter={invoiceSourceFilter}
                  onChangeSourceFilter={setInvoiceSourceFilter}
                />
              )}

              {activePage === 'shift_summary' && (
                <PosShiftSummaryPage
                  activeShift={activeShift}
                  openShifts={openShifts}
                  posRegisters={posRegisters}
                  selectedRegisterId={selectedRegisterId}
                  onSelectRegisterId={handleSelectRegisterId}
                  posShifts={posShifts}
                  posExpenses={posExpenses}
                  canSeeProfits={canSeeProfits}
                  enableBlindShiftClose={blindCloseActive}
                  suggestedOpeningFloat={suggestedOpeningFloat}
                  maxCashierExpenseWithoutPin={maxCashierExpenseWithoutPin}
                  expenseCategories={posExpenseCategories}
                  posLoading={posLoading}
                  defaultCashierName={posStaffDisplayName || undefined}
                  requireEmployeeCredentials={effectivePosWorkMode === 'shift'}
                  onOpenNewShift={handleOpenNewShift}
                  onCloseShift={handleCloseShift}
                  onAddExpense={async (title, amount, category) => {
                    await handleAddExpense(title, amount, category);
                  }}
                  onCashMovement={handleCashMovement}
                  onPrintShiftZReport={handleOpenShiftZReportModal}
                />
              )}

              {activePage === 'online_orders' && (
                <PosOnlineOrdersPage
                  onlineQueueOrders={onlineQueueOrders}
                  onUpdateOrderStatus={handleUpdateOnlineOrderStatus}
                  onPrintOrderReceipt={handleOpenOrderReceiptModal}
                  onPrintPrepTicket={handleOpenPrepTicketModal}
                  onPrintSticker={handleOpenStickerModal}
                  onRefresh={() => fetchPosData()}
                  playCashierBeep={playCashierBeep}
                  deliveryFilter={onlineDeliveryFilter}
                  onChangeDeliveryFilter={setOnlineDeliveryFilter}
                  availableRiders={availableRiders}
                  onAssignRider={handleAssignOnlineOrderRider}
                  onSettleRiderCod={handleSettleRiderCod}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* ===================================================================== */}
      {/* QUICK ADD PRODUCT MODAL DIRECTLY FROM CASHIER POS                     */}
      {/* ===================================================================== */}
      {showQuickAddProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuickProduct}
            className="bg-white rounded-2xl max-w-md w-full p-5 border border-[#E8E0D5] shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <div>
                <h3 className="font-cairo font-bold text-sm text-[#231710]">
                  إضافة منتج جديد من الكاشير
                </h3>
                <p className="text-[11px] text-[#6B5B4E]">
                  يُضاف فوراً للكتالوج ويظهر للبيع في نفس اللحظة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAddProduct(false)}
                className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#231710] mb-1">اسم المنتج</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickProdName}
                  onChange={(e) => setQuickProdName(e.target.value)}
                  placeholder="مثال: لوز محمص جامبو أو علبة شوكولاتة"
                  className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">نوع البيع</label>
                  <div className="grid grid-cols-2 gap-1 bg-[#FAF6F0] p-1 rounded-xl border border-[#E8E0D5]">
                    <button
                      type="button"
                      onClick={() => setQuickProdSellingMode('weight')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        quickProdSellingMode === 'weight'
                          ? 'bg-[#231710] text-white'
                          : 'text-[#6B5A4E]'
                      }`}
                    >
                      بالوزن (ميزان)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickProdSellingMode('unit')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        quickProdSellingMode === 'unit'
                          ? 'bg-[#231710] text-white'
                          : 'text-[#6B5A4E]'
                      }`}
                    >
                      بالقطعة (QR)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">القسم</label>
                  <select
                    value={quickProdCategoryId}
                    onChange={(e) => setQuickProdCategoryId(e.target.value)}
                    className="w-full min-h-[38px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {formatCategoryName(cat.name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">
                    {quickProdSellingMode === 'unit' ? `سعر القطعة (${currency})` : `سعر الكيلو (${currency})`}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.5"
                    value={quickProdPrice}
                    onChange={(e) => setQuickProdPrice(e.target.value)}
                    placeholder="250"
                    className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold tabular-nums outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">
                    التكلفة (اختياري)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={quickProdCost}
                    onChange={(e) => setQuickProdCost(e.target.value)}
                    placeholder="تلقائي"
                    className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs tabular-nums outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">
                    {quickProdSellingMode === 'unit' ? 'المخزون (قطعة)' : 'المخزون (كجم)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={quickProdStock}
                    onChange={(e) => setQuickProdStock(e.target.value)}
                    className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-2.5 py-2 text-xs font-bold tabular-nums outline-none"
                  />
                </div>
              </div>

              {quickProdSellingMode === 'unit' && (
                <div>
                  <label className="block text-xs font-bold text-[#231710] mb-1">
                    مسمى العبوة (قطعة / علبة / برطمان / كيس)
                  </label>
                  <input
                    type="text"
                    value={quickProdUnitLabel}
                    onChange={(e) => setQuickProdUnitLabel(e.target.value)}
                    placeholder="قطعة"
                    className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#231710] mb-1">
                  كود الباركود أو QR الخاص بالمنتج (امسحه مباشرة هنا أو اتركه فارغاً)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={quickProdBarcode}
                  onChange={(e) => setQuickProdBarcode(e.target.value)}
                  placeholder="امسح كود القطعة أو اكتب الكود يدوياً..."
                  className="w-full bg-[#FAF6F0] focus:bg-white border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-mono outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
              <button
                type="button"
                onClick={() => setShowQuickAddProduct(false)}
                className="px-4 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE6D8] text-xs font-bold text-[#6B5A4E] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={quickProdSaving}
                className="px-5 py-2 rounded-xl bg-[#3B6E4C] hover:bg-[#2f5a3d] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{quickProdSaving ? 'جاري الحفظ...' : 'حفظ وإضافة للكاشير'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MANUAL CASHIER DISCOUNT MODAL (REQUIRES MANAGER PIN FOR CASHIERS) */}
      {showManualDiscountModal && (
        <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = Math.max(0, Math.min(posSubtotal, Number(draftManualDiscount) || 0));
              const reason = draftManualDiscountReason.trim() || 'خصم استثنائي معتمد من المدير';
              if (val <= 0) {
                setCashierDiscount(0);
                setApprovedDiscountPin('');
                setManualDiscountReason('');
                setShowManualDiscountModal(false);
                return;
              }
              setShowManualDiscountModal(false);
              if (canSeeProfits) {
                setCashierDiscount(val);
                setManualDiscountReason(reason);
                showToast(`تم تطبيق خصم ${val} ${currency} على الفاتورة`);
                return;
              }
              setPosPinError(null);
              setPosPinChallenge({
                title: `اعتماد خصم يدوي (${val} ${currency})`,
                subtitle: `السبب: ${reason} — أدخل كود المدير السري لاعتماد الخصم على هذه الفاتورة.`,
                actionLabel: 'اعتماد الخصم',
                onVerify: async (pin) => {
                  try {
                    const res = await fetch('/api/pos', {
                      method: 'POST',
                      headers: getPosAuthHeaders(),
                      body: JSON.stringify({ action: 'verify_manager_pin', pin }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.valid) {
                      return { ok: false, error: data.error || 'كود المدير غير صحيح' };
                    }
                    setCashierDiscount(val);
                    setApprovedDiscountPin(pin);
                    setManualDiscountReason(reason);
                    showToast(`تم اعتماد خصم ${val} ${currency} بكود المدير`);
                    return { ok: true };
                  } catch {
                    return { ok: false, error: 'تعذر التحقق من كود المدير' };
                  }
                },
              });
            }}
            className="bg-white rounded-2xl max-w-sm w-full p-5 border border-[#E8E0D5] shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <h3 className="font-cairo font-bold text-sm text-[#231710]">
                طلب خصم يدوي استثنائي على الفاتورة
              </h3>
              <button
                type="button"
                onClick={() => setShowManualDiscountModal(false)}
                className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                قيمة الخصم ({currency}) — الحد الأقصى {posSubtotal} {currency}
              </label>
              <input
                type="number"
                min={0}
                max={posSubtotal}
                step="0.5"
                autoFocus
                value={draftManualDiscount}
                onChange={(e) => setDraftManualDiscount(e.target.value)}
                placeholder="0"
                className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-sm font-bold tabular-nums outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                سبب الخصم (يُوثق في سجل الرقابة)
              </label>
              <input
                type="text"
                value={draftManualDiscountReason}
                onChange={(e) => setDraftManualDiscountReason(e.target.value)}
                placeholder="مثال: عميل دائم / تعويض فرق وزن..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-medium outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] bg-[#D4AF37] hover:bg-[#C69F2C] text-[#231710] font-cairo font-bold text-xs rounded-xl cursor-pointer transition"
            >
              {canSeeProfits ? 'تطبيق الخصم مباشرة' : 'المتابعة لإدخال كود المدير'}
            </button>
          </form>
        </div>
      )}

      {/* MANUAL CASH DRAWER OPEN REASON MODAL */}
      {showManualDrawerReasonModal && (
        <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const reason = manualDrawerReason.trim();
              if (!reason) {
                showToast('يرجى تحديد سبب فتح الدرج يدوياً');
                return;
              }
              setShowManualDrawerReasonModal(false);
              if (canSeeProfits) {
                const res = await executeManualDrawerOpen(reason);
                if (!res.ok) showToast('تعذر فتح الدرج', res.error);
                return;
              }
              setPosPinError(null);
              setPosPinChallenge({
                title: 'اعتماد فتح درج الكاشير يدوياً (No-Sale)',
                subtitle: `السبب المسجل: ${reason} — يُوثق فوراً في سجل الرقابة.`,
                actionLabel: 'فتح الدرج الآن',
                onVerify: async (pin) => await executeManualDrawerOpen(reason, pin),
              });
            }}
            className="bg-white rounded-2xl max-w-sm w-full p-5 border border-[#E8E0D5] shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-2.5">
              <h3 className="font-cairo font-bold text-sm text-[#231710]">
                فتح درج الكاشير يدوياً بدون بيع (موثق)
              </h3>
              <button
                type="button"
                onClick={() => setShowManualDrawerReasonModal(false)}
                className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 text-[#231710] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['فك عملة لعميل', 'مراجعة عهدة الدرج', 'تسليم فكة للمندوب'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setManualDrawerReason(preset)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    manualDrawerReason === preset
                      ? 'bg-[#231710] text-white border-[#231710]'
                      : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={manualDrawerReason}
              onChange={(e) => setManualDrawerReason(e.target.value)}
              placeholder="اكتب سبب فتح الدرج يدوياً..."
              className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] rounded-xl px-3 py-2 text-xs font-medium outline-none"
            />
            <button
              type="submit"
              className="w-full min-h-[42px] bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-xs rounded-xl cursor-pointer transition"
            >
              {canSeeProfits ? 'فتح الدرج وتوثيق العملية' : 'المتابعة لإدخال كود المدير'}
            </button>
          </form>
        </div>
      )}

      {/* QUICK CASHIER SCREEN LOCK OVERLAY (Ctrl+L) */}
      {posScreenLocked && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[120] bg-[#160E09]/95 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const pwd = unlockPassword.trim();
              if (!pwd) {
                setUnlockError('يرجى إدخال كلمة المرور لفتح شاشة الكاشير');
                return;
              }
              setUnlockLoading(true);
              setUnlockError('');
              try {
                const resolvedUnlockUser =
                  unlockUsername.trim() ||
                  posStaffUsername.trim() ||
                  posLoginUsername.trim() ||
                  (posRole === 'super_admin' || posRole === 'admin' ? 'admin' : 'cash');
                const res = await fetch('/api/admin/login', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    username: resolvedUnlockUser,
                    password: pwd,
                  }),
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && (data.success || data.authenticated)) {
                  setPosScreenLocked(false);
                  setUnlockPassword('');
                  setUnlockError('');
                } else {
                  setUnlockError(data.error || 'بيانات الدخول غير صحيحة');
                }
              } catch {
                setUnlockError('تعذر التحقق من كلمة المرور حالياً');
              } finally {
                setUnlockLoading(false);
              }
            }}
            className="w-full max-w-sm bg-white rounded-3xl border border-[#E8E0D5] shadow-2xl p-6 space-y-4 text-right"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#231710] text-amber-400 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-cairo font-black text-base text-[#231710]">
                  شاشة الكاشير مقفلة مؤقتاً
                </h3>
                <p className="text-xs text-[#6B5B4F]">
                  الفاتورة الحالية ({posItems.length} صنف) والوردية محفوظة بأمان
                </p>
              </div>
            </div>

            {unlockError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {unlockError}
              </div>
            )}

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#6B5B4F] mb-1">
                  اسم المستخدم (اختياري)
                </label>
                <input
                  type="text"
                  value={unlockUsername}
                  onChange={(e) => setUnlockUsername(e.target.value)}
                  placeholder={posStaffUsername || posLoginUsername || 'cash'}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-[#231710]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B5B4F] mb-1">
                  كلمة المرور لفتح الشاشة
                </label>
                <input
                  type="password"
                  autoFocus
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[42px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-sm font-bold outline-none focus:border-[#231710]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={unlockLoading}
              className="w-full min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-60 text-white font-cairo font-black text-sm rounded-xl cursor-pointer transition"
            >
              {unlockLoading ? 'جارٍ التحقق...' : 'فتح شاشة الكاشير'}
            </button>
          </form>
        </div>
      )}

      {/* UNIFIED MANAGER PIN MODAL FOR SENSITIVE POS OVERRIDES */}
      <ManagerPinModal
        isOpen={Boolean(posPinChallenge)}
        title={posPinChallenge?.title}
        subtitle={posPinChallenge?.subtitle}
        actionLabel={posPinChallenge?.actionLabel}
        errorMessage={posPinError}
        loading={posPinLoading}
        onClose={() => {
          setPosPinChallenge(null);
          setPosPinError(null);
        }}
        onConfirm={async (pin) => {
          if (!posPinChallenge) return;
          setPosPinLoading(true);
          setPosPinError(null);
          const result = await posPinChallenge.onVerify(pin);
          setPosPinLoading(false);
          if (result.ok) {
            setPosPinChallenge(null);
            setPosPinError(null);
          } else {
            setPosPinError(result.error || 'كود المدير غير صحيح — يرجى المحاولة مرة أخرى');
          }
        }}
      />

      {/* ===================================================================== */}
      {/* SUPERMARKET 80MM THERMAL RECEIPT, Z-REPORT, RETURN & 58MM STICKER     */}
      {/* ===================================================================== */}
      {(printedOrder ||
        printedReturn ||
        stickerPreviewItem ||
        (printMode === 'zreport' && (printedShift || activeShift))) && (
        <SupermarketReceiptModal
          order={printedOrder}
          returnRecord={printedReturn}
          sticker={stickerPreviewItem}
          shift={printMode === 'zreport' ? printedShift || activeShift : null}
          mode={printMode}
          settings={settings}
          autoPrintOnMount={isPosAutoPrint || Boolean(settings?.enableDirectEscPosPrint)}
          showProfit={canSeeProfits}
          isReprint={printedOrderIsReprint}
          canManualDrawerOpen={canSeeProfits}
          onRequestManualDrawerOpen={handleRequestManualDrawerOpen}
          onReprintPrinted={handleReprintPrinted}
          onClose={() => {
            setPrintedOrder(null);
            setPrintedOrderIsReprint(false);
            setPrintedReturn(null);
            setStickerPreviewItem(null);
            setPrintedShift(null);
            if (printMode === 'zreport' || printMode === 'return') setPrintMode('receipt');
            setTimeout(() => {
              const input = document.getElementById('pos-barcode-input') as HTMLInputElement | null;
              if (input) input.focus();
            }, 60);
          }}
        />
      )}
    </div>
  );
}
