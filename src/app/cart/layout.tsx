import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'سلة المشتريات',
  robots: { index: false, follow: false },
};

export default function CartLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
