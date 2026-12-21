'use client';

import React from 'react';
import Link from 'next/link';

export type StoreButtonVariant = 'gold' | 'espresso' | 'outline' | 'ghost' | 'fresh';
export type StoreButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<StoreButtonVariant, string> = {
  // UX Constitution §5: Royal Gold (#D4AF37) ALWAYS uses Deep Espresso (#231710) text — NEVER white.
  gold: 'bg-[#D4AF37] hover:bg-[#C39A24] text-[#231710] border border-[#C39A24]/40 shadow-subtle',
  espresso: 'bg-[#231710] hover:bg-[#362419] text-[#FAF6F0] border border-[#231710] shadow-subtle',
  outline:
    'bg-[#FFFDF9] hover:bg-[#F3ECE1] text-[#231710] border border-[#E6DDD0] hover:border-[#C88A4B]',
  ghost: 'bg-transparent hover:bg-[#F3ECE1] text-[#5C493C] hover:text-[#231710] border border-transparent',
  fresh: 'bg-[#2F5D46] hover:bg-[#274E3A] text-white border border-[#2F5D46] shadow-subtle',
};

const SIZE_CLASSES: Record<StoreButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 py-2 text-xs sm:text-[13px] rounded-control',
  md: 'min-h-[46px] px-4 sm:px-5 py-2.5 text-sm rounded-control',
  lg: 'min-h-[52px] px-5 sm:px-7 py-3 text-sm sm:text-[15px] rounded-control',
};

const BASE_BUTTON =
  'inline-flex items-center justify-center gap-2 font-cairo font-extrabold leading-none transition-all duration-200 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap select-none';

export function getStoreButtonClasses(
  variant: StoreButtonVariant = 'gold',
  size: StoreButtonSize = 'md',
  className = ''
): string {
  return `${BASE_BUTTON} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim();
}

interface StoreButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: StoreButtonVariant;
  size?: StoreButtonSize;
}

export function StoreButton({
  variant = 'gold',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: StoreButtonProps) {
  return (
    <button
      type={type}
      className={getStoreButtonClasses(variant, size, className)}
      {...props}
    />
  );
}

interface StoreLinkButtonProps extends React.ComponentProps<typeof Link> {
  variant?: StoreButtonVariant;
  size?: StoreButtonSize;
}

export function StoreLinkButton({
  variant = 'gold',
  size = 'md',
  className = '',
  ...props
}: StoreLinkButtonProps) {
  return <Link className={getStoreButtonClasses(variant, size, className)} {...props} />;
}

/**
 * RTL-safe Arabic Discount Badge — avoids inverted "11%-" rendering
 * by explicitly phrasing "خصم 11%" in Coffee Cherry Red (#A8382B).
 */
export function DiscountBadge({
  percent,
  className = '',
}: {
  percent: number;
  className?: string;
}) {
  if (!percent || percent <= 0) return null;
  return (
    <span
      className={`inline-flex items-center justify-center bg-[#B91C1C] text-white font-cairo text-[11px] sm:text-xs font-black px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full ring-2 ring-[#FFFDF9]/90 shadow-md tabular-nums leading-none ${className}`}
    >
      خصم {percent}%
    </span>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  align = 'center',
  className = '',
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  align?: 'center' | 'right';
  className?: string;
}) {
  const isCentered = align === 'center';
  return (
    <div
      className={`${isCentered ? 'text-center' : 'text-right'} space-y-1.5 sm:space-y-2 ${className}`}
    >
      {eyebrow && (
        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-cairo font-extrabold tracking-wide text-[#9A6836]">
          {eyebrow}
        </span>
      )}
      <h2 className="font-cairo text-lg sm:text-[28px] lg:text-[32px] font-black text-[#231710] leading-[1.28]">
        {title}
      </h2>
      <div
        className={`w-10 sm:w-14 h-0.5 sm:h-1 bg-gradient-to-l from-[#C88A4B] to-[#D4AF37] rounded-full ${
          isCentered ? 'mx-auto' : ''
        }`}
      />
    </div>
  );
}
