'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2, Save, AlertTriangle } from 'lucide-react';
import { CartItem, Order, OrderStatus, PaymentMethod, Product } from '@/types/store';
import { productMatchesBarcodeQuery } from '@/lib/pricing';

interface SalesInvoiceEditModalProps {
  order: Order | null;
  products: Product[];
  onClose: () => void;
  onSaved: (updated: Order, message: string) => void;
}

interface DraftSaleItem {
  key: string;
  cartItemId?: string;
  productId: string;
  productName: string;
  productImage?: string;
  weightId?: string;
  weightLabel: string;
  customWeightGrams?: number;
  roastOption?: string;
  unitPrice: number;
  quantity: number;
  isWeightMode: boolean;
  originalRaw: CartItem;
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SalesInvoiceEditModal({
  order,
  products,
  onClose,
  onSaved,
}: SalesInvoiceEditModalProps) {
  const [orderNumber, setOrderNumber] = useState('');
  const [createdAtLocal, setCreatedAtLocal] = useState('');
  const [status, setStatus] = useState<OrderStatus>('delivered');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [shippingCost, setShippingCost] = useState<number>(0);
  const [items, setItems] = useState<DraftSaleItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const initializedOrderIdRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) {
      initializedOrderIdRef.current = null;
      return;
    }
    if (initializedOrderIdRef.current === order.id) return;
    initializedOrderIdRef.current = order.id;
    setOrderNumber(order.orderNumber || '');
    setCreatedAtLocal(toDatetimeLocalValue(order.createdAt));
    setStatus(order.status || 'delivered');
    setPaymentMethod(order.paymentMethod || 'cod');
    setCustomerName(order.customerName || '');
    setCustomerPhone(order.customerPhone || '');
    setGovernorate(order.governorate || '');
    setAddress(order.address || '');
    setNotes(order.notes || '');
    setDiscountAmount(Number(order.discountAmount) || 0);
    setShippingCost(Number(order.shippingCost) || 0);
    setError(null);
    setItems(
      (order.items || []).map((it, idx) => {
        const matched = products.find((p) => p.id === it.productId);
        const isWeight = matched ? matched.sellingMode !== 'unit' : Boolean(it.customWeightGrams);
        return {
          key: it.cartItemId || `${it.productId}-${idx}-${Date.now()}`,
          cartItemId: it.cartItemId,
          productId: it.productId,
          productName: it.productName,
          productImage: it.productImage || matched?.image,
          weightId: it.weightId,
          weightLabel: it.weightLabel || (isWeight ? '250 جم' : matched?.unitLabel || 'قطعة'),
          customWeightGrams: it.customWeightGrams,
          roastOption: it.roastOption,
          unitPrice: Number(it.unitPrice) || 0,
          quantity: Number(it.quantity) || 1,
          isWeightMode: isWeight,
          originalRaw: it,
        };
      })
    );
  }, [order, products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        productMatchesBarcodeQuery(p, productSearch) ||
        String(p.pluCode || '').includes(q)
    );
  }, [products, productSearch]);

  const subtotal = useMemo(
    () =>
      Math.round(
        items.reduce((s, it) => s + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1), 0) *
          100
      ) / 100,
    [items]
  );

  if (!order) return null;

  const vipRedeemed = Number(order.vipWalletRedeemed ?? order.vipRedeemedAmount ?? 0) || 0;
  const grandTotal = Math.max(
    0,
    Math.round((subtotal - (Number(discountAmount) || 0) - vipRedeemed + (Number(shippingCost) || 0)) * 100) /
      100
  );

  const handleAddProduct = () => {
    const prod = products.find((p) => p.id === selectedProductId) || filteredProducts[0];
    if (!prod) return;
    const isUnit = prod.sellingMode === 'unit';
    const defaultGrams = isUnit ? undefined : 250;
    const defaultPrice = isUnit
      ? Number(prod.unitPrice ?? prod.pricePerKg ?? 0)
      : Math.round((Number(prod.pricePerKg) || 0) * 0.25);
    const defaultLabel = isUnit ? prod.unitLabel || 'قطعة' : 'ربع 250 جم';
    const newCartItem: CartItem = {
      cartItemId: `added-${prod.id}-${Date.now()}`,
      productId: prod.id,
      productName: prod.name,
      productImage: prod.image,
      weightId: isUnit ? 'u-1' : 'w-250',
      weightLabel: defaultLabel,
      customWeightGrams: defaultGrams,
      roastOption: prod.roastOptions?.[0] || '',
      unitPrice: defaultPrice,
      quantity: 1,
    };
    setItems((prev) => [
      ...prev,
      {
        key: newCartItem.cartItemId,
        cartItemId: newCartItem.cartItemId,
        productId: prod.id,
        productName: prod.name,
        productImage: prod.image,
        weightId: newCartItem.weightId,
        weightLabel: defaultLabel,
        customWeightGrams: defaultGrams,
        roastOption: newCartItem.roastOption,
        unitPrice: defaultPrice,
        quantity: 1,
        isWeightMode: !isUnit,
        originalRaw: newCartItem,
      },
    ]);
    setSelectedProductId('');
  };

  const handleUpdateRow = (key: string, patch: Partial<DraftSaleItem>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if ('customWeightGrams' in patch && row.isWeightMode) {
          const grams =
            typeof patch.customWeightGrams === 'number' && Number.isFinite(patch.customWeightGrams)
              ? Math.round(patch.customWeightGrams)
              : undefined;
          next.customWeightGrams = grams;
          if (grams && grams > 0) {
            next.weightLabel = grams >= 1000 ? `${grams / 1000} كجم` : `${grams} جم`;
            const prod = products.find((p) => p.id === row.productId);
            if (prod && prod.pricePerKg) {
              next.unitPrice = Math.round((prod.pricePerKg * grams) / 1000);
            }
          }
        }
        return next;
      })
    );
  };

  const handleRemoveRow = (key: string) => {
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    if (items.length === 0) {
      setError('يجب وجود صنف واحد على الأقل داخل الفاتورة');
      return;
    }
    const invalidWeightRow = items.find(
      (it) => it.isWeightMode && (!it.customWeightGrams || it.customWeightGrams <= 0)
    );
    if (invalidWeightRow) {
      setError(`يرجى إدخال وزن صحيح بالجرام أكبر من صفر للصنف «${invalidWeightRow.productName}»`);
      return;
    }
    const invalidQtyRow = items.find((it) => !it.quantity || it.quantity < 1);
    if (invalidQtyRow) {
      setError(`يرجى إدخال كمية صحيحة (1 فأكثر) للصنف «${invalidQtyRow.productName}»`);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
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
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
        },
        body: JSON.stringify({
          orderId: order.id,
          action: 'edit_order',
          orderNumber: orderNumber.trim() || order.orderNumber,
          createdAt: createdAtLocal ? new Date(createdAtLocal).toISOString() : order.createdAt,
          status,
          paymentMethod,
          customerName: customerName.trim() || order.customerName,
          customerPhone: customerPhone.trim() || order.customerPhone,
          governorate: governorate.trim() || order.governorate,
          address: address.trim(),
          notes,
          discountAmount: Number(discountAmount) || 0,
          shippingCost: Number(shippingCost) || 0,
          items: items.map((it) => ({
            ...it.originalRaw,
            cartItemId: it.cartItemId || it.key,
            productId: it.productId,
            productName: it.productName.trim(),
            productImage: it.productImage,
            weightId: it.weightId,
            weightLabel: it.weightLabel,
            customWeightGrams: it.customWeightGrams,
            roastOption: it.roastOption,
            unitPrice: Number(it.unitPrice) || 0,
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'تعذر حفظ تعديلات فاتورة المبيعات');
      } else {
        onSaved(
          data.order,
          data.message || `تم حفظ تعديلات الفاتورة #${data.order?.orderNumber || orderNumber}`
        );
      }
    } catch {
      setError('خطأ في الاتصال بالخادم أثناء حفظ التعديلات');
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
              تعديل فاتورة المبيعات #{order.orderNumber}
            </h3>
            <p className="text-[11px] text-white/75 mt-0.5">
              تعديل بيانات العميل، طريقة الدفع، الأصناف، الأوزان، الأسعار، الخصم والشحن مع تسوية المخزون والوردية تلقائياً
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
          <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl p-3 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              عند الحفظ يتم عكس المخزون القديم وإعادة خصم الكميات الجديدة وتسوية إجماليات الوردية والربح الصافي وسجل التدقيق تلقائياً.
            </span>
          </div>

          {error && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-2xl p-3 text-xs font-bold">
              {error}
            </div>
          )}

          {/* Header & Customer Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">رقم الفاتورة</label>
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">التاريخ والوقت</label>
              <input
                type="datetime-local"
                value={createdAtLocal}
                onChange={(e) => setCreatedAtLocal(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">الحالة</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="pending">قيد المراجعة</option>
                <option value="confirmed">تم التأكيد</option>
                <option value="roasting_packing">جاري التحميص والتغليف</option>
                <option value="shipped">خرج مع المندوب</option>
                <option value="delivered">تم التسليم</option>
                <option value="cancelled">ملغي</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">طريقة الدفع</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              >
                <option value="cod">نقدي (كاش / عند الاستلام)</option>
                <option value="card">فيزا الفرع</option>
                <option value="instapay">إنستا باي (InstaPay)</option>
                <option value="vodafone_cash">فودافون كاش</option>
                <option value="vip_wallet">محفظة VIP</option>
                <option value="credit">بيع آجل (ذمم)</option>
                <option value="split">دفع مقسم</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">اسم العميل</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">رقم الموبايل</label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">المحافظة / المنطقة</label>
              <input
                type="text"
                value={governorate}
                onChange={(e) => setGovernorate(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">العنوان</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-medium text-[#231710]"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">ملاحظات الفاتورة</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-medium text-[#231710]"
              />
            </div>
          </div>

          {/* Add Product Bar */}
          <div className="bg-white p-3.5 rounded-2xl border border-[#E8E0D5] flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="ابحث لإضافة صنف..."
              className="min-h-[40px] w-44 bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-medium text-[#231710]"
            />
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="min-h-[40px] flex-1 min-w-[200px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
            >
              <option value="">اختر صنفاً لإضافته للفاتورة ({filteredProducts.length})...</option>
              {filteredProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.sellingMode === 'unit' ? `${p.unitPrice ?? p.pricePerKg} ج` : `${p.pricePerKg} ج/كجم`}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddProduct}
              className="min-h-[40px] px-4 py-2 bg-[#231710] hover:bg-[#3A271C] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة صنف</span>
            </button>
          </div>

          {/* Items Table */}
          <div className="bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
            <div className="overflow-x-auto max-h-[280px]">
              <table className="w-full text-right border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                    <th className="p-2.5">الصنف</th>
                    <th className="p-2.5 text-center w-28">الوزن (جم)</th>
                    <th className="p-2.5 text-center w-24">العدد</th>
                    <th className="p-2.5 text-center w-28">السعر (ج.م)</th>
                    <th className="p-2.5 text-center w-28">الإجمالي</th>
                    <th className="p-2.5 text-center w-14">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE2]">
                  {items.map((row) => {
                    const lineTotal = Math.round((Number(row.unitPrice) || 0) * (Number(row.quantity) || 1) * 100) / 100;
                    return (
                      <tr key={row.key} className="hover:bg-[#FAF6F0]/50">
                        <td className="p-2">
                          <div className="font-bold text-[#231710]">{row.productName}</div>
                          <div className="text-[11px] text-[#8A735E]">{row.weightLabel}</div>
                        </td>
                        <td className="p-2 text-center">
                          {row.isWeightMode ? (
                            <input
                              type="number"
                              step="any"
                              min="1"
                              value={row.customWeightGrams ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                handleUpdateRow(row.key, {
                                  customWeightGrams: raw === '' ? undefined : Number(raw),
                                });
                              }}
                              className={`w-24 text-center border rounded-lg px-2 py-1.5 font-bold text-[#231710] ${
                                !row.customWeightGrams || row.customWeightGrams <= 0
                                  ? 'bg-rose-50 border-rose-400'
                                  : 'bg-[#FAF6F0] border-[#E8E0D5]'
                              }`}
                            />
                          ) : (
                            <span className="text-[11px] text-[#6B5644] font-bold">بالقطعة</span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={row.quantity || ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              handleUpdateRow(row.key, {
                                quantity: raw === '' ? 0 : Math.round(Number(raw) || 0),
                              });
                            }}
                            className={`w-20 text-center border rounded-lg px-2 py-1.5 font-bold text-[#231710] ${
                              !row.quantity || row.quantity < 1
                                ? 'bg-rose-50 border-rose-400'
                                : 'bg-[#FAF6F0] border-[#E8E0D5]'
                            }`}
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.unitPrice}
                            onChange={(e) =>
                              handleUpdateRow(row.key, { unitPrice: Number(e.target.value) || 0 })
                            }
                            className="w-24 text-center bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg px-2 py-1.5 font-bold text-[#231710]"
                          />
                        </td>
                        <td className="p-2 text-center font-black text-emerald-700 tabular-nums">
                          {lineTotal.toLocaleString('ar-EG')} ج.م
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

          {/* Discount & Shipping Adjustments */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-4 rounded-2xl border border-[#E8E0D5]">
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">إجمالي الأصناف</label>
              <div className="min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-2 text-sm font-black text-[#231710]">
                {subtotal.toLocaleString('ar-EG')} ج.م
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">الخصم (ج.م)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5644] mb-1">مصاريف الشحن (ج.م)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={shippingCost}
                onChange={(e) => setShippingCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[40px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710]"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-[#E8E0D5] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="text-base font-black text-[#231710]">
              الصافي النهائي: <span className="text-emerald-700">{grandTotal.toLocaleString('ar-EG')} ج.م</span>
            </span>
            {vipRedeemed > 0 && (
              <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                مخصوم من محفظة VIP: -{vipRedeemed} ج.م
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
    </div>
  );
}
