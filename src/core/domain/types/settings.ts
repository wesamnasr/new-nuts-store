import type {
  AdminRole,
  CustomRoleDefinition,
  RolePermissionsConfig,
} from './auth';

export interface TrustFeatureItem {
  id: string;
  icon: string;
  title: string;
  description: string;
}

export interface HeroStatItem {
  value: string;
  label: string;
}

export interface DynamicBoxPresetConfig {
  id: 'roqan_4' | 'family_6' | 'vip_6';
  title: string;
  subtitle: string;
  badge: string;
  slotsCount: 4 | 6;
  gramsPerSlot: number;
  basePrice: number;
  packagingCost: number;
  minMarginPercent: number;
}

export interface DynamicCoffeeOriginConfig {
  id: 'brazilian' | 'colombian' | 'ethiopian' | 'indian';
  name: string;
  notes: string;
  badge: string;
  pricePerKg: number;
  costPerKg: number;
}

export interface DynamicCoffeeSpicingExtra {
  plain: number;
  light_cardamom: number;
  special_spiced: number;
  royal_saffron: number;
}

export interface DynamicCoffeeBlenderConfig {
  origins: DynamicCoffeeOriginConfig[];
  spicingExtra: DynamicCoffeeSpicingExtra;
}

export interface HeroReelClipConfig {
  id: string;
  label: string;
  videoSrc: string;
  posterSrc: string;
  durationSec: number;
}

export interface StoreFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AboutStoreZoneItem {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export interface StorePageContent {
  // Header & Announcement Bar
  showAnnouncementBar: boolean;
  headerSubtitle: string;
  logoEmoji: string;

  // Landing Page: Hero Section
  heroBadge: string;
  heroTitlePrefix: string;
  heroTitleHighlight: string;
  heroTitleSuffix: string;
  heroDescription: string;
  heroImage: string;
  heroPrimaryCtaText: string;
  heroPrimaryCtaUrl?: string;
  heroSecondaryCtaText: string;
  heroBoxesCtaText: string;
  heroFeaturedProductId: string;
  heroFeaturedBadge: string;
  heroFeaturedTitle: string;
  heroFeaturedSubtitle: string;
  heroStats: HeroStatItem[];

  // Landing Page: Custom Box Banner
  showCustomBoxBanner: boolean;
  customBoxBannerBadge: string;
  customBoxBannerTitle: string;
  customBoxBannerDesc: string;
  customBoxBannerPills: string[];
  customBoxBannerCta: string;

  // Landing Page: Mixed Boxes Section
  showMixedBoxesSection: boolean;
  mixedBoxesBadge: string;
  mixedBoxesTitle: string;
  mixedBoxesDesc: string;
  mixedBoxesGiftNote: string;

  // Landing Page: Coupons Banner
  showCouponsSection: boolean;
  couponsBannerBadge: string;
  couponsBannerTitle: string;

  // Landing Page: Why Choose Us (4 Trust Features)
  showTrustSection: boolean;
  trustSectionSubheading: string;
  trustSectionTitle: string;
  trustFeatures: TrustFeatureItem[];

  // Custom Box Builder Page (/build-box & /custom-box)
  customBoxPageBadge: string;
  customBoxPageTitle: string;
  customBoxPageDesc: string;

  // Track Order Page (/track & /track-order)
  trackOrderPageBadge: string;
  trackOrderPageTitle: string;
  trackOrderPageDesc: string;

  // Checkout & Payment Methods (/checkout)
  checkoutPageTitle: string;
  checkoutPageDesc: string;
  enableCod: boolean;
  enableInstapay: boolean;
  enableVodafoneCash: boolean;
  enableVipWallet?: boolean;

