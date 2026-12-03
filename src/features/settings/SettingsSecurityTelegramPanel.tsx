'use client';

import React from 'react';
import { Eye, EyeOff, Send, ShieldCheck } from 'lucide-react';
import type { StoreSettings } from '@/types/store';

interface SettingsSecurityTelegramPanelProps {
  settingsSubTab: string;
  settings: StoreSettings;
  isFullAdmin: boolean;
  showPasswordText: boolean;
  onToggleShowPassword: () => void;
  onOpenPermissionsTab: () => void;
  newAdminUsername: string;
  newAdminPassword: string;
  newSupplierUsername: string;
  newSupplierPassword: string;
  newCashierUsername: string;
  newCashierPassword: string;
  newAccountantUsername: string;
  newAccountantPassword: string;
  onAdminUsernameChange: (val: string) => void;
  onAdminPasswordChange: (val: string) => void;
  onSupplierUsernameChange: (val: string) => void;
  onSupplierPasswordChange: (val: string) => void;
  onCashierUsernameChange: (val: string) => void;
  onCashierPasswordChange: (val: string) => void;
  onAccountantUsernameChange: (val: string) => void;
  onAccountantPasswordChange: (val: string) => void;
  telegramEnabled: boolean;
  telegramNotifyOrders: boolean;
  telegramNotifySupply: boolean;
  telegramNotifyZReport: boolean;
  telegramNotifyLowStock: boolean;
  telegramTesting: boolean;
  telegramTestFeedback: { success: boolean; message: string } | null;
  onTelegramEnabledChange: (val: boolean) => void;
  onTelegramNotifyOrdersChange: (val: boolean) => void;
  onTelegramNotifySupplyChange: (val: boolean) => void;
  onTelegramNotifyZReportChange: (val: boolean) => void;
  onTelegramNotifyLowStockChange: (val: boolean) => void;
  onTestTelegram: (botToken: string, chatId: string) => void;
}

