import { Product } from '@/types/store';
import { escapeCsvField } from '@/lib/csv';
import { isUnitProduct } from '@/lib/pricing';

/**
 * Canonical 6-column NO-HEADER layout required by Rongta RLS1000 / U-POS scale upload software
 * (verified against `D:\المعمل\الميزان\رفع-الميزان-الشامل-1-الى-59.xlsx`):
 *   Col A: PLU / Hotkey number (numeric)
 *   Col B: Scale Item Code / LFCode (numeric — matches PLU so printed `20PPPPWWWWWC` matches ERP)
 *   Col C: Concise Arabic Product Name (`t="s"` in `xl/sharedStrings.xml`)
 *   Col D: Price per Kg (for weight `20`) or Unit Price (for piece `29`) (numeric)
 *   Col E: Barcode Prefix (`20` for weight, `29` for scale-linked piece items) (numeric)
 *   Col F: Shelf Life in Days (`90` for weight, `365` for scale-linked piece items) (numeric)
 */
export type ScaleUploadRow = [number, number, string, number, number, number];

export function formatCanonicalScaleBarcode(pluCode: number, isUnit = false): string {
  const cleanPlu = Math.max(1, Math.round(Number(pluCode) || 1));
  const prefix = isUnit ? '29' : '20';
  return `${prefix}${String(cleanPlu).padStart(4, '0')}`;
}

export function isCanonicalScalePrefixBarcode(barcode?: string | null): boolean {
  const raw = String(barcode || '').trim();
  if (!raw) return true;
  return /^(20|29)\d{4,5}$/.test(raw);
}

/**
 * True when a unit product is explicitly assigned a positive `pluCode` on the scale
 * (e.g. Honey jars PLU 19..24, 60..61 -> uploaded with prefix `29` and shelf life `365`).
 */
export function isScalePieceUnitProduct(product: Product): boolean {
  if (!isUnitProduct(product) || product.showInPos === false) return false;
  return typeof product.pluCode === 'number' && Number.isFinite(product.pluCode) && product.pluCode > 0;
}

/**
 * Extracts an explicit positive PLU number from `product.pluCode` or a `20XXXX`/`29XXXX` scale barcode.
 * Returns `0` when the product has no explicit PLU yet.
 */