  // Footer & Floating WhatsApp
  footerDescription: string;
  footerFeatures: TrustFeatureItem[];
  showFloatingWhatsapp: boolean;
  floatingWhatsappText: string;
  floatingWhatsappMessage: string;
  showFlashDealsSection?: boolean;
  flashDealsTitle?: string;
  flashDealsSubtitle?: string;
  showCoffeeBlenderBanner?: boolean;
  coffeeBlenderBannerTitle?: string;
  coffeeBlenderBannerDescription?: string;

  // Dynamic Boxes, Coffee Blender, Hero Reel, FAQ, Branch Media & About Pillars
  partitionedBoxPresets?: DynamicBoxPresetConfig[];
  coffeeBlenderConfig?: DynamicCoffeeBlenderConfig;
  heroReelClips?: HeroReelClipConfig[];
  faqItems?: StoreFaqItem[];
  branchBadgeLabel?: string;
  branchExteriorImage?: string;
  branchInteriorImage?: string;
  aboutZones?: AboutStoreZoneItem[];
}

export type StoreThemeId =
  | 'default_blue'
  | 'hafsa_gold'
  | 'dark_contrast'
  | 'royal_roastery'
  | 'modern_minimal'
  | 'emerald_palace'
  | 'saffron_velvet'
  | 'midnight_obsidian'
  | 'levant_heritage';

export interface StoreFeatureFlags {
  enableCoffeeBlender?: boolean;
  blenderModuleLabel?: string;
  enableCustomBoxes?: boolean;
  boxesModuleLabel?: string;
  enableWeightScale?: boolean;
  enableVillageBatches?: boolean;
  enableVipWallet?: boolean;
  enableHallsAndTables?: boolean;
  enableBlindShiftClose?: boolean;
  showCustomerDisplayBtn?: boolean;
  showWhatsappPosChannel?: boolean;
  showGlassBarPosChannel?: boolean;
}
export type HeroLayoutStyle = 'split' | 'centered' | 'showcase';
export type NavbarStyle = 'classic' | 'floating' | 'dark_royal';
export type CardStyle = 'classic' | 'editorial' | 'soft_elevated';
export type BorderRadiusStyle = 'rounded' | 'sharp' | 'pill';

export interface StoreThemeConfig {
  themeId: StoreThemeId;
  heroLayout: HeroLayoutStyle;
  navbarStyle: NavbarStyle;
  cardStyle: CardStyle;
  borderRadius: BorderRadiusStyle;
  showThemeSwitcher: boolean;
}

export interface PosRegisterConfig {
  id: string;
  name: string;
  active?: boolean;
}

export type ReceiptHeaderStyle = 'classic' | 'boxed' | 'minimal';
export type ReceiptDividerStyle = 'dashed' | 'solid' | 'double';
export type ReceiptFontSizeMode = 'compact' | 'normal' | 'large';

export interface ReceiptConfig {
  paperWidthMm?: 58 | 80;
  headerStyle?: ReceiptHeaderStyle;
  dividerStyle?: ReceiptDividerStyle;
  fontSizeMode?: ReceiptFontSizeMode;
  compactHalf?: boolean;

  // Header lines
  showLogo?: boolean;
  logoUrl?: string;
  logoSizePx?: number;
  showStoreName?: boolean;
  customStoreName?: string;
  showHeaderSubtitle?: boolean;
  headerSubtitle?: string;
  showInvoiceTitle?: boolean;
  invoiceTitle?: string;
  showAddress?: boolean;
  customAddress?: string;
  showPhone?: boolean;
  customPhone?: string;

  // Receipt & customer meta lines
  showOrderNumber?: boolean;
  showOrderTime?: boolean;
  showCashierName?: boolean;
  showCustomerInfo?: boolean;
  showCustomerName?: boolean;
  showPaymentMethod?: boolean;
  showCustomerPhone?: boolean;
  showCustomerGovernorate?: boolean;
  showCustomerAddress?: boolean;

  // Items table columns & details
  showItemWeight?: boolean;
  showItemDetails?: boolean;
  showQuantityColumn?: boolean;
  showUnitPriceColumn?: boolean;

