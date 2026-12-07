import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, RefreshCw, Clock, MapPin, Phone, CheckCircle2 } from 'lucide-react';
import { BRAND_NAME_AR, SITE_URL, STORE_GEO } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'سياسة الاسترجاع والاستبدال',
  description:
    'سياسة الاسترجاع والاستبدال وضمان الجودة الطازجة في محمصة حفصة للبن والمكسرات — بني مزار، المنيا (hafsahnuts.com). معاينة الطلب عند الاستلام واسترجاع أو استبدال مجاني خلال يوم واحد.',
  alternates: {
    canonical: `${SITE_URL}/return-policy`,
  },
  openGraph: {
    title: `سياسة الاسترجاع والاستبدال | ${BRAND_NAME_AR}`,
    description:
      'ضمان الجودة الطازجة ومعاينة الطلب قبل الدفع مع إمكانية الاسترجاع والاستبدال المجاني خلال ٢٤ ساعة من الاستلام.',
    url: `${SITE_URL}/return-policy`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function ReturnPolicyPage() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] pb-24 lg:pb-16">
      <div className="bg-white border-b border-[#E8E0D5] py-6 sm:py-10 px-4">
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-cairo font-extrabold text-[#9A6836] bg-[#F3ECE1] px-3.5 py-1 rounded-full border border-[#E6DDD0]">
            <ShieldCheck className="w-4 h-4" />
            <span>ضمان الجودة وحماية المستهلك</span>
          </div>
          <h1 className="font-cairo text-xl sm:text-3xl font-black text-[#231710]">
            سياسة الاسترجاع والاستبدال — {BRAND_NAME_AR}
          </h1>
          <p className="text-xs sm:text-sm text-[#5C493C] max-w-2xl mx-auto leading-relaxed">
            نلتزم في محمصة حفصة للبن والمكسرات بتقديم منتجات محمصة ومعبأة طازجة يومياً، ونضمن لعملائنا في جميع محافظات مصر حق المعاينة عند الاستلام والاسترجاع أو الاستبدال المجاني وفق الشروط الموضحة أدناه.
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 space-y-5">
        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-[#9A6836] shrink-0" />
            <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
              ١. المهلة الزمنية ونطاق السياسة (داخل جمهورية مصر العربية)
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>المعاينة الفورية قبل الدفع:</strong> يحق للعميل معاينة الطلب والتأكد من سلامة التغليف ومطابقة الأصناف والأوزان عند التسليم مع المندوب قبل سداد القيمة.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>مهلة الاسترجاع والاستبدال:</strong> نقبل طلبات الاسترجاع والاستبدال خلال <strong>يوم واحد (٢٤ ساعة)</strong> من تاريخ استلام الطلب، نظراً لطبيعة المنتجات الغذائية الطازجة (المكسرات المحمصة، البن المطحون، العسل، والحلويات).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>الحالات المشمولة:</strong> نقبل الإرجاع أو الاستبدال المجاني بالكامل سواء في حالة وجود عيب في المنتج أو التغليف أو عدم مطابقة الطلب، وكذلك للعبوات المغلقة بحالتها الأصلية السليمة غير المفتوحة مع فاتورة الشراء.
              </span>
            </li>
          </ul>
        </section>

        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <RefreshCw className="w-5 h-5 text-[#9A6836] shrink-0" />
            <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
              ٢. طريقة الإرجاع والرسوم واسترداد المبلغ (عملة التعامل: الجنيه المصري EGP)
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#5C493C] leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>رسوم الإرجاع والاستبدال:</strong> الإرجاع والاستبدال <strong>مجاني بالكامل (٠ ج.م رسوم إعادة تخزين)</strong> في الفرع أو مع مندوب التوصيل عند وجود أي ملاحظة على جودة المنتج أو التغليف.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>طرق الإرجاع المتاحة:</strong> يمكن تسليم المرتجع مباشرة في فرع المحمصة الرسمي أو عن طريق مندوب الشحن بالتنسيق مع خدمة العملاء على الواتساب أو الهاتف.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F5D46] shrink-0 mt-0.5" />
              <span>
                <strong>استرداد القيمة:</strong> يتم رد كامل المبلغ المدفوع بالجنيه المصري فوراً نقداً بالفرع أو عبر المحافظ الإلكترونية (فودافون كاش / إنستا باي) خلال ٢٤ ساعة من استلام المرتجع وفحصه، أو استبداله بصنف آخر حسب رغبة العميل.
              </span>
            </li>
          </ul>
        </section>

        <section className="bg-white rounded-2xl border border-[#E8E0D5] p-5 sm:p-7 space-y-3 shadow-sm">
          <h2 className="font-cairo text-base sm:text-lg font-extrabold text-[#231710]">
            ٣. عنوان الفرع وبيانات التواصل لطلبات الإرجاع والاستبدال
          </h2>
          <div className="space-y-2 text-xs sm:text-sm text-[#5C493C]">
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
              href="/about"
              className="bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] font-cairo font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl transition"
            >
              تفاصيل الفرع ومواعيد العمل
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
