import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title:
    'عنوان ورقم محمصة حفصة بني مزار (حفصة المنيا) — أمام مسجد ومجمع الزراعيين',
  description:
    'تعرف على محمصة حفصة بني مزار (بني مزار حفصة — مكسرات حفصة المنيا) أمام مسجد ومجمع الزراعيين مباشرة: ٣٦ عين مكسرات وتسالي، صوامع البن الطازج، خلية العسل الطبيعي، مواعيد العمل اليومية ورقم التواصل الرسمي 01107677672 والخريطة — hafsahnuts.com.',
  keywords: [
    'حفصة بني مزار',
    'بني مزار حفصة',
    'حفصة المنيا',
    'مكسرات حفصة',
    'عنوان محمصة حفصة بني مزار',
    'محمصة حفصة أمام مجمع الزراعيين',
    'محمصة حفصة أمام مسجد الزراعيين',
    'محمصة مكسرات بني مزار المنيا',
    'رقم تليفون محمصة حفصة بني مزار',
    '01107677672',
    'Hafsa Roastery Bani Mazar address',
    'Hafsa Bani Mazar',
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
