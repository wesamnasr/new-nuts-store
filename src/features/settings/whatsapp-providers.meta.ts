import type { WhatsAppNotificationProvider } from '@/types/store';

export interface WhatsAppProviderUiMeta {
  id: WhatsAppNotificationProvider;
  label: string;
  badge: string;
  supportsGroups: boolean;
  supportsImages: boolean;
  needsInstanceId: boolean;
  instanceLabel: string;
  instancePlaceholder: string;
  needsApiKey: boolean;
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  needsBaseUrl: boolean;
  baseUrlLabel: string;
  baseUrlPlaceholder: string;
  steps: ReadonlyArray<{ step: string; title: string; body: string }>;
}

export const WHATSAPP_PROVIDERS_META: ReadonlyArray<WhatsAppProviderUiMeta> = [
  {
    id: 'callmebot',
    label: 'CallMeBot',
    badge: 'مجاني — رقمك الشخصي',
    supportsGroups: false,
    supportsImages: false,
    needsInstanceId: false,
    instanceLabel: '',
    instancePlaceholder: '',
    needsApiKey: true,
    apiKeyLabel: 'مفتاح CallMeBot API Key',
    apiKeyPlaceholder: 'مثال: 1234567',
    needsBaseUrl: false,
    baseUrlLabel: '',
    baseUrlPlaceholder: '',
    steps: [
      {
        step: '١',
        title: 'حفظ رقم CallMeBot وتفعيله في 30 ثانية',
        body: 'احفظ الرقم +34 644 71 98 39 على موبايلك (أو راجع callmebot.com)، ثم ابعت له على واتساب الرسالة: I allow callmebot to send me messages.',
      },
      {
        step: '٢',
        title: 'استلام مفتاح API Key الخاص برقمك',
        body: 'خلال ثوانٍ سيرد عليك البوت برقم API Key خاص برقمك. انسخه وضعه في خانة «مفتاح CallMeBot» واكتب رقم موبايلك بصيغة دولية مثل 201107677672.',
      },
      {
        step: '٣',
        title: 'إضافة زملائك في الفريق (اختياري)',
        body: 'يمكن لكل زميل تفعيل CallMeBot على رقمه، وتكتب كل مستلم في سطر جديد بصيغة: الرقم:المفتاح (مثال: 201012345678:987654) ليوصلهم الطلب معاً فوراً.',
      },
      {
        step: '٤',
        title: 'التحويل السريع لجروب التجهيز',
        body: 'الرسالة بتوصلك منسّقة بالكامل (العميل، الموبايل، العنوان، الدفع، كل الأصناف وتفاصيل البوكسات) جاهزة للتحويل (Forward) لجروب زمايلك بضغطة واحدة.',
      },
    ],
  },
  {
    id: 'green_api',
    label: 'Green-API',
    badge: 'جروبات + صور إيصالات',
    supportsGroups: true,
    supportsImages: true,
    needsInstanceId: true,
    instanceLabel: 'معرّف Instance (idInstance)',
    instancePlaceholder: 'مثال: 7103123456',
    needsApiKey: true,
    apiKeyLabel: 'رمز الوصول (apiTokenInstance)',
    apiKeyPlaceholder: 'أدخل apiTokenInstance من لوحة Green-API',
    needsBaseUrl: true,
    baseUrlLabel: 'رابط السيرفر المخصص (اختياري — اتركه فارغاً للافتراضي)',
    baseUrlPlaceholder: 'https://7103.api.greenapi.com',
    steps: [
      {
        step: '١',
        title: 'إنشاء حساب مجاني على green-api.com',
        body: 'سجّل على green-api.com وأنشئ Instance جديد ثم اربط رقم واتساب المحمصة بمسح رمز QR من تطبيق واتساب (الأجهزة المرتبطة).',
      },
      {
        step: '٢',
        title: 'نسخ idInstance و apiTokenInstance',
        body: 'انسخ رقم idInstance و apiTokenInstance (ورابط apiUrl إن وُجد) والصقهم في الخانات بالأسفل.',
      },
      {
        step: '٣',
        title: 'الإرسال المباشر لجروب التجهيز (@g.us)',
        body: 'تقدر تكتب رقمك الشخصي في خانة المستلم الأساسي، وتكتب معرّف جروب زمايلك (مثل 120363012345678901@g.us من دالة getChats في Green-API) في خانة «جروب التجهيز».',
      },
      {
        step: '٤',
        title: 'إرسال صور إيصالات إنستاباي تلقائياً',
        body: 'عند رفع العميل صورة إيصال إنستاباي أو فودافون كاش، سيصل الإشعار متبوعاً بصورة الإيصال مباشرة لرقمك ولجروب التجهيز.',
      },
    ],
  },
  {
    id: 'ultramsg',
    label: 'UltraMsg',
    badge: 'جروبات + صور إيصالات',
    supportsGroups: true,
    supportsImages: true,
    needsInstanceId: true,
    instanceLabel: 'معرّف Instance ID',
    instancePlaceholder: 'مثال: instance98765',
    needsApiKey: true,
    apiKeyLabel: 'التوكن (Token)',
    apiKeyPlaceholder: 'أدخل Token الخاص بـ UltraMsg',
    needsBaseUrl: false,
    baseUrlLabel: '',
    baseUrlPlaceholder: '',
    steps: [
      {
        step: '١',
        title: 'ربط واتساب المحمصة عبر UltraMsg',
        body: 'أنشئ Instance على ultramsg.com وامسح رمز QR من رقم واتساب المحمصة.',
      },
      {
        step: '٢',
        title: 'إدخال Instance ID و Token',
        body: 'انسخ رقم Instance ID (مثلاً instance98765) و Token من لوحة UltraMsg والصقهم بالأسفل.',
      },
      {
        step: '٣',
        title: 'تحديد رقمك وجروب التجهيز',
        body: 'اكتب رقمك بصيغة دولية مثل 201107677672، وأضف معرّف جروب التجهيز (ينتهي بـ @g.us) لبدء التجهيز فور وصول الطلب.',
      },
    ],
  },
  {
    id: 'evolution_api',
    label: 'Evolution API',
    badge: 'سيرفر خاص / جروبات + صور',
    supportsGroups: true,
    supportsImages: true,
    needsInstanceId: true,
    instanceLabel: 'اسم الجلسة (Instance Name)',
    instancePlaceholder: 'مثال: hafsa-store',
    needsApiKey: true,
    apiKeyLabel: 'مفتاح API Key',
    apiKeyPlaceholder: 'أدخل Evolution Global أو Instance API Key',
    needsBaseUrl: true,
    baseUrlLabel: 'رابط سيرفر Evolution API',
    baseUrlPlaceholder: 'https://evo.yourdomain.com',
    steps: [
      {
        step: '١',
        title: 'تجهيز سيرفر Evolution API',
        body: 'ارفع Evolution API (مفتوح المصدر) على Railway أو VPS واربط رقم واتساب المحمصة عبر QR Code.',
      },
      {
        step: '٢',
        title: 'إدخال الرابط واسم الـ Instance والمفتاح',
        body: 'أدخل رابط السيرفر (HTTPS) واسم الجلسة ومفتاح الـ API Key، ثم أضف رقمك ومعرّف جروب التجهيز (@g.us) واضغط اختبار.',
      },
    ],
  },
  {
    id: 'meta_cloud',
    label: 'Meta Cloud API',
    badge: 'رسمي من ميتا',
    supportsGroups: false,
    supportsImages: false,
    needsInstanceId: true,
    instanceLabel: 'معرّف رقم الهاتف (Phone Number ID)',
    instancePlaceholder: 'مثال: 109876543210987',
    needsApiKey: true,
    apiKeyLabel: 'رمز الوصول الدائم (Permanent Access Token)',
    apiKeyPlaceholder: 'EAAG...',
    needsBaseUrl: false,
    baseUrlLabel: '',
    baseUrlPlaceholder: '',
    steps: [
      {
        step: '١',
        title: 'بيانات تطبيق Meta Developers',
        body: 'من لوحة WhatsApp Cloud API انسخ Phone Number ID وأنشئ Permanent Access Token لحساب System User بصلاحية whatsapp_business_messaging.',
      },
      {
        step: '٢',
        title: 'رسالة نصية كاملة أو قالب معتمد (Template)',
        body: 'اترك «اسم القالب» فارغاً لإرسال التفاصيل الكاملة كنص مباشر (يتطلب ردك على الرقم مرة كل 24 ساعة)، أو اكتب اسم Utility Template معتمد من 5 متغيرات للإرسال في أي وقت.',
      },
    ],
  },
  {
    id: 'custom_webhook',
    label: 'Webhook مخصص',
    badge: 'Make / Zapier / n8n / أي بوابة',
    supportsGroups: true,
    supportsImages: true,
    needsInstanceId: false,
    instanceLabel: '',
    instancePlaceholder: '',
    needsApiKey: true,
    apiKeyLabel: 'توكن الحماية Bearer Token (اختياري)',
    apiKeyPlaceholder: 'يُرسل في Header: Authorization: Bearer ...',
    needsBaseUrl: true,
    baseUrlLabel: 'رابط Webhook URL (POST JSON)',
    baseUrlPlaceholder: 'https://hook.eu1.make.com/... أو رابط n8n / WaSender',
    steps: [
      {
        step: '١',
        title: 'إنشاء Webhook في Make أو Zapier أو n8n',
        body: 'أنشئ Webhook Trigger وانسخ الرابط (HTTPS) وضعه في خانة Webhook URL بالأسفل.',
      },
      {
        step: '٢',
        title: 'استلام بيانات الطلب الكاملة + النص الجاهز',
        body: 'عند كل طلب أونلاين سيرسل الموقع JSON يحتوي على: text (رسالة التجهيز المنسقة جاهزة)، recipients، prepGroupId، order (كامل البيانات)، و receiptImageDataUrl.',
      },
    ],
  },
];