  // Totals & payment summary lines
  showItemCount?: boolean;
  showSubtotal?: boolean;
  showDiscount?: boolean;
  showVipRedeemed?: boolean;
  showShippingCost?: boolean;
  totalLabel?: string;
  showPaymentBreakdown?: boolean;
  showCashTenderedAndChange?: boolean;
  showVipCashback?: boolean;
  showTaxDetails?: boolean;

  // Bottom / barcode / QR / footer lines
  showReturnPolicy?: boolean;
  returnPolicyText?: string;
  showBarcode?: boolean;
  showQrCode?: boolean;
  qrCodeUrl?: string;
  qrCodeCaption?: string;
  showPromoLine?: boolean;
  promoLine?: string;
  showFooterMessage?: boolean;
  footerMessage?: string;
}

export type BarcodeLabelPresetSize = '38x25' | '40x30' | '50x25' | '50x30' | '58x40' | 'custom';
export type BarcodeLabelTheme = 'hafsa_royal' | 'classic_thermal' | 'modern_minimal' | 'gold_border';
export type BarcodeLabelOutputMode = 'thermal_roll' | 'a4_grid';
export type BarcodeLabelBorderStyle = 'solid' | 'dashed' | 'double';

export interface BarcodeLabelConfig {
  sizePreset?: BarcodeLabelPresetSize;
  widthMm?: number;
  heightMm?: number;
  theme?: BarcodeLabelTheme;
  defaultOutputMode?: BarcodeLabelOutputMode;
  defaultCopies?: number;
  a4Columns?: number;
  a4GapMm?: number;
  showStoreName?: boolean;
  customStoreName?: string;
  showStoreTagline?: boolean;
  storeTagline?: string;
  showProductName?: boolean;
  showCategory?: boolean;
  showPrice?: boolean;
  showUnitOrWeight?: boolean;
  showBarcodeNumber?: boolean;
  showPluBadge?: boolean;
  showProductionDate?: boolean;
  showExpiryDate?: boolean;
  defaultShelfLifeDays?: number;
  showBorder?: boolean;
  borderStyle?: BarcodeLabelBorderStyle;
  barcodeHeightMm?: number;
  fontScale?: number;
  showFooterNote?: boolean;
  footerNote?: string;
  showQrCode?: boolean;
}

export type WhatsAppNotificationProvider =
  | 'callmebot'
  | 'green_api'
  | 'ultramsg'
  | 'evolution_api'
  | 'meta_cloud'
  | 'custom_webhook';

export interface StoreSettings {
  storeName: string;
  tagline: string;
  announcementText: string;
  whatsappNumber: string;
  supportPhone: string;
  freeShippingThreshold: number;
  governoratesFreeShippingThreshold?: number; // Nationwide Egypt free shipping threshold (e.g. 650 EGP)
  vipCashbackPercent?: number;       // 5% cashback
  vipCashbackPercentage?: number;    // Alias for vipCashbackPercent
  vipMinOrderForCashback?: number;   // 150 EGP
  villageMinOrderAmount?: number;    // 200 EGP minimum for Bani Mazar villages
  minOrderVillages?: number;         // Alias for villageMinOrderAmount
  bandarShippingCost?: number;       // 20 EGP
  villagesShippingCost?: number;     // 25 EGP
  instapayAddress: string;
  vodafoneCashNumber: string;
  address: string;
  workingHours: string;
  googleMapsUrl?: string;
  facebookPageUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  metaPixelId?: string;
  metaCapiAccessToken?: string;
  metaCapiTestEventCode?: string;
  tiktokPixelId?: string;
  adminUsername?: string;
  adminPassword?: string;
  supplierUsername?: string;
  supplierPassword?: string;
  cashierUsername?: string;
  cashierPassword?: string;
  accountantUsername?: string;
  accountantPassword?: string;
  riderUsername?: string;
  riderPassword?: string;

