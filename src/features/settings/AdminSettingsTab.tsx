'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import ReceiptSettingsStudio from '@/components/admin/ReceiptSettingsStudio';
import type {
  AdminRole,
  DatabaseSchema,
  StoreFeatureFlags,
  StorePageContent,
  StoreSettings,
  StoreThemeConfig,
  StoreThemeId,
} from '@/types/store';
import {
  getCityName,
  getCurrencySymbol,
  getOrderPrefix,
  getResolvedBandarZones,
  getResolvedDeliveryBatches,
  getResolvedFeatureFlags,
  getResolvedPageContent,
  getResolvedThemeConfig,
  getResolvedVillageZones,
  STORE_THEMES,
  stripUiEmojis,
} from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import { updateUrlQueryParams } from '@/lib/url-sync';
import SettingsBranchAndBlueprintPanel from './SettingsBranchAndBlueprintPanel';
import SettingsPaymentHardwarePanel from './SettingsPaymentHardwarePanel';
import SettingsSecurityTelegramPanel from './SettingsSecurityTelegramPanel';
import SettingsBackupPanel from './SettingsBackupPanel';

export type SettingsSubTab =
  | 'branch'
  | 'receipt'
  | 'blueprint'
  | 'payment'
  | 'security'
  | 'telegram'
  | 'backup';

interface AdminSettingsTabProps {
  storeData: DatabaseSchema;
  settings: StoreSettings;
  settingsSubTab: SettingsSubTab;
  onSettingsSubTabChange: (sub: SettingsSubTab) => void;
  adminToken: string;
  currentRole: AdminRole;
  isFullAdmin: boolean;
  saving: boolean;
  savingRef: React.MutableRefObject<boolean>;
  setThemeOverride: (cfg: StoreThemeConfig | null) => void;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenPermissionsTab: () => void;
}

