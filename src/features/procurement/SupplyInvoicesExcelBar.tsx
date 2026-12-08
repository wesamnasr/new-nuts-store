'use client';

import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { Product, SupplyInvoice } from '@/types/store';
import { readStoredAdminToken, recheckAdminSessionOn401 } from '@/features/admin/admin-offline.helpers';
import { broadcastLiveSync } from '@/lib/live-sync';
import {
  downloadSupplyInvoicesBackupWorkbook,
  parseSupplyInvoicesBackupBuffer,
} from '@/modules/procurement/supply-excel-backup';

interface SupplyInvoicesExcelBarProps {
  supplyInvoices: SupplyInvoice[];
  products: Product[];
  canImport: boolean;
  onImported: () => void;
}

export default function SupplyInvoicesExcelBar({
  supplyInvoices,
  products,
  canImport,
  onImported,
}: SupplyInvoicesExcelBarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [parsedInvoices, setParsedInvoices] = useState<SupplyInvoice[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [stockMode, setStockMode] = useState<'archive_only' | 'apply_stock'>('archive_only');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const { invoices, warnings } = await parseSupplyInvoicesBackupBuffer(buf, products);
      setParsedInvoices(invoices);
      setParseWarnings(warnings);
      if (invoices.length === 0) {
        setStatusMsg({ ok: false, text: warnings[0] || 'لم يتم العثور على فواتير شراء صالحة في الملف' });
      }
    } catch (err: any) {
      setParsedInvoices([]);
      setStatusMsg({ ok: false, text: err?.message || 'تعذر قراءة ملف Excel المرفوع' });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (parsedInvoices.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const token = readStoredAdminToken();
      const res = await fetch('/api/supply-invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}`, 'x-admin-token': token } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'import_supply_batch',
          invoices: parsedInvoices,
          stockMode,
          replaceExisting: stockMode === 'archive_only' ? replaceExisting : false,
        }),
      });
      if (res.status === 401) {
        await recheckAdminSessionOn401();
        setStatusMsg({ ok: false, text: 'انتهت الجلسة — أعد تسجيل الدخول وحاول مرة أخرى' });
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({ ok: false, text: data.error || 'تعذر حقن فواتير الشراء' });
        return;
      }
      broadcastLiveSync('supply');
      onImported();
      setStatusMsg({ ok: true, text: data.message || 'تم استيراد فواتير الشراء بنجاح' });
      setParsedInvoices([]);
    } catch {
      setStatusMsg({ ok: false, text: 'حدث خطأ في الاتصال أثناء حقن فواتير الشراء' });
    } finally {
      setBusy(false);
    }
  };

  const totalPreviewAmount = Math.round(
    parsedInvoices.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0) * 100
  ) / 100;

  return (
    <>
      <button
        type="button"
        onClick={() => downloadSupplyInvoicesBackupWorkbook(supplyInvoices, products)}
        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E8E0D5] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
      >
        <Download className="w-3.5 h-3.5 text-[#9A6836]" />
        <span>تصدير إكسيل المشتريات ({supplyInvoices.length})</span>
      </button>

      {canImport && (
        <button
          type="button"
          onClick={() => {
            setStatusMsg(null);
            setModalOpen(true);
          }}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#C88A4B] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
        >
          <Upload className="w-3.5 h-3.5 text-[#9A6836]" />
          <span>استيراد فواتير شراء (Excel)</span>
        </button>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8E0D5] max-w-lg w-full overflow-hidden shadow-xl">
            <div className="bg-[#231710] text-[#FAF6F0] px-4 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-cairo font-extrabold text-sm">
                  حقن واستيراد فواتير الشراء من ملف Excel (.xlsx)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#FAF6F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={handleFilePicked}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-4 px-4 rounded-2xl border-2 border-dashed border-[#C88A4B] bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] font-cairo font-extrabold flex flex-col items-center gap-1.5 cursor-pointer transition"
              >
                <Upload className="w-5 h-5 text-[#9A6836]" />
                <span>{fileName ? `الملف المختار: ${fileName}` : 'اضغط لاختيار ملف فواتير الشراء (.xlsx)'}</span>
              </button>

              <div className="space-y-2 bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl p-3">
                <span className="font-cairo font-extrabold text-[#231710] block">وضع التعامل مع المخزون:</span>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={stockMode === 'archive_only'}
                    onChange={() => setStockMode('archive_only')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-[#231710] block">حفظ سجل فواتير الشراء فقط (بدون مضاعفة المخزون الحالي)</strong>
                    <span className="text-[11px] text-[#6B5B4E]">
                      مناسب عند استرجاع أو حقن فواتير شراء سابقة بعد حقن أرصدة المنتجات الفعلية.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={stockMode === 'apply_stock'}
                    onChange={() => setStockMode('apply_stock')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-[#231710] block">إضافة كميات الفواتير للمخزون الحالي وتحديث متوسط التكلفة</strong>
                    <span className="text-[11px] text-[#6B5B4E]">
                      مناسب عند استيراد فواتير توريد بضاعة جديدة لم تُضف للمخزون بعد.
                    </span>
                  </span>
                </label>

                {stockMode === 'archive_only' && (
                  <label className="flex items-center gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                    />
                    <span className="text-[11px] font-bold text-[#231710]">
                      تحديث بيانات الفواتير الموجودة مسبقاً بنفس الرقم (بدل تخطيها)
                    </span>
                  </label>
                )}
              </div>

              {parsedInvoices.length > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[#166534] font-bold tabular-nums">
                  جاهز للحقن: {parsedInvoices.length} فاتورة شراء بإجمالي{' '}
                  {totalPreviewAmount.toLocaleString('en-US')} ج.م
                  {parseWarnings.length > 0 && (
                    <div className="text-[11px] text-amber-800 mt-1">{parseWarnings[0]}</div>
                  )}
                </div>
              )}

              {statusMsg && (
                <div
                  className={`p-3 rounded-xl font-bold flex items-center gap-1.5 border ${
                    statusMsg.ok
                      ? 'bg-emerald-50 border-emerald-200 text-[#166534]'
                      : 'bg-rose-50 border-rose-200 text-[#B91C1C]'
                  }`}
                >
                  {statusMsg.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  <span>{statusMsg.text}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E0D5]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] font-bold text-[#231710] cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  disabled={busy || parsedInvoices.length === 0}
                  onClick={handleConfirmImport}
                  className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c39e2b] disabled:opacity-40 text-[#231710] font-cairo font-extrabold cursor-pointer transition"
                >
                  {busy ? 'جارٍ الحقن...' : `تأكيد حقن ${parsedInvoices.length} فاتورة شراء`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
