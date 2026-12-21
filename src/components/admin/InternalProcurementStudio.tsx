'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Scale,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Package,
  PackagePlus,
  Sparkles,
  Gift,
  X,
} from 'lucide-react';
import {
  Category,
  Order,
  Product,
  SupplierRecord,
  SupplyInvoice,
  SupplyNewProductSpec,
} from '@/types/store';
import { useStore } from '@/context/StoreContext';
import { isAppOfflineNow, isLikelyOfflineError, markNetworkConnectivityState } from '@/lib/offline-data-cache';
import { enqueueAdminOfflineMutation } from '@/lib/admin-offline-outbox';
import { triggerDesktopCashDrawerAutoOpen } from '@/lib/desktop-cash-drawer';
import { getProductStockUnitLabel, isUnitProduct } from '@/lib/pricing';
import ShortagePurchaseOrderPanel from '@/features/procurement/ShortagePurchaseOrderPanel';
import SuppliersDirectoryPanel from '@/features/procurement/SuppliersDirectoryPanel';
import SupplyProductSearchSelect from '@/features/procurement/SupplyProductSearchSelect';
import SupplyInvoicePricingFooter from '@/features/procurement/SupplyInvoicePricingFooter';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';
import QuickNewSupplyProductModal, {
  type QuickNewSupplyProductResult,
} from '@/features/procurement/QuickNewSupplyProductModal';
import SupplyInvoicesExcelBar from '@/features/procurement/SupplyInvoicesExcelBar';
import type { TrafficProductRow } from '@/features/procurement/shortage-po-export';

interface DraftLine {
  productId: string;
  quantity: number;
  actualScaleQty: string;
  unitCost: number;
  isGift?: boolean;
  isNewProduct?: boolean;
  newProductSpec?: SupplyNewProductSpec;
}

interface InternalProcurementStudioProps {
  products: Product[];
  categories?: Category[];
  orders?: Order[];
  supplyInvoices: SupplyInvoice[];
  suppliers?: SupplierRecord[];
  storeName?: string;
  currency?: string;
  canCreate?: boolean;
  onCreated: () => void;
  onSuppliersUpdated?: () => void;
}

