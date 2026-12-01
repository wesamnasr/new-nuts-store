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
  default: 'bg-white border-slate-200 hover:border-slate-300',
  blue: 'bg-white border-slate-200 hover:border-blue-300',
  emerald: 'bg-white border-slate-200 hover:border-slate-300',
  amber: 'bg-white border-amber-200 hover:border-amber-300',
  rose: 'bg-white border-rose-200 hover:border-rose-300',
  accent: 'bg-white border-slate-200 hover:border-blue-300',
};

const TONE_VALUE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-slate-900',
  blue: 'text-slate-900',
  emerald: 'text-slate-900',
  amber: 'text-slate-900',
  rose: 'text-rose-700',
  accent: 'text-slate-900',
};

const TONE_ICON_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'bg-slate-100 text-slate-700 border border-slate-200/80',
  blue: 'bg-blue-50 text-blue-700 border border-blue-200/70',
  emerald: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70',
  amber: 'bg-amber-50 text-amber-700 border border-amber-200/80',
  rose: 'bg-rose-50 text-rose-700 border border-rose-200/80',
  accent: 'bg-blue-50 text-blue-700 border border-blue-200/70',
};

const TREND_TONE_CLASSES: Record<NonNullable<NonNullable<StatCardProps['trend']>['tone']>, string> = {
  positive: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  negative: 'bg-rose-50 text-rose-800 border-rose-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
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
    'rounded-xl border p-4 text-right transition-colors duration-150',
    'shadow-[0_1px_2px_rgba(15,23,42,0.05)]',
    TONE_SURFACE_CLASSES[tone],
    onClick
      ? 'w-full min-h-[44px] cursor-pointer hover:bg-slate-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="text-xs font-bold text-slate-600 leading-snug">
          {title}
        </div>
        <div
          className={`text-xl sm:text-2xl font-black tabular-nums tracking-tight leading-tight break-words ${TONE_VALUE_CLASSES[tone]}`}
        >
          {value}
        </div>
        {(subtitle || trend) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {trend && (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${
                  TREND_TONE_CLASSES[trend.tone ?? 'neutral']
                }`}
              >
                {trend.label}
              </span>
            )}
            {subtitle && (
              <span className="text-xs font-medium text-slate-500 leading-snug">
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>
      {icon && (
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${TONE_ICON_CLASSES[tone]}`}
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
