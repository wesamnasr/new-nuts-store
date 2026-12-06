'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Trash2, Save, Truck, AlertTriangle, PackagePlus, Sparkles, Gift } from 'lucide-react';
import {
  Category,
  Product,
  SupplierRecord,
  SupplyInvoice,
  SupplyInvoiceItem,
  SupplyNewProductSpec,
} from '@/types/store';
import { useStore } from '@/context/StoreContext';
import SupplyProductSearchSelect from '@/features/procurement/SupplyProductSearchSelect';
import SupplyInvoicePricingFooter from '@/features/procurement/SupplyInvoicePricingFooter';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';
import QuickNewSupplyProductModal, {
  type QuickNewSupplyProductResult,
} from '@/features/procurement/QuickNewSupplyProductModal';
import { isAppOfflineNow, isLikelyOfflineError, markNetworkConnectivityState } from '@/lib/offline-data-cache';
import {
  enqueueAdminOfflineMutation,
  updatePendingOfflineAdminMutationByTempId,
} from '@/lib/admin-offline-outbox';
import { OFFLINE_SUPPLY_ID_PREFIX } from '@/lib/admin-offline-projection';

interface SupplyInvoiceEditModalProps {
  invoice: SupplyInvoice | null;
  products: Product[];
  categories?: Category[];
  suppliers?: SupplierRecord[];
  onClose: () => void;
  onSaved: (updated: SupplyInvoice, message: string) => void;
}