  // Telegram Bot Notifications Integration
  telegramBotToken?: string;
  telegramChatId?: string;           // Admin / personal chat ID(s) — supports comma/newline-separated IDs
  telegramPrepGroupChatId?: string;  // Optional dedicated team preparation group Chat ID (receives online orders & upsells only, never financial Z-reports)
  telegramSendReceiptPhoto?: boolean; // Automatically forward customer InstaPay/Vodafone Cash receipt screenshot as Telegram photo (default true)
  telegramNotificationsEnabled?: boolean;
  telegramNotifyNewOrders?: boolean;
  telegramNotifySupplyInvoices?: boolean;
  telegramNotifyZReport?: boolean;
  telegramNotifyLowStock?: boolean;

  // WhatsApp Instant Order Notifications Integration (Multi-Provider)
  whatsappNotificationsEnabled?: boolean;
  whatsappNotifyNewOrders?: boolean;
  whatsappNotificationProvider?: WhatsAppNotificationProvider;
  whatsappNotifyRecipients?: string;  // Primary recipient(s): personal phone(s) or CallMeBot `phone:apikey` lines
  whatsappPrepGroupId?: string;       // Optional WhatsApp Team Prep Group JID (`120363...@g.us`) or additional colleague number
  whatsappApiKey?: string;            // Provider API Key / Token (SECRET — redacted in public store, backups & offline cache)
  whatsappInstanceId?: string;        // Green-API idInstance / UltraMsg instanceId / Evolution instanceName / Meta phoneNumberId
  whatsappApiBaseUrl?: string;        // Evolution API server URL, Green-API custom host, or Custom Webhook URL
  whatsappMetaTemplateName?: string;  // Optional Meta Cloud API approved template name (empty = direct text)
  whatsappMetaTemplateLang?: string;  // Meta Cloud API template language (default 'ar')
  whatsappSendReceiptImage?: boolean; // Automatically forward transfer receipt image on media-capable gateways (default true)

  // White-Label Blueprint & Dynamic Regional Configuration
  currencySymbol?: string;           // e.g. "ج.م"
  orderPrefix?: string;              // e.g. "MZN", "ORD"
  cityName?: string;                 // e.g. "المدينة الرئيسية"
  bandarZones?: string[];            // Dynamic fast local delivery zones
  villageZones?: string[];           // Dynamic scheduled outskirts/village zones
  deliveryBatches?: string[];        // Dynamic scheduled delivery batch windows
  featureFlags?: StoreFeatureFlags;  // Toggleable domain modules

  // Optional Egyptian VAT (14%) & ETA E-Receipt Configuration
  enableTax?: boolean;               // Off by default for non-VAT local shops
  taxRatePercent?: number;           // Default 14% for Egypt
  taxPricingMode?: 'inclusive' | 'exclusive'; // Default 'inclusive'
  taxRegistrationNumber?: string;    // رقم التسجيل الضريبي (9 digits)
  taxActivityCode?: string;          // كود النشاط الضريبي
  taxBranchId?: string;              // كود الفرع بمنظومة الإيصال الإلكتروني

  // Multi-Register POS & Hardware Configuration
  posRegisters?: PosRegisterConfig[];
  posWorkMode?: 'daily' | 'shift';   // 'daily' = direct daily sales | 'shift' = mandatory shift open with employee credentials
  allowOutOfStockSale?: boolean;     // Allow selling items with 0/negative stock in both POS & Online Store
  enableDirectEscPosPrint?: boolean;
  autoOpenCashDrawer?: boolean;
  thermalPaperWidthMm?: 58 | 80;
  requireElectronicPaymentRef?: boolean;
  receiptConfig?: ReceiptConfig;
  barcodeLabelConfig?: BarcodeLabelConfig;

  // Online Desktop Auto-Update Manifest (managed from Admin Settings)
  desktopUpdateVersion?: string;
  desktopUpdateUrl?: string;
  desktopUpdateNotes?: string;
  desktopUpdateSha256?: string;
  desktopUpdatePublishedAt?: string;