export default function SettingsSecurityTelegramPanel({
  settingsSubTab,
  settings,
  isFullAdmin,
  showPasswordText,
  onToggleShowPassword,
  onOpenPermissionsTab,
  newAdminUsername,
  newAdminPassword,
  newSupplierUsername,
  newSupplierPassword,
  newCashierUsername,
  newCashierPassword,
  newAccountantUsername,
  newAccountantPassword,
  onAdminUsernameChange,
  onAdminPasswordChange,
  onSupplierUsernameChange,
  onSupplierPasswordChange,
  onCashierUsernameChange,
  onCashierPasswordChange,
  onAccountantUsernameChange,
  onAccountantPasswordChange,
  telegramEnabled,
  telegramNotifyOrders,
  telegramNotifySupply,
  telegramNotifyZReport,
  telegramNotifyLowStock,
  telegramTesting,
  telegramTestFeedback,
  onTelegramEnabledChange,
  onTelegramNotifyOrdersChange,
  onTelegramNotifySupplyChange,
  onTelegramNotifyZReportChange,
  onTelegramNotifyLowStockChange,
  onTestTelegram,
}: SettingsSecurityTelegramPanelProps) {
  const roleCards = [
    {
      title: '1. الأدمن (المدير العام)',
      userVal: newAdminUsername,
      onUser: onAdminUsernameChange,
      userPlaceholder: 'أدخل اسم مستخدم المدير...',
      passVal: newAdminPassword,
      onPass: onAdminPasswordChange,
      passPlaceholder: 'كلمة مرور جديدة للأدمن...',
      currentPass: settings.adminPassword,
    },
    {
      title: '2. المورد (بوابة التوريد والمخزون)',
      userVal: newSupplierUsername,
      onUser: onSupplierUsernameChange,
      userPlaceholder: 'أدخل اسم مستخدم المورد...',
      passVal: newSupplierPassword,
      onPass: onSupplierPasswordChange,
      passPlaceholder: 'كلمة مرور جديدة للمورد...',
      currentPass: settings.supplierPassword,
    },
    {
      title: '3. الكاشير (نقطة البيع والميزان)',
      userVal: newCashierUsername,
      onUser: onCashierUsernameChange,
      userPlaceholder: 'أدخل اسم مستخدم الكاشير...',
      passVal: newCashierPassword,
      onPass: onCashierPasswordChange,
      passPlaceholder: 'كلمة مرور جديدة للكاشير...',
      currentPass: settings.cashierPassword,
    },
    {
      title: '4. المحاسب (المراجعة المالية والجرد)',
      userVal: newAccountantUsername,
      onUser: onAccountantUsernameChange,
      userPlaceholder: 'أدخل اسم مستخدم المحاسب...',
      passVal: newAccountantPassword,
      onPass: onAccountantPasswordChange,
      passPlaceholder: 'كلمة مرور جديدة للمحاسب...',
      currentPass: settings.accountantPassword,
    },
  ];

  return (
    <>
      {/* Sub-Tab 3: الحسابات والأمان */}
      <div className={settingsSubTab === 'security' ? 'space-y-4' : 'hidden'}>
        <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#E8E0D5] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#9A6836]" />
              <span>الحسابات الأساسية وكلمات المرور للأدوار الأربعة</span>
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              اترك حقل كلمة المرور فارغاً للإبقاء على كلمة المرور الحالية دون تغيير.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isFullAdmin && (
              <button
                type="button"
                onClick={onOpenPermissionsTab}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] text-xs font-bold transition cursor-pointer"
              >
                إدارة صلاحيات الأقسام
              </button>
            )}
            <button
              type="button"
              onClick={onToggleShowPassword}
              className="text-xs font-bold text-[#4A3728] hover:text-[#231710] flex items-center gap-1.5 bg-white hover:bg-[#FAF6F0] px-3 py-1.5 rounded-xl border border-[#E8E0D5] cursor-pointer"
            >
              {showPasswordText ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>إخفاء كلمات المرور</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>إظهار كلمات المرور</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {roleCards.map((rc) => (
            <div key={rc.title} className="p-4 rounded-xl bg-white border border-[#E8E0D5] space-y-2.5">
              <label className="block text-xs font-bold text-[#231710]">{rc.title}</label>
              <div>
                <span className="block text-xs font-medium text-[#6B5644] mb-1">اسم المستخدم:</span>
                <input
                  type="text"
                  value={rc.userVal}
                  onChange={(e) => rc.onUser(e.target.value)}
                  placeholder={rc.userPlaceholder}
                  className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
                />
              </div>
              <div>
                <span className="block text-xs font-medium text-[#6B5644] mb-1">
                  كلمة المرور {showPasswordText && rc.currentPass ? `(الحالية: ${rc.currentPass})` : '(محفوظة ومحمية ••••••••)'}:
                </span>
                <input
                  type={showPasswordText ? 'text' : 'password'}
                  value={rc.passVal}
                  onChange={(e) => rc.onPass(e.target.value)}
                  placeholder={rc.passPlaceholder}
                  className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-Tab 4: إشعارات تلجرام */}
      <div className={settingsSubTab === 'telegram' ? 'space-y-4' : 'hidden'}>
        <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#E8E0D5] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#231710] flex items-center gap-2">
              <Send className="w-4 h-4 text-[#9A6836]" />
              <span>إشعارات بوت تلجرام الفورية</span>
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5">
              إرسال تنبيهات لحظية لإدارة المحمصة عند وصول طلبات أونلاين جديدة، فواتير التوريد، وتقفيل الوردية.
            </p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer bg-white px-3.5 py-2 rounded-xl border border-[#E8E0D5]">
            <input type="checkbox" checked={telegramEnabled} onChange={(e) => onTelegramEnabledChange(e.target.checked)} className="w-4 h-4 rounded text-[#231710] cursor-pointer" />
            <span className="text-xs font-bold text-[#231710]">تفعيل إشعارات تلجرام</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">رمز بوت تلجرام</label>
            <input name="telegramBotToken" dir="ltr" defaultValue={settings?.telegramBotToken || ''} placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ..." className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">معرف محادثة أو مجموعة الإدارة</label>
            <input name="telegramChatId" dir="ltr" defaultValue={settings?.telegramChatId || ''} placeholder="-1001234567890" className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[#231710] focus:outline-none focus:border-[#231710]" />
          </div>

          <div className="sm:col-span-2 pt-3 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
                <input type="checkbox" checked={telegramNotifyOrders} onChange={(e) => onTelegramNotifyOrdersChange(e.target.checked)} className="rounded text-[#231710]" />
                <span>طلبات الأونلاين الجديدة</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
                <input type="checkbox" checked={telegramNotifySupply} onChange={(e) => onTelegramNotifySupplyChange(e.target.checked)} className="rounded text-[#231710]" />
                <span>فواتير التوريد والمخزون</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
                <input type="checkbox" checked={telegramNotifyZReport} onChange={(e) => onTelegramNotifyZReportChange(e.target.checked)} className="rounded text-[#231710]" />
                <span>تقفيل وردية الكاشير</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#231710] cursor-pointer">
                <input type="checkbox" checked={telegramNotifyLowStock} onChange={(e) => onTelegramNotifyLowStockChange(e.target.checked)} className="rounded text-[#231710]" />
                <span>تنبيهات النواقص الحرجة (≤ 5 كجم)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={telegramTesting}
              onClick={(e) => {
                const form = (e.currentTarget as HTMLElement).closest('form');
                const tokenInput = form?.querySelector('input[name="telegramBotToken"]') as HTMLInputElement;
                const chatInput = form?.querySelector('input[name="telegramChatId"]') as HTMLInputElement;
                onTestTelegram(tokenInput?.value || settings?.telegramBotToken || '', chatInput?.value || settings?.telegramChatId || '');
              }}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#231710] border border-[#E8E0D5] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{telegramTesting ? 'جاري الإرسال...' : 'إرسال إشعار تجريبي'}</span>
            </button>
          </div>

          {telegramTestFeedback && (
            <div
              className={`sm:col-span-2 text-xs font-bold p-3 rounded-xl border flex items-center gap-2 ${
                telegramTestFeedback.success
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <span>{telegramTestFeedback.message}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