interface DraftSupplyItem {
  key: string;
  productId: string;
  productName: string;
  sellingMode: 'weight' | 'unit';
  unitLabel: string;
  qty: number;
  unitCost: number;
  isGift?: boolean;
  giftReferenceUnitCost?: number;
  isNewProduct?: boolean;
  newProductSpec?: SupplyNewProductSpec;
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SupplyInvoiceEditModal({
  invoice,
  products,
  categories: categoriesProp,
  suppliers = [],
  onClose,
  onSaved,
}: SupplyInvoiceEditModalProps) {
  const { storeData } = useStore();
  const effectiveCategories = useMemo(
    () => (categoriesProp && categoriesProp.length > 0 ? categoriesProp : storeData?.categories || []),
    [categoriesProp, storeData?.categories]
  );
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [createdAtLocal, setCreatedAtLocal] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxRatePercent, setTaxRatePercent] = useState<number>(0);
  const [items, setItems] = useState<DraftSupplyItem[]>([]);
  const [quickAddState, setQuickAddState] = useState<{ open: boolean; initialName: string }>({
    open: false,
    initialName: '',
  });
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setInvoiceNumber(invoice.invoiceNumber || '');
    const matchedSup =
      suppliers.find((s) => s.id === invoice.supplierId) ||
      suppliers.find(
        (s) => s.name.trim().toLowerCase() === (invoice.supplierName || '').trim().toLowerCase()
      );
    setSupplierId(matchedSup?.id || invoice.supplierId || '');
    setSupplierName(matchedSup?.name || invoice.supplierName || '');
    setCreatedAtLocal(toDatetimeLocalValue(invoice.createdAt));
    setDueDate(invoice.dueDate ? invoice.dueDate.slice(0, 10) : '');
    setNotes(invoice.notes || '');
    setDiscountType(invoice.discountType === 'percent' ? 'percent' : 'amount');
    setDiscountValue(Number(invoice.discountValue ?? invoice.discountAmount ?? 0) || 0);
    setTaxRatePercent(Number(invoice.taxRatePercent ?? 0) || 0);
    setError(null);
    setItems(
      (invoice.items || []).map((it: SupplyInvoiceItem, idx: number) => {
        const matched = products.find((p) => p.id === it.productId);
        const isUnit = it.sellingMode === 'unit' || matched?.sellingMode === 'unit';
        return {
          key: `${it.productId}-${idx}-${Date.now()}`,
          productId: it.productId,
          productName: it.productName || matched?.name || '',
          sellingMode: isUnit ? 'unit' : 'weight',
          unitLabel: isUnit ? it.unitLabel || matched?.unitLabel || 'قطعة' : 'كجم',
          qty: Number(isUnit ? it.unitsCount ?? it.quantityUnits ?? it.quantityKg : it.quantityKg) || 1,
          unitCost: it.isGift ? 0 : Number(isUnit ? it.unitCost ?? it.costPerKg : it.costPerKg) || 0,
          isGift: Boolean(it.isGift),
          giftReferenceUnitCost: it.giftReferenceUnitCost,
          ...(it.isNewProduct && it.newProductSpec
            ? { isNewProduct: true, newProductSpec: it.newProductSpec }
            : {}),
        };
      })
    );
  }, [invoice, products]);

  const subtotalAmount = useMemo(
    () =>
      Math.round(
        items.reduce(
          (sum, it) => sum + (it.isGift ? 0 : (Number(it.qty) || 0) * (Number(it.unitCost) || 0)),
          0
        ) * 100
      ) / 100,
    [items]
  );

  const giftItemsCount = useMemo(() => items.filter((it) => it.isGift).length, [items]);
  const pricingSummary = useMemo(
    () =>
      computeSupplyInvoiceTotals({
        subtotalAmount,
        discountType,
        discountValue,
        taxRatePercent,
      }),
    [subtotalAmount, discountType, discountValue, taxRatePercent]
  );
  const grandTotal = pricingSummary.totalAmount;

  if (!invoice) return null;

  const paidAmt = Number(invoice.paidAmount) || 0;
  const returnedAmt = Number(invoice.returnedAmount) || 0;
  const nextRemaining = Math.max(0, Math.round((grandTotal - paidAmt - returnedAmt) * 100) / 100);

  const handleAddProductObj = (prod: Product) => {
    const isUnit = prod.sellingMode === 'unit';
    const defaultCost = isUnit
      ? Number(prod.unitCost ?? prod.costPerKg ?? 0)
      : Number(prod.costPerKg ?? 0);
    setItems((prev) => [
      ...prev,
      {
        key: `${prod.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        productName: prod.name,
        sellingMode: isUnit ? 'unit' : 'weight',
        unitLabel: isUnit ? prod.unitLabel || 'قطعة' : 'كجم',
        qty: 1,
        unitCost: defaultCost,
      },
    ]);
  };

  const handleConfirmQuickAdd = (res: QuickNewSupplyProductResult) => {
    const isUnit = res.spec.sellingMode === 'unit';
    const tempId = `new-sup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev,
      {
        key: `${tempId}-${Date.now()}`,
        productId: tempId,
        productName: res.spec.name,
        sellingMode: isUnit ? 'unit' : 'weight',
        unitLabel: isUnit ? res.spec.unitLabel || 'قطعة' : 'كجم',
        qty: res.quantity,
        unitCost: res.unitCost,
        isNewProduct: true,
        newProductSpec: res.spec,
      },
    ]);
    setQuickAddState({ open: false, initialName: '' });
  };

  const handleAddFreightRow = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `freight-${Date.now()}`,
        productId: `freight-${invoice.invoiceNumber || Date.now()}`,
        productName: 'مصاريف نقل وتوصيل الشحنة',
        sellingMode: 'unit',
        unitLabel: 'شحنة نقل',
        qty: 1,
        unitCost: 0,
      },
    ]);
  };

  const handleUpdateRow = (key: string, patch: Partial<DraftSupplyItem>) => {
    setItems((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const handleRemoveRow = (key: string) => {
    setItems((prev) => prev.filter((row) => row.key !== key));
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    if (items.length === 0) {
      setError('يجب وجود بند واحد على الأقل داخل الفاتورة');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const mappedItems = items.map((it) => ({
      productId: it.productId,
      productName: it.productName.trim(),
      sellingMode: it.sellingMode,
      unitLabel: it.unitLabel,
      unitsCount: it.sellingMode === 'unit' ? Number(it.qty) || 1 : undefined,
      quantityKg: Number(it.qty) || 1,
      unitCost: it.sellingMode === 'unit' ? (it.isGift ? 0 : Number(it.unitCost) || 0) : undefined,
      costPerKg: it.isGift ? 0 : Number(it.unitCost) || 0,
      ...(it.isGift
        ? {
            isGift: true,
            ...(it.giftReferenceUnitCost ? { giftReferenceUnitCost: it.giftReferenceUnitCost } : {}),
          }
        : {}),
      ...(it.isNewProduct && it.newProductSpec
        ? {
            isNewProduct: true,
            newProductSpec: { ...it.newProductSpec, name: it.productName.trim() || it.newProductSpec.name },
          }
        : {}),
    }));
    const requestBody = {
      invoiceId: invoice.id,
      action: 'edit_invoice',
      invoiceNumber: invoiceNumber.trim() || invoice.invoiceNumber,
      ...(supplierId ? { supplierId } : {}),
      supplierName: supplierName.trim() || invoice.supplierName,
      createdAt: createdAtLocal ? new Date(createdAtLocal).toISOString() : invoice.createdAt,
      dueDate: dueDate || undefined,
      notes,
      discountType,
      discountValue,
      taxRatePercent,
      items: mappedItems,
    };

    const applyOfflineEdit = () => {
      const isUnsynced = invoice.id.startsWith(OFFLINE_SUPPLY_ID_PREFIX);
      if (isUnsynced) {
        updatePendingOfflineAdminMutationByTempId(invoice.id, (prev) => ({
          ...prev,
          ...(supplierId ? { supplierId } : {}),
          supplierName: supplierName.trim() || invoice.supplierName,
          notes,
          discountType,
          discountValue,
          taxRatePercent,
          items: mappedItems,
        }));
      } else {
        enqueueAdminOfflineMutation({
          endpoint: '/api/supply-invoices',
          method: 'PATCH',
          body: requestBody,
          label: `تعديل فاتورة توريد #${invoiceNumber.trim() || invoice.invoiceNumber}`,
        });
      }
      const projectedItems: SupplyInvoiceItem[] = items.map((it) => {
        const qty = Number(it.qty) || 1;
        const unitCost = it.isGift ? 0 : Number(it.unitCost) || 0;
        return {
          productId: it.productId,
          productName: it.productName.trim(),
          sellingMode: it.sellingMode,
          unitLabel: it.unitLabel,
          unitsCount: it.sellingMode === 'unit' ? qty : undefined,
          quantityKg: qty,
          unitCost: it.sellingMode === 'unit' ? unitCost : undefined,
          costPerKg: unitCost,
          totalCost: it.isGift ? 0 : Math.round(qty * unitCost * 100) / 100,
          ...(it.isGift
            ? {
                isGift: true,
                ...(it.giftReferenceUnitCost ? { giftReferenceUnitCost: it.giftReferenceUnitCost } : {}),
              }
            : {}),
          isNewProduct: it.isNewProduct,
          newProductSpec: it.newProductSpec,
        };
      });
      onSaved(
        {
          ...invoice,
          invoiceNumber: invoiceNumber.trim() || invoice.invoiceNumber,
          supplierId: supplierId || invoice.supplierId,
          supplierName: supplierName.trim() || invoice.supplierName,
          dueDate: dueDate || undefined,
          notes,
          items: projectedItems,
          subtotalAmount: pricingSummary.subtotalAmount,
          discountType: pricingSummary.discountType,
          discountValue: pricingSummary.discountValue,
          discountAmount: pricingSummary.discountAmount,
          taxRatePercent: pricingSummary.taxRatePercent,
          taxAmount: pricingSummary.taxAmount,
          totalAmount: grandTotal,
          remainingAmount: nextRemaining,
          offlinePendingSync: true,
        },
        'تم حفظ تعديلات الفاتورة محلياً (أوفلاين) — ستُرفع تلقائياً فور عودة الاتصال'
      );
    };

    try {
      if (invoice.id.startsWith(OFFLINE_SUPPLY_ID_PREFIX) || isAppOfflineNow()) {
        applyOfflineEdit();
        return;
      }
      const token =
        typeof window !== 'undefined'
          ? sessionStorage.getItem('admin_token') ||
            localStorage.getItem('admin_token') ||
            (() => {
              try {
                return JSON.parse(localStorage.getItem('nuts_admin_session') || '{}')?.token || '';
              } catch {
                return '';
              }
            })()
          : '';
      const res = await fetch('/api/supply-invoices', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
        },
        body: JSON.stringify(requestBody),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'تعذر حفظ تعديلات فاتورة المشتريات');
      } else {
        onSaved(
          data.invoice,
          data.message || `تم تحديث فاتورة المشتريات #${data.invoice?.invoiceNumber || invoiceNumber}`
        );
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        markNetworkConnectivityState(false);
        applyOfflineEdit();
      } else {
        setError('خطأ في الاتصال بالخادم أثناء حفظ الفاتورة');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-3xl border border-[#E8E0D5] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#231710] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-cairo font-black text-base text-[#D4AF37]">
              تعديل فاتورة المشتريات #{invoice.invoiceNumber}
            </h3>
            <p className="text-[11px] text-white/75 mt-0.5">
              تعديل بيانات المورد والبنود والكميات والتكلفة مع تحديث المخزون وحساب المورد أوتوماتيكياً
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-xl text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 bg-[#FAF6F0]/40">
          {invoice.status === 'approved' && (
            <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl p-3 text-xs font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                هذه الفاتورة <strong>معتمدة بالفعل</strong> — أي تعديل في الكميات أو التكلفة سيعدّل أرصدة المخزون الفعلية وتكلفة الشراء ومديونية المورد فوراً ويسجّله في سجل التدقيق.
              </span>
            </div>
          )}

          {error && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-2xl p-3 text-xs font-bold">
              {error}
            </div>
          )}

          {/* Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">كود / رقم الفاتورة</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">
                المورد (من جدول الموردين)
              </label>
              {suppliers.length > 0 ? (
                <select
                  value={supplierId || supplierName}
                  onChange={(e) => {
                    const matched = suppliers.find((s) => s.id === e.target.value);
                    if (matched) {
                      setSupplierId(matched.id);
                      setSupplierName(matched.name);
                    } else {
                      setSupplierId('');
                      setSupplierName(e.target.value);
                    }
                  }}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
                >
                  {!suppliers.some((s) => s.id === supplierId) && supplierName && (
                    <option value={supplierId || supplierName}>{supplierName}</option>
                  )}
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                      {sup.specialty ? ` — ${sup.specialty}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
                />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">تاريخ الفاتورة</label>
              <input
                type="datetime-local"
                value={createdAtLocal}
                onChange={(e) => setCreatedAtLocal(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">تاريخ الاستحقاق (اختياري)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">ملاحظات الفاتورة</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات التوريد أو تفاصيل الشحن..."
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-medium text-[#231710]"
              />
            </div>
          </div>

          {/* Add Item Bar (Searchable Combobox + Quick-Add New Product) */}
          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[230px]">
              <SupplyProductSearchSelect
                products={products}
                categories={effectiveCategories}
                selectedProductId=""
                placeholder="ابحث لإضافة صنف للفاتورة (الاسم / الباركود / كود الميزان)..."
                onSelectProduct={handleAddProductObj}
                onRequestQuickAdd={(initialName) => setQuickAddState({ open: true, initialName })}
              />
            </div>
            <button
              type="button"
              onClick={() => setQuickAddState({ open: true, initialName: '' })}
              className="min-h-[38px] px-3.5 py-1.5 bg-[#D4AF37] hover:bg-[#c5a02e] text-[#231710] font-cairo font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>+ منتج جديد سريع</span>
            </button>
            <button
              type="button"
              onClick={handleAddFreightRow}
              className="min-h-[38px] px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>+ مصاريف نقل / شحن</span>
            </button>
          </div>

          {/* Items Table */}
          <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-right border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                    <th className="p-2.5 w-10 text-center">#</th>
                    <th className="p-2.5">الصنف / البيان</th>
                    <th className="p-2.5 text-center w-28">الكمية</th>
                    <th className="p-2.5 text-center w-32">التكلفة / هدية</th>
                    <th className="p-2.5 text-center w-28">الإجمالي (ج.م)</th>
                    <th className="p-2.5 text-center w-14">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE2]">
                  {items.map((row, idx) => {
                    const lineTotal = row.isGift
                      ? 0
                      : Math.round((Number(row.qty) || 0) * (Number(row.unitCost) || 0) * 100) / 100;
                    return (
                      <tr key={row.key} className="hover:bg-[#FAF6F0]/50">
                        <td className="p-2 text-center font-mono text-[#6B5644]">{idx + 1}</td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.productName}
                            onChange={(e) => handleUpdateRow(row.key, { productName: e.target.value })}
                            className="w-full bg-transparent border border-transparent focus:border-[#E8E0D5] focus:bg-white rounded-lg px-2 py-1 font-bold text-[#231710]"
                          />
                          <div className="flex flex-wrap items-center gap-1.5 px-2">
                            <span className="text-[10px] text-[#8A735E]">
                              {row.sellingMode === 'unit' ? `بالوحدة (${row.unitLabel})` : 'بالوزن (كجم)'}
                            </span>
                            {row.isGift && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-black">
                                <Gift className="w-2.5 h-2.5" />
                                <span>هدية مجانية</span>
                              </span>
                            )}
                            {row.isNewProduct && row.newProductSpec && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-black">
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>صنف جديد (بيع {row.newProductSpec.salePrice} ج.م)</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            step={row.sellingMode === 'unit' ? '1' : 'any'}
                            min="0.001"
                            value={row.qty}
                            onChange={(e) =>
                              handleUpdateRow(row.key, { qty: Number(e.target.value) || 0 })
                            }
                            className="w-24 text-center bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1.5 font-bold text-[#231710]"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              disabled={Boolean(row.isGift)}
                              value={row.isGift ? 0 : row.unitCost}
                              onChange={(e) =>
                                handleUpdateRow(row.key, { unitCost: Number(e.target.value) || 0 })
                              }
                              className={`w-24 text-center border rounded-lg px-2 py-1 font-bold ${
                                row.isGift
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-not-allowed'
                                  : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#231710]'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextGift = !row.isGift;
                                const matchedProd = products.find((p) => p.id === row.productId);
                                const restoreCost = matchedProd
                                  ? Number(
                                      (matchedProd.sellingMode === 'unit'
                                        ? matchedProd.unitCost ?? matchedProd.costPerKg
                                        : matchedProd.costPerKg) ?? row.giftReferenceUnitCost ?? 0
                                    )
                                  : Number(row.giftReferenceUnitCost ?? 0);
                                handleUpdateRow(row.key, {
                                  isGift: nextGift,
                                  unitCost: nextGift ? 0 : restoreCost,
                                  giftReferenceUnitCost:
                                    nextGift && row.unitCost > 0 ? row.unitCost : row.giftReferenceUnitCost,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black border cursor-pointer ${
                                row.isGift
                                  ? 'bg-emerald-600 border-emerald-700 text-white'
                                  : 'bg-white border-[#E8E0D5] text-[#6B5644] hover:bg-emerald-50'
                              }`}
                            >
                              <Gift className="w-2.5 h-2.5" />
                              <span>{row.isGift ? 'إلغاء الهدية' : 'بند هدية'}</span>
                            </button>
                          </div>
                        </td>
                        <td className="p-2 text-center font-black text-emerald-700 tabular-nums">
                          {row.isGift ? 'مجاني (0 ج.م)' : `${lineTotal.toLocaleString('ar-EG')} ج.م`}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.key)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="حذف البند"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <SupplyInvoicePricingFooter
            subtotalAmount={subtotalAmount}
            discountType={discountType}
            discountValue={discountValue}
            taxRatePercent={taxRatePercent}
            giftItemsCount={giftItemsCount}
            onChangeDiscountType={setDiscountType}
            onChangeDiscountValue={setDiscountValue}
            onChangeTaxRatePercent={setTaxRatePercent}
          />
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-[#E8E0D5] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
            <span className="text-[#6B5644]">عدد البنود: {items.length}</span>
            <span className="text-base font-black text-[#231710]">
              الإجمالي الجديد: <span className="text-emerald-700">{grandTotal.toLocaleString('ar-EG')} ج.م</span>
            </span>
            {paidAmt > 0 && (
              <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                المتبقي بعد المسدد ({paidAmt.toLocaleString('ar-EG')} ج): {nextRemaining.toLocaleString('ar-EG')} ج.م
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 bg-[#FAF6F0] hover:bg-[#EFE6D8] border border-[#E8E0D5] text-[#231710] rounded-xl text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-[40px] px-5 py-2 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ تعديلات الفاتورة'}</span>
            </button>
          </div>
        </div>
      </div>

      <QuickNewSupplyProductModal
        open={quickAddState.open}
        initialName={quickAddState.initialName}
        products={products}
        categories={effectiveCategories}
        existingDraftBarcodes={items.map((it) => it.newProductSpec?.barcode || '').filter(Boolean)}
        willAutoApprove={invoice.status === 'approved'}
        onClose={() => setQuickAddState({ open: false, initialName: '' })}
        onConfirm={handleConfirmQuickAdd}
      />
    </div>
  );
}
