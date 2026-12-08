'use client';

import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { Order, Product } from '@/types/store';
import { readStoredAdminToken, recheckAdminSessionOn401 } from '@/features/admin/admin-offline.helpers';
import { broadcastLiveSync } from '@/lib/live-sync';
import {
  downloadSalesInvoicesBackupWorkbook,
  parseSalesInvoicesBackupBuffer,
} from '@/modules/orders/orders-excel-backup';

interface SalesInvoicesExcelImportModalProps {
  isOpen: boolean;
  orders: Order[];
  products: Product[];
  adminToken?: string;
  onClose: () => void;
  onImported: (msg: string) => void;
}

export default function SalesInvoicesExcelImportModal({
  isOpen,
  orders,
  products,
  adminToken,
  onClose,
  onImported,
}: SalesInvoicesExcelImportModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsedOrders, setParsedOrders] = useState<Order[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [stockMode, setStockMode] = useState<'archive_only' | 'deduct_stock'>('archive_only');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!isOpen) return null;

  const existingNumbers = new Set(
    (orders || []).map((o) => String(o.orderNumber || '').trim().toLowerCase())
  );
  const newOrdersPreviewCount = parsedOrders.filter(
    (o) => !existingNumbers.has(String(o.orderNumber || '').trim().toLowerCase())
  ).length;
  const duplicatePreviewCount = parsedOrders.length - newOrdersPreviewCount;
  const totalRevenuePreview = Math.round(
    parsedOrders.reduce((s, o) => s + (Number(o.total) || 0), 0) * 100
  ) / 100;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const res = await parseSalesInvoicesBackupBuffer(buf, products);
      setParsedOrders(res.orders);
      setWarnings(res.warnings);
      if (res.orders.length === 0) {
        setFeedback({
          ok: false,
          text: res.warnings[0] || 'لم يتم العثور على فواتير مبيعات صالحة داخل الملف',
        });
      }
    } catch (err: any) {
      setParsedOrders([]);
      setFeedback({ ok: false, text: err?.message || 'تعذر قراءة ملف إكسيل المرفوع' });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (parsedOrders.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = adminToken || readStoredAdminToken();
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'import_sales_invoices',
          orders: parsedOrders,
          stockMode,
        }),
      });
      if (res.status === 401) {
        await recheckAdminSessionOn401();
        setFeedback({ ok: false, text: 'انتهت جلسة الدخول — يرجى إعادة تسجيل الدخول والمحاولة' });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || 'تعذر استيراد فواتير المبيعات' });
        return;
      }
      broadcastLiveSync('sale');
      const msg = data.message || `تم استيراد ${data.importedCount} فاتورة مبيعات بنجاح`;
      setFeedback({ ok: true, text: msg });
      setParsedOrders([]);
      onImported(msg);
    } catch {
      setFeedback({ ok: false, text: 'حدث خطأ في الاتصال أثناء رفع واستعادة الفواتير' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#E8E0D5] max-w-xl w-full overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37] text-[#231710] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-cairo font-extrabold text-sm text-white">
                نسخ واستيراد فواتير المبيعات بنظام Excel (.xlsx)
              </h3>
              <p className="text-[11px] text-[#FAF6F0]/75">
                احفظ نسخة كاملة من الفواتير وأصنافها أو استعدها بأمان في أي وقت بدون تكرار
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-[#FAF6F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Step 1: Take Full Excel Backup */}
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-cairo font-extrabold text-[#231710] block">
                ١. أخذ نسخة احتياطية كاملة لكل فواتير المبيعات ({orders.length} فاتورة)
              </span>
              <span className="text-[11px] text-[#6B5B4E]">
                تشمل رؤوس الفواتير والعملاء والمدفوعات وكل الأصناف المباعة في ورقتين مترابطتين
              </span>
            </div>
            <button
              type="button"
              onClick={() => downloadSalesInvoicesBackupWorkbook(orders, products)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold inline-flex items-center gap-1.5 cursor-pointer transition shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>تحميل نسخة الإكسيل الآن</span>
            </button>
          </div>

          {/* Step 2: Upload & Restore Excel Backup */}
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full py-5 px-4 rounded-2xl border-2 border-dashed border-[#C88A4B] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] font-cairo font-extrabold flex flex-col items-center gap-1.5 cursor-pointer transition"
          >
            <Upload className="w-5 h-5 text-[#9A6836]" />
            <span>
              {fileName
                ? `الملف الجاهز للاستيراد: ${fileName}`
                : '٢. اضغط لاختيار ملف فواتير المبيعات (.xlsx أو .csv) لاستعادته على النظام'}
            </span>
          </button>

          {/* Stock Mode Selection */}
          <div className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3.5 space-y-2.5">
            <span className="font-cairo font-extrabold text-[#231710] block">
              طريقة التعامل مع المخزون الحالي عند الاستيراد:
            </span>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="radio"
                checked={stockMode === 'archive_only'}
                onChange={() => setStockMode('archive_only')}
                className="mt-0.5"
              />
              <span>
                <strong className="text-[#231710] block">
                  استعادة سجل الفواتير والتقارير فقط بدون إعادة خصم المخزون (موصى به)
                </strong>
                <span className="text-[11px] text-[#6B5B4E]">
                  الخيار الآمن عند استرجاع فواتير سابقة بعد حقن أو جرد أرصدة المنتجات الفعلية بالمحل.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="radio"
                checked={stockMode === 'deduct_stock'}
                onChange={() => setStockMode('deduct_stock')}
                className="mt-0.5"
              />
              <span>
                <strong className="text-[#231710] block">
                  استيراد تشغيلي مع خصم الكميات المباعة من رصيد المخزون الحالي
                </strong>
                <span className="text-[11px] text-[#6B5B4E]">
                  استخدمه فقط لو الفواتير المرفوعة مبيعات جديدة لم تُخصم كمياتها من المخزون بعد.
                </span>
              </span>
            </label>
          </div>

          {/* Parsed Preview */}
          {parsedOrders.length > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[#166534] font-bold space-y-1 tabular-nums">
              <div>
                تم قراءة {parsedOrders.length} فاتورة بإجمالي مبيعات{' '}
                {totalRevenuePreview.toLocaleString('en-US')} ج.م
              </div>
              <div className="text-[11px]">
                فواتير جديدة سيتم إضافتها: <strong>{newOrdersPreviewCount}</strong> • فواتير موجودة مسبقاً سيتم تخطيها تلقائياً:{' '}
                <strong>{duplicatePreviewCount}</strong>
              </div>
              {warnings.length > 0 && (
                <div className="text-[11px] text-amber-800">{warnings[0]}</div>
              )}
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-xl font-bold flex items-center gap-1.5 border ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
                  : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] font-bold text-[#231710] cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={busy || parsedOrders.length === 0}
              onClick={handleConfirmRestore}
              className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold cursor-pointer transition"
            >
              {busy ? 'جارٍ الاستعادة...' : `تأكيد استيراد الفواتير (${newOrdersPreviewCount} جديدة)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
