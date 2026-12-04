import type { CartItem } from '@/types/store';

export interface CompactPosInvoiceItemDisplay {
  shortInlineBadge: string | null;
  hasExpandableDetails: boolean;
  toggleLabel: string;
  detailLines: string[];
  tooltipSummary: string;
}

const MAX_INLINE_ROAST_CHARS = 22;
const MAX_RECEIPT_DETAIL_CHARS = 84;

function cleanVerboseUnitTag(text: string): string {
  return text
    .replace(/\s*\((?:بالوزن|بالقطعة|بالكيلو|قطعة|وزن)\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Formats a POS cart item for compact single/two-line rendering in the live
 * cashier invoice sidebar, keeping long box contents, blend specs, promo
 * descriptions, and worker notes collapsed behind a compact toggle button.
 */
export function formatPosInvoiceItemDisplay(
  item: CartItem
): CompactPosInvoiceItemDisplay {
  const detailLines: string[] = [];
  const rawRoast = (item.roastOption || '').trim();
  const rawNotes = (item.workerNotes || '').trim();
  const hasSlots =
    Boolean(item.isPartitionedBox) &&
    Array.isArray(item.partitionedSlots) &&
    item.partitionedSlots.length > 0;
  const hasBreakdown =
    Boolean(item.isCustomMix) &&
    Array.isArray(item.customBreakdown) &&
    item.customBreakdown.length > 0;
  const hasBlend = Boolean(item.isCoffeeBlend && item.coffeeBlendSpec);

  let shortInlineBadge: string | null = null;
  let toggleLabel = 'التفاصيل';

  if (hasSlots && item.partitionedSlots) {
    toggleLabel = `مكونات البوكس (${item.partitionedSlots.length})`;
    for (let i = 0; i < item.partitionedSlots.length; i++) {
      const slot = item.partitionedSlots[i];
      const grams = slot.slotGrams || slot.weightGrams || 0;
      const name = cleanVerboseUnitTag(slot.productName || '');
      detailLines.push(grams > 0 ? `${i + 1}. ${name} (${grams} جم)` : `${i + 1}. ${name}`);
    }
  } else if (hasBreakdown && item.customBreakdown) {
    toggleLabel = `مكونات الخلطة (${item.customBreakdown.length})`;
    for (const part of item.customBreakdown) {
      const name = cleanVerboseUnitTag(part.productName || '');
      const meta = [
        part.percentage ? `${part.percentage}%` : '',
        part.weightGrams ? `${part.weightGrams} جم` : '',
      ]
        .filter(Boolean)
        .join(' • ');
      detailLines.push(meta ? `${name} (${meta})` : name);
    }
  } else if (hasBlend && item.coffeeBlendSpec) {
    const label = (item.coffeeBlendSpec.baristaLabel || rawRoast).trim();
    if (label && label.length <= MAX_INLINE_ROAST_CHARS) {
      shortInlineBadge = label;
    } else if (label) {
      toggleLabel = 'تفاصيل التوليفة';
      detailLines.push(label);
    }
  } else if (rawRoast) {
    const isLongOrComposite =
      Boolean(item.isFlashPromo) ||
      rawRoast.length > MAX_INLINE_ROAST_CHARS ||
      rawRoast.includes(' + ') ||
      rawRoast.includes(' • ');
    if (isLongOrComposite) {
      toggleLabel = item.isFlashPromo ? 'محتويات العرض' : 'التفاصيل';
      detailLines.push(rawRoast);
    } else {
      shortInlineBadge = rawRoast;
    }
  }

  if (rawNotes && !detailLines.some((line) => line.includes(rawNotes))) {
    detailLines.push(`ملاحظة: ${rawNotes}`);
  }

  if (Array.isArray(item.selectedAddons) && item.selectedAddons.length > 0) {
    const addonsSummary = item.selectedAddons.map((a) => a.name).join(' + ');
    if (addonsSummary && !detailLines.some((line) => line.includes(addonsSummary))) {
      detailLines.push(`إضافات: ${addonsSummary}`);
    }
  }

  return {
    shortInlineBadge,
    hasExpandableDetails: detailLines.length > 0,
    toggleLabel,
    detailLines,
    tooltipSummary: detailLines.join(' | '),
  };
}

/**
 * Formats a concise single detail line for printed thermal receipts so boxes,
 * promos, coffee blends, and long descriptions never inflate receipt height or
 * duplicate barista specs.
 */
export function formatThermalReceiptItemDetail(
  item: CartItem,
  compactHalf: boolean = false
): string | null {
  const maxLen = compactHalf ? 54 : MAX_RECEIPT_DETAIL_CHARS;

  if (
    item.isPartitionedBox &&
    Array.isArray(item.partitionedSlots) &&
    item.partitionedSlots.length > 0
  ) {
    const shortNames = item.partitionedSlots.map((s) => cleanVerboseUnitTag(s.productName || ''));
    return truncateText(shortNames.join(' + '), maxLen);
  }

  if (item.isCoffeeBlend && item.coffeeBlendSpec?.baristaLabel) {
    const combined = [item.coffeeBlendSpec.baristaLabel, item.workerNotes || '']
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' - ');
    return combined ? truncateText(combined, maxLen) : null;
  }

  if (
    item.isCustomMix &&
    Array.isArray(item.customBreakdown) &&
    item.customBreakdown.length > 0
  ) {
    const parts = item.customBreakdown.map(
      (b) => `${cleanVerboseUnitTag(b.productName || '')} ${b.percentage || 0}%`
    );
    return truncateText(parts.join(' + '), maxLen);
  }

  const parts = [
    item.roastOption ? cleanVerboseUnitTag(item.roastOption) : '',
    item.workerNotes ? item.workerNotes.trim() : '',
  ].filter(Boolean);

  if (parts.length === 0) return null;
  return truncateText(parts.join(' - '), maxLen);
}
