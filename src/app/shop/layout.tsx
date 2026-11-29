import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title:
    'متجر المكسرات والبن والعسل والشوكولاتة — بندق، فستق، لوز، تسالي | بني مزار والمنيا',
  description:
    'تصفح واطلب أونلاين من متجر محمصة حفصة بني مزار (أمام مسجد ومجمع الزراعيين، المنيا): مكسرات محمصة يومياً (بندق مقشر، فستق جامبو، لوز، كاجو)، لب وتسالي، عسل نحل طبيعي، شوكولاتة وكاندي مستورد مع توصيل سريع لجميع محافظات مصر | Hafsa Nuts Shop.',
  keywords: [
    'متجر مكسرات أونلاين مصر',
    'بندق مقشر ومحمص',
    'فستق جامبو محمص',
    'لوز وكاجو محمص',
    'مكسرات بني مزار',
    'مكسرات المنيا',
    'لب وتسالي محمصة حفصة',
    'شوكولاتة مستوردة بني مزار',
    'عسل سدر طبيعي المنيا',
    'Hafsa Nuts online store',
    'roasted hazelnuts pistachio almonds Egypt',
  ],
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
