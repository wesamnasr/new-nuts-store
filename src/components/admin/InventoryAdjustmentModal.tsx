'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Scale,
  AlertTriangle,
  CheckCircle2,
  X,
  History,
  TrendingDown,
  TrendingUp,
  Flame,
  ClipboardList,
  Search,
  Clock,
} from 'lucide-react';
import {
  Product,
  InventoryAdjustment,
  InventoryAdjustmentReason,
  RoastingBatch,
} from '@/types/store';
import type { ProductInventoryVelocity } from '@/lib/inventory-velocity';
import {
  getProductStockUnitLabel,
  isUnitProduct,
  productMatchesBarcodeQuery,
} from '@/lib/pricing';
import { useStore } from '@/context/StoreContext';
import { broadcastLiveSync } from '@/lib/live-sync';
import {
  isAppOfflineNow,
  isLikelyOfflineError,
  markNetworkConnectivityState,
  OFFLINE_MIRROR_KEYS,
  readOfflineCache,
  writeOfflineCache,
} from '@/lib/offline-data-cache';
import { getAdminAuthHeaders } from '@/features/accounting/accounting.constants';

interface InventoryAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  currentRole?: string;
  onStockUpdated?: (updatedProduct: Partial<Product>) => void;
}

const REASON_OPTIONS: Array<{ value: InventoryAdjustmentReason; label: string; description: string }> = [
  {
    value: 'physical_count_discrepancy',
    label: 'تسوية جرد دوري (عجز / زيادة)',
    description: 'فارق بين الوزن الفعلي بالصوامع ورصيد السيستم أثناء الجرد الدوري',
  },
  {
    value: 'roasting_shrinkage',
    label: 'هالك تحميص طبيعي (تبخر رطوبة)',
    description: 'فقدان طبيعي في وزن حبوب البن والمكسرات أثناء التحميص بالفرع (10-18%)',
  },
  {
    value: 'damaged_spoilage',
    label: 'تالف / كسر / منتهي الصلاحية',
    description: 'أصناف تعرضت للتلف أو الكسر أو أكياس تالفة بالصالة',
  },
  {
    value: 'sample_hospitality',
    label: 'ضيافة وتذوق بالفرع',
    description: 'عينات تذوق وضيافة للعملاء والزوار بالفرع',
  },
  {
    value: 'correction',
    label: 'تصحيح خطأ إدخال رصيد سابق',
    description: 'تصحيح فاتورة توريد سابقة أو خطأ كتابي في كمية سابقة',
  },
];

const VELOCITY_BADGE: Record<
  ProductInventoryVelocity['status'],
  { label: string; cls: string }
