'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import ReceiptSettingsStudio from '@/components/admin/ReceiptSettingsStudio';
import type {
  AdminRole,
  DatabaseSchema,
  StoreFeatureFlags,
  StoreSettings,
} from '@/types/store';
import {
  getCurrencySymbol,
  getOrderPrefix,
  getResolvedFeatureFlags,
} from '@/lib/defaults';
import { parseNonNegNum, preventEnterFormSubmit } from '@/lib/form-guards';
import { updateUrlQueryParams } from '@/lib/url-sync';
import SettingsBranchAndBlueprintPanel from './SettingsBranchAndBlueprintPanel';
import SettingsPaymentHardwarePanel, {
  buildPaymentDraft,
  type PaymentHardwareDraft,
} from './SettingsPaymentHardwarePanel';
import SettingsDesktopUpdatesPanel from './SettingsDesktopUpdatesPanel';
import SettingsSecurityTelegramPanel, {
  buildTelegramNotifyDraft,
  type TelegramNotifyDraft,
} from './SettingsSecurityTelegramPanel';
import SettingsWhatsAppNotifyPanel, {
  buildWhatsAppNotifyDraft,
  type WhatsAppNotifyDraft,
} from './SettingsWhatsAppNotifyPanel';
import SettingsBackupPanel from './SettingsBackupPanel';
import BarcodeLabelSettingsStudio from './BarcodeLabelSettingsStudio';

export type SettingsSubTab =
  | 'branch'
  | 'receipt'
  | 'barcode_label'
  | 'modules'
  | 'pos_tax'
  | 'desktop_updates'
  | 'telegram'
  | 'backup';

export const SETTINGS_SUBTAB_ITEMS: ReadonlyArray<{ id: SettingsSubTab; label: string }> = [
  { id: 'branch', label: 'بيانات الفرع' },
  { id: 'receipt', label: 'إعدادات وتصميم الفاتورة' },
  { id: 'barcode_label', label: 'تصميم باركود المنتجات' },
  { id: 'modules', label: 'موديولات النظام' },
  { id: 'pos_tax', label: 'الضرائب وأجهزة الكاشير' },
  { id: 'desktop_updates', label: 'تحديثات الديسكتوب' },
  { id: 'telegram', label: 'إشعارات تلجرام وواتساب' },
  { id: 'backup', label: 'النسخ الاحتياطي وتصفير النظام' },
];

