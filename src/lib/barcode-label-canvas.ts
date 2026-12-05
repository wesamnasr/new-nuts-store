import type {
  BarcodeLabelConfig,
  BarcodeLabelOutputMode,
} from '@/core/domain/types';
import {
  formatBarcodeDateDisplay,
  type BarcodeLabelPrintItem,
} from '@/lib/barcode-label-config';
import { encodeCode128Bits, encodeQrMatrix } from '@/lib/barcode-svg';

const MAX_LABELS_PER_JOB = 500;

export function expandLabelCopies(items: BarcodeLabelPrintItem[]): BarcodeLabelPrintItem[] {
  const expanded: BarcodeLabelPrintItem[] = [];
  for (const item of items) {
    const count = Math.max(1, Math.min(200, Math.round(item.copies || 1)));
    for (let i = 0; i < count; i++) {
      expanded.push(item);
      if (expanded.length >= MAX_LABELS_PER_JOB) {
        return expanded;
      }
    }
  }
  return expanded;
}

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = (text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        current = word;
        if (lines.length === maxLines) {
          break;
        }
      } else {
        let cut = word;
        while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
          cut = cut.slice(0, -1);
        }
        lines.push(`${cut}…`);
        current = '';
        if (lines.length === maxLines) break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const joined = lines.join(' ');
  if (lines.length === maxLines && joined.length < clean.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function renderBarcodeLabelToCanvas(
  item: BarcodeLabelPrintItem,
  config: Required<BarcodeLabelConfig>,
  storeNameFallback: string,
  dpi = 300
): HTMLCanvasElement {
  const pxPerMm = dpi / 25.4;
  const widthPx = Math.max(120, Math.round(config.widthMm * pxPerMm));
  const heightPx = Math.max(80, Math.round(config.heightMm * pxPerMm));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isRoyal = config.theme === 'hafsa_royal';
  const isGold = config.theme === 'gold_border';
  const isMinimal = config.theme === 'modern_minimal';
  const isClassic = config.theme === 'classic_thermal';

  ctx.fillStyle = isGold ? '#FFFDF8' : '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const fontFamily = "'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif";
  const compactFactor = Math.min(config.widthMm / 50, config.heightMm / 30);
  const s = Math.max(0.65, Math.min(1.4, compactFactor)) * config.fontScale;
  const padX = Math.round(pxPerMm * 1.8);
  const padY = Math.round(pxPerMm * 1.3);

  if (config.showBorder) {
    const strokeW = Math.max(2, Math.round(pxPerMm * (isGold ? 0.55 : 0.35)));
    ctx.save();
    ctx.strokeStyle = isGold ? '#D4AF37' : isRoyal ? '#231710' : isMinimal ? '#CBD5E1' : '#000000';
    ctx.lineWidth = strokeW;
    if (config.borderStyle === 'dashed') {
      ctx.setLineDash([Math.round(pxPerMm * 1.4), Math.round(pxPerMm * 0.9)]);
    }
    const inset = strokeW / 2 + pxPerMm * 0.35;
    drawRoundedRectPath(
      ctx,
      inset,
      inset,
      widthPx - inset * 2,
      heightPx - inset * 2,
      pxPerMm * (isClassic ? 0.4 : 1.4)
    );
    ctx.stroke();

    if (config.borderStyle === 'double') {
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1, Math.round(strokeW * 0.5));
      const innerInset = inset + strokeW * 1.6;
      drawRoundedRectPath(
        ctx,
        innerInset,
        innerInset,
        widthPx - innerInset * 2,
        heightPx - innerInset * 2,
        pxPerMm * 1.0
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  let cursorY = padY;
  const contentWidth = widthPx - padX * 2;
  const storeTitle = (config.customStoreName || '').trim() || storeNameFallback || 'محمصة حفصة';

  if (config.showStoreName || config.showStoreTagline || (config.showPluBadge && item.pluCode)) {
    const headerFontPx = Math.round(28 * s);
    const taglineFontPx = Math.round(17 * s);
    const headerH =
      (config.showStoreName ? headerFontPx + Math.round(10 * s) : 0) +
      (config.showStoreTagline && config.storeTagline.trim()
        ? taglineFontPx + Math.round(4 * s)
        : 0);
    const effectiveHeaderH = Math.max(headerH, Math.round(30 * s));

    if (isRoyal) {
      ctx.fillStyle = '#231710';
      const headerInset = config.showBorder ? pxPerMm * 0.5 : 0;
      ctx.fillRect(headerInset, headerInset, widthPx - headerInset * 2, effectiveHeaderH + padY * 0.5);
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(
        headerInset,
        headerInset + effectiveHeaderH + padY * 0.5,
        widthPx - headerInset * 2,
        Math.max(2, Math.round(pxPerMm * 0.25))
      );
    } else if (isGold) {
      ctx.fillStyle = '#FAF3E0';
      ctx.fillRect(padX * 0.5, padY * 0.5, widthPx - padX, effectiveHeaderH);
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(padX * 0.5, padY * 0.5 + effectiveHeaderH, widthPx - padX, Math.max(2, Math.round(pxPerMm * 0.2)));
    } else {
      ctx.fillStyle = isClassic ? '#000000' : '#E2E8F0';
      ctx.fillRect(padX, cursorY + effectiveHeaderH, contentWidth, Math.max(1.5, Math.round(pxPerMm * 0.15)));
    }

    if (config.showStoreName) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${headerFontPx}px ${fontFamily}`;
      ctx.fillStyle = isRoyal ? '#D4AF37' : isGold ? '#231710' : isClassic ? '#000000' : '#1E293B';
      ctx.fillText(storeTitle, widthPx - padX - (isRoyal ? pxPerMm * 0.4 : 0), cursorY + (isRoyal ? 2 : 0), contentWidth * 0.72);
      ctx.restore();
    }

    if (config.showPluBadge && typeof item.pluCode === 'number' && item.pluCode > 0) {
      const pluText = `PLU ${item.pluCode}`;
      const badgeFontPx = Math.round(18 * s);
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `800 ${badgeFontPx}px monospace`;
      const tw = ctx.measureText(pluText).width;
      const bw = tw + Math.round(14 * s);
      const bh = badgeFontPx + Math.round(8 * s);
      const bx = padX + (isRoyal ? pxPerMm * 0.4 : 0);
      const by = cursorY + Math.round(2 * s);
      ctx.fillStyle = isRoyal ? '#D4AF37' : isGold ? '#231710' : isClassic ? '#000000' : '#F1F5F9';
      drawRoundedRectPath(ctx, bx, by, bw, bh, Math.round(4 * s));
      ctx.fill();
      ctx.fillStyle = isRoyal ? '#231710' : isGold ? '#D4AF37' : isClassic ? '#FFFFFF' : '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pluText, bx + bw / 2, by + bh / 2 + 1);
      ctx.restore();
    }

    if (config.showStoreTagline && config.storeTagline.trim()) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${taglineFontPx}px ${fontFamily}`;
      ctx.fillStyle = isRoyal ? '#F5E6C8' : isGold ? '#6B5644' : isClassic ? '#111111' : '#64748B';
      ctx.fillText(
        config.storeTagline.trim(),
        widthPx - padX,
        cursorY + (config.showStoreName ? headerFontPx + 2 : 2),
        contentWidth
      );
      ctx.restore();
    }

    cursorY += effectiveHeaderH + Math.round(pxPerMm * (isRoyal ? 1.1 : 0.7));
  }

  const footerFontPx = Math.round(16 * s);
  const footerH =
    config.showFooterNote && config.footerNote.trim() ? footerFontPx + Math.round(6 * s) : 0;
  const dateFontPx = Math.round(16 * s);
  const hasAnyDate =
    (config.showProductionDate && item.productionDate) ||
    (config.showExpiryDate && item.expiryDate);
  const datesH = hasAnyDate ? dateFontPx + Math.round(6 * s) : 0;
  const barcodeNumFontPx = Math.round(19 * s);
  const barcodeNumH = config.showBarcodeNumber ? barcodeNumFontPx + Math.round(5 * s) : 0;

  const requestedBarH = Math.round(config.barcodeHeightMm * pxPerMm);
  const maxAllowedBarH = Math.max(
    Math.round(pxPerMm * 4.5),
    Math.round(heightPx - cursorY - footerH - datesH - barcodeNumH - Math.round(pxPerMm * 5.8))
  );
  const actualBarH = Math.min(requestedBarH, maxAllowedBarH);
  const bottomAreaStart = heightPx - padY - footerH - datesH - barcodeNumH - actualBarH;

  const qrMatrix = config.showQrCode ? encodeQrMatrix(item.qrValue || item.barcodeValue) : [];
  const hasQr = qrMatrix.length > 0;
  const qrSizePx = hasQr ? Math.min(Math.round(pxPerMm * 8.5), Math.round(actualBarH + barcodeNumH)) : 0;
  const qrGapPx = hasQr ? Math.round(pxPerMm * 1.5) : 0;

  if (config.showProductName || (config.showCategory && item.categoryName)) {
    const prodFontPx = Math.round(30 * s);
    const catFontPx = Math.round(18 * s);
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${prodFontPx}px ${fontFamily}`;
    ctx.fillStyle = isClassic ? '#000000' : '#1E140E';

    if (config.showProductName) {
      const availForText = Math.max(40, bottomAreaStart - cursorY - Math.round(28 * s));
      const maxLines = availForText > prodFontPx * 1.9 ? 2 : 1;
      const lines = wrapArabicLines(ctx, item.productName, contentWidth, maxLines);
      for (const line of lines) {
        ctx.fillText(line, widthPx / 2, cursorY, contentWidth);
        cursorY += Math.round(prodFontPx * 1.15);
      }
    }

    if (config.showCategory && item.categoryName) {
      ctx.font = `700 ${catFontPx}px ${fontFamily}`;
      ctx.fillStyle = isGold ? '#8B6914' : isClassic ? '#222222' : '#64748B';
      ctx.fillText(item.categoryName, widthPx / 2, cursorY, contentWidth);
      cursorY += Math.round(catFontPx * 1.2);
    }
    ctx.restore();
  }

  if (config.showPrice || (config.showUnitOrWeight && item.unitOrWeightLabel)) {
    const priceFontPx = Math.round(31 * s);
    const unitFontPx = Math.round(21 * s);
    const rowY = Math.min(
      cursorY + Math.round(2 * s),
      Math.max(cursorY, bottomAreaStart - priceFontPx - Math.round(5 * s))
    );

    ctx.save();
    if (config.showPrice) {
      const priceText = `${Number(item.price || 0).toLocaleString('en-US', {
        maximumFractionDigits: 2,
      })} ${item.currencySymbol || 'ج.م'}`;
      ctx.direction = 'rtl';
      ctx.font = `900 ${priceFontPx}px ${fontFamily}`;
      ctx.fillStyle = isClassic ? '#000000' : isRoyal || isGold ? '#231710' : '#0F172A';
      ctx.textBaseline = 'top';
      if (config.showUnitOrWeight && item.unitOrWeightLabel) {
        ctx.textAlign = 'left';
        ctx.fillText(priceText, padX, rowY, contentWidth * 0.56);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(priceText, widthPx / 2, rowY, contentWidth);
      }
    }

    if (config.showUnitOrWeight && item.unitOrWeightLabel) {
      ctx.direction = 'rtl';
      ctx.font = `700 ${unitFontPx}px ${fontFamily}`;
      ctx.fillStyle = isClassic ? '#111111' : '#5B4636';
      ctx.textBaseline = 'top';
      if (config.showPrice) {
        ctx.textAlign = 'right';
        ctx.fillText(
          item.unitOrWeightLabel,
          widthPx - padX,
          rowY + Math.round((priceFontPx - unitFontPx) * 0.35),
          contentWidth * 0.44
        );
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(item.unitOrWeightLabel, widthPx / 2, rowY, contentWidth);
      }
    }
    ctx.restore();
  }

  const bits = encodeCode128Bits(item.barcodeValue || 'HF000001');
  const barcodeAreaWidth = hasQr ? contentWidth - qrSizePx - qrGapPx : contentWidth;
  const barcodeBoxX = hasQr ? padX + qrSizePx + qrGapPx : padX;
  const barcodeTopY = bottomAreaStart;

  if (bits.length > 0 && barcodeAreaWidth > 20 && actualBarH > 8) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(barcodeBoxX, barcodeTopY, barcodeAreaWidth, actualBarH);

    const maxScale = Math.floor(barcodeAreaWidth / bits.length);
    const modulePx = maxScale >= 1 ? maxScale : barcodeAreaWidth / bits.length;
    const totalBarcodeW = modulePx * bits.length;
    const startX = Math.round(barcodeBoxX + (barcodeAreaWidth - totalBarcodeW) / 2);

    ctx.fillStyle = '#000000';
    let idx = 0;
    while (idx < bits.length) {
      if (bits[idx] === 1) {
        let run = 1;
        while (idx + run < bits.length && bits[idx + run] === 1) {
          run++;
        }
        const x0 = Math.floor(startX + idx * modulePx);
        const x1 = Math.ceil(startX + (idx + run) * modulePx);
        ctx.fillRect(x0, barcodeTopY + 1, Math.max(1, x1 - x0), actualBarH - 2);
        idx += run;
      } else {
        idx++;
      }
    }
  }

  if (hasQr && qrSizePx > 12) {
    const quiet = 1;
    const totalModules = qrMatrix.length + quiet * 2;
    const cellPx = qrSizePx / totalModules;
    const qrX = padX;
    const qrY = barcodeTopY;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrX, qrY, qrSizePx, qrSizePx);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qrMatrix.length; r++) {
      for (let c = 0; c < qrMatrix[r].length; c++) {
        if (qrMatrix[r][c]) {
          ctx.fillRect(
            Math.floor(qrX + (c + quiet) * cellPx),
            Math.floor(qrY + (r + quiet) * cellPx),
            Math.ceil(cellPx),
            Math.ceil(cellPx)
          );
        }
      }
    }
  }

  let postBarcodeY = barcodeTopY + actualBarH + Math.round(2 * s);

  if (config.showBarcodeNumber) {
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${barcodeNumFontPx}px monospace`;
    ctx.fillStyle = '#000000';
    ctx.fillText(
      item.barcodeValue,
      barcodeBoxX + barcodeAreaWidth / 2,
      postBarcodeY,
      barcodeAreaWidth
    );
    ctx.restore();
    postBarcodeY += barcodeNumH;
  }

  if (hasAnyDate) {
    const parts: string[] = [];
    if (config.showProductionDate && item.productionDate) {
      parts.push(`إنتاج: ${formatBarcodeDateDisplay(item.productionDate)}`);
    }
    if (config.showExpiryDate && item.expiryDate) {
      parts.push(`انتهاء: ${formatBarcodeDateDisplay(item.expiryDate)}`);
    }
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${dateFontPx}px ${fontFamily}`;
    ctx.fillStyle = isClassic ? '#111111' : '#5B4636';
    ctx.fillText(parts.join('  •  '), widthPx / 2, postBarcodeY, contentWidth);
    ctx.restore();
    postBarcodeY += datesH;
  }

  if (config.showFooterNote && config.footerNote.trim()) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${footerFontPx}px ${fontFamily}`;
    ctx.fillStyle = isClassic ? '#222222' : '#6B5644';
    ctx.fillText(config.footerNote.trim(), widthPx / 2, postBarcodeY, contentWidth);
    ctx.restore();
  }

  return canvas;
}

export function buildBarcodePageCanvases(
  expandedLabels: BarcodeLabelPrintItem[],
  config: Required<BarcodeLabelConfig>,
  outputMode: BarcodeLabelOutputMode,
  storeName: string
): Array<{ canvas: HTMLCanvasElement; widthMm: number; heightMm: number }> {
  if (outputMode === 'thermal_roll') {
    return expandedLabels.map((item) => ({
      canvas: renderBarcodeLabelToCanvas(item, config, storeName, 300),
      widthMm: config.widthMm,
      heightMm: config.heightMm,
    }));
  }

  const a4WidthMm = 210;
  const a4HeightMm = 297;
  const marginMm = 8;
  const dpi = 220;
  const pxPerMm = dpi / 25.4;
  const a4WidthPx = Math.round(a4WidthMm * pxPerMm);
  const a4HeightPx = Math.round(a4HeightMm * pxPerMm);

  const usableWidthMm = a4WidthMm - marginMm * 2;
  const usableHeightMm = a4HeightMm - marginMm * 2;
  const cols = Math.max(2, Math.min(5, Math.round(config.a4Columns)));
  const gapMm = Math.max(1, Math.min(10, config.a4GapMm));

  const rawTotalW = cols * config.widthMm + (cols - 1) * gapMm;
  const fitScale = rawTotalW > usableWidthMm ? (usableWidthMm - (cols - 1) * gapMm) / (cols * config.widthMm) : 1;
  const cellWidthMm = config.widthMm * fitScale;
  const cellHeightMm = config.heightMm * fitScale;

  const gridTotalWidthMm = cols * cellWidthMm + (cols - 1) * gapMm;
  const startOffsetXMm = marginMm + Math.max(0, (usableWidthMm - gridTotalWidthMm) / 2);

  const rowsPerPage = Math.max(
    1,
    Math.floor((usableHeightMm + gapMm) / (cellHeightMm + gapMm))
  );
  const perPage = cols * rowsPerPage;

  const labelCanvasCache = new Map<string, HTMLCanvasElement>();
  const getLabelCanvas = (item: BarcodeLabelPrintItem) => {
    const key = [
      item.productId,
      item.barcodeValue,
      item.price,
      item.unitOrWeightLabel,
      item.productionDate,
      item.expiryDate,
    ].join('|');
    let cached = labelCanvasCache.get(key);
    if (!cached) {
      cached = renderBarcodeLabelToCanvas(item, config, storeName, 260);
      labelCanvasCache.set(key, cached);
    }
    return cached;
  };

  const pages: Array<{ canvas: HTMLCanvasElement; widthMm: number; heightMm: number }> = [];
  for (let start = 0; start < expandedLabels.length; start += perPage) {
    const slice = expandedLabels.slice(start, start + perPage);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = a4WidthPx;
    pageCanvas.height = a4HeightPx;
    const ctx = pageCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, a4WidthPx, a4HeightPx);

      for (let i = 0; i < slice.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const rtlCol = cols - 1 - col;
        const xMm = startOffsetXMm + rtlCol * (cellWidthMm + gapMm);
        const yMm = marginMm + row * (cellHeightMm + gapMm);
        const xPx = Math.round(xMm * pxPerMm);
        const yPx = Math.round(yMm * pxPerMm);
        const wPx = Math.round(cellWidthMm * pxPerMm);
        const hPx = Math.round(cellHeightMm * pxPerMm);

        const srcCanvas = getLabelCanvas(slice[i]);
        ctx.drawImage(srcCanvas, xPx, yPx, wPx, hPx);

        if (!config.showBorder) {
          ctx.save();
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(xPx, yPx, wPx, hPx);
          ctx.restore();
        }
      }
    }
    pages.push({ canvas: pageCanvas, widthMm: a4WidthMm, heightMm: a4HeightMm });
  }

  return pages;
}
