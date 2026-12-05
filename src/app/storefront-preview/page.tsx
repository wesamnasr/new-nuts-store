import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import StorefrontPreviewCanvas from '@/features/storefront/preview/StorefrontPreviewCanvas';

export const metadata: Metadata = {
  title: 'معاينة المتجر الإلكتروني',
  robots: {
    index: false,
    follow: false,
  },
};

export default function StorefrontPreviewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center text-sm font-bold text-[#231710]">
          جاري تجهيز المعاينة الحية للمتجر...
        </div>
      }
    >
      <StorefrontPreviewCanvas />
    </Suspense>
  );
}
