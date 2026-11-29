'use client';

import React, { type JSX } from 'react';

export interface StatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  trend?: { label: string; tone?: 'positive' | 'negative' | 'warning' | 'neutral' };
  tone?: 'default' | 'blue' | 'emerald' | 'amber' | 'rose' | 'accent';
  onClick?: () => void;
  className?: string;
}

const TONE_SURFACE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-white border-slate-300 border-r-4 border-r-[#1E293B]',
  blue: 'bg-gradient-to-l from-blue-50/90 via-white to-white border-blue-200 border-r-4 border-r-blue-600',
  emerald: 'bg-gradient-to-l from-emerald-50/90 via-white to-white border-emerald-200 border-r-4 border-r-emerald-600',
  amber: 'bg-gradient-to-l from-amber-50/90 via-white to-white border-amber-300 border-r-4 border-r-amber-600',
  rose: 'bg-gradient-to-l from-rose-50/90 via-white to-white border-rose-200 border-r-4 border-r-rose-600',
  accent: 'bg-gradient-to-l from-amber-50/75 via-white to-white border-amber-300 border-r-4 border-r-[#B45309]',
};

const TONE_VALUE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-[#0F172A]',
  blue: 'text-blue-950',
  emerald: 'text-emerald-900',
  amber: 'text-amber-950',
  rose: 'text-rose-900',
  accent: 'text-[#231710]',
};

const TONE_ICON_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-slate-100 text-slate-800 border border-slate-200',
  blue: 'bg-blue-600 text-white shadow-sm',
  emerald: 'bg-emerald-600 text-white shadow-sm ds-tone-positive',
  amber: 'bg-amber-600 text-white shadow-sm ds-tone-warning',
  rose: 'bg-rose-600 text-white shadow-sm ds-tone-negative',
  accent: 'bg-[#231710] text-[#FACC15] shadow-sm',
};

const TREND_TONE_CLASSES: Record<NonNullable<NonNullable<StatCardProps['trend']>['tone']>, string> = {
  positive: 'bg-emerald-600 text-white border-emerald-700 ds-tone-positive',
  negative: 'bg-rose-600 text-white border-rose-700 ds-tone-negative',
  warning: 'bg-amber-500 text-[#161B26] border-amber-600 ds-tone-warning',
  neutral: 'bg-slate-200 text-slate-800 border-slate-300',
};

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  tone = 'default',
  onClick,
  className = '',
}: StatCardProps): JSX.Element {
  const baseClasses = [
    'rounded-2xl border p-4 text-right transition-all duration-150',
    'shadow-sm',
    TONE_SURFACE_CLASSES[tone],
    onClick
      ? 'w-full min-h-[44px] cursor-pointer hover:shadow-md hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="text-xs font-extrabold text-slate-600 leading-snug">
          {title}
        </div>
        <div
          className={`text-xl sm:text-2xl font-black tabular-nums leading-tight break-words ${TONE_VALUE_CLASSES[tone]}`}
        >
          {value}
        </div>
        {(subtitle || trend) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {trend && (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold tabular-nums shadow-xs ${
                  TREND_TONE_CLASSES[trend.tone ?? 'neutral']
                }`}
              >
                {trend.label}
              </span>
            )}
            {subtitle && (
              <span className="text-xs font-medium text-slate-600 leading-snug">
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>
      {icon && (
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${TONE_ICON_CLASSES[tone]}`}
        >
          {icon}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClasses}>
        {content}
      </button>
    );
  }

  return <div className={baseClasses}>{content}</div>;
}

export default StatCard;
