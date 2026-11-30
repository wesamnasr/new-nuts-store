import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title:
    'مكسرات حفصة بني مزار | متجر محمصة حفصة المنيا للبن والمكسرات والعسل والشوكولاتة',
  description:
    'تصفح واطلب أونلاين من متجر محمصة حفصة بني مزار (مكسرات حفصة — حفصة المنيا، أمام مسجد ومجمع الزراعيين بمركز بني مزار): مكسرات محمصة يومياً (بندق مقشر، فستق جامبو، لوز، كاجو، عين جمل)، لب وتسالي، بن طازج، عسل سدر طبيعي، شوكولاتة وكاندي مستورد مع توصيل فوري لبني مزار والمنيا ومصر. للطلب: 01107677672.',
  alternates: {
    canonical: `${SITE_URL}/shop`,
  },
  openGraph: {
    title: 'متجر محمصة حفصة — مكسرات، بندق، فستق، بن وعسل طبيعي | بني مزار',
    description:
      'اطلب بالوزن أو بالعبوة من محمصة حفصة أمام مسجد ومجمع الزراعيين ببني مزار — توصيل فوري خلال ٣٠ دقيقة وشحن لكل مصر.',
    url: `${SITE_URL}/shop`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