export function normalizeSettingsSubTab(raw: string | null | undefined): SettingsSubTab {
  if (raw === 'blueprint') return 'modules';
  if (raw === 'payment') return 'pos_tax';
  if (raw === 'barcode') return 'barcode_label';
  if (raw === 'whatsapp' || raw === 'notifications') return 'telegram';
  if (
    raw === 'branch' ||
    raw === 'receipt' ||
    raw === 'barcode_label' ||
    raw === 'modules' ||
    raw === 'pos_tax' ||
    raw === 'desktop_updates' ||
    raw === 'telegram' ||
    raw === 'backup'
  ) {
    return raw;
  }
  return 'branch';
}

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
  updateStorePayload,
  refreshStore,
  showToast,
}: AdminSettingsTabProps) {
  const [featureFlagsDraft, setFeatureFlagsDraft] = useState<StoreFeatureFlags>(() =>
    getResolvedFeatureFlags(settings)
  );
  const [paymentDraft, setPaymentDraft] = useState<PaymentHardwareDraft>(() =>
    buildPaymentDraft(settings)
  );
  const [currencySymbolDraft, setCurrencySymbolDraft] = useState<string>(() =>
    getCurrencySymbol(settings)
  );
  const [orderPrefixDraft, setOrderPrefixDraft] = useState<string>(() => getOrderPrefix(settings));
  const [allowOutOfStockSaleDraft, setAllowOutOfStockSaleDraft] = useState<boolean>(() =>
    settings.allowOutOfStockSale !== false
  );
  const [desktopUpdateVersionDraft, setDesktopUpdateVersionDraft] = useState<string>(
    () => settings.desktopUpdateVersion || ''
  );
  const [desktopUpdateUrlDraft, setDesktopUpdateUrlDraft] = useState<string>(
    () => settings.desktopUpdateUrl || ''
  );
  const [desktopUpdateNotesDraft, setDesktopUpdateNotesDraft] = useState<string>(
    () => settings.desktopUpdateNotes || ''
  );
  const [desktopUpdateSha256Draft, setDesktopUpdateSha256Draft] = useState<string>(
    () => settings.desktopUpdateSha256 || ''
  );
  const [settingsSyncVersion, setSettingsSyncVersion] = useState<number>(0);
  const lastSettingsSigRef = useRef<string>(JSON.stringify(settings));

  const [telegramDraft, setTelegramDraft] = useState<TelegramNotifyDraft>(() =>
    buildTelegramNotifyDraft(settings)
  );
  const [whatsappDraft, setWhatsappDraft] = useState<WhatsAppNotifyDraft>(() =>
    buildWhatsAppNotifyDraft(settings)
  );

  useEffect(() => {
    const nextSig = JSON.stringify(settings);
    if (nextSig === lastSettingsSigRef.current) return;
    lastSettingsSigRef.current = nextSig;
    setSettingsSyncVersion((v) => v + 1);
    setFeatureFlagsDraft(getResolvedFeatureFlags(settings));
    setPaymentDraft(buildPaymentDraft(settings));
    setCurrencySymbolDraft(getCurrencySymbol(settings));
    setOrderPrefixDraft(getOrderPrefix(settings));
    setAllowOutOfStockSaleDraft(settings.allowOutOfStockSale !== false);
    setDesktopUpdateVersionDraft(settings.desktopUpdateVersion || '');
    setDesktopUpdateUrlDraft(settings.desktopUpdateUrl || '');
    setDesktopUpdateNotesDraft(settings.desktopUpdateNotes || '');
    setDesktopUpdateSha256Draft(settings.desktopUpdateSha256 || '');
    setTelegramDraft(buildTelegramNotifyDraft(settings));
    setWhatsappDraft(buildWhatsAppNotifyDraft(settings));
  }, [settings]);

  const handleSubmitForm = async (e: React.FormEvent<HTMLFormElement>) => {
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

    const rawTaxNum = Number(
      paymentDraft.taxRatePercent
        .trim()
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[٫,]/g, '.')
    );
    if (
      paymentDraft.taxRatePercent.trim() !== '' &&
      (!Number.isFinite(rawTaxNum) || rawTaxNum < 0 || rawTaxNum > 100)
    ) {
      showToast('نسبة الضريبة يجب أن تكون رقماً بين 0 و 100%', 'error');
      return;
    }

    const nextPaperMm: 58 | 80 = paymentDraft.thermalPaperWidthMm === 58 ? 58 : 80;
    const trimmedDesktopUrl = desktopUpdateUrlDraft.trim();
    const desktopChanged =
      desktopUpdateVersionDraft.trim() !== (settings.desktopUpdateVersion || '').trim() ||
      trimmedDesktopUrl !== (settings.desktopUpdateUrl || '').trim() ||
      desktopUpdateNotesDraft.trim() !== (settings.desktopUpdateNotes || '').trim() ||
      desktopUpdateSha256Draft.trim() !== (settings.desktopUpdateSha256 || '').trim();

    const updatedSettings: StoreSettings = {
      ...settings,
      storeName: getStr('storeName', settings.storeName, false),
      tagline: getStr('tagline', settings.tagline),
      whatsappNumber: getStr('whatsappNumber', settings.whatsappNumber, false),
      supportPhone: getStr('supportPhone', settings.supportPhone, false),
      address: getStr('address', settings.address, false),
      workingHours: getStr('workingHours', settings.workingHours, false),
      googleMapsUrl: getStr('googleMapsUrl', settings.googleMapsUrl || ''),
      featureFlags: {
        ...featureFlagsDraft,
        enableVillageBatches: getResolvedFeatureFlags(settings).enableVillageBatches,
      },
      currencySymbol: currencySymbolDraft.trim() || 'ج.م',
      orderPrefix:
        orderPrefixDraft
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '') || 'NUT',
      telegramBotToken: telegramDraft.botToken.trim(),
      telegramChatId: telegramDraft.chatId.trim(),
      telegramPrepGroupChatId: telegramDraft.prepGroupChatId.trim(),
      telegramSendReceiptPhoto: telegramDraft.sendReceiptPhoto,
      telegramNotificationsEnabled: telegramDraft.enabled,
      telegramNotifyNewOrders: telegramDraft.notifyOrders,
      telegramNotifySupplyInvoices: telegramDraft.notifySupply,
      telegramNotifyZReport: telegramDraft.notifyZReport,
      telegramNotifyLowStock: telegramDraft.notifyLowStock,
      whatsappNotificationsEnabled: whatsappDraft.enabled,
      whatsappNotifyNewOrders: whatsappDraft.notifyOrders,
      whatsappNotificationProvider: whatsappDraft.provider,
      whatsappNotifyRecipients: whatsappDraft.recipients.trim(),
      whatsappPrepGroupId: whatsappDraft.prepGroupId.trim(),
      whatsappApiKey: whatsappDraft.apiKey.trim(),
      whatsappInstanceId: whatsappDraft.instanceId.trim(),
      whatsappApiBaseUrl: whatsappDraft.apiBaseUrl.trim(),
      whatsappMetaTemplateName: whatsappDraft.metaTemplateName.trim(),
      whatsappMetaTemplateLang: whatsappDraft.metaTemplateLang.trim() || 'ar',
      whatsappSendReceiptImage: whatsappDraft.sendReceiptImage,
      enableTax: paymentDraft.enableTax,
      taxRatePercent: parseNonNegNum(paymentDraft.taxRatePercent, settings.taxRatePercent ?? 14, 100),
      taxPricingMode: paymentDraft.taxPricingMode,
      taxRegistrationNumber: paymentDraft.taxRegistrationNumber.trim(),
      taxActivityCode: paymentDraft.taxActivityCode.trim(),
      taxBranchId: paymentDraft.taxBranchId.trim() || '0',
      enableCreditSales: paymentDraft.enableCreditSales,
      creditSalesRequireApproval: paymentDraft.creditSalesRequireApproval,
      enableDirectEscPosPrint: paymentDraft.enableDirectEscPosPrint,
      autoOpenCashDrawer: paymentDraft.autoOpenCashDrawer,
      thermalPaperWidthMm: nextPaperMm,
      receiptConfig: settings.receiptConfig
        ? { ...settings.receiptConfig, paperWidthMm: nextPaperMm }
        : undefined,
      requireElectronicPaymentRef: paymentDraft.requireElectronicPaymentRef,
      posWorkMode: 'shift' as const,
      allowOutOfStockSale: allowOutOfStockSaleDraft,
      desktopUpdateVersion: desktopUpdateVersionDraft.trim() || undefined,
      desktopUpdateUrl: trimmedDesktopUrl || undefined,
      desktopUpdateNotes: desktopUpdateNotesDraft.trim() || undefined,
      desktopUpdateSha256: desktopUpdateSha256Draft.trim() || undefined,
      ...(trimmedDesktopUrl && desktopChanged
        ? { desktopUpdatePublishedAt: new Date().toISOString() }
        : {}),
    };

    await updateStorePayload({ settings: updatedSettings }, 'تم حفظ الإعدادات بنجاح');
  };

  return (
    <div className="w-full max-w-none space-y-4">
      <div className="bg-white p-1.5 rounded-xl border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-wrap items-center gap-1">
        {SETTINGS_SUBTAB_ITEMS.map((sub) => (
          <button
            key={sub.id}
            type="button"
            onClick={() => {
              onSettingsSubTabChange(sub.id);
              updateUrlQueryParams({
                tab: 'settings',
                subtab: sub.id === 'branch' ? null : sub.id,
              });
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              settingsSubTab === sub.id
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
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
          settingsSubTab === 'backup' ||
          settingsSubTab === 'receipt' ||
          settingsSubTab === 'barcode_label'
            ? 'hidden'
            : 'bg-white p-5 sm:p-6 rounded-2xl border border-[#E8E0D5] space-y-5'
        }
      >
        <SettingsBranchAndBlueprintPanel
          settingsSubTab={settingsSubTab}
          branchFormKey={settingsSyncVersion}
          settings={settings}
          featureFlagsDraft={featureFlagsDraft}
          allowOutOfStockSaleDraft={allowOutOfStockSaleDraft}
          currencySymbolDraft={currencySymbolDraft}
          orderPrefixDraft={orderPrefixDraft}
          onFeatureFlagsChange={setFeatureFlagsDraft}
          onAllowOutOfStockChange={setAllowOutOfStockSaleDraft}
          onCurrencySymbolChange={setCurrencySymbolDraft}
          onOrderPrefixChange={setOrderPrefixDraft}
        />

        <SettingsPaymentHardwarePanel
          visible={settingsSubTab === 'pos_tax'}
          draft={paymentDraft}
          onChangeDraft={(patch) => setPaymentDraft((prev) => ({ ...prev, ...patch }))}
          showToast={showToast}
        />

        <SettingsDesktopUpdatesPanel
          visible={settingsSubTab === 'desktop_updates'}
          settings={settings}
          versionDraft={desktopUpdateVersionDraft}
          urlDraft={desktopUpdateUrlDraft}
          notesDraft={desktopUpdateNotesDraft}
          sha256Draft={desktopUpdateSha256Draft}
          onVersionChange={setDesktopUpdateVersionDraft}
          onUrlChange={setDesktopUpdateUrlDraft}
          onNotesChange={setDesktopUpdateNotesDraft}
          onSha256Change={setDesktopUpdateSha256Draft}
        />

        <SettingsSecurityTelegramPanel
          visible={settingsSubTab === 'telegram'}
          draft={telegramDraft}
          adminToken={adminToken}
          onChangeDraft={(patch) => setTelegramDraft((prev) => ({ ...prev, ...patch }))}
        />

        <SettingsWhatsAppNotifyPanel
          visible={settingsSubTab === 'telegram'}
          draft={whatsappDraft}
          adminToken={adminToken}
          onChangeDraft={(patch) => setWhatsappDraft((prev) => ({ ...prev, ...patch }))}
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
          onSaveReceiptSettings={async ({
            receiptConfig,
            thermalPaperWidthMm,
            enableDirectEscPosPrint,
            autoOpenCashDrawer,
          }) => {
            await updateStorePayload(
              {
                settings: {
                  ...settings,
                  receiptConfig,
                  thermalPaperWidthMm,
                  enableDirectEscPosPrint,
                  autoOpenCashDrawer,
                },
              },
              'تم حفظ إعدادات وتصميم الفاتورة بنجاح'
            );
          }}
        />
      )}

      {settingsSubTab === 'barcode_label' && (
        <BarcodeLabelSettingsStudio
          settings={settings}
          products={storeData.products || []}
          categories={storeData.categories || []}
          saving={saving}
          onNotify={showToast}
          onSaveBarcodeLabelConfig={async (barcodeLabelConfig) => {
            await updateStorePayload(
              {
                settings: {
                  ...settings,
                  barcodeLabelConfig,
                },
              },
              'تم حفظ إعدادات وتصميم باركود المنتجات بنجاح'
            );
          }}
        />
      )}

      {settingsSubTab === 'backup' && (
        <SettingsBackupPanel
          storeData={storeData}
          adminToken={adminToken}
          currentRole={currentRole}
          isFullAdmin={isFullAdmin}
          updateStorePayload={updateStorePayload}
          refreshStore={refreshStore}
          showToast={showToast}
        />
      )}
    </div>
  );
}
