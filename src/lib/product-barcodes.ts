import type { Product, WeightVariant } from '@/types/store';

const EASTERN_ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const ARABIC_KEYBOARD_TO_ASCII_MAP: Record<string, string> = {
  ش: 'A',
  لا: 'B',
  ؤ: 'C',
  ي: 'D',
  ث: 'E',
  ب: 'F',
  ل: 'G',
  ا: 'H',
  ه: 'I',
  ت: 'J',
  ن: 'K',
  م: 'L',
  ة: 'M',
  ى: 'N',
  خ: 'O',
  ح: 'P',
  ض: 'Q',
  ق: 'R',
  س: 'S',
  ف: 'T',
  ع: 'U',
  ر: 'V',
  ص: 'W',
  ء: 'X',
  غ: 'Y',
  ئ: 'Z',
};

/**
 * Normalizes barcode scanner text regardless of Windows Arabic/English keyboard layout
 * or Eastern Arabic numerals (٠-٩ -> 0-9).
 */
export function normalizeBarcodeScanInput(raw: string): string {
  if (!raw) return '';
  let out = '';
  for (const ch of raw.trim()) {
    if (EASTERN_ARABIC_DIGITS_MAP[ch] !== undefined) {
      out += EASTERN_ARABIC_DIGITS_MAP[ch];
    } else {
      out += ch;
    }
  }
  // If entire string contains Arabic keyboard letters from an English SKU/Order code (e.g. POS-1001 scanned under AR layout)
  if (/^[\u0600-\u06FF0-9\-_*]+$/.test(out) && /\d/.test(out) && /[\u0600-\u06FF]/.test(out)) {
    let mapped = '';
    for (let i = 0; i < out.length; i += 1) {
      // Windows Arabic 101 layout types 'لا' (two chars: ل + ا) for physical key B
      if (out[i] === 'ل' && out[i + 1] === 'ا') {
        mapped += 'B';
        i += 1;
        continue;
      }
      const ch = out[i];
      mapped += ARABIC_KEYBOARD_TO_ASCII_MAP[ch] ?? ch;
    }
    return mapped;
  }
  return out;
}

/**
 * Resolves a physical KeyboardEvent from a USB HID scanner (e.g. Datalogic 20-beam)
 * into layout-independent ASCII character using `event.code` first.
 */
export function mapPhysicalScannerKeyToAscii(e: {
  code?: string;
  key?: string;
  shiftKey?: boolean;
}): string | null {
  const code = e.code || '';
  if (/^Digit[0-9]$/.test(code) && !e.shiftKey) {
    return code.slice(5);
  }
  if (/^Numpad[0-9]$/.test(code)) {
    return code.slice(6);
  }
  if (code === 'Minus' || code === 'NumpadSubtract') {
    return e.shiftKey && code === 'Minus' ? '_' : '-';
  }
  if (/^Key[A-Z]$/.test(code)) {
    const letter = code.slice(3);
    return e.shiftKey ? letter : letter.toLowerCase();
  }
  if (typeof e.key === 'string' && e.key.length === 1) {
    return EASTERN_ARABIC_DIGITS_MAP[e.key] ?? e.key;
  }
  return null;
}

export function normalizeStoredBarcode(barcode?: string): string {
  if (!barcode) return '';
  return normalizeBarcodeScanInput(barcode).trim();
}

export function isBarcodeDirectMatch(storedRaw: string | undefined, scannedClean: string): boolean {
  const stored = normalizeStoredBarcode(storedRaw);
  const scanned = normalizeStoredBarcode(scannedClean);
  if (!stored || !scanned) return false;
  const sLower = stored.toLowerCase();
  const cLower = scanned.toLowerCase();
  if (sLower === cLower) return true;
  // Handle USB scanner leading-zero stripping/padding on EAN-13 / UPC-A (12 vs 13 digits)
  if (/^\d{8,14}$/.test(stored) && /^\d{8,14}$/.test(scanned)) {
    if (`0${stored}` === scanned || stored === `0${scanned}`) return true;
    const sTrim = stored.replace(/^0+/, '');
    const cTrim = scanned.replace(/^0+/, '');
    if (sTrim.length >= 8 && sTrim === cTrim) return true;
  }
  return false;
}

/**
 * Splits a multi-barcode string (separated by |, ;, ,, Arabic comma, tabs, or newlines)
 * into normalized unique barcode tokens.
 */
export function parseBarcodeInputTokens(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const parts = raw
    .split(/[\r\n|;,،\t]+/)
    .map((part) => normalizeStoredBarcode(part))
    .filter(Boolean);
  const out: string[] = [];
  for (const code of parts) {
    if (!out.some((existing) => isBarcodeDirectMatch(existing, code))) {
      out.push(code);
    }
  }
  return out;
}

/**
 * Normalizes and deduplicates a product's additionalBarcodes list,
 * stripping empty entries and any code already identical to the primary barcode.
 */
export function sanitizeAdditionalBarcodes(
  primaryBarcode: string | undefined,
  rawList: unknown,
  variantBarcodes: Array<string | undefined> = []
): string[] {
  if (!Array.isArray(rawList)) return [];
  const primaryClean = normalizeStoredBarcode(primaryBarcode);
  const cleanVariants = variantBarcodes.map((b) => normalizeStoredBarcode(b)).filter(Boolean);
  const out: string[] = [];
  for (const entry of rawList) {
    if (typeof entry !== 'string') continue;
    const clean = normalizeStoredBarcode(entry);
    if (!clean) continue;
    if (primaryClean && isBarcodeDirectMatch(primaryClean, clean)) continue;
    if (cleanVariants.some((vb) => isBarcodeDirectMatch(vb, clean))) continue;
    if (out.some((existing) => isBarcodeDirectMatch(existing, clean))) continue;
    out.push(clean);
  }
  return out;
}

