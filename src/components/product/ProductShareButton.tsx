'use client';

import React, { useState } from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import { SITE_URL } from '@/lib/seo';

interface ProductShareButtonProps {
  productName: string;
  productSlug: string;
  price?: number;
  weightLabel?: string;
  currency: string;
}

/**
 * Compact WhatsApp + Copy Link share triggers for product landing pages
 * so shoppers can easily share items with family/friends.
 */
export default function ProductShareButton({
  productName,
  productSlug,
  price,
  weightLabel,
  currency,
}: ProductShareButtonProps) {
  const [copied, setCopied] = useState(false);

  const productUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/product/${productSlug}`
      : `${SITE_URL}/product/${productSlug}`;

  const priceLine =
    price && price > 0
      ? ` — ${weightLabel ? `${weightLabel} بسعر ` : ''}${price} ${currency}`
      : '';

  const shareText = `شوف «${productName}»${priceLine} من محمصة حفصة للبن والمكسرات:\n${productUrl}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(productUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback: open WhatsApp share if clipboard blocked
      window.open(whatsappShareUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <a
        href={whatsappShareUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`مشاركة ${productName} على واتساب`}
        title="مشاركة على واتساب"
        className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EEF5F0] hover:bg-[#DCECE1] text-[#2F5D46] border border-[#D4E8DA] font-cairo text-[11px] font-extrabold transition"
      >
        <Share2 className="w-3 h-3 shrink-0" />
        <span>مشاركة واتساب</span>
      </a>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`نسخ رابط ${productName}`}
        title="نسخ رابط المنتج"
        className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#5C493C] hover:text-[#231710] border border-[#E6DDD0] font-cairo text-[11px] font-bold transition cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="w-3 h-3 text-[#2F5D46] shrink-0" />
            <span className="text-[#2F5D46]">تم النسخ</span>
          </>
        ) : (
          <Link2 className="w-3 h-3 shrink-0" />
        )}
      </button>
    </div>
  );
}
