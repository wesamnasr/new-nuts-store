import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title:
    'عن محمصة حفصة وعنوان الفرع — أمام مسجد ومجمع الزراعيين، بني مزار، المنيا',
  description:
    'تعرف على محمصة حفصة للبن والمكسرات في قلب مركز بني مزار بمحافظة المنيا (أمام مسجد ومجمع الزراعيين مباشرة): ٣٦ عين مكسرات وتسالي، صوامع البن الطازج، خلية العسل الطبيعي، مواعيد العمل والخريطة | Hafsa Roastery Bani Mazar, Minya.',
  keywords: [
    'عنوان محمصة حفصة بني مزار',
    'محمصة حفصة أمام مجمع الزراعيين',
    'محمصة حفصة أمام مسجد الزراعيين',
    'محمصة مكسرات بني مزار المنيا',
    'رقم تليفون محمصة حفصة بني مزار',
    'Hafsa Roastery Bani Mazar address',
    'Al Ziraayeen Complex Bani Mazar',
  ],
  alternates: {
    canonical: `${SITE_URL}/about`,
  },
  openGraph: {
    title: 'عن محمصة حفصة — بني مزار أمام مسجد ومجمع الزراعيين، المنيا',
    description:
      'موقع الفرع، مواعيد العمل، التوصيل الفوري لبندر وقرى بني مزار، وجولة داخل محمصة حفصة للبن والمكسرات.',
    url: `${SITE_URL}/about`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function AboutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