/**
 * Sanitizes primary barcode, additionalBarcodes, and per-weight variant barcodes on a Product.
 */
export function sanitizeProductBarcodes<T extends Product>(product: T): T {
  const cleanPrimary = normalizeStoredBarcode(product.barcode) || undefined;
  const cleanWeights = Array.isArray(product.weights)
    ? product.weights.map((w) => {
        const wb = normalizeStoredBarcode(w.barcode) || undefined;
        if (wb === w.barcode) return w;
        return wb ? { ...w, barcode: wb } : { ...w, barcode: undefined };
      })
    : product.weights;
  const variantBarcodes = Array.isArray(cleanWeights) ? cleanWeights.map((w) => w.barcode) : [];
  const cleanAdditional = sanitizeAdditionalBarcodes(
    cleanPrimary,
    product.additionalBarcodes,
    variantBarcodes
  );

  return {
    ...product,
    barcode: cleanPrimary,
    additionalBarcodes: cleanAdditional.length > 0 ? cleanAdditional : undefined,
    weights: cleanWeights,
  };
}

/**
 * Returns every normalized barcode bound to a product:
 * primary barcode + additionalBarcodes + any per-weight/pack variant barcodes.
 */
export function getAllProductBarcodes(product: Product): string[] {
  const out: string[] = [];
  const pushUnique = (raw?: string) => {
    const clean = normalizeStoredBarcode(raw);
    if (!clean) return;
    if (!out.some((existing) => isBarcodeDirectMatch(existing, clean))) {
      out.push(clean);
    }
  };
  pushUnique(product.barcode);
  if (Array.isArray(product.additionalBarcodes)) {
    for (const bc of product.additionalBarcodes) pushUnique(bc);
  }
  if (Array.isArray(product.weights)) {
    for (const w of product.weights) pushUnique(w.barcode);
  }
  return out;
}

/**
 * Counts how many extra barcodes (beyond the primary barcode) are bound to a product.
 */
export function getProductExtraBarcodesCount(product: Product): number {
  const all = getAllProductBarcodes(product);
  const primary = normalizeStoredBarcode(product.barcode);
  if (!primary) return all.length;
  return all.filter((code) => !isBarcodeDirectMatch(primary, code)).length;
}

/**
 * Checks whether a scanned barcode directly matches a specific weight/pack variant on a product.
 */
export function findMatchingWeightVariantByBarcode(
  product: Product,
  rawCode: string
): WeightVariant | null {
  if (!Array.isArray(product.weights) || product.weights.length === 0) return null;
  const trimmed = (rawCode || '').trim();
  const clean = normalizeStoredBarcode(trimmed);
  if (!trimmed && !clean) return null;
  for (const variant of product.weights) {
    if (!variant.barcode) continue;
    if (
      (clean && isBarcodeDirectMatch(variant.barcode, clean)) ||
      variant.barcode.trim().toLowerCase() === trimmed.toLowerCase()
    ) {
      return variant;
    }
  }
  return null;
}

/**
 * Returns true if `rawCode` matches the product's primary barcode,
 * ANY of its additionalBarcodes, OR ANY of its weight/pack variant barcodes.
 */
export function productHasBarcode(product: Product, rawCode: string): boolean {
  const trimmed = (rawCode || '').trim();
  const clean = normalizeStoredBarcode(trimmed);
  if (!trimmed && !clean) return false;
  const candidates: Array<string | undefined> = [
    product.barcode,
    ...(Array.isArray(product.additionalBarcodes) ? product.additionalBarcodes : []),
    ...(Array.isArray(product.weights) ? product.weights.map((w) => w.barcode) : []),
  ];
  return candidates.some((stored) => {
    if (!stored) return false;
    if (clean && isBarcodeDirectMatch(stored, clean)) return true;
    return stored.trim().toLowerCase() === trimmed.toLowerCase();
  });
}

/**
 * Substring search matcher across primary barcode, additionalBarcodes, and variant barcodes.
 */
export function productMatchesBarcodeQuery(product: Product, rawQuery: string): boolean {
  const q = (rawQuery || '').trim().toLowerCase();
  const qNorm = normalizeStoredBarcode(rawQuery).toLowerCase();
  if (!q && !qNorm) return false;
  const all = getAllProductBarcodes(product);
  return all.some((bc) => {
    const lower = bc.toLowerCase();
    return (q.length > 0 && lower.includes(q)) || (qNorm.length > 0 && lower.includes(qNorm));
  });
}

/**
 * Finds if any OTHER product in the catalog already owns `rawCode`
 * (either as primary barcode, additional barcode, or weight/pack variant barcode).
 */
export function findProductBarcodeCollision(
  products: Product[],
  excludeProductId: string | undefined,
  rawCode: string
): Product | null {
  const clean = normalizeStoredBarcode(rawCode);
  if (!clean) return null;
  return (
    products.find((p) => p.id !== excludeProductId && productHasBarcode(p, clean)) || null
  );
}
