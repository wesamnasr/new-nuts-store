import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'محفظة ونادي حفصة VIP — ٥٪ كاش باك فوري برقم موبايلك',
  description:
    'استفد من ٥٪ كاش باك تلقائي مع كل طلب من متجر أو فرع محمصة حفصة للبن والمكسرات ببني مزار (أمام مسجد ومجمع الزراعيين، المنيا) واستبدل نقاطك فوراً في طلبك القادم.',
  alternates: {
    canonical: `${SITE_URL}/vip`,
  },
};

export default function VipLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