export default function AdminSettingsTab({
  storeData,
  settings,
  settingsSubTab,
  onSettingsSubTabChange,
  adminToken,
  currentRole,
  isFullAdmin,
  saving,
  savingRef,
  setThemeOverride,
  updateStorePayload,
  refreshStore,
  showToast,
  onOpenPermissionsTab,
}: AdminSettingsTabProps) {
  const [cmsDraft, setCmsDraft] = useState<StorePageContent>(() => getResolvedPageContent(settings));
  const [themeDraft, setThemeDraft] = useState<StoreThemeConfig>(() => getResolvedThemeConfig(settings));
  const [featureFlagsDraft, setFeatureFlagsDraft] = useState<StoreFeatureFlags>(() => getResolvedFeatureFlags(settings));
  const [currencySymbolDraft, setCurrencySymbolDraft] = useState<string>(() => getCurrencySymbol(settings));
  const [orderPrefixDraft, setOrderPrefixDraft] = useState<string>(() => getOrderPrefix(settings));
  const [cityNameDraft, setCityNameDraft] = useState<string>(() => getCityName(settings));
  const [bandarShippingCostDraft, setBandarShippingCostDraft] = useState<number>(() => settings.bandarShippingCost ?? 15);
  const [villagesShippingCostDraft, setVillagesShippingCostDraft] = useState<number>(() => settings.villagesShippingCost ?? 30);
  const [minOrderVillagesDraft, setMinOrderVillagesDraft] = useState<number>(() => settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250);
  const [bandarZonesText, setBandarZonesText] = useState<string>(() => getResolvedBandarZones(settings).join('\n'));
  const [villageZonesText, setVillageZonesText] = useState<string>(() => getResolvedVillageZones(settings).join('\n'));
  const [deliveryBatchesText, setDeliveryBatchesText] = useState<string>(() => getResolvedDeliveryBatches(settings).join('\n'));
  const [posWorkModeDraft, setPosWorkModeDraft] = useState<'daily' | 'shift'>(() => (settings.posWorkMode === 'shift' ? 'shift' : 'daily'));
  const [allowOutOfStockSaleDraft, setAllowOutOfStockSaleDraft] = useState<boolean>(() => Boolean(settings.allowOutOfStockSale));
  const [desktopUpdateVersionDraft, setDesktopUpdateVersionDraft] = useState<string>(() => settings.desktopUpdateVersion || '');
  const [desktopUpdateUrlDraft, setDesktopUpdateUrlDraft] = useState<string>(() => settings.desktopUpdateUrl || '');
  const [desktopUpdateNotesDraft, setDesktopUpdateNotesDraft] = useState<string>(() => settings.desktopUpdateNotes || '');

  const [newAdminUsername, setNewAdminUsername] = useState(settings.adminUsername || '');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newSupplierUsername, setNewSupplierUsername] = useState(settings.supplierUsername || '');
  const [newSupplierPassword, setNewSupplierPassword] = useState('');
  const [newCashierUsername, setNewCashierUsername] = useState(settings.cashierUsername || '');
  const [newCashierPassword, setNewCashierPassword] = useState('');
  const [newAccountantUsername, setNewAccountantUsername] = useState(settings.accountantUsername || '');
  const [newAccountantPassword, setNewAccountantPassword] = useState('');
  const [showPasswordText, setShowPasswordText] = useState(false);

  const [telegramEnabled, setTelegramEnabled] = useState<boolean>(Boolean(settings.telegramNotificationsEnabled));
  const [telegramNotifyOrders, setTelegramNotifyOrders] = useState<boolean>(settings.telegramNotifyNewOrders !== false);
  const [telegramNotifySupply, setTelegramNotifySupply] = useState<boolean>(settings.telegramNotifySupplyInvoices !== false);
  const [telegramNotifyZReport, setTelegramNotifyZReport] = useState<boolean>(settings.telegramNotifyZReport !== false);
  const [telegramNotifyLowStock, setTelegramNotifyLowStock] = useState<boolean>(settings.telegramNotifyLowStock !== false);
  const [telegramTesting, setTelegramTesting] = useState<boolean>(false);
  const [telegramTestFeedback, setTelegramTestFeedback] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    setCmsDraft(getResolvedPageContent(settings));
    setThemeDraft(getResolvedThemeConfig(settings));
    setFeatureFlagsDraft(getResolvedFeatureFlags(settings));
    setCurrencySymbolDraft(getCurrencySymbol(settings));
    setOrderPrefixDraft(getOrderPrefix(settings));
    setCityNameDraft(getCityName(settings));
    setBandarShippingCostDraft(settings.bandarShippingCost ?? 15);
    setVillagesShippingCostDraft(settings.villagesShippingCost ?? 30);
    setMinOrderVillagesDraft(settings.minOrderVillages ?? settings.villageMinOrderAmount ?? 250);
    setBandarZonesText(getResolvedBandarZones(settings).join('\n'));
    setVillageZonesText(getResolvedVillageZones(settings).join('\n'));
    setDeliveryBatchesText(getResolvedDeliveryBatches(settings).join('\n'));
    setPosWorkModeDraft(settings.posWorkMode === 'shift' ? 'shift' : 'daily');
    setAllowOutOfStockSaleDraft(Boolean(settings.allowOutOfStockSale));
    setDesktopUpdateVersionDraft(settings.desktopUpdateVersion || '');
    setDesktopUpdateUrlDraft(settings.desktopUpdateUrl || '');
    setDesktopUpdateNotesDraft(settings.desktopUpdateNotes || '');
    setNewAdminUsername(settings.adminUsername || '');
    setNewSupplierUsername(settings.supplierUsername || '');
    setNewCashierUsername(settings.cashierUsername || '');
    setNewAccountantUsername(settings.accountantUsername || '');
    setTelegramEnabled(Boolean(settings.telegramNotificationsEnabled));
    setTelegramNotifyOrders(settings.telegramNotifyNewOrders !== false);
    setTelegramNotifySupply(settings.telegramNotifySupplyInvoices !== false);
    setTelegramNotifyZReport(settings.telegramNotifyZReport !== false);
    setTelegramNotifyLowStock(settings.telegramNotifyLowStock !== false);
  }, [settings]);

  const handleSelectAdminThemePreset = async (id: StoreThemeId) => {
    const preset = STORE_THEMES.find((t) => t.id === id);
    if (!preset) return;
    const nextConfig: StoreThemeConfig = {
      ...themeDraft,
      themeId: preset.id,
      heroLayout: preset.defaults.heroLayout,
      navbarStyle: preset.defaults.navbarStyle,
      cardStyle: preset.defaults.cardStyle,
      borderRadius: preset.defaults.borderRadius,
    };
    setThemeDraft(nextConfig);
    setThemeOverride(nextConfig);
    await updateStorePayload(
      { settings: { ...settings, themeConfig: nextConfig } },
      `تم تفعيل وحفظ ثيم "${preset.name}" على كامل الموقع`
    );
  };

  const handleTestTelegram = async (botToken: string, chatId: string) => {
    setTelegramTesting(true);
    setTelegramTestFeedback(null);
    try {
      const res = await fetch('/api/admin/telegram-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ token: botToken, chatId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTelegramTestFeedback({ success: true, message: stripUiEmojis(data.message || '') });
      } else {
        setTelegramTestFeedback({ success: false, message: stripUiEmojis(data.error || 'فشل الاتصال بسيرفر تلجرام. تحقق من رمز البوت ومعرف المحادثة') });
      }
    } catch (err: any) {
      setTelegramTestFeedback({ success: false, message: `خطأ في الاتصال: ${err?.message || err}` });
    } finally {
      setTelegramTesting(false);
    }
  };

  const handleSubmitForm = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingRef.current) return;
    const formData = new FormData(e.currentTarget);
    const getStr = (key: string, fb: string, allowEmpty = true) => {
      const raw = formData.get(key);
      if (raw === null) return fb;
      const trimmed = String(raw).trim();
      if (!allowEmpty && trimmed === '') return fb;
      return trimmed;
    };
    const getNum = (key: string, fb: number) => {
      const raw = formData.get(key);
      if (raw === null || String(raw).trim() === '') return fb;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fb;
    };

    const taxActive = settingsSubTab === 'payment' && Boolean(formData.get('taxFormPresent'));
    const nextPaperMm = taxActive
      ? Number(getStr('thermalPaperWidthMm', '80')) === 58 ? 58 : 80
      : settings.thermalPaperWidthMm === 58 ? 58 : 80;

    const updatedSettings = {
      ...settings,
      storeName: getStr('storeName', settings.storeName, false),
      tagline: getStr('tagline', settings.tagline),
      announcementText: getStr('announcementText', settings.announcementText),
      whatsappNumber: getStr('whatsappNumber', settings.whatsappNumber, false),
      supportPhone: getStr('supportPhone', settings.supportPhone, false),
      freeShippingThreshold: getNum('freeShippingThreshold', settings.freeShippingThreshold),
      instapayAddress: getStr('instapayAddress', settings.instapayAddress),
      vodafoneCashNumber: getStr('vodafoneCashNumber', settings.vodafoneCashNumber),
      address: getStr('address', settings.address, false),
      workingHours: getStr('workingHours', settings.workingHours, false),
      googleMapsUrl: getStr('googleMapsUrl', settings.googleMapsUrl || ''),
      pageContent: cmsDraft,
      themeConfig: themeDraft,
      featureFlags: featureFlagsDraft,
      currencySymbol: currencySymbolDraft.trim() || 'ج.م',
      orderPrefix: orderPrefixDraft.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'NUT',
      cityName: cityNameDraft.trim() || 'الفرع الرئيسي',
      bandarShippingCost: bandarShippingCostDraft,
      villagesShippingCost: villagesShippingCostDraft,
      minOrderVillages: minOrderVillagesDraft,
      villageMinOrderAmount: minOrderVillagesDraft,
      bandarZones: bandarZonesText.split('\n').map((s) => s.trim()).filter(Boolean),
      villageZones: villageZonesText.split('\n').map((s) => s.trim()).filter(Boolean),
      deliveryBatches: deliveryBatchesText.split('\n').map((s) => s.trim()).filter(Boolean),
      telegramBotToken: getStr('telegramBotToken', settings.telegramBotToken ?? ''),
      telegramChatId: getStr('telegramChatId', settings.telegramChatId ?? ''),
      telegramNotificationsEnabled: telegramEnabled,
      telegramNotifyNewOrders: telegramNotifyOrders,
      telegramNotifySupplyInvoices: telegramNotifySupply,
      telegramNotifyZReport,
      telegramNotifyLowStock,
      enableTax: taxActive ? formData.get('enableTax') === 'on' : Boolean(settings.enableTax),
      taxRatePercent: getNum('taxRatePercent', settings.taxRatePercent ?? 14),
      taxPricingMode: (getStr('taxPricingMode', settings.taxPricingMode || 'inclusive') as 'inclusive' | 'exclusive') || 'inclusive',
      taxRegistrationNumber: getStr('taxRegistrationNumber', settings.taxRegistrationNumber ?? ''),
      taxActivityCode: getStr('taxActivityCode', settings.taxActivityCode ?? ''),
      taxBranchId: getStr('taxBranchId', settings.taxBranchId ?? '0'),
      enableCreditSales: taxActive ? formData.get('enableCreditSales') === 'on' : Boolean(settings.enableCreditSales),
      creditSalesRequireApproval: taxActive ? formData.get('creditSalesRequireApproval') === 'on' : settings.creditSalesRequireApproval !== false,
      enableDirectEscPosPrint: taxActive ? formData.get('enableDirectEscPosPrint') === 'on' : Boolean(settings.enableDirectEscPosPrint),
      autoOpenCashDrawer: taxActive ? formData.get('autoOpenCashDrawer') === 'on' : settings.autoOpenCashDrawer !== false,
      thermalPaperWidthMm: nextPaperMm,
      receiptConfig: settings.receiptConfig ? { ...settings.receiptConfig, paperWidthMm: nextPaperMm } : undefined,
      requireElectronicPaymentRef: taxActive ? formData.get('requireElectronicPaymentRef') === 'on' : Boolean(settings.requireElectronicPaymentRef),
      posWorkMode: posWorkModeDraft,
      allowOutOfStockSale: allowOutOfStockSaleDraft,
      desktopUpdateVersion: desktopUpdateVersionDraft.trim() || undefined,
      desktopUpdateUrl: desktopUpdateUrlDraft.trim() || undefined,
      desktopUpdateNotes: desktopUpdateNotesDraft.trim() || undefined,
      ...(desktopUpdateUrlDraft.trim() ? { desktopUpdatePublishedAt: new Date().toISOString() } : {}),
      ...(newAdminUsername.trim() ? { adminUsername: newAdminUsername.trim() } : {}),
      ...(newAdminPassword.trim() ? { adminPassword: newAdminPassword.trim() } : {}),
      ...(newSupplierUsername.trim() ? { supplierUsername: newSupplierUsername.trim() } : {}),
      ...(newSupplierPassword.trim() ? { supplierPassword: newSupplierPassword.trim() } : {}),
      ...(newCashierUsername.trim() ? { cashierUsername: newCashierUsername.trim() } : {}),
      ...(newCashierPassword.trim() ? { cashierPassword: newCashierPassword.trim() } : {}),
      ...(newAccountantUsername.trim() ? { accountantUsername: newAccountantUsername.trim() } : {}),
      ...(newAccountantPassword.trim() ? { accountantPassword: newAccountantPassword.trim() } : {}),
    };

    void updateStorePayload({ settings: updatedSettings }, 'تم حفظ الإعدادات بنجاح');
    setNewAdminPassword('');
    setNewSupplierPassword('');
    setNewCashierPassword('');
    setNewAccountantPassword('');
  };

  return (
    <div className="w-full max-w-none space-y-4">
      <div className="bg-white p-1.5 rounded-xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-wrap items-center gap-1">
        {([
          { id: 'branch', label: 'بيانات الفرع' },
          { id: 'receipt', label: 'إعدادات وتصميم الفاتورة' },
          { id: 'blueprint', label: 'الهوية والثيمات والموديولات' },
          { id: 'payment', label: 'الدفع والشحن' },
          { id: 'security', label: 'الحسابات والأمان' },
          { id: 'telegram', label: 'إشعارات تلجرام' },
          { id: 'backup', label: 'النسخ الاحتياطي وتصفير النظام' },
        ] as const).map((sub) => (
          <button
            key={sub.id}
            type="button"
            onClick={() => {
              onSettingsSubTabChange(sub.id);
              updateUrlQueryParams({ tab: 'settings', subtab: sub.id === 'branch' ? null : sub.id });
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              settingsSubTab === sub.id ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {sub.label}
          </button>
        ))}
      </div>

      <form
        onKeyDown={preventEnterFormSubmit}
        onSubmit={handleSubmitForm}
        className={
          settingsSubTab === 'backup' || settingsSubTab === 'receipt'
            ? 'hidden'
            : 'bg-white p-5 sm:p-6 rounded-2xl border border-[#E8E0D5] space-y-5'
        }
      >
        <SettingsBranchAndBlueprintPanel
          settingsSubTab={settingsSubTab}
          settings={settings}
          themeDraft={themeDraft}
          featureFlagsDraft={featureFlagsDraft}
          posWorkModeDraft={posWorkModeDraft}
          allowOutOfStockSaleDraft={allowOutOfStockSaleDraft}
          desktopUpdateVersionDraft={desktopUpdateVersionDraft}
          desktopUpdateUrlDraft={desktopUpdateUrlDraft}
          desktopUpdateNotesDraft={desktopUpdateNotesDraft}
          currencySymbolDraft={currencySymbolDraft}
          orderPrefixDraft={orderPrefixDraft}
          cityNameDraft={cityNameDraft}
          bandarShippingCostDraft={bandarShippingCostDraft}
          villagesShippingCostDraft={villagesShippingCostDraft}
          minOrderVillagesDraft={minOrderVillagesDraft}
          bandarZonesText={bandarZonesText}
          villageZonesText={villageZonesText}
          deliveryBatchesText={deliveryBatchesText}
          onBorderRadiusChange={(rad) => {
            const nextTheme: StoreThemeConfig = { ...themeDraft, borderRadius: rad };
            setThemeDraft(nextTheme);
            setThemeOverride(nextTheme);
          }}
          onSelectThemePreset={(id) => void handleSelectAdminThemePreset(id)}
          onFeatureFlagsChange={setFeatureFlagsDraft}
          onPosWorkModeChange={setPosWorkModeDraft}
          onAllowOutOfStockChange={setAllowOutOfStockSaleDraft}
          onDesktopUpdateVersionChange={setDesktopUpdateVersionDraft}
          onDesktopUpdateUrlChange={setDesktopUpdateUrlDraft}
          onDesktopUpdateNotesChange={setDesktopUpdateNotesDraft}
          onCurrencySymbolChange={setCurrencySymbolDraft}
          onOrderPrefixChange={setOrderPrefixDraft}
          onCityNameChange={setCityNameDraft}
          onBandarShippingCostChange={setBandarShippingCostDraft}
          onVillagesShippingCostChange={setVillagesShippingCostDraft}
          onMinOrderVillagesChange={setMinOrderVillagesDraft}
          onBandarZonesTextChange={setBandarZonesText}
          onVillageZonesTextChange={setVillageZonesText}
          onDeliveryBatchesTextChange={setDeliveryBatchesText}
        />

        <SettingsPaymentHardwarePanel
          visible={settingsSubTab === 'payment'}
          settings={settings}
          showToast={showToast}
        />

        <SettingsSecurityTelegramPanel
          settingsSubTab={settingsSubTab}
          settings={settings}
          isFullAdmin={isFullAdmin}
          showPasswordText={showPasswordText}
          onToggleShowPassword={() => setShowPasswordText((p) => !p)}
          onOpenPermissionsTab={onOpenPermissionsTab}
          newAdminUsername={newAdminUsername}
          newAdminPassword={newAdminPassword}
          newSupplierUsername={newSupplierUsername}
          newSupplierPassword={newSupplierPassword}
          newCashierUsername={newCashierUsername}
          newCashierPassword={newCashierPassword}
          newAccountantUsername={newAccountantUsername}
          newAccountantPassword={newAccountantPassword}
          onAdminUsernameChange={setNewAdminUsername}
          onAdminPasswordChange={setNewAdminPassword}
          onSupplierUsernameChange={setNewSupplierUsername}
          onSupplierPasswordChange={setNewSupplierPassword}
          onCashierUsernameChange={setNewCashierUsername}
          onCashierPasswordChange={setNewCashierPassword}
          onAccountantUsernameChange={setNewAccountantUsername}
          onAccountantPasswordChange={setNewAccountantPassword}
          telegramEnabled={telegramEnabled}
          telegramNotifyOrders={telegramNotifyOrders}
          telegramNotifySupply={telegramNotifySupply}
          telegramNotifyZReport={telegramNotifyZReport}
          telegramNotifyLowStock={telegramNotifyLowStock}
          telegramTesting={telegramTesting}
          telegramTestFeedback={telegramTestFeedback}
          onTelegramEnabledChange={setTelegramEnabled}
          onTelegramNotifyOrdersChange={setTelegramNotifyOrders}
          onTelegramNotifySupplyChange={setTelegramNotifySupply}
          onTelegramNotifyZReportChange={setTelegramNotifyZReport}
          onTelegramNotifyLowStockChange={setTelegramNotifyLowStock}
          onTestTelegram={(t, c) => void handleTestTelegram(t, c)}
        />

        <div className="pt-3 border-t border-[#E8E0D5] flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[11px] font-medium text-[#6B5644]">
            الحفظ يتم فقط عند الضغط على زر الحفظ (لن يتم الحفظ تلقائياً عند الضغط على Enter).
          </span>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold px-6 py-2.5 rounded-xl text-xs flex items-center gap-2 transition cursor-pointer shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
          </button>
        </div>
      </form>

      {settingsSubTab === 'receipt' && (
        <ReceiptSettingsStudio
          settings={settings}
          saving={saving}
          onNotify={(msg) => showToast(msg)}
          onSaveReceiptSettings={async ({ receiptConfig, thermalPaperWidthMm, enableDirectEscPosPrint, autoOpenCashDrawer }) => {
            await updateStorePayload(
              { settings: { ...settings, receiptConfig, thermalPaperWidthMm, enableDirectEscPosPrint, autoOpenCashDrawer } },
              'تم حفظ إعدادات وتصميم الفاتورة بنجاح'
            );
          }}
        />
      )}

      {settingsSubTab === 'backup' && (
        <SettingsBackupPanel
          storeData={storeData}
          adminToken={adminToken}
          currentRole={currentRole}
          updateStorePayload={updateStorePayload}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}
    </div>
  );
}