export default function InternalProcurementStudio({
  products,
  categories: categoriesProp,
  orders = [],
  supplyInvoices,
  suppliers: suppliersProp = [],
  storeName = 'محمصة حفصة للبن والمكسرات',
  currency = 'ج.م',
  canCreate = true,
  onCreated,
  onSuppliersUpdated,
}: InternalProcurementStudioProps) {
  const { storeData } = useStore();
  const effectiveCategories = useMemo(
    () => (categoriesProp && categoriesProp.length > 0 ? categoriesProp : storeData?.categories || []),
    [categoriesProp, storeData?.categories]
  );
  const [showReceiptForm, setShowReceiptForm] = useState(false);
  const [showTrafficMonitor, setShowTrafficMonitor] = useState(false);
  const [showSuppliersPanel, setShowSuppliersPanel] = useState(false);
  const [quickAddModal, setQuickAddModal] = useState<{
    open: boolean;
    targetIdx: number | null;
    initialName: string;
  }>({ open: false, targetIdx: null, initialName: '' });

  // Live dynamic Suppliers table (100% from DB, zero hardcoded company names)
  const [localSuppliers, setLocalSuppliers] = useState<SupplierRecord[]>(suppliersProp);
  useEffect(() => {
    setLocalSuppliers(suppliersProp);
  }, [suppliersProp]);

  const activeSuppliers = useMemo(
    () => localSuppliers.filter((s) => s.active !== false),
    [localSuppliers]
  );

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    () => activeSuppliers[0]?.id || ''
  );
  const [supplierName, setSupplierName] = useState<string>(
    () => activeSuppliers[0]?.name || ''
  );
  const [newSupplierMode, setNewSupplierMode] = useState<boolean>(
    () => activeSuppliers.length === 0
  );

  // Keep selected supplier synced when suppliers load or update dynamically
  useEffect(() => {
    if (newSupplierMode) return;
    if (activeSuppliers.length === 0) {
      setSelectedSupplierId('');
      setSupplierName('');
      return;
    }
    const existing = activeSuppliers.find((s) => s.id === selectedSupplierId);
    if (existing) {
      if (supplierName !== existing.name) setSupplierName(existing.name);
    } else {
      setSelectedSupplierId(activeSuppliers[0].id);
      setSupplierName(activeSuppliers[0].name);
    }
  }, [activeSuppliers, selectedSupplierId, newSupplierMode, supplierName]);

  const selectedSupplierRecord = useMemo(
    () => activeSuppliers.find((s) => s.id === selectedSupplierId) || null,
    [activeSuppliers, selectedSupplierId]
  );
  const [autoApprove, setAutoApprove] = useState(true);
  const [notes, setNotes] = useState('');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxRatePercent, setTaxRatePercent] = useState<number>(0);
  const [lines, setLines] = useState<DraftLine[]>(() => {
    const first = products[0];
    return first
      ? [
          {
            productId: first.id,
            quantity: isUnitProduct(first) ? 10 : 5,
            actualScaleQty: '',
            unitCost:
              (isUnitProduct(first) ? first.unitCost : first.costPerKg) ??
              Math.round((first.pricePerKg || 300) * 0.65),
          },
        ]
      : [];
  });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Auto-dismiss creation banner after 6s or when invoices list updates (prevents stale pending banner after approval)
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 6000);
    return () => clearTimeout(t);
  }, [feedback]);

  // Burn-rate (<4 days) & 10-day freshness traffic-light analysis
  const trafficRows = useMemo(() => {
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    const consumedMap = new Map<string, number>();

    for (const ord of orders) {
      if (ord.status === 'cancelled') continue;
      const t = new Date(ord.createdAt).getTime();
      if (Number.isNaN(t) || t < thirtyDaysAgo) continue;
      for (const it of ord.items || []) {
        const prod = products.find((p) => p.id === it.productId);
        if (!prod) continue;
        const unit = isUnitProduct(prod);
        const qty = unit
          ? it.quantity || 1
          : ((it.customWeightGrams || 250) * (it.quantity || 1)) / 1000;
        consumedMap.set(prod.id, (consumedMap.get(prod.id) || 0) + qty);
      }
    }

    return products.map((prod) => {
      const unit = isUnitProduct(prod);
      const unitLabel = getProductStockUnitLabel(prod);
      const stock = typeof prod.stockKg === 'number' ? Math.max(0, prod.stockKg) : 0;
      const consumed30d = consumedMap.get(prod.id) || 0;
      const dailyRate = consumed30d > 0 ? consumed30d / 30 : unit ? 1 : 0.75;
      const daysRemaining = dailyRate > 0 ? Math.round((stock / dailyRate) * 10) / 10 : 999;

      const stockStatus: 'critical' | 'warning' | 'safe' =
        stock <= 0 || daysRemaining < 4
          ? 'critical'
          : daysRemaining <= 7 || stock <= 5
            ? 'warning'
            : 'safe';

      const lastDateMs = prod.lastRestockedAt ? new Date(prod.lastRestockedAt).getTime() : NaN;
      const daysSinceRestock = Number.isNaN(lastDateMs)
        ? null
        : Math.max(0, Math.floor((now - lastDateMs) / (24 * 60 * 60 * 1000)));
      const freshnessStatus: 'rotate' | 'fresh' =
        daysSinceRestock !== null && daysSinceRestock >= 10 ? 'rotate' : 'fresh';

      const suggestedOrderQty = unit
        ? Math.max(5, Math.ceil(dailyRate * 14 - stock))
        : Math.max(5, Math.ceil((dailyRate * 14 - stock) * 2) / 2);

      const lastCost =
        prod.lastPurchaseCostPerKg ??
        (unit ? prod.unitCost ?? prod.costPerKg : prod.costPerKg) ??
        0;

      const row: TrafficProductRow = {
        prod,
        unitLabel,
        stock,
        daysRemaining,
        stockStatus,
        daysSinceRestock,
        freshnessStatus,
        suggestedOrderQty,
        lastCost,
      };
      return row;
    });
  }, [products, orders]);

  const criticalItems = useMemo(
    () => trafficRows.filter((r) => r.stockStatus === 'critical'),
    [trafficRows]
  );
  const warningItems = useMemo(
    () => trafficRows.filter((r) => r.stockStatus === 'warning'),
    [trafficRows]
  );
  const staleFreshnessItems = useMemo(
    () => trafficRows.filter((r) => r.freshnessStatus === 'rotate'),
    [trafficRows]
  );

  // Live variance & >5% price hike analysis for draft invoice lines
  const analyzedLines = useMemo(() => {
    return lines.map((ln) => {
      const prod = ln.isNewProduct ? undefined : products.find((p) => p.id === ln.productId);
      const unit = ln.isNewProduct
        ? ln.newProductSpec?.sellingMode === 'unit'
        : isUnitProduct(prod);
      const unitLabel = ln.isNewProduct
        ? unit
          ? ln.newProductSpec?.unitLabel || 'قطعة'
          : 'كجم'
        : getProductStockUnitLabel(prod);
      const prevCost = ln.isNewProduct
        ? 0
        : (prod?.lastPurchaseCostPerKg ??
            (unit ? prod?.unitCost ?? prod?.costPerKg : prod?.costPerKg) ??
            0);
      const effectiveCost = ln.isGift ? 0 : ln.unitCost;
      const priceChangePct =
        !ln.isGift && prevCost > 0 && effectiveCost > 0
          ? Math.round(((effectiveCost - prevCost) / prevCost) * 1000) / 10
          : 0;
      const parsedScale = ln.actualScaleQty.trim() !== '' ? Number(ln.actualScaleQty) : null;
      const variance =
        parsedScale !== null && Number.isFinite(parsedScale)
          ? Math.round((parsedScale - ln.quantity) * 1000) / 1000
          : null;
      const effectiveQty = parsedScale !== null && Number.isFinite(parsedScale) ? parsedScale : ln.quantity;
      const lineTotal = ln.isGift ? 0 : Math.round(effectiveQty * effectiveCost * 100) / 100;
      return {
        ...ln,
        prod,
        unit,
        unitLabel,
        prevCost,
        priceChangePct,
        isPriceHikeOver5: !ln.isGift && priceChangePct > 5,
        variance,
        lineTotal,
      };
    });
  }, [lines, products]);

  const handleConfirmQuickNewProduct = (res: QuickNewSupplyProductResult) => {
    const existingLine =
      quickAddModal.targetIdx !== null ? lines[quickAddModal.targetIdx] : null;
    const nextLine: DraftLine = {
      productId:
        existingLine?.isNewProduct && existingLine.productId
          ? existingLine.productId
          : `new-sup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      quantity: res.quantity,
      actualScaleQty: res.actualScaleQty,
      unitCost: res.unitCost,
      isNewProduct: true,
      newProductSpec: res.spec,
    };
    setLines((prev) =>
      quickAddModal.targetIdx !== null
        ? prev.map((row, i) => (i === quickAddModal.targetIdx ? nextLine : row))
        : [...prev, nextLine]
    );
    setQuickAddModal({ open: false, targetIdx: null, initialName: '' });
  };

  const draftSubtotal = analyzedLines.reduce((s, r) => s + r.lineTotal, 0);
  const giftLinesCount = analyzedLines.filter((r) => r.isGift).length;
  const draftPricing = computeSupplyInvoiceTotals({
    subtotalAmount: draftSubtotal,
    discountType,
    discountValue,
    taxRatePercent,
  });
  const draftGrandTotal = draftPricing.totalAmount;
  const priceHikeLines = analyzedLines.filter((r) => r.isPriceHikeOver5);

  const handleSubmitInternalReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierName.trim() || analyzedLines.length === 0) {
      setFeedback({ type: 'error', text: 'يرجى تحديد اسم المورد وإضافة صنف واحد على الأقل' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const resolvedSupplierName = newSupplierMode
      ? supplierName.trim()
      : (selectedSupplierRecord?.name || supplierName).trim();
    const resolvedSupplierId = newSupplierMode
      ? undefined
      : selectedSupplierRecord?.id || undefined;
    const requestBody = {
      supplierName: resolvedSupplierName,
      ...(resolvedSupplierId ? { supplierId: resolvedSupplierId } : {}),
      autoApprove,
      notes: notes.trim(),
      discountType,
      discountValue,
      taxRatePercent,
      items: analyzedLines.map((ln) => ({
        productId: ln.productId,
        productName: ln.newProductSpec?.name || ln.prod?.name,
        sellingMode: ln.unit ? 'unit' : 'weight',
        unitLabel: ln.unitLabel,
        quantityKg: ln.quantity,
        unitsCount: ln.unit ? ln.quantity : undefined,
        actualScaleQty: ln.actualScaleQty.trim() !== '' ? Number(ln.actualScaleQty) : undefined,
        costPerKg: ln.isGift ? 0 : ln.unitCost,
        unitCost: ln.unit ? (ln.isGift ? 0 : ln.unitCost) : undefined,
        ...(ln.isGift ? { isGift: true, ...(ln.prevCost > 0 ? { giftReferenceUnitCost: ln.prevCost } : {}) } : {}),
        ...(ln.isNewProduct && ln.newProductSpec
          ? { isNewProduct: true, newProductSpec: ln.newProductSpec }
          : {}),
      })),
    };
    const resetDraftForm = () => {
      setNotes('');
      setDiscountType('amount');
      setDiscountValue(0);
      setTaxRatePercent(0);
      const first = products[0];
      setLines(
        first
          ? [
              {
                productId: first.id,
                quantity: isUnitProduct(first) ? 10 : 5,
                actualScaleQty: '',
                unitCost:
                  (isUnitProduct(first) ? first.unitCost : first.costPerKg) ??
                  Math.round((first.pricePerKg || 300) * 0.65),
              },
            ]
          : []
      );
      setShowReceiptForm(false);
    };
    const queueSupplyOffline = () => {
      enqueueAdminOfflineMutation({
        endpoint: '/api/supply-invoices',
        method: 'POST',
        body: requestBody,
        label: `فاتورة توريد (${resolvedSupplierName})`,
      });
      setFeedback({
        type: 'success',
        text: 'تم حفظ فاتورة التوريد محلياً (أوفلاين) — سيتم رفعها واعتمادها تلقائياً فور عودة الاتصال',
      });
      triggerDesktopCashDrawerAutoOpen();
      resetDraftForm();
    };
    try {
      const { readStoredAdminToken, notifyAdminSessionUnauthorized } = await import(
        '@/features/admin/admin-offline.helpers'
      );
      const token = readStoredAdminToken();
      if (isAppOfflineNow()) {
        queueSupplyOffline();
        return;
      }
      const res = await fetch('/api/supply-invoices', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
        },
        body: JSON.stringify(requestBody),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) notifyAdminSessionUnauthorized();
        setFeedback({ type: 'error', text: data.error || 'تعذر حفظ فاتورة التوريد' });
        return;
      }
      const hikeWarn =
        Array.isArray(data.priceHikeAlerts) && data.priceHikeAlerts.length > 0
          ? ` — تنبيه ارتفاع سعر شراء >5% في ${data.priceHikeAlerts.length} صنف!`
          : '';
      setFeedback({
        type: 'success',
        text: `${data.message || 'تم تسجيل فاتورة التوريد بنجاح'}${hikeWarn}`,
      });
      triggerDesktopCashDrawerAutoOpen();
      resetDraftForm();
      onCreated();
      onSuppliersUpdated?.();
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        queueSupplyOffline();
      } else {
        setFeedback({ type: 'error', text: 'تعذر الاتصال بالخادم أثناء تسجيل فاتورة التوريد' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Quick Action Bar for Internal Procurement Officer (No External Supplier Login) */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#B91C1C] text-white font-bold">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>نواقص حرجة (&lt;4 أيام): {criticalItems.length}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#B45309] text-white font-bold">
            <Clock className="w-3.5 h-3.5" />
            <span>قرب حد الطلب: {warningItems.length}</span>
          </span>
          {staleFreshnessItems.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-950 border border-amber-300 font-bold">
              <Package className="w-3.5 h-3.5 text-[#B45309]" />
              <span>تحتاج تدوير طزاجة (≥10 أيام): {staleFreshnessItems.length}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SupplyInvoicesExcelBar
            supplyInvoices={supplyInvoices}
            products={products}
            canImport={canCreate}
            onImported={onCreated}
          />
          <button
            type="button"
            onClick={() => setShowSuppliersPanel((v) => !v)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              showSuppliersPanel
                ? 'bg-[#231710] text-white border-[#231710]'
                : 'bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border-[#E8E0D5]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-[#C88A4B]" />
            <span>
              {showSuppliersPanel
                ? 'إخفاء جدول الموردين'
                : `جدول الموردين (${localSuppliers.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowTrafficMonitor((v) => !v)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Package className="w-3.5 h-3.5 text-[#9A6836]" />
            <span>
              {showTrafficMonitor
                ? 'إخفاء قائمة النواقص وأمر التوريد'
                : 'قائمة النواقص وأمر التوريد (PDF / إكسل)'}
            </span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setShowReceiptForm((v) => !v);
                setFeedback(null);
              }}
              className="min-h-[40px] px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white border border-blue-700 text-xs font-cairo font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>إدخال واستلام فاتورة توريد داخلية</span>
            </button>
          )}
        </div>
      </div>

      {/* Dynamic Suppliers Master Directory Panel */}
      {showSuppliersPanel && (
        <SuppliersDirectoryPanel
          suppliers={localSuppliers}
          canMutate={canCreate}
          onSaved={(nextList) => {
            setLocalSuppliers(nextList);
            onSuppliersUpdated?.();
          }}
        />
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-bold border flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* A. Internal 1-Step Supply Invoice Receipt Form (Scale Variance + >5% Hike Alert) */}
      {showReceiptForm && canCreate && (
        <form
          onSubmit={handleSubmitInternalReceipt}
          className="bg-white rounded-2xl border-2 border-[#C88A4B]/50 p-4 sm:p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3">
            <div>
              <h3 className="font-cairo font-bold text-sm sm:text-base text-[#231710] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#9A6836]" />
                <span>إدخال واستلام فاتورة توريد داخلية (مع مطابقة الميزان وتنبيه الأسعار)</span>
              </h3>
              <p className="text-[11px] text-[#6B5B4E]">
                لا حاجة لدخول المورد — مسؤول التوريدات يسجل الفاتورة ويطابق الوزن الفعلي على ميزان المحمصة فوراً
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReceiptForm(false)}
              className="w-8 h-8 rounded-lg bg-[#FAF6F0] hover:bg-red-50 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[#231710]">المورد (من جدول الموردين):</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSuppliersPanel(true)}
                    className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    إدارة الجدول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextMode = !newSupplierMode;
                      setNewSupplierMode(nextMode);
                      if (nextMode) {
                        setSupplierName('');
                      } else if (activeSuppliers[0]) {
                        setSelectedSupplierId(activeSuppliers[0].id);
                        setSupplierName(activeSuppliers[0].name);
                      }
                    }}
                    className="text-[11px] font-bold text-[#9A6836] hover:underline cursor-pointer"
                  >
                    {newSupplierMode ? 'اختيار من الجدول' : '+ مورد جديد سريع'}
                  </button>
                </div>
              </div>
              {newSupplierMode || activeSuppliers.length === 0 ? (
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="اكتب اسم المورد (يُحفظ تلقائياً في جدول الموردين)..."
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold outline-none"
                />
              ) : (
                <div className="space-y-1">
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => {
                      const chosen = activeSuppliers.find((s) => s.id === e.target.value);
                      setSelectedSupplierId(e.target.value);
                      setSupplierName(chosen?.name || '');
                    }}
                    className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold outline-none"
                  >
                    {activeSuppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                        {sup.specialty ? ` — ${sup.specialty}` : ''}
                      </option>
                    ))}
                  </select>
                  {selectedSupplierRecord &&
                    (selectedSupplierRecord.phone ||
                      selectedSupplierRecord.paymentTerms ||
                      selectedSupplierRecord.contactPerson) && (
                      <div className="text-[10px] font-medium text-[#6B5B4E] px-1 flex flex-wrap gap-1.5">
                        {selectedSupplierRecord.phone && (
                          <span className="font-mono">{selectedSupplierRecord.phone}</span>
                        )}
                        {selectedSupplierRecord.contactPerson && (
                          <span>• {selectedSupplierRecord.contactPerson}</span>
                        )}
                        {selectedSupplierRecord.paymentTerms && (
                          <span>• {selectedSupplierRecord.paymentTerms}</span>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#231710] mb-1">
                ملاحظات الاستلام (اختياري):
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="رقم فاتورة المورد أو ملاحظة الوزن..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs outline-none"
              />
            </div>

            <div className="flex items-end">
              <label className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoApprove}
                  onChange={(e) => setAutoApprove(e.target.checked)}
                  className="accent-[#166534] w-4 h-4"
                />
                <span>اعتماد فوري بالمخزون وتحديث تاريخ الطزاجة</span>
              </label>
            </div>
          </div>

          {/* Lines Table with Actual Scale Weight & >5% Hike Alert */}
          <div className="space-y-2">
            {analyzedLines.map((ln, idx) => (
              <div
                key={idx}
                className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3 space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-[#6B5B4E] mb-1">الصنف:</label>
                    <SupplyProductSearchSelect
                      products={products}
                      categories={effectiveCategories}
                      selectedProductId={ln.productId}
                      draftNewProduct={ln.isNewProduct ? ln.newProductSpec || null : null}
                      currency={currency}
                      onSelectProduct={(p) => {
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  productId: p.id,
                                  isNewProduct: false,
                                  newProductSpec: undefined,
                                  unitCost:
                                    (isUnitProduct(p) ? p.unitCost : p.costPerKg) ??
                                    Math.round((p.pricePerKg || 300) * 0.65),
                                }
                              : row
                          )
                        );
                      }}
                      onRequestQuickAdd={(initialName) =>
                        setQuickAddModal({ open: true, targetIdx: idx, initialName })
                      }
                      onEditDraftNewProduct={
                        ln.isNewProduct
                          ? () =>
                              setQuickAddModal({
                                open: true,
                                targetIdx: idx,
                                initialName: ln.newProductSpec?.name || '',
                              })
                          : undefined
                      }
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[#6B5B4E] mb-1">
                      كمية الفاتورة ({ln.unitLabel}):
                    </label>
                    <input
                      type="number"
                      step={ln.unit ? '1' : 'any'}
                      min="0.001"
                      value={ln.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, quantity: Math.max(0, Number(e.target.value) || 0) } : r
                          )
                        )
                      }
                      className="w-full min-h-[38px] bg-white border border-[#E8E0D5] rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[#9A6836] mb-1">
                      الوزن الفعلي بالميزان:
                    </label>
                    <input
                      type="number"
                      step={ln.unit ? '1' : 'any'}
                      min="0"
                      value={ln.actualScaleQty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, actualScaleQty: e.target.value } : r
                          )
                        )
                      }
                      placeholder={String(ln.quantity)}
                      className="w-full min-h-[38px] bg-white border border-[#C88A4B]/70 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="text-[11px] font-bold text-[#6B5B4E]">
                        سعر الشراء ({currency}/{ln.unitLabel}):
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((r, i) => {
                              if (i !== idx) return r;
                              const nextGift = !r.isGift;
                              const restoreCost =
                                ln.prod
                                  ? ((isUnitProduct(ln.prod) ? ln.prod.unitCost : ln.prod.costPerKg) ??
                                      Math.round((ln.prod.pricePerKg || 300) * 0.65))
                                  : r.unitCost;
                              return {
                                ...r,
                                isGift: nextGift,
                                unitCost: nextGift ? 0 : restoreCost,
                              };
                            })
                          )
                        }
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black border cursor-pointer transition ${
                          ln.isGift
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'bg-white border-[#E8E0D5] text-[#6B5B4E] hover:bg-emerald-50 hover:text-emerald-800'
                        }`}
                        title="تحديد البند كهدية / بونص مجاني من المورد"
                      >
                        <Gift className="w-3 h-3" />
                        <span>هدية</span>
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min={ln.isGift ? '0' : '0.01'}
                      disabled={Boolean(ln.isGift)}
                      value={ln.isGift ? 0 : ln.unitCost}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, unitCost: Math.max(0, Number(e.target.value) || 0) } : r
                          )
                        )
                      }
                      className={`w-full min-h-[38px] border rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums outline-none ${
                        ln.isGift
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-not-allowed'
                          : 'bg-white border-[#E8E0D5]'
                      }`}
                    />
                  </div>

                  <div className="sm:col-span-2 flex items-center justify-between gap-1">
                    {ln.isGift ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-black">
                        <Gift className="w-3 h-3" />
                        <span>هدية مجانية (0)</span>
                      </span>
                    ) : (
                      <span className="text-xs font-black text-[#231710] tabular-nums">
                        {ln.lineTotal.toFixed(2)} {currency}
                      </span>
                    )}
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Live New Product + Weight Variance + >5% Price Hike Badges */}
                {(ln.isNewProduct || ln.variance !== null || ln.isPriceHikeOver5) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    {ln.isNewProduct && ln.newProductSpec && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-950">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          منتج جديد (سعر البيع: {ln.newProductSpec.salePrice} {currency}/{ln.unitLabel}
                          {ln.newProductSpec.barcode ? ` • باركود: ${ln.newProductSpec.barcode}` : ''}) — يُضاف للكتالوج والمخزون{' '}
                          {autoApprove ? 'فور التأكيد' : 'عند الاعتماد'}
                        </span>
                      </span>
                    )}
                    {ln.variance !== null && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${
                          Math.abs(ln.variance) < 0.001
                            ? 'bg-[#166534] text-white'
                            : ln.variance < 0
                              ? 'bg-[#B91C1C] text-white'
                              : 'bg-[#B45309] text-white'
                        }`}
                      >
                        {Math.abs(ln.variance) < 0.001 ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {Math.abs(ln.variance) < 0.001
                            ? 'وزن الميزان مطابق للفاتورة 100%'
                            : ln.variance < 0
                              ? `عجز وزن عن فاتورة المورد: ${ln.variance} ${ln.unitLabel}`
                              : `زيادة وزن عن الفاتورة: +${ln.variance} ${ln.unitLabel}`}
                        </span>
                      </span>
                    )}

                    {ln.isPriceHikeOver5 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B45309] text-white">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          تنبيه ارتفاع سعر الشراء +{ln.priceChangePct}% عن آخر توريد ({ln.prevCost} ←{' '}
                          {ln.unitCost} {currency}) — راجع سعر البيع!
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {priceHikeLines.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
              <span>
                تنبيه هامش الربح: يوجد {priceHikeLines.length} أصناف ارتفع سعر شرائها بأكثر من 5% عن آخر توريد — يُرجى مراجعة أسعار بيعها للحفاظ على هامش 18%.
              </span>
            </div>
          )}

          <SupplyInvoicePricingFooter
            subtotalAmount={draftSubtotal}
            discountType={discountType}
            discountValue={discountValue}
            taxRatePercent={taxRatePercent}
            giftItemsCount={giftLinesCount}
            currency={currency}
            onChangeDiscountType={setDiscountType}
            onChangeDiscountValue={setDiscountValue}
            onChangeTaxRatePercent={setTaxRatePercent}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8E0D5]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextProd = products[lines.length % products.length] || products[0];
                  if (!nextProd) return;
                  setLines((prev) => [
                    ...prev,
                    {
                      productId: nextProd.id,
                      quantity: isUnitProduct(nextProd) ? 10 : 5,
                      actualScaleQty: '',
                      unitCost:
                        (isUnitProduct(nextProd) ? nextProd.unitCost : nextProd.costPerKg) ??
                        Math.round((nextProd.pricePerKg || 300) * 0.65),
                    },
                  ]);
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8E0D5] text-xs font-bold text-[#231710] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة صنف آخر للفاتورة</span>
              </button>

              <button
                type="button"
                onClick={() => setQuickAddModal({ open: true, targetIdx: null, initialName: '' })}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#231710] font-cairo font-black text-xs flex items-center gap-1.5 cursor-pointer transition shadow-sm"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>+ منتج جديد سريع</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-left tabular-nums">
                <span className="text-[11px] text-[#6B5B4E] block">الإجمالي الفعلي</span>
                <strong className="font-cairo text-lg font-black text-[#231710]">
                  {draftGrandTotal.toFixed(2)} {currency}
                </strong>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#166534] hover:bg-[#14532d] disabled:opacity-50 text-white font-cairo font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'جارٍ الحفظ...' : 'حفظ فاتورة التوريد'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* B. Traffic-Light Inventory + Interactive Product Checklist & PDF/Excel Purchase Order */}
      {showTrafficMonitor && (
        <ShortagePurchaseOrderPanel
          trafficRows={trafficRows}
          suppliers={localSuppliers}
          storeName={storeName}
          currency={currency}
          defaultSupplierId={selectedSupplierId}
        />
      )}

      {/* Quick-Add New Product Inside Supply Invoice Modal */}
      <QuickNewSupplyProductModal
        open={quickAddModal.open}
        initialName={quickAddModal.initialName}
        initialValue={
          quickAddModal.targetIdx !== null && lines[quickAddModal.targetIdx]?.isNewProduct
            ? {
                spec: lines[quickAddModal.targetIdx].newProductSpec,
                quantity: lines[quickAddModal.targetIdx].quantity,
                actualScaleQty: lines[quickAddModal.targetIdx].actualScaleQty,
                unitCost: lines[quickAddModal.targetIdx].unitCost,
              }
            : null
        }
        products={products}
        categories={effectiveCategories}
        existingDraftBarcodes={lines
          .filter((_, i) => i !== quickAddModal.targetIdx)
          .map((l) => l.newProductSpec?.barcode || '')
          .filter(Boolean)}
        currency={currency}
        willAutoApprove={autoApprove}
        onClose={() => setQuickAddModal({ open: false, targetIdx: null, initialName: '' })}
        onConfirm={handleConfirmQuickNewProduct}
      />
    </div>
  );
}