> = {
  out_of_stock: { label: 'نفد المخزون', cls: 'bg-red-100 text-red-700 border-red-200' },
  critical: { label: 'حرج ≤ 4 أيام', cls: 'bg-rose-100 text-rose-700 border-rose-200' },
  warning: { label: 'قريب ≤ 7 أيام', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  healthy: { label: 'مخزون آمن', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  slow_moving: { label: 'بطيء الحركة', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export default function InventoryAdjustmentModal({
  isOpen,
  onClose,
  products,
  currentRole = 'super_admin',
  onStockUpdated,
}: InventoryAdjustmentModalProps) {
  const { refreshStore } = useStore();
  const isReadOnly =
    currentRole === 'accountant' || currentRole === 'cashier' || currentRole === 'delivery_rider';

  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [physicalStockInput, setPhysicalStockInput] = useState<string>('');
  const [reason, setReason] = useState<InventoryAdjustmentReason>('physical_count_discrepancy');
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [adjustments, setAdjustments] = useState<InventoryAdjustment[]>([]);
  const [roastingBatches, setRoastingBatches] = useState<RoastingBatch[]>([]);
  const [velocities, setVelocities] = useState<Record<string, ProductInventoryVelocity>>({});
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'adjust' | 'batch_count' | 'roasting' | 'history'>(
    isReadOnly ? 'history' : 'adjust'
  );

  // Batch Physical Count state
  const [batchSearch, setBatchSearch] = useState<string>('');
  const [onlyUrgentStock, setOnlyUrgentStock] = useState<boolean>(false);
  const [batchInputs, setBatchInputs] = useState<Record<string, string>>({});
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [submittingBatch, setSubmittingBatch] = useState<boolean>(false);

  // Roasting Production Batch state
  const [rawProductId, setRawProductId] = useState<string>(products[0]?.id || '');
  const [roastedProductId, setRoastedProductId] = useState<string>(products[0]?.id || '');
  const [rawInputKg, setRawInputKg] = useState<string>('');
  const [roastedOutputKg, setRoastedOutputKg] = useState<string>('');
  const [extraRoastingCostEgp, setExtraRoastingCostEgp] = useState<string>('0');
  const [roastLevel, setRoastLevel] = useState<string>('وسط');
  const [roastNotes, setRoastNotes] = useState<string>('');
  const [submittingRoast, setSubmittingRoast] = useState<boolean>(false);

  const resolveProductUnitCost = (p?: Product): number => {
    if (!p) return 300;
    if (isUnitProduct(p)) {
      if (typeof p.unitCost === 'number' && p.unitCost > 0) return p.unitCost;
      if (typeof p.costPerKg === 'number' && p.costPerKg > 0) return p.costPerKg;
      const r = Number(p.unitPrice || p.pricePerKg || 0);
      return r > 0 ? Math.round(r * 0.65) : 300;
    }
    if (typeof p.costPerKg === 'number' && p.costPerKg > 0) return p.costPerKg;
    if (typeof p.unitCost === 'number' && p.unitCost > 0) return p.unitCost;
    const r = Number(p.pricePerKg || 0);
    return r > 0 ? Math.round(r * 0.65) : 300;
  };

  const selectedProduct = products.find((p) => p.id === selectedProductId) || products[0];
  const selectedIsUnit = isUnitProduct(selectedProduct);
  const stockUnitLabel = getProductStockUnitLabel(selectedProduct);
  const currentStockKg = typeof selectedProduct?.stockKg === 'number' ? selectedProduct.stockKg : 0;
  const unitCost = resolveProductUnitCost(selectedProduct);
  const selectedVelocity = selectedProduct ? velocities[selectedProduct.id] : undefined;

  const parsedPhysicalStock = parseFloat(physicalStockInput);
  const isValidNumber = !isNaN(parsedPhysicalStock) && parsedPhysicalStock >= 0;
  const differenceKg = isValidNumber ? Math.round((parsedPhysicalStock - currentStockKg) * 1000) / 1000 : 0;
  const costImpact = Math.round(differenceKg * unitCost * 100) / 100;

  const fetchHistory = async () => {
    const loadCached = async () => {
      const cached = await readOfflineCache<Record<string, unknown>>(OFFLINE_MIRROR_KEYS.INVENTORY_ADJUSTMENTS);
      if (cached) {
        if (Array.isArray(cached.adjustments)) setAdjustments(cached.adjustments as InventoryAdjustment[]);
        if (Array.isArray(cached.roastingBatches)) setRoastingBatches(cached.roastingBatches as RoastingBatch[]);
        if (cached.velocities && typeof cached.velocities === 'object') setVelocities(cached.velocities as Record<string, ProductInventoryVelocity>);
      }
    };
    try {
      setLoadingHistory(true);
      if (isAppOfflineNow()) { await loadCached(); return; }
      const res = await fetch('/api/admin/inventory-adjustments', {
        credentials: 'include',
        headers: getAdminAuthHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok) {
        markNetworkConnectivityState(true);
        if (Array.isArray(data.adjustments)) setAdjustments(data.adjustments);
        if (Array.isArray(data.roastingBatches)) setRoastingBatches(data.roastingBatches);
        if (data.velocities && typeof data.velocities === 'object') setVelocities(data.velocities);
        void writeOfflineCache(OFFLINE_MIRROR_KEYS.INVENTORY_ADJUSTMENTS, data);
      }
    } catch (e) {
      if (isLikelyOfflineError(e)) { markNetworkConnectivityState(false); await loadCached(); }
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      fetchHistory();
      if (isReadOnly && activeTab === 'adjust') {
        setActiveTab('history');
      }
      if (selectedProduct) {
        setPhysicalStockInput(String(selectedProduct.stockKg || 0));
      }
      if (!rawProductId && products[0]?.id) {
        setRawProductId(products[0].id);
        setRoastedProductId(products[0].id);
      }
    }
  }, [isOpen, selectedProductId]);

  const filteredBatchProducts = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !productMatchesBarcodeQuery(p, batchSearch)) {
        return false;
      }
      if (onlyUrgentStock) {
        const v = velocities[p.id];
        if (!v) return (p.stockKg || 0) <= 2;
        return v.status === 'out_of_stock' || v.status === 'critical' || v.status === 'warning';
      }
      return true;
    });
  }, [products, batchSearch, onlyUrgentStock, velocities]);

  const batchSummary = useMemo(() => {
    let changedRows = 0;
    let totalImpactEgp = 0;
    const entries: Array<{ productId: string; newStockKg: number }> = [];
    for (const p of products) {
      const rawVal = batchInputs[p.id];
      if (rawVal === undefined || rawVal.trim() === '') continue;
      const num = parseFloat(rawVal);
      if (isNaN(num) || num < 0) continue;
      const prev = typeof p.stockKg === 'number' ? p.stockKg : 0;
      const diff = Math.round((num - prev) * 1000) / 1000;
      if (Math.abs(diff) < 0.0005) continue;
      const c = resolveProductUnitCost(p);
      changedRows += 1;
      totalImpactEgp = Math.round((totalImpactEgp + diff * c) * 100) / 100;
      entries.push({ productId: p.id, newStockKg: Math.round(num * 1000) / 1000 });
    }
    return { changedRows, totalImpactEgp, entries };
  }, [products, batchInputs]);

  const urgentVelocityCount = useMemo(() => {
    return Object.values(velocities).filter(
      (v) => v.status === 'out_of_stock' || v.status === 'critical' || v.status === 'warning'
    ).length;
  }, [velocities]);

  const rawProdObj = products.find((p) => p.id === rawProductId) || products[0];
  const rawNum = parseFloat(rawInputKg);
  const roastedNum = parseFloat(roastedOutputKg);
  const extraCostNum = Math.max(0, parseFloat(extraRoastingCostEgp) || 0);
  const rawCostPerKg = resolveProductUnitCost(rawProdObj);
  const isRoastPreviewValid =
    !isNaN(rawNum) && !isNaN(roastedNum) && rawNum > 0 && roastedNum > 0 && roastedNum <= rawNum;
  const previewShrinkageKg = isRoastPreviewValid
    ? Math.round((rawNum - roastedNum) * 1000) / 1000
    : 0;
  const previewShrinkagePct = isRoastPreviewValid
    ? Math.round((previewShrinkageKg / rawNum) * 1000) / 10
    : 0;
  const previewEffectiveCostPerKg = isRoastPreviewValid
    ? Math.round(((rawNum * rawCostPerKg + extraCostNum) / roastedNum) * 100) / 100
    : 0;

  if (!isOpen) return null;

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidNumber) {
      setError(
        selectedIsUnit
          ? `يرجى إدخال عدد فعلي صحيح بـ (${stockUnitLabel}) (>= 0)`
          : 'يرجى إدخال وزن فعلي صحيح بالكيلوجرام (>= 0)'
      );
      return;
    }
    if (differenceKg === 0) {
      setError('الرصيد الفعلي المدخل مطابق تماماً لرصيد السيستم الحالي (لا يوجد فارق للتسوية)');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);

      const res = await fetch('/api/admin/inventory-adjustments', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          productId: selectedProduct.id,
          newStockKg: parsedPhysicalStock,
          reason,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل في حفظ تسوية الجرد');
      }

      setSuccessMsg(data.message || 'تمت تسوية الجرد وتحديث المخزون بنجاح');
      if (data.adjustment) {
        setAdjustments((prev) => [data.adjustment, ...prev]);
      }
      if (data.product && typeof data.product.stockKg === 'number') {
        setPhysicalStockInput(String(data.product.stockKg));
      }
      if (data.product && onStockUpdated) {
        onStockUpdated(data.product);
      }
      await refreshStore({ force: true });
      broadcastLiveSync('inventory');
      setNotes('');
      await fetchHistory();
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء تنفيذ تسوية الجرد');
    } finally {
      setLoading(false);
    }
  };

  const handleBatchSubmit = async () => {
    if (batchSummary.entries.length === 0) {
      setError('يرجى تعديل الرصيد الفعلي لصنف واحد على الأقل لاعتماد محضر الجرد الجماعي');
      return;
    }
    try {
      setSubmittingBatch(true);
      setError(null);
      setSuccessMsg(null);
      const res = await fetch('/api/admin/inventory-adjustments', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          action: 'batch_count',
          entries: batchSummary.entries,
          notes: batchNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل اعتماد محضر الجرد الجماعي');
      }
      setSuccessMsg(data.message || 'تم اعتماد محضر الجرد الجماعي بنجاح');
      setBatchInputs({});
      setBatchNotes('');
      if (onStockUpdated) onStockUpdated({});
      await refreshStore({ force: true });
      broadcastLiveSync('inventory');
      await fetchHistory();
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء حفظ الجرد الجماعي');
    } finally {
      setSubmittingBatch(false);
    }
  };

  const handleRoastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoastPreviewValid || !rawProdObj) {
      setError('يرجى إدخال وزن خام ووزن محمص صحيحين (بحيث لا يتجاوز المحمص وزن الخام)');
      return;
    }
    try {
      setSubmittingRoast(true);
      setError(null);
      setSuccessMsg(null);
      const res = await fetch('/api/admin/inventory-adjustments', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          action: 'roasting_batch',
          rawProductId: rawProdObj.id,
          roastedProductId: roastedProductId || rawProdObj.id,
          rawInputKg: rawNum,
          roastedOutputKg: roastedNum,
          extraRoastingCostEgp: extraCostNum,
          roastLevel,
          notes: roastNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل تسجيل أمر التحميص');
      }
      setSuccessMsg(data.message || 'تم اعتماد أمر التحميص وحساب الفاقد والتكلفة الحقيقية بنجاح');
      setRawInputKg('');
      setRoastedOutputKg('');
      setExtraRoastingCostEgp('0');
      setRoastNotes('');
      if (onStockUpdated) onStockUpdated({});
      await refreshStore({ force: true });
      broadcastLiveSync('inventory');
      await fetchHistory();
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء تنفيذ أمر التحميص');
    } finally {
      setSubmittingRoast(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-xl border border-[#E8E0D5] flex flex-col overflow-hidden max-h-[92vh]">
        {/* Header */}
        <div className="bg-white text-[#231710] px-5 py-3.5 flex items-center justify-between border-b border-[#E8E0D5]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0F1E3A] text-white flex items-center justify-center">
              <Scale className="w-4 h-4" />
            </div>
            <h3 className="font-cairo font-bold text-base text-[#231710]">
              تسوية ومطابقة الجرد الفعلي للمخزون
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#6B5644] hover:text-[#231710] p-1.5 rounded-lg hover:bg-[#FAF6F0] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex flex-wrap border-b border-[#E8E0D5] bg-[#FAF6F0] px-5 pt-2 gap-1">
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccessMsg(null);
                setActiveTab('adjust');
              }}
              className={`pb-2.5 px-3.5 font-cairo font-bold text-xs flex items-center gap-1.5 border-b-2 transition-colors ${
                activeTab === 'adjust'
                  ? 'border-[#231710] text-[#231710]'
                  : 'border-transparent text-[#6B5644] hover:text-[#231710]'
              }`}
            >
              <Scale className="w-4 h-4" />
              <span>تسوية صنف</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSuccessMsg(null);
              setActiveTab('batch_count');
            }}
            className={`pb-2.5 px-3.5 font-cairo font-bold text-xs flex items-center gap-1.5 border-b-2 transition-colors ${
              activeTab === 'batch_count'
                ? 'border-[#231710] text-[#231710]'
                : 'border-transparent text-[#6B5644] hover:text-[#231710]'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>جرد جماعي ومعدل السحب</span>
            {urgentVelocityCount > 0 && (
              <span className="bg-rose-100 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded-full text-[10px] font-black">
                {urgentVelocityCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSuccessMsg(null);
              setActiveTab('roasting');
            }}
            className={`pb-2.5 px-3.5 font-cairo font-bold text-xs flex items-center gap-1.5 border-b-2 transition-colors ${
              activeTab === 'roasting'
                ? 'border-[#231710] text-[#231710]'
                : 'border-transparent text-[#6B5644] hover:text-[#231710]'
            }`}
          >
            <Flame className="w-4 h-4 text-amber-600" />
            <span>أوامر التحميص والفاقد ({roastingBatches.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSuccessMsg(null);
              setActiveTab('history');
            }}
            className={`pb-2.5 px-3.5 font-cairo font-bold text-xs flex items-center gap-1.5 border-b-2 transition-colors ${
              activeTab === 'history'
                ? 'border-[#231710] text-[#231710]'
                : 'border-transparent text-[#6B5644] hover:text-[#231710]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>سجل التسويات ({adjustments.length})</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="p-5 overflow-y-auto flex-1 font-cairo text-sm text-[#231710]">
          {error && (
            <div className="mb-4 bg-red-50 border border-red-300 text-red-700 px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 bg-emerald-50 border border-emerald-300 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'adjust' && !isReadOnly ? (
            <form onSubmit={handleAdjustSubmit} className="space-y-4">
              {/* Product Selector */}
              <div>
                <label className="block font-bold text-xs mb-1 text-gray-700">
                  اختر الصنف المراد تسوية جرده:
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full min-h-[40px] bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#C88A4B] focus:border-[#C88A4B] outline-none"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (الرصيد الدفتري الحالي: {p.stockKg || 0} {getProductStockUnitLabel(p)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Current Metrics Card + Dynamic Velocity Pill */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#F3ECE1] p-3 rounded-xl border border-black/5 text-xs">
                <div>
                  <span className="text-gray-500 block text-[11px]">الرصيد الدفتري الحالي:</span>
                  <span className="font-black text-sm text-[#231710]">
                    {currentStockKg} {stockUnitLabel}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px]">متوسط التكلفة (WAC):</span>
                  <span className="font-black text-sm text-[#231710]">
                    {unitCost} ج.م / {stockUnitLabel}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px]">قيمة الرصيد الحالي:</span>
                  <span className="font-black text-sm text-[#231710]">
                    {Math.round(currentStockKg * unitCost)} ج.م
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-[11px] flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    معدل السحب (7 أيام):
                  </span>
                  {selectedVelocity ? (
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className="font-black text-xs text-[#231710]">
                        {selectedVelocity.avgDailyKg} {selectedVelocity.unitLabel}/يوم
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${
                          VELOCITY_BADGE[selectedVelocity.status].cls
                        }`}
                      >
                        {selectedVelocity.daysUntilStockout !== null
                          ? `يكفي ${selectedVelocity.daysUntilStockout} يوم`
                          : VELOCITY_BADGE[selectedVelocity.status].label}
                      </span>
                    </div>
                  ) : (
                    <span className="font-bold text-xs text-gray-500">—</span>
                  )}
                </div>
              </div>

              {/* Physical Stock Input */}
              <div>
                <label className="block font-bold text-xs mb-1 text-gray-700">
                  {selectedIsUnit
                    ? `العدد الفعلي الحقيقي بعد الجرد (${stockUnitLabel}):`
                    : 'الوزن الفعلي الحقيقي بعد الوزن على الميزان (كجم):'}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step={selectedIsUnit ? '1' : '0.001'}
                    min="0"
                    required
                    value={physicalStockInput}
                    onChange={(e) => setPhysicalStockInput(e.target.value)}
                    placeholder={selectedIsUnit ? 'مثلاً: 15' : 'مثلاً: 24.500'}
                    className="w-full min-h-[40px] bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm font-black text-left pl-14 focus:ring-2 focus:ring-[#C88A4B] focus:border-[#C88A4B] outline-none dir-ltr"
                  />
                  <span className="absolute left-3 top-2.5 text-xs text-gray-400 font-bold">
                    {stockUnitLabel}
                  </span>
                </div>
              </div>

              {/* Computed Discrepancy & Cost Impact */}
              {isValidNumber && (
                <div
                  className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                    differenceKg < 0
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : differenceKg > 0
                        ? 'bg-blue-50 border-blue-300 text-blue-900'
                        : 'bg-gray-100 border-gray-200 text-gray-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {differenceKg < 0 ? (
                      <TrendingDown className="w-5 h-5 text-amber-600" />
                    ) : (
                      <TrendingUp className="w-5 h-5 text-blue-600" />
                    )}
                    <div>
                      <div className="font-bold">
                        {differenceKg < 0
                          ? selectedIsUnit
                            ? `عجز جرد / هالك: ${Math.abs(differenceKg)} ${stockUnitLabel}`
                            : `عجز جرد / هالك: ${Math.abs(differenceKg)} كجم (${Math.round(Math.abs(differenceKg) * 1000)} جم)`
                          : differenceKg > 0
                            ? selectedIsUnit
                              ? `فائض جرد: +${differenceKg} ${stockUnitLabel}`
                              : `فائض جرد: +${differenceKg} كجم (${Math.round(differenceKg * 1000)} جم)`
                            : 'الرصيد متطابق تماماً'}
                      </div>
                      <div className="text-[11px] opacity-80">
                        الأثر المالي للتسوية: {costImpact > 0 ? `+${costImpact}` : costImpact} ج.م
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Adjustment Reason */}
              <div>
                <label className="block font-bold text-xs mb-1 text-gray-700">
                  سبب التسوية الجردية:
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as InventoryAdjustmentReason)}
                  className="w-full min-h-[40px] bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#C88A4B] focus:border-[#C88A4B] outline-none"
                >
                  {REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-600 mt-1">
                  {REASON_OPTIONS.find((r) => r.value === reason)?.description}
                </p>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-bold text-xs mb-1 text-gray-700">
                  ملاحظات وتوثيق الحركة (اختياري):
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثلاً: جرد ربع سنوي بحضور مسؤول الفرع، أو هالك تحميص دفعة بن كولومبي..."
                  rows={2}
                  className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-[#C88A4B] focus:border-[#C88A4B] outline-none"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading || !isValidNumber || differenceKg === 0}
                  className="w-full min-h-[40px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {loading ? (
                    <span>جاري حفظ التسوية...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>اعتماد تسوية الجرد وتحديث المخزون الفعلي</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : activeTab === 'batch_count' ? (
            /* BATCH PHYSICAL COUNT + 7-DAY VELOCITY & DAYS-TO-STOCKOUT */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF6F0] border border-[#E8E0D5] p-3 rounded-xl">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-3 top-2.5" />
                  <input
                    type="text"
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="ابحث باسم الصنف أو الباركود..."
                    className="w-full bg-white border border-[#E8E0D5] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold outline-none focus:border-[#C88A4B]"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#231710] cursor-pointer select-none bg-white border border-[#E8E0D5] px-3 py-1.5 rounded-xl">
                  <input
                    type="checkbox"
                    checked={onlyUrgentStock}
                    onChange={(e) => setOnlyUrgentStock(e.target.checked)}
                    className="accent-[#231710]"
                  />
                  <span>النواقص الحرجة فقط (≤ 7 أيام)</span>
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E8E0D5] bg-white max-h-[340px] overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-[#FAF6F0] text-[#231710] border-b border-[#E8E0D5] font-bold sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3">الصنف</th>
                      <th className="py-2.5 px-2.5">الدفتري</th>
                      <th className="py-2.5 px-2.5">معدل السحب/يوم</th>
                      <th className="py-2.5 px-2.5">مؤشر النفاد / طلب مقترح</th>
                      {!isReadOnly && <th className="py-2.5 px-2.5 w-28">الجرد الفعلي</th>}
                      {!isReadOnly && <th className="py-2.5 px-2.5">الفارق والأثر</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredBatchProducts.map((p) => {
                      const v = velocities[p.id];
                      const uLabel = getProductStockUnitLabel(p);
                      const isUnit = isUnitProduct(p);
                      const bookStock = typeof p.stockKg === 'number' ? p.stockKg : 0;
                      const inputVal = batchInputs[p.id] ?? '';
                      const parsedVal = inputVal.trim() !== '' ? parseFloat(inputVal) : NaN;
                      const diff =
                        !isNaN(parsedVal) && parsedVal >= 0
                          ? Math.round((parsedVal - bookStock) * 1000) / 1000
                          : 0;
                      const pCost = resolveProductUnitCost(p);
                      const rowImpact = Math.round(diff * pCost * 100) / 100;
                      const badge = v ? VELOCITY_BADGE[v.status] : VELOCITY_BADGE.slow_moving;

                      return (
                        <tr
                          key={p.id}
                          className={
                            diff !== 0
                              ? 'bg-amber-50/40'
                              : v?.status === 'out_of_stock' || v?.status === 'critical'
                                ? 'bg-rose-50/30 hover:bg-rose-50/50'
                                : 'hover:bg-gray-50'
                          }
                        >
                          <td className="py-2 px-3 font-bold text-[#231710]">{p.name}</td>
                          <td className="py-2 px-2.5 font-mono font-bold text-gray-700">
                            {bookStock} {uLabel}
                          </td>
                          <td className="py-2 px-2.5 text-[11px] text-gray-700">
                            {v ? (
                              <span>
                                <b>{v.avgDailyKg}</b> {v.unitLabel}/يوم
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}
                              >
                                {v && v.daysUntilStockout !== null
                                  ? `يكفي ${v.daysUntilStockout} يوم`
                                  : badge.label}
                              </span>
                              {v &&
                                v.suggestedReorderQtyKg > 0 &&
                                (v.status === 'out_of_stock' ||
                                  v.status === 'critical' ||
                                  v.status === 'warning') && (
                                  <span className="text-[10px] font-bold text-[#9A6836]">
                                    اطلب +{v.suggestedReorderQtyKg} {v.unitLabel}
                                  </span>
                                )}
                            </div>
                          </td>
                          {!isReadOnly && (
                            <td className="py-1.5 px-2.5">
                              <input
                                type="number"
                                step={isUnit ? '1' : '0.001'}
                                min="0"
                                value={inputVal}
                                onChange={(e) =>
                                  setBatchInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                                }
                                placeholder={String(bookStock)}
                                className="w-24 bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs font-black text-left dir-ltr focus:border-[#C88A4B] outline-none"
                              />
                            </td>
                          )}
                          {!isReadOnly && (
                            <td className="py-2 px-2.5 text-[11px] font-bold">
                              {diff !== 0 ? (
                                <span className={diff < 0 ? 'text-amber-700' : 'text-blue-700'}>
                                  {diff > 0 ? `+${diff}` : diff} {uLabel} (
                                  {rowImpact > 0 ? `+${rowImpact}` : rowImpact} ج.م)
                                </span>
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!isReadOnly && (
                <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      الأصناف المعدّلة في الجلسة:{' '}
                      <b className="text-[#231710]">{batchSummary.changedRows} صنف</b>
                    </span>
                    <span>
                      صافي الأثر المالي للمحضر:{' '}
                      <b
                        className={
                          batchSummary.totalImpactEgp < 0
                            ? 'text-amber-700'
                            : batchSummary.totalImpactEgp > 0
                              ? 'text-blue-700'
                              : 'text-[#231710]'
                        }
                      >
                        {batchSummary.totalImpactEgp > 0
                          ? `+${batchSummary.totalImpactEgp}`
                          : batchSummary.totalImpactEgp}{' '}
                        ج.م
                      </b>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={batchNotes}
                      onChange={(e) => setBatchNotes(e.target.value)}
                      placeholder="ملاحظات محضر الجرد الجماعي (مثلاً: جرد أسبوعي آخر الشهر)..."
                      className="flex-1 min-w-[200px] bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#C88A4B]"
                    />
                    <button
                      type="button"
                      disabled={submittingBatch || batchSummary.changedRows === 0}
                      onClick={handleBatchSubmit}
                      className="bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {submittingBatch
                          ? 'جاري الاعتماد...'
                          : `اعتماد محضر الجرد الجماعي (${batchSummary.changedRows})`}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'roasting' ? (
            /* ROASTING PRODUCTION ORDERS & SHRINKAGE LEDGER */
            <div className="space-y-4">
              {!isReadOnly && (
                <form
                  onSubmit={handleRoastSubmit}
                  className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-[#231710]">
                    <Flame className="w-4 h-4 text-amber-600" />
                    <span>تسجيل دفعة تحميص جديدة وحساب فاقد التبخر والتكلفة الحقيقية</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        الصنف الخام الداخل للمحمصة:
                      </label>
                      <select
                        value={rawProductId}
                        onChange={(e) => {
                          setRawProductId(e.target.value);
                          if (!roastedProductId || roastedProductId === rawProductId) {
                            setRoastedProductId(e.target.value);
                          }
                        }}
                        className="w-full min-h-[38px] bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[#C88A4B]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (المتاح: {p.stockKg || 0} {getProductStockUnitLabel(p)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        الصنف المحمص الناتج (يُضاف له الصافي):
                      </label>
                      <select
                        value={roastedProductId}
                        onChange={(e) => setRoastedProductId(e.target.value)}
                        className="w-full min-h-[38px] bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[#C88A4B]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (الحالي: {p.stockKg || 0} {getProductStockUnitLabel(p)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        الوزن الخام الداخل (كجم):
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={rawInputKg}
                        onChange={(e) => setRawInputKg(e.target.value)}
                        placeholder="مثلاً: 10"
                        className="w-full bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-black dir-ltr text-left outline-none focus:border-[#C88A4B]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        الصافي المحمص الناتج (كجم):
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={roastedOutputKg}
                        onChange={(e) => setRoastedOutputKg(e.target.value)}
                        placeholder="مثلاً: 8.2"
                        className="w-full bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-black dir-ltr text-left outline-none focus:border-[#C88A4B]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        تكلفة غاز/كهرباء إضافية (ج.م):
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={extraRoastingCostEgp}
                        onChange={(e) => setExtraRoastingCostEgp(e.target.value)}
                        className="w-full bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-black dir-ltr text-left outline-none focus:border-[#C88A4B]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[11px] mb-1 text-gray-700">
                        درجة التحميص:
                      </label>
                      <select
                        value={roastLevel}
                        onChange={(e) => setRoastLevel(e.target.value)}
                        className="w-full bg-white border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[#C88A4B]"
                      >
                        <option value="فاتح">فاتح</option>
                        <option value="وسط">وسط</option>
                        <option value="غامق">غامق</option>
                        <option value="محروق / إسبريسو">محروق / إسبريسو</option>
                      </select>
                    </div>
                  </div>

                  {isRoastPreviewValid && (
                    <div className="grid grid-cols-3 gap-2 bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-xs text-amber-950">
                      <div>
                        <span className="text-[10px] text-amber-800 block">فاقد التبخر الطبيعي:</span>
                        <span className="font-black">
                          {previewShrinkageKg} كجم ({previewShrinkagePct}%)
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-amber-800 block">تكلفة الخام/كجم:</span>
                        <span className="font-black">{rawCostPerKg} ج.م</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-amber-800 block">
                          التكلفة الحقيقية للكيلو المحمص:
                        </span>
                        <span className="font-black text-emerald-800">
                          {previewEffectiveCostPerKg} ج.م / كجم
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={roastNotes}
                      onChange={(e) => setRoastNotes(e.target.value)}
                      placeholder="ملاحظات دفعة التحميص (اختياري)..."
                      className="flex-1 min-w-[200px] bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#C88A4B]"
                    />
                    <button
                      type="submit"
                      disabled={submittingRoast || !isRoastPreviewValid}
                      className="bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flame className="w-4 h-4 text-amber-400" />
                      <span>
                        {submittingRoast ? 'جاري التسجيل...' : 'اعتماد أمر التحميص وتحديث التكلفة'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* Roasting Batches Ledger */}
              <div className="space-y-2">
                <h4 className="font-bold text-xs text-[#231710]">
                  سجل دفعات التحميص السابقة ({roastingBatches.length})
                </h4>
                {roastingBatches.length === 0 ? (
                  <div className="text-center py-8 bg-white rounded-xl border border-dashed border-[#E8E0D5] text-xs text-[#6B5644]">
                    لا توجد دفعات تحميص مسجلة حتى الآن
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#E8E0D5] bg-white">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-[#FAF6F0] text-[#231710] border-b border-[#E8E0D5] font-bold">
                        <tr>
                          <th className="py-2 px-2.5">رقم الدفعة</th>
                          <th className="py-2 px-2.5">الخام الداخل</th>
                          <th className="py-2 px-2.5">المحمص الناتج</th>
                          <th className="py-2 px-2.5">الفاقد</th>
                          <th className="py-2 px-2.5">التكلفة الحقيقية/كجم</th>
                          <th className="py-2 px-2.5">المنفذ</th>
                          <th className="py-2 px-2.5">التاريخ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {roastingBatches.map((b) => (
                          <tr key={b.id} className="hover:bg-gray-50">
                            <td className="py-2 px-2.5 font-mono font-bold">{b.batchNumber}</td>
                            <td className="py-2 px-2.5">
                              <div className="font-bold">{b.rawProductName}</div>
                              <div className="text-[11px] text-gray-500">{b.rawInputKg} كجم</div>
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="font-bold">{b.roastedProductName}</div>
                              <div className="text-[11px] text-emerald-700 font-bold">
                                {b.roastedOutputKg} كجم {b.roastLevel ? `(${b.roastLevel})` : ''}
                              </div>
                            </td>
                            <td className="py-2 px-2.5 font-bold text-amber-700">
                              {b.shrinkageKg} كجم ({b.shrinkagePercent}%)
                            </td>
                            <td className="py-2 px-2.5 font-black text-[#231710]">
                              {b.effectiveRoastedCostPerKg} ج.م
                            </td>
                            <td className="py-2 px-2.5 text-[11px] text-gray-600">{b.performedBy}</td>
                            <td className="py-2 px-2.5 text-[11px] text-gray-600">
                              {new Date(b.createdAt).toLocaleDateString('ar-EG')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* History / Audit Log View */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#6B5644] bg-[#FAF6F0] border border-[#E8E0D5] p-2.5 rounded-xl">
                <span>
                  إجمالي الحركات المسجلة: <b className="text-[#231710]">{adjustments.length}</b>
                </span>
                <span>
                  صافي الأثر المالي للتسويات:{' '}
                  <b className="text-[#231710]">
                    {Math.round(
                      adjustments.reduce((sum, a) => sum + (a.totalCostImpact || 0), 0) * 100
                    ) / 100}{' '}
                    ج.م
                  </b>
                </span>
              </div>

              {loadingHistory ? (
                <div className="text-center py-8 text-xs text-[#6B5644]">
                  جاري تحميل سجل التسويات...
                </div>
              ) : adjustments.length === 0 ? (
                <div className="text-center py-10 bg-white rounded-xl border border-dashed border-[#E8E0D5] text-xs text-[#6B5644]">
                  لا توجد حركات تسوية جرد مسجلة حتى الآن
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E8E0D5] bg-white">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-[#FAF6F0] text-[#231710] border-b border-[#E8E0D5] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">رقم الحركة</th>
                        <th className="py-2.5 px-3">الصنف</th>
                        <th className="py-2.5 px-3">السابق</th>
                        <th className="py-2.5 px-3">الجديد</th>
                        <th className="py-2.5 px-3">الفارق</th>
                        <th className="py-2.5 px-3">الأثر المالي</th>
                        <th className="py-2.5 px-3">السبب</th>
                        <th className="py-2.5 px-3">المنفذ</th>
                        <th className="py-2.5 px-3">التاريخ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {adjustments.map((adj) => {
                        const matchedProd = products.find((p) => p.id === adj.productId);
                        const rowUnit = getProductStockUnitLabel(matchedProd);
                        return (
                          <tr key={adj.id} className="hover:bg-gray-50">
                            <td className="py-2 px-3 font-mono font-bold">
                              {adj.adjustmentNumber}
                            </td>
                            <td className="py-2 px-3 font-bold">{adj.productName}</td>
                            <td className="py-2 px-3 text-gray-600">
                              {adj.previousStockKg} {rowUnit}
                            </td>
                            <td className="py-2 px-3 font-bold">
                              {adj.newStockKg} {rowUnit}
                            </td>
                            <td
                              className={`py-2 px-3 font-bold ${
                                adj.differenceKg < 0 ? 'text-amber-600' : 'text-blue-600'
                              }`}
                            >
                              {adj.differenceKg > 0 ? `+${adj.differenceKg}` : adj.differenceKg}{' '}
                              {rowUnit}
                            </td>
                            <td className="py-2 px-3 font-bold">
                              {adj.totalCostImpact > 0
                                ? `+${adj.totalCostImpact}`
                                : adj.totalCostImpact}{' '}
                              ج.م
                            </td>
                            <td className="py-2 px-3 text-[11px] text-gray-700">
                              {adj.reasonLabel || adj.reason}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-gray-600">
                              {adj.adjustedBy}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-gray-600">
                              {new Date(adj.createdAt).toLocaleDateString('ar-EG')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