export function extractExplicitPluNumber(product: Product): number {
  if (typeof product.pluCode === 'number' && Number.isFinite(product.pluCode) && product.pluCode > 0) {
    return Math.round(product.pluCode);
  }
  const digits = String(product.barcode || '').trim().replace(/\D/g, '');
  if (/^(20|29)\d{4,5}$/.test(digits)) {
    const parsed = parseInt(digits.slice(2), 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function resolveStablePluNumber(product: Product, fallbackIdx = 0): number {
  const explicit = extractExplicitPluNumber(product);
  if (explicit > 0) return explicit;
  const digits = String(product.barcode || '').replace(/\D/g, '');
  if (/^\d{1,5}$/.test(digits)) {
    const parsed = parseInt(digits, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackIdx + 1;
}

/**
 * Computes the first unused positive PLU number across `products` without ever altering
 * or shifting any existing product's `pluCode`.
 */
export function computeNextAvailableScalePlu(
  products: Product[],
  excludeProductId?: string
): number {
  const used = new Set<number>();
  for (const p of products || []) {
    if (!p || (excludeProductId && p.id === excludeProductId)) continue;
    const plu = extractExplicitPluNumber(p);
    if (plu > 0) used.add(plu);
  }
  let candidate = 1;
  while (used.has(candidate)) {
    candidate += 1;
  }
  return candidate;
}

/**
 * Synchronizes a single product's `pluCode` and canonical scale barcode (`20XXXX` / `29XXXX`):
 * - All existing explicit `pluCode`s stay frozen as-is.
 * - Any POS weight product missing `pluCode` automatically receives the next unused PLU.
 * - If the product has no barcode (or already uses a `20XXXX`/`29XXXX` scale barcode), its primary
 *   `barcode` becomes `formatCanonicalScaleBarcode(plu, isUnit)` so System Barcode === Scale Barcode.
 * - If the product has a custom supplier EAN-13 carton barcode (e.g. `622...`), that carton barcode is
 *   preserved while `formatCanonicalScaleBarcode(plu, isUnit)` is guaranteed in `additionalBarcodes`.
 */
export function autoAssignScalePlusAndBarcodes(products: Product[]): Product[] {
  const list = Array.isArray(products) ? products : [];
  const usedPlus = new Set<number>();
  const claimedBarcodes = new Set<string>();

  for (const p of list) {
    const explicit = extractExplicitPluNumber(p);
    if (explicit > 0) usedPlus.add(explicit);
    if (p.barcode?.trim()) claimedBarcodes.add(p.barcode.trim());
    for (const extra of p.additionalBarcodes || []) {
      if (extra?.trim()) claimedBarcodes.add(extra.trim());
    }
  }

  let nextCandidate = 1;
  const takeNextUnusedPlu = (): number => {
    while (usedPlus.has(nextCandidate)) {
      nextCandidate += 1;
    }
    const chosen = nextCandidate;
    usedPlus.add(chosen);
    nextCandidate += 1;
    return chosen;
  };

  return list.map((orig) => {
    const unitMode = isUnitProduct(orig);
    const eligibleWeight = !unitMode && orig.showInPos !== false;
    const eligiblePiece = unitMode && isScalePieceUnitProduct(orig);
    if (!eligibleWeight && !eligiblePiece) return orig;

    const p: Product = { ...orig };
    let plu = extractExplicitPluNumber(p);
    if (plu <= 0 && eligibleWeight) {
      plu = takeNextUnusedPlu();
    }
    if (plu <= 0) return orig;

    p.pluCode = plu;
    const scaleCode = formatCanonicalScaleBarcode(plu, unitMode);
    const curPrimary = (p.barcode || '').trim();

    if (!curPrimary || isCanonicalScalePrefixBarcode(curPrimary)) {
      if (curPrimary !== scaleCode && (!claimedBarcodes.has(scaleCode) || curPrimary === '')) {
        if (curPrimary) claimedBarcodes.delete(curPrimary);
        p.barcode = scaleCode;
        claimedBarcodes.add(scaleCode);
      }
    }
    return p;
  });
}

function resolveScaleRowPrice(p: Product, unitMode: boolean): number {
  if (unitMode) {
    const raw =
      (typeof p.unitPrice === 'number' && p.unitPrice > 0 ? p.unitPrice : 0) ||
      (typeof p.pricePerKg === 'number' && p.pricePerKg > 0 ? p.pricePerKg : 0) ||
      Number(p.weights?.[0]?.price || 0);
    return Math.round(raw * 100) / 100;
  }
  const w1000 = p.weights?.find((w) => (w.weightGrams || w.grams) === 1000 || w.id === 'w-1000');
  const raw =
    (typeof p.pricePerKg === 'number' && p.pricePerKg > 0 ? p.pricePerKg : 0) ||
    Number(w1000?.price || p.weights?.[0]?.price || 0);
  return Math.round(raw * 100) / 100;
}

/**
 * Builds the ordered, duplicate-free 6-column NO-HEADER rows for the electronic scale:
 * `[PLU, LFCode (= PLU), Concise Name, Price, Prefix (20 | 29), ShelfLife (90 | 365)]`.
 */
export function buildScaleUploadRows(products: Product[]): ScaleUploadRow[] {
  const synced = autoAssignScalePlusAndBarcodes(products);
  const scaleProducts = synced.filter(
    (p) => p.showInPos !== false && (!isUnitProduct(p) || isScalePieceUnitProduct(p))
  );

  // Reserve explicit PLUs first so fallback items never collide with an explicit slot
  const usedPlus = new Set<number>();
  const withResolvedPlu = scaleProducts.map((p) => {
    const explicit = extractExplicitPluNumber(p);
    if (explicit > 0 && !usedPlus.has(explicit)) {
      usedPlus.add(explicit);
      return { product: p, plu: explicit };
    }
    return { product: p, plu: 0 };
  });

  let nextFree = 1;
  for (const entry of withResolvedPlu) {
    if (entry.plu <= 0) {
      while (usedPlus.has(nextFree)) nextFree += 1;
      entry.plu = nextFree;
      usedPlus.add(nextFree);
    }
  }

  withResolvedPlu.sort((a, b) => a.plu - b.plu);

  return withResolvedPlu.map(({ product: p, plu }) => {
    const unitMode = isUnitProduct(p);
    const cleanName = (p.name || '').replace(/\s+/g, ' ').trim() || `صنف ${plu}`;
    const price = resolveScaleRowPrice(p, unitMode);
    const barcodePrefix = unitMode ? 29 : 20;
    const shelfLifeDays = unitMode ? 365 : 90;
    return [plu, plu, cleanName, price, barcodePrefix, shelfLifeDays];
  });
}

/**
 * Generates the 6-column NO-HEADER CSV representation (UTF-8 BOM) matching `buildScaleUploadRows`.
 */
export function generateScalePluCsv(products: Product[]): string {
  const BOM = '\uFEFF';
  const rows = buildScaleUploadRows(products).map((cols) =>
    cols.map((cell) => escapeCsvField(cell)).join(',')
  );
  return BOM + rows.join('\r\n');
}

// ============================================================================
// Native Zero-Dependency DEFLATE OOXML `.xlsx` Builder for Rongta / U-POS Scale
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function deflateRawBytes(input: Uint8Array): Promise<{ compressed: Uint8Array; method: 0 | 8 }> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      // IMPORTANT: Never `await writer.close()` before draining `cs.readable`, otherwise Chromium/Electron
      // TransformStream backpressure deadlocks on payloads > 1 chunk (~10 KB+).
      const writeDone = writer
        .write(input as unknown as BufferSource)
        .then(() => writer.close());
      const reader = cs.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.length;
        }
      }
      await writeDone;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return { compressed: out, method: 8 };
    } catch {
      return { compressed: input, method: 0 };
    }
  }
  return { compressed: input, method: 0 };
}

