'use client';

import React from 'react';
import type { BarcodeLabelConfig } from '@/core/domain/types';
import {
  formatBarcodeDateDisplay,
  type BarcodeLabelPrintItem,
} from '@/lib/barcode-label-config';
import { Code128BarcodeSvg, QrCodeSvg } from '@/lib/barcode-svg';

interface BarcodeLabelPreviewCardProps {
  item: BarcodeLabelPrintItem;
  config: Required<BarcodeLabelConfig>;
  storeNameFallback?: string;
  previewScale?: number;
}

const MM_TO_SCREEN_PX = 4.6;

export default function BarcodeLabelPreviewCard({
  item,
  config,
  storeNameFallback = 'محمصة حفصة',
  previewScale = 1,
}: BarcodeLabelPreviewCardProps) {
  const isRoyal = config.theme === 'hafsa_royal';
  const isGold = config.theme === 'gold_border';
  const isClassic = config.theme === 'classic_thermal';

  const cardWidthPx = Math.round(config.widthMm * MM_TO_SCREEN_PX * previewScale);
  const cardHeightPx = Math.round(config.heightMm * MM_TO_SCREEN_PX * previewScale);
  const compactFactor = Math.min(config.widthMm / 50, config.heightMm / 30);
  const s = Math.max(0.7, Math.min(1.35, compactFactor)) * config.fontScale * previewScale;

  const storeTitle = (config.customStoreName || '').trim() || storeNameFallback || 'محمصة حفصة';
  const barcodePxHeight = Math.max(
    18,
    Math.min(
      Math.round(cardHeightPx * 0.44),
      Math.round(config.barcodeHeightMm * MM_TO_SCREEN_PX * 0.85 * previewScale)
    )
  );

  const borderColor = isGold
    ? '#D4AF37'
    : isRoyal
      ? '#231710'
      : isClassic
        ? '#000000'
        : '#CBD5E1';

  const hasAnyDate =
    (config.showProductionDate && Boolean(item.productionDate)) ||
    (config.showExpiryDate && Boolean(item.expiryDate));

  return (
    <div
      dir="rtl"
      className="select-none overflow-hidden flex flex-col justify-between shadow-sm transition-all"
      style={{
        width: `${cardWidthPx}px`,
        minHeight: `${cardHeightPx}px`,
        backgroundColor: isGold ? '#FFFDF8' : '#FFFFFF',
        border: config.showBorder
          ? `${config.borderStyle === 'double' ? 3 : isGold ? 2 : 1.5}px ${config.borderStyle} ${borderColor}`
          : '1px dashed #E2E8F0',
        borderRadius: isClassic ? '2px' : '6px',
        padding: `${Math.round(5 * s)}px ${Math.round(7 * s)}px`,
        fontFamily: "'Cairo', 'Segoe UI', Tahoma, sans-serif",
      }}
    >
      {/* Store Header & PLU */}
      {(config.showStoreName || config.showStoreTagline || (config.showPluBadge && item.pluCode)) && (
        <div
          className="-mx-[7px] -mt-[5px] px-2 py-1 mb-0.5 flex items-center justify-between gap-1.5"
          style={{
            marginLeft: `-${Math.round(7 * s)}px`,
            marginRight: `-${Math.round(7 * s)}px`,
            marginTop: `-${Math.round(5 * s)}px`,
            padding: `${Math.round(3 * s)}px ${Math.round(7 * s)}px`,
            backgroundColor: isRoyal ? '#231710' : isGold ? '#FAF3E0' : 'transparent',
            borderBottom: isRoyal
              ? '2px solid #D4AF37'
              : isGold
                ? '1.5px solid #D4AF37'
                : isClassic
                  ? '1px solid #000000'
                  : '1px solid #E2E8F0',
          }}
        >
          <div className="min-w-0 flex-1 text-right leading-tight">
            {config.showStoreName && (
              <div
                className="font-extrabold truncate"
                style={{
                  fontSize: `${Math.round(10.5 * s)}px`,
                  color: isRoyal ? '#D4AF37' : isClassic ? '#000000' : '#231710',
                }}
              >
                {storeTitle}
              </div>
            )}
            {config.showStoreTagline && config.storeTagline.trim() && (
              <div
                className="font-semibold truncate"
                style={{
                  fontSize: `${Math.round(7 * s)}px`,
                  color: isRoyal ? '#F5E6C8' : isClassic ? '#222222' : '#6B5644',
                }}
              >
                {config.storeTagline}
              </div>
            )}
          </div>
          {config.showPluBadge && typeof item.pluCode === 'number' && item.pluCode > 0 && (
            <span
              dir="ltr"
              className="shrink-0 font-mono font-extrabold rounded px-1 py-0.5 leading-none"
              style={{
                fontSize: `${Math.round(7.5 * s)}px`,
                backgroundColor: isRoyal
                  ? '#D4AF37'
                  : isGold
                    ? '#231710'
                    : isClassic
                      ? '#000000'
                      : '#F1F5F9',
                color: isRoyal
                  ? '#231710'
                  : isGold
                    ? '#D4AF37'
                    : isClassic
                      ? '#FFFFFF'
                      : '#0F172A',
              }}
            >
              PLU {item.pluCode}
            </span>
          )}
        </div>
      )}

      {/* Product Name & Category */}
      {(config.showProductName || (config.showCategory && item.categoryName)) && (
        <div className="text-center leading-tight my-0.5">
          {config.showProductName && (
            <div
              className="font-extrabold line-clamp-2"
              style={{
                fontSize: `${Math.round(11 * s)}px`,
                color: isClassic ? '#000000' : '#1E140E',
              }}
            >
              {item.productName}
            </div>
          )}
          {config.showCategory && item.categoryName && (
            <div
              className="font-bold truncate"
              style={{
                fontSize: `${Math.round(7.5 * s)}px`,
                color: isGold ? '#8B6914' : isClassic ? '#222222' : '#64748B',
              }}
            >
              {item.categoryName}
            </div>
          )}
        </div>
      )}

      {/* Price & Weight/Unit */}
      {(config.showPrice || (config.showUnitOrWeight && item.unitOrWeightLabel)) && (
        <div className="flex items-baseline justify-between gap-2 my-0.5">
          {config.showUnitOrWeight && item.unitOrWeightLabel ? (
            <span
              className="font-bold truncate"
              style={{
                fontSize: `${Math.round(8.5 * s)}px`,
                color: isClassic ? '#111111' : '#5B4636',
              }}
            >
              {item.unitOrWeightLabel}
            </span>
          ) : (
            <span />
          )}
          {config.showPrice && (
            <span
              className="font-black tabular-nums shrink-0"
              style={{
                fontSize: `${Math.round(12 * s)}px`,
                color: isClassic ? '#000000' : '#231710',
              }}
            >
              {Number(item.price || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
              {item.currencySymbol || 'ج.م'}
            </span>
          )}
        </div>
      )}

      {/* Scannable Code-128 + Optional Mini QR */}
      <div className="flex items-center justify-center gap-1.5 mt-0.5">
        <div className="flex-1 min-w-0 bg-white rounded-xs px-0.5">
          <Code128BarcodeSvg
            value={item.barcodeValue || 'HF000001'}
            height={barcodePxHeight}
            showText={config.showBarcodeNumber}
          />
        </div>
        {config.showQrCode && (
          <div className="shrink-0 bg-white p-0.5 rounded-xs border border-slate-100">
            <QrCodeSvg
              value={item.qrValue || item.barcodeValue || 'HF000001'}
              size={Math.max(24, Math.min(44, barcodePxHeight + 8))}
            />
          </div>
        )}
      </div>

      {/* Dates & Footer Note */}
      {(hasAnyDate || (config.showFooterNote && config.footerNote.trim())) && (
        <div className="text-center leading-tight mt-0.5 space-y-0.5">
          {hasAnyDate && (
            <div
              className="font-bold truncate"
              style={{
                fontSize: `${Math.round(7 * s)}px`,
                color: isClassic ? '#111111' : '#5B4636',
              }}
            >
              {[
                config.showProductionDate && item.productionDate
                  ? `إنتاج: ${formatBarcodeDateDisplay(item.productionDate)}`
                  : null,
                config.showExpiryDate && item.expiryDate
                  ? `انتهاء: ${formatBarcodeDateDisplay(item.expiryDate)}`
                  : null,
              ]
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}
          {config.showFooterNote && config.footerNote.trim() && (
            <div
              className="font-semibold truncate"
              style={{
                fontSize: `${Math.round(6.8 * s)}px`,
                color: isClassic ? '#222222' : '#6B5644',
              }}
            >
              {config.footerNote}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