  // Storefront Shop & Checkout Controls
  storefrontShowOutOfStock?: boolean;
  storefrontDefaultSort?: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  storefrontRequireAltPhone?: boolean;
  storefrontRequireAddress?: boolean;
  storefrontMinOnlineOrder?: number;
  storefrontCheckoutSuccessNote?: string;

  // Credit Sales (البيع الآجل) Master Admin Controls
  enableCreditSales?: boolean;       // Master Admin switch: false = completely locked/disabled
  creditSalesRequireApproval?: boolean; // true = only customers with allowCredit=true & creditLimit

  // Security Manager PIN, Accounting Lock & 4-Partner Distribution Config
  managerPin?: string;               // 4-6 digit Manager secret PIN for returns, voids & partner withdrawals
  maxCashierExpenseWithoutPin?: number; // Max petty cash expense a cashier can record without Manager PIN (default 100 EGP)
  accountingLockDate?: string;       // YYYY-MM-DD — transactions on or before this date are strictly immutable
  desktopBackupSecret?: string;      // Dedicated background backup secret for Desktop PC local 30-day backups (never exposed to cashiers)
  partnersList?: Array<{ id: string; name: string; sharePercent: number }>;

  // Local-First Desktop Hub <-> Cloud Sync Metadata
  cmsUpdatedAt?: string;             // Isolated timestamp for Storefront CMS edits (theme, pageContent, shipping)
  settingsUpdatedAt?: string;        // Timestamp for general settings & rolePermissions edits (bidirectional sync)
  lastDesktopSyncAt?: string;        // Last successful push timestamp received from Shop Desktop Hub
  lastDesktopHubVersion?: string;    // App version of the paired Shop Desktop Hub
  desktopHubPairedAt?: string;       // First pairing / bootstrap timestamp
  deletedSyncIds?: Record<string, string>; // Bounded tombstones (`collection:id` -> ISO timestamp) for bidirectional sync
  lastTransactionsResetAt?: string;  // ISO timestamp of explicit `/api/admin/reset-transactions` purge

  pageContent?: StorePageContent;
  themeConfig?: StoreThemeConfig;
  rolePermissions?: RolePermissionsConfig;
  customRoles?: CustomRoleDefinition[];
}

export type AuditActionType =
  | 'auth_login'
  | 'auth_failed'
  | 'settings_update'
  | 'product_update'
  | 'price_change'
  | 'inventory_adjustment'
  | 'pos_shift_open'
  | 'pos_shift_close'
  | 'pos_return'
  | 'order_cancel'
  | 'supply_invoice_approve'
  | 'supply_invoice_reject'
  | 'supply_payment'
  | 'supply_return'
  | 'treasury_tx'
  | 'credit_settlement'
  | 'system_reset'
  | 'system_backup'
  | 'system_restore'
  | 'warehouse_transfer'
  | 'bom_update'
  | 'erp_master_update'
  | 'partner_withdrawal'
  | 'pos_sell_by_amount'
  | 'supply_invoice_edit'
  | 'order_edit'
  | 'expense_edit'
  | 'vip_pin_failed'
  | 'manager_pin_failed'
  | 'manual_drawer_open'
  | 'pos_manual_discount'
  | 'pos_payment_correction'
  | 'pos_cash_movement'
  | 'pos_out_of_stock_override'
  | 'pos_receipt_reprint'
  | 'vip_manual_adjustment'
  | 'pos_cart_item_removed'
  | 'pos_held_invoice_deleted'
  | 'roasting_batch'
  | 'accounting_lock_update'
  | 'treasury_reversal';

export interface AuditLogEntry {
  id: string;
  action: AuditActionType;
  actorUsername: string;
  actorDisplayName?: string;
  actorRole: AdminRole | string;
  targetType: string;
  targetId?: string;
  summary: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  ipAddress?: string;
  createdAt: string;
}