async function createZipArchive(entries: Array<{ name: string; data: Uint8Array }>): Promise<Uint8Array> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const rawData = entry.data;
    const checksum = crc32(rawData);
    const { compressed, method } = await deflateRawBytes(rawData);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, rawData.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, compressed);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, rawData.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

/**
 * Builds the exact 7-part DEFLATE-compressed OOXML `.xlsx` binary required by Rongta / U-POS
 * scale upload software (`Sheet1`, 6 columns `A..F`, NO header row, `sharedStrings.xml` for col C).
 */
export async function buildScaleUploadXlsxBytes(products: Product[]): Promise<Uint8Array> {
  const rows = buildScaleUploadRows(products);
  const sharedStrings: string[] = [];
  const sharedIndexMap = new Map<string, number>();

  const getSharedStringIdx = (str: string): number => {
    const existing = sharedIndexMap.get(str);
    if (existing !== undefined) return existing;
    const idx = sharedStrings.length;
    sharedStrings.push(str);
    sharedIndexMap.set(str, idx);
    return idx;
  };

  const rowXmlParts = rows.map(([plu, code, name, price, prefix, shelfLife], idx) => {
    const r = idx + 1;
    const sIdx = getSharedStringIdx(name);
    return (
      `<row r="${r}" spans="1:6">` +
      `<c r="A${r}"><v>${plu}</v></c>` +
      `<c r="B${r}"><v>${code}</v></c>` +
      `<c r="C${r}" t="s"><v>${sIdx}</v></c>` +
      `<c r="D${r}"><v>${price}</v></c>` +
      `<c r="E${r}"><v>${prefix}</v></c>` +
      `<c r="F${r}"><v>${shelfLife}</v></c>` +
      `</row>`
    );
  });

  const lastRow = Math.max(1, rows.length);
  const sheet1Xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="A1:F${lastRow}"/>` +
    `<sheetViews><sheetView workbookViewId="0"/></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>` +
    `<col min="1" max="1" width="8" customWidth="1"/>` +
    `<col min="2" max="2" width="8" customWidth="1"/>` +
    `<col min="3" max="3" width="32" customWidth="1"/>` +
    `<col min="4" max="4" width="10" customWidth="1"/>` +
    `<col min="5" max="5" width="8" customWidth="1"/>` +
    `<col min="6" max="6" width="8" customWidth="1"/>` +
    `</cols>` +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    `</worksheet>`;

  const sharedStringsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${rows.length}" uniqueCount="${sharedStrings.length}">` +
    sharedStrings
      .map((s) => `<si><t${/^\s|\s$/.test(s) ? ' xml:space="preserve"' : ''}>${escapeXml(s)}</t></si>`)
      .join('') +
    `</sst>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
    `</Types>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
    `</Relationships>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>` +
    `</styleSheet>`;

  return createZipArchive([
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypesXml) },
    { name: '_rels/.rels', data: encodeUtf8(relsXml) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRelsXml) },
    { name: 'xl/styles.xml', data: encodeUtf8(stylesXml) },
    { name: 'xl/sharedStrings.xml', data: encodeUtf8(sharedStringsXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encodeUtf8(sheet1Xml) },
  ]);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Triggers a browser / Electron Desktop download of the ready-to-upload Scale `.xlsx` file.
 * On Electron Desktop, opens a native Windows "Save As" dialog (defaulting to `E:\الميزان` or Desktop).
 * Returns the exact number of exported scale items (`0` if user canceled the Save dialog).
 */
export async function downloadScaleUploadXlsx(
  products: Product[],
  filename = 'ملف-رفع-الميزان-محمصة-حفصة.xlsx'
): Promise<number> {
  const rows = buildScaleUploadRows(products);
  if (typeof window === 'undefined' || typeof document === 'undefined') return rows.length;
  const bytes = await buildScaleUploadXlsxBytes(products);
  const cleanName = /\.xlsx$/i.test(filename) ? filename : `${filename}.xlsx`;

  const desktopBridge = (
    window as unknown as {
      mizanDesktop?: {
        isDesktop?: boolean;
        saveBinaryFile?: (payload: {
          base64: string;
          defaultFilename: string;
          title?: string;
          filterName?: string;
          extensions?: string[];
          preferScaleDrive?: boolean;
        }) => Promise<{ ok?: boolean; canceled?: boolean; filePath?: string }>;
      };
    }
  ).mizanDesktop;

  if (desktopBridge?.isDesktop && typeof desktopBridge.saveBinaryFile === 'function') {
    const saved = await desktopBridge.saveBinaryFile({
      base64: uint8ArrayToBase64(bytes),
      defaultFilename: cleanName,
      title: 'حفظ ملف إكسيل الميزان الجاهز للرفع المباشر',
      filterName: 'ملف إكسيل الميزان (Excel .xlsx)',
      extensions: ['xlsx'],
      preferScaleDrive: true,
    });
    if (saved?.canceled) return 0;
    if (saved?.ok) return rows.length;
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', cleanName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  return rows.length;
}

export function downloadScalePluCsv(
  products: Product[],
  filename = 'ملف-رفع-الميزان-محمصة-حفصة.xlsx'
): void {
  void downloadScaleUploadXlsx(products, filename);
}
