import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ShieldCheck,
  Lock,
  Database,
  Bell,
  Phone,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import { BRAND_NAME_AR, SITE_URL, STORE_GEO } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'سياسة الخصوصية وحماية البيانات',
  description:
    'سياسة الخصوصية وحماية بيانات العملاء في محمصة حفصة للبن والمكسرات — بني مزار، المنيا (hafsahnuts.com). نلتزم بحماية بيانات الطلبات، أرقام الهواتف، عناوين التوصيل، وملفات التتبع وفق أعلى معايير الأمان.',
  alternates: {
    canonical: `${SITE_URL}/privacy-policy`,
  },
  openGraph: {
    title: `سياسة الخصوصية وحماية البيانات | ${BRAND_NAME_AR}`,
    description:
      'كيف نجمع ونحمي بياناتك عند الطلب من متجر محمصة حفصة الإلكتروني، ولماذا نستخدمها فقط لتجهيز وتوصيل طلباتك وتحسين تجربتك.',
    url: `${SITE_URL}/privacy-policy`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-24 lg:pb-16">
      <div className="bg-white border-b border-[#E8E0D5] py-6 sm:py-10 px-4">
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3.5 py-1 rounded-full border border-[#E6DDD0]">
            <Lock className="w-4 h-4" />
            <span>حماية بيانات العملاء والخصوصية</span>
          </div>
          <h1 className="font-cairo text-xl sm:text-3xl font-black text-[#231710]">
            سياسة الخصوصية — {BRAND_NAME_AR}
          </h1>
          <p className="text-xs sm:text-sm text-[#5C493C] max-w-2xl mx-auto leading-relaxed">
            نحترم خصوصيتك بالكامل في {BRAND_NAME_AR}، ونوضح لك بشفافية تامة نوع البيانات التي نجمعها عند تصفح الموقع أو تنفيذ طلب شراء، وكيف نستخدمها ونحميها.
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 space-y-5">
        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#9A6836] shrink-0" />
            <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
              ١. البيانات التي نجمعها عند الطلب
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>بيانات التوصيل الأساسية فقط:</strong> الاسم، رقم الموبايل (والرقم البديل اختيارياً)، المحافظة، وعنوان التسليم التفصيلي — ولا نطلب منك إنشاء حساب أو كلمة مرور أو بريد إلكتروني إجباري.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>تفاصيل الطلب والدفع:</strong> الأصناف والأوزان المختارة، ملاحظات التجهيز والتحميص، وسيلة الدفع المختارة، وصورة إيصال التحويل في حال اختيار فودافون كاش أو إنستا باي لمراجعة السداد فقط.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>محفظة المكافآت (VIP):</strong> يُحفظ رصيد الكاش باك مرتبطاً برقم موبايلك فقط مع حماية اختيارية برمز سري خاص بك لاستخدامه في طلباتك القادمة.
              </span>
            </li>
          </ul>
        </section>

        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#9A6836] shrink-0" />
            <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
              ٢. كيف نستخدم بياناتك وكيف نحميها
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>تنفيذ وتوصيل الطلبات:</strong> نستخدم بياناتك حصرياً لتأكيد الطلب، تجهيزه طازجاً بالفرع، وتسليمه لك عبر مندوبينا أو شركات الشحن المعتمدة داخل مصر.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>ممنوع بيع أو مشاركة بياناتك:</strong> لا نقوم مطلقاً ببيع أو تأجير أو مشاركة أرقام هواتف أو عناوين عملائنا مع أي جهات تسويقية خارجية.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>اتصال مشفّر وآمن:</strong> تعمل كافة صفحات المتجر عبر بروتوكول تشفير آمن لحماية بياناتك أثناء الإرسال والتخزين.
              </span>
            </li>
          </ul>
        </section>

        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#9A6836] shrink-0" />
            <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
              ٣. ملفات تعريف الارتباط وقياس الإعلانات
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            يستخدم الموقع ملفات التخزين المحلية وملفات تعريف الارتباط لحفظ سلة المشتريات الخاصة بك، وتسهيل تتبع طلباتك الأخيرة، وقياس أداء الحملات الإعلانية عبر أدوات ميتا وتيك توك بصورة مشفّرة ومجهولة الهوية لتحسين العروض وتقليل الإعلانات غير المناسبة لك.
          </p>
        </section>

        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-3 shadow-sm">
          <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
            ٤. حقوقك والتواصل لطلب تعديل أو حذف بياناتك
          </h2>
          <p className="text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            يحق لك في أي وقت طلب الاستعلام عن بياناتك المسجلة أو تعديلها أو حذفها من سجلات خدمة العملاء ومحفظة المكافآت بالتواصل المباشر معنا:
          </p>
          <div className="space-y-2 text-xs sm:text-sm text-[#5C493C] pt-1">
            <p className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#9A6836] shrink-0" />
              <a
                href={STORE_GEO.googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#9A6836] font-bold transition"
              >
                {STORE_GEO.streetAddressAr} — {STORE_GEO.regionAr}، مصر
              </a>
            </p>
            <p className="flex items-center gap-2 tabular-nums">
              <Phone className="w-4 h-4 text-[#9A6836] shrink-0" />
              <span>
                هاتف وواتساب خدمة العملاء:{' '}
                <a
                  href="tel:01107677672"
                  className="font-bold text-[#231710] hover:text-[#9A6836]"
                >
                  01107677672
                </a>
              </span>
            </p>
          </div>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/shop"
              className="bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] font-cairo font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl transition"
            >
              تصفح منتجات المتجر
            </Link>
            <Link
              href="/return-policy"
              className="bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] font-cairo font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl transition"
            >
              سياسة الاسترجاع والاستبدال
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
