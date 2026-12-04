'use client';

import React from 'react';
import { Download } from 'lucide-react';
import type { StoreSettings } from '@/types/store';
import { sanitizeDecimalInput } from '@/lib/form-guards';

export interface PaymentHardwareDraft {
  enableTax: boolean;
  taxRatePercent: string;
  taxPricingMode: 'inclusive' | 'exclusive';
  taxRegistrationNumber: string;
  taxActivityCode: string;
  taxBranchId: string;
  enableCreditSales: boolean;
  creditSalesRequireApproval: boolean;
  enableDirectEscPosPrint: boolean;
  autoOpenCashDrawer: boolean;
  thermalPaperWidthMm: 58 | 80;
  requireElectronicPaymentRef: boolean;
}

export function buildPaymentDraft(s: StoreSettings): PaymentHardwareDraft {
  return {
    enableTax: Boolean(s.enableTax),
    taxRatePercent: String(s.taxRatePercent ?? 14),
    taxPricingMode: s.taxPricingMode === 'exclusive' ? 'exclusive' : 'inclusive',
    taxRegistrationNumber: s.taxRegistrationNumber || '',
    taxActivityCode: s.taxActivityCode || '',
    taxBranchId: s.taxBranchId || '0',
    enableCreditSales: Boolean(s.enableCreditSales),
    creditSalesRequireApproval: s.creditSalesRequireApproval !== false,
    enableDirectEscPosPrint: Boolean(s.enableDirectEscPosPrint),
    autoOpenCashDrawer: s.autoOpenCashDrawer !== false,
    thermalPaperWidthMm: s.thermalPaperWidthMm === 58 ? 58 : 80,
    requireElectronicPaymentRef: s.requireElectronicPaymentRef !== false,
  };
}

