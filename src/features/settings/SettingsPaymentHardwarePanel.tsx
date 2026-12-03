'use client';

import React from 'react';
import { Download } from 'lucide-react';
import type { StoreSettings } from '@/types/store';

interface SettingsPaymentHardwarePanelProps {
  visible: boolean;
  settings: StoreSettings;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export default function SettingsPaymentHardwarePanel({
  visible,
  settings,
  showToast,
}: SettingsPaymentHardwarePanelProps) {
  return (
    <div className={visible ? 'space-y-4' : 'hidden'}>
      <div className="border-b border-[#E8E0D5] pb-3">
        <h3 className="text-base font-bold text-[#231710]">
          وسائل الدفع الإلكتروني وحد الشحن المجاني
        </h3>
        <p className="text-xs text-[#6B5644] mt-0.5">
          بيانات التحويل عبر إنستا باي وفودافون كاش والحد الأدنى للشحن المجاني.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            حد الشحن المجاني التلقائي (ج.م)
          </label>
          <input
            name="freeShippingThreshold"
            type="number"
            min={0}
            defaultValue={settings.freeShippingThreshold}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-sm font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            عنوان الدفع عبر إنستا باي
          </label>
          <input
            name="instapayAddress"
            defaultValue={settings.instapayAddress}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#231710] mb-1.5">
            رقم محفظة فودافون كاش
          </label>
          <input
            name="vodafoneCashNumber"
            defaultValue={settings.vodafoneCashNumber}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#231710] focus:outline-none focus:border-[#231710]"
          />
        </div>
      </div>

      <input type="hidden" name="taxFormPresent" value="1" />

      {/* Egyptian VAT & ETA E-Receipt */}
      <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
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
            <input type="checkbox" name="enableTax" defaultChecked={Boolean(settings.enableTax)} className="w-4 h-4 rounded text-[#231710]" />
            <span>تفعيل الضريبة على الفواتير</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">نسبة ضريبة القيمة المضافة (%)</label>
            <input name="taxRatePercent" type="number" step="0.5" min="0" max="100" defaultValue={settings.taxRatePercent ?? 14} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">سياسة احتساب الضريبة</label>
            <select name="taxPricingMode" defaultValue={settings.taxPricingMode || 'inclusive'} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710]">
              <option value="inclusive">شاملة داخل سعر البيع (Inclusive)</option>
              <option value="exclusive">تُضاف فوق سعر البيع (Exclusive)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">رقم التسجيل الضريبي (RIN - 9 أرقام)</label>
            <input name="taxRegistrationNumber" dir="ltr" defaultValue={settings.taxRegistrationNumber || ''} placeholder="100-200-300" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">كود النشاط الضريبي (Tax Activity Code)</label>
            <input name="taxActivityCode" dir="ltr" defaultValue={settings.taxActivityCode || ''} placeholder="4721" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#231710] mb-1">كود الفرع بمنظومة الإيصال الإلكتروني (Branch ID)</label>
            <input name="taxBranchId" dir="ltr" defaultValue={settings.taxBranchId || '0'} placeholder="0" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono text-[#231710]" />
          </div>
        </div>
      </div>

      {/* Credit Sales Master Admin Lock */}
      <div className="pt-4 border-t border-[#E8E0D5] space-y-3">
        <h4 className="text-sm font-bold text-[#231710]">التحكم المركزي في البيع الآجل وذمم العملاء (AR)</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">تفعيل البيع الآجل على شاشة الكاشير</div>
              <div className="text-[11px] text-[#6B5644]">عند إيقاف هذا المفتاح يُقفل البيع الآجل نهائياً أمام الكاشير</div>
            </div>
            <input type="checkbox" name="enableCreditSales" defaultChecked={Boolean(settings.enableCreditSales)} className="w-4 h-4 rounded text-[#231710]" />
          </label>
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">قصر البيع الآجل على العملاء المعتمدين فقط</div>
              <div className="text-[11px] text-[#6B5644]">يشترط تفعيل الحساب الآجل للعميل وعدم تجاوز حده الائتماني</div>
            </div>
            <input type="checkbox" name="creditSalesRequireApproval" defaultChecked={settings.creditSalesRequireApproval !== false} className="w-4 h-4 rounded text-[#231710]" />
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
              <div className="text-xs font-bold text-[#231710]">الطباعة الحرارية الصامتة تلقائياً (WebUSB / WebSerial)</div>
              <div className="text-[11px] text-[#6B5644]">إرسال البون مباشرة للطابعة الحرارية بدون نافذة معاينة المتصفح</div>
            </div>
            <input type="checkbox" name="enableDirectEscPosPrint" defaultChecked={Boolean(settings.enableDirectEscPosPrint)} className="w-4 h-4 rounded text-[#231710]" />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">فتح درج النقدية تلقائياً مع الفاتورة (ESC p)</div>
              <div className="text-[11px] text-[#6B5644]">إرسال نبضة RJ11 لفتح درج النقدية مع طباعة البون</div>
            </div>
            <input type="checkbox" name="autoOpenCashDrawer" defaultChecked={settings.autoOpenCashDrawer !== false} className="w-4 h-4 rounded text-[#231710]" />
          </label>

          <div className="p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] space-y-1.5">
            <label className="block text-xs font-bold text-[#231710]">مقاس ورق الطابعة الحرارية (RONGTA / XPrinter)</label>
            <select name="thermalPaperWidthMm" defaultValue={String(settings.thermalPaperWidthMm === 58 ? 58 : 80)} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold text-[#231710] outline-none">
              <option value="80">80 مم — رول سوبرماركت عريض قياسي (74mm طباعة)</option>
              <option value="58">58 مم — رول طابعة حرارية مدمجة RP58 (52mm طباعة)</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#231710]">إلزام الكاشير برقم مرجع فودافون كاش / إنستاباي</div>
              <div className="text-[11px] text-[#6B5644]">منع إصدار فاتورة دفع إلكتروني بدون تسجيل رقم العملية المرجعي للمراجعة</div>
            </div>
            <input type="checkbox" name="requireElectronicPaymentRef" defaultChecked={Boolean(settings.requireElectronicPaymentRef)} className="w-4 h-4 rounded text-[#231710]" />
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
            onClick={() => {
              const posUrl = typeof window !== 'undefined' ? `${window.location.origin}/pos` : 'https://hafsahnuts.com/pos';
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
            }}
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
