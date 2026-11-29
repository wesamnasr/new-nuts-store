import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'صمّم بوكس المكسرات والتسالي والهدايا على مزاجك | بني مزار والمنيا',
  description:
    'اختَر مكونات بوكس السهرة أو هدايا المناسبات على ذوقك من المكسرات الفاخرة (بندق، فستق، كاجو، لوز) والتسالي والكاندي المستورد بتغليف فاخر وتوصيل فوري في بني مزار والمنيا وجميع محافظات مصر | Custom Nuts Gift Box Egypt.',
  keywords: [
    'صمم بوكس مكسرات',
    'بوكس السهرة المقسم',
    'بوكس هدايا مكسرات',
    'بوكس تسالي بني مزار',
    'custom nuts gift box Egypt',
    'Hafsa Roastery gift box',
  ],
  alternates: {
    canonical: `${SITE_URL}/build-box`,
  },
  openGraph: {
    title: 'صمّم بوكس السهرة والهدايا — محمصة حفصة بني مزار',
    description:
      'بوكسات مقسمة وهدايا مكسرات وشوكولاتة فاخرة مجمّعة طازجة عند الطلب من محمصة حفصة.',
    url: `${SITE_URL}/build-box`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function BuildBoxLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