interface SettingsPaymentHardwarePanelProps {
  visible: boolean;
  draft: PaymentHardwareDraft;
  onChangeDraft: (patch: Partial<PaymentHardwareDraft>) => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function SettingsPaymentHardwarePanel({
  visible,
  draft,
  onChangeDraft,
  showToast,
}: SettingsPaymentHardwarePanelProps) {
  const handleDownloadKioskLauncher = async () => {
    const posUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/pos` : 'https://hafsahnuts.com/pos';
    const batContent = [
      '@echo off',
      'chcp 65001 >nul',
      `set "MIZAN_POS_URL=${posUrl}"`,
      'set "BROWSER_EXE="',
      'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
      'if "%BROWSER_EXE%"=="" if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
      'if "%BROWSER_EXE%"=="" if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
      'if "%BROWSER_EXE%"=="" if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
      'set "POS_PROFILE_DIR=%LOCALAPPDATA%\\HafsaRoastery_Cashier_Profile"',
      'start "" "%BROWSER_EXE%" --app="%MIZAN_POS_URL%" --kiosk-printing --user-data-dir="%POS_PROFILE_DIR%" --disable-extensions --disable-background-networking --disable-sync --disable-translate --renderer-process-limit=2 --js-flags="--max-old-space-size=512"',
      'exit /b 0',
    ].join('\r\n');

    const desktopApi = (
      window as unknown as {
        mizanDesktop?: {
          isDesktop?: boolean;
          saveTextFile?: (p: {
            content: string;
            defaultFilename?: string;
            title?: string;
            extensions?: string[];
            filterName?: string;
          }) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
        };
      }
    ).mizanDesktop;

    if (desktopApi?.isDesktop && typeof desktopApi.saveTextFile === 'function') {
      const res = await desktopApi.saveTextFile({
        content: batContent,
        defaultFilename: 'HafsaRoastery-Cashier-Launcher.bat',
        title: 'حفظ مشغّل الكاشير الصامت (Windows .bat)',
        extensions: ['bat'],
        filterName: 'Windows Batch File',
      });
      if (res.canceled) return;
      if (res.ok) showToast(`تم حفظ مشغّل الكاشير في: ${res.filePath || 'الجهاز'}`);
      else showToast(res.error || 'تعذر حفظ مشغّل الكاشير', 'error');
      return;
    }

    const blob = new Blob([batContent], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'HafsaRoastery-Cashier-Launcher.bat';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('تم تحميل مشغّل الكاشير الصامت لسطح المكتب بنجاح');
  };

  return (
    <div className={visible ? 'space-y-4' : 'hidden'}>
      <div className="border-b border-[#E8E0D5] pb-3">
        <h3 className="text-base font-bold text-[#231710]">
          الضريبة والبيع الآجل وأجهزة الكاشير والطباعة
        </h3>
        <p className="text-xs text-[#6B5644] mt-0.5">
          إعدادات ضريبة القيمة المضافة والربط الضريبي، سياسة البيع الآجل والديون، الطابعة الحرارية، ودرج النقدية.
        </p>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-[11px] text-slate-600">
        ملاحظة: بيانات التحويل الإلكتروني (إنستا باي وفودافون كاش) وحدود الشحن المجاني وأسعار المحافظات أصبحت موحّدة داخل قسم <strong>المتجر الإلكتروني ← الدفع والشحن والمحافظات</strong>.
      </div>

      {/* Egyptian VAT & ETA E-Receipt */}
      <div className="pt-2 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#231710]">
              الضريبة المصرية والإيصال الإلكتروني الاختياري (14% VAT &amp; ETA E-Receipt)
            </h4>
            <p className="text-[11px] text-[#6B5644]">
              مغلق افتراضياً للمحلات العادية؛ عند التفعيل يتم حساب الضريبة وطباعة رقم التسجيل الضريبي ورمز QR الضريبي على البون.
            </p>
          </div>
          <label className="flex items-center gap-2 bg-[#FAF6F0] border border-[#E8E0D5] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enableTax}
              onChange={(e) => onChangeDraft({ enableTax: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
            <span>تفعيل الضريبة على الفواتير</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">
              نسبة ضريبة القيمة المضافة (%)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={draft.taxRatePercent}
              onChange={(e) =>
                onChangeDraft({ taxRatePercent: sanitizeDecimalInput(e.target.value) })
              }
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">
              سياسة احتساب الضريبة
            </label>
            <select
              value={draft.taxPricingMode}
              onChange={(e) =>
                onChangeDraft({
                  taxPricingMode: e.target.value === 'exclusive' ? 'exclusive' : 'inclusive',
                })
              }
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]"
            >
              <option value="inclusive">شاملة داخل سعر البيع (Inclusive)</option>
              <option value="exclusive">تُضاف فوق سعر البيع (Exclusive)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">
              رقم التسجيل الضريبي (RIN - 9 أرقام)
            </label>
            <input
              dir="ltr"
              value={draft.taxRegistrationNumber}
              onChange={(e) => onChangeDraft({ taxRegistrationNumber: e.target.value })}
              placeholder="100-200-300"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">
              كود النشاط الضريبي (Tax Activity Code)
            </label>
            <input
              dir="ltr"
              value={draft.taxActivityCode}
              onChange={(e) => onChangeDraft({ taxActivityCode: e.target.value })}
              placeholder="4721"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">
              كود الفرع بمنظومة الإيصال الإلكتروني (Branch ID)
            </label>
            <input
              dir="ltr"
              value={draft.taxBranchId}
              onChange={(e) => onChangeDraft({ taxBranchId: e.target.value })}
              placeholder="0"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]"
            />
          </div>
        </div>
      </div>

      {/* Credit Sales Master Admin Lock */}
      <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
        <h4 className="text-sm font-bold text-[#231710]">
          التحكم المركزي في البيع الآجل وذمم العملاء (AR)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">تفعيل البيع الآجل على شاشة الكاشير</div>
              <div className="text-[11px] text-[#6B5644]">
                عند إيقاف هذا المفتاح يُقفل البيع الآجل نهائياً أمام الكاشير
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.enableCreditSales}
              onChange={(e) => onChangeDraft({ enableCreditSales: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">قصر البيع الآجل على العملاء المعتمدين فقط</div>
              <div className="text-[11px] text-[#6B5644]">
                يشترط تفعيل الحساب الآجل للعميل وعدم تجاوز حده الائتماني
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.creditSalesRequireApproval}
              onChange={(e) => onChangeDraft({ creditSalesRequireApproval: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
          </label>
        </div>
      </div>

      {/* POS Hardware (ESC/POS + Cash Drawer) & Kiosk Launcher */}
      <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
        <h4 className="text-sm font-bold text-[#231710]">
          تعدد نقاط الكاشير والطباعة الحرارية المباشرة (ESC/POS &amp; Cash Drawer)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">
                الطباعة الحرارية الصامتة تلقائياً (WebUSB / WebSerial)
              </div>
              <div className="text-[11px] text-[#6B5644]">
                إرسال البون مباشرة للطابعة الحرارية بدون نافذة معاينة المتصفح
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.enableDirectEscPosPrint}
              onChange={(e) => onChangeDraft({ enableDirectEscPosPrint: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">فتح درج النقدية تلقائياً مع الفاتورة (ESC p)</div>
              <div className="text-[11px] text-[#6B5644]">
                إرسال نبضة RJ11 لفتح درج النقدية مع طباعة البون
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.autoOpenCashDrawer}
              onChange={(e) => onChangeDraft({ autoOpenCashDrawer: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
          </label>

          <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] space-y-1.5">
            <label className="block text-xs font-bold text-[#231710]">
              مقاس ورق الطابعة الحرارية (RONGTA / XPrinter)
            </label>
            <select
              value={String(draft.thermalPaperWidthMm)}
              onChange={(e) =>
                onChangeDraft({ thermalPaperWidthMm: e.target.value === '58' ? 58 : 80 })
              }
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none"
            >
              <option value="80">80 مم — رول سوبرماركت عريض قياسي (74mm طباعة)</option>
              <option value="58">58 مم — رول طابعة حرارية مدمجة RP58 (52mm طباعة)</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">
                إلزام الكاشير برقم مرجع فودافون كاش / إنستاباي
              </div>
              <div className="text-[11px] text-[#6B5644]">
                منع إصدار فاتورة دفع إلكتروني بدون تسجيل رقم العملية المرجعي للمراجعة
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.requireElectronicPaymentRef}
              onChange={(e) => onChangeDraft({ requireElectronicPaymentRef: e.target.checked })}
              className="w-4 h-4 rounded text-[#231710]"
            />
          </label>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-[#231710]">
              أيقونة التشغيل المباشر لماكينة الكاشير (Windows i3 4GB RAM + الطباعة الصامتة)
            </div>
            <div className="text-[11px] text-[#6B5644]">
              ملف تشغيل جاهز يفتح شاشة الكاشير بوضع التطبيق الكامل والطباعة الفورية بدون نافذة معاينة مع توفير الرامات
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleDownloadKioskLauncher()}
            className="px-3.5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تحميل مشغّل الكاشير (Windows .bat)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
