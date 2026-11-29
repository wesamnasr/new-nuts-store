import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'تتبع حالة الطلب',
  robots: { index: false, follow: false },
};

export default function TrackLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
