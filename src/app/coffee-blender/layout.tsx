import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'معمل توليفات البن والقهوة الطازجة — بن تركي محوج وإسبريسو | بني مزار',
  description:
    'كوّن توليفة بن خاصة بيك من أجود حبوب البن البرازيلي والكولومبي والحبشي والهندي بدرجة التحميص والتحويج والطحن اللي تحبها — طحن فوري في محمصة حفصة أمام مسجد ومجمع الزراعيين ببني مزار، المنيا | Custom Turkish & Arabic Coffee Roastery.',
  keywords: [
    'بن تركي محوج بني مزار',
    'توليفة بن مخصوصة',
    'بن سادة ومحوج بالحبهان',
    'أفضل محمصة بن في بني مزار والمنيا',
    'قهوة عربية وإسبريسو طازج',
    'Turkish coffee blend Egypt',
    'freshly roasted coffee Bani Mazar',
  ],
  alternates: {
    canonical: `${SITE_URL}/coffee-blender`,
  },
  openGraph: {
    title: 'معمل توليفات البن والقهوة — محمصة حفصة بني مزار',
    description:
      'اختَر نسب البن البرازيلي والكولومبي والحبشي ودرجة التحميص والتحويج بالحبهان والمستكة مع طحن فوري.',
    url: `${SITE_URL}/coffee-blender`,
    locale: 'ar_EG',
    type: 'website',
  },
};

export default function CoffeeBlenderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
