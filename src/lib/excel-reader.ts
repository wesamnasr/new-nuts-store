/**
 * Zero-Dependency Universal Spreadsheet Reader (`src/lib/excel-reader.ts`)
 *
 * Reads BOTH:
 * 1. Genuine Microsoft Excel `.xlsx` workbooks (ZIP STORE + DEFLATE via Web `DecompressionStream`)
 *    supporting `sharedStrings.xml`, `inlineStr`, numeric cells, and scientific-notation barcode recovery.
 * 2. CSV / TSV text files (UTF-8 BOM, UTF-16LE/BE, Windows-1256 Arabic, `,` / `;` / `\t` auto-detection).
 *
 * Works identically in Browser, Electron Desktop, and Node.js v22+.
 */

import { parseRfc4180CsvToRows } from './excel-export';

interface ZipEntryRecord {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function isZipBuffer(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function findCentralDirectoryEntries(bytes: Uint8Array): Map<string, ZipEntryRecord> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (0x06054b50) scanning backwards from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('ملف Excel تالف أو غير مكتمل (ZIP EOCD غير موجود)');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map<string, ZipEntryRecord>();
  const decoder = new TextDecoder('utf-8');

  let pos = cdOffset;
  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    entries.set(name, { name, compressionMethod, compressedSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('المتصفح الحالي لا يدعم فك ضغط ملفات Excel (.xlsx) — جرّب الحفظ كـ CSV');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function extractZipEntryText(
  bytes: Uint8Array,
  entry: ZipEntryRecord | undefined
): Promise<string | null> {
  if (!entry) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) return null;

  const nameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + nameLen + extraLen;
  const rawSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return new TextDecoder('utf-8').decode(rawSlice);
  }
  if (entry.compressionMethod === 8) {
    const inflated = await inflateRawBytes(rawSlice);
    return new TextDecoder('utf-8').decode(inflated);
  }
  throw new Error(`طريقة ضغط غير مدعومة داخل ملف Excel (${entry.compressionMethod})`);
}

function parseSharedStringsXml(xml: string | null): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    const tParts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      tParts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(tParts.join(''));
  }
  return strings;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/**
 * Safely converts Excel numeric `<v>` strings (including scientific notation like `6.224001658044E+12`)
 * without turning integer barcodes into scientific notation.
 */
function normalizeExcelNumericValue(rawV: string): string {
  const clean = rawV.trim();
  if (!clean) return '';
  if (/[eE][+-]?\d+$/.test(clean)) {
    const num = Number(clean);
    if (Number.isFinite(num) && Math.abs(num) >= 1 && Number.isInteger(num) && Math.abs(num) < 1e16) {
      return num.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 0 });
    }
    if (Number.isFinite(num)) {
      return String(num);
    }
  }
  return clean;
}

function resolveFirstWorksheetPath(
  entries: Map<string, ZipEntryRecord>,
  workbookXml: string | null,
  workbookRelsXml: string | null
): string {
  if (workbookXml && workbookRelsXml) {
    const sheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/i.exec(workbookXml);
    if (sheetMatch) {
      const rId = sheetMatch[1];
      const relRegex = /<Relationship\b[^>]*>/gi;
      let relMatch: RegExpExecArray | null;
      while ((relMatch = relRegex.exec(workbookRelsXml)) !== null) {
        const tag = relMatch[0];
        if (tag.includes(`Id="${rId}"`)) {
          const targetMatch = /Target="([^"]+)"/i.exec(tag);
          if (targetMatch) {
            const target = targetMatch[1].replace(/^\/+/, '');
            const fullPath = target.startsWith('xl/') ? target : `xl/${target}`;
            if (entries.has(fullPath)) return fullPath;
          }
        }
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) return key;
  }
  throw new Error('لم يتم العثور على أي ورقة بيانات داخل ملف Excel');
}

function parseWorksheetXmlToRows(sheetXml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowInner = rowMatch[1];
    const rowCells: string[] = [];
    let fallbackCol = 0;

    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowInner)) !== null) {
      const attrs = cellMatch[1] || '';
      const body = cellMatch[2] || '';
      const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1].toUpperCase()) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tParts: string[] = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRegex.exec(body)) !== null) {
          tParts.push(decodeXmlEntities(tm[1]));
        }
        value = tParts.join('');
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = parseInt(rawV, 10);
          value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (cellType === 'b') {
          value = rawV === '1' ? 'نعم' : 'لا';
        } else if (cellType === 'str' || cellType === 'e') {
          value = rawV;
        } else {
          value = normalizeExcelNumericValue(rawV);
        }
      }

      while (rowCells.length < colIdx) rowCells.push('');
      rowCells[colIdx] = value;
    }

    if (rowCells.some((c) => c.trim().length > 0)) {
      rows.push(rowCells);
    }
  }

  return rows;
}

function resolveAllWorksheetEntries(
  entries: Map<string, ZipEntryRecord>,
  workbookXml: string | null,
  workbookRelsXml: string | null
): Array<{ name: string; path: string }> {
  const results: Array<{ name: string; path: string }> = [];
  if (workbookXml && workbookRelsXml) {
    const relMap = new Map<string, string>();
    const relRegex = /<Relationship\b[^>]*>/gi;
    let relMatch: RegExpExecArray | null;
    while ((relMatch = relRegex.exec(workbookRelsXml)) !== null) {
      const tag = relMatch[0];
      const idMatch = /\bId="([^"]+)"/i.exec(tag);
      const targetMatch = /\bTarget="([^"]+)"/i.exec(tag);
      if (idMatch && targetMatch) {
        const target = targetMatch[1].replace(/^\/+/, '');
        relMap.set(idMatch[1], target.startsWith('xl/') ? target : `xl/${target}`);
      }
    }
    const sheetTagRegex = /<sheet\b[^>]*>/gi;
    let shMatch: RegExpExecArray | null;
    while ((shMatch = sheetTagRegex.exec(workbookXml)) !== null) {
      const tag = shMatch[0];
      const nameMatch = /\bname="([^"]+)"/i.exec(tag);
      const ridMatch = /\br:id="([^"]+)"/i.exec(tag);
      const fullPath = ridMatch ? relMap.get(ridMatch[1]) : undefined;
      if (fullPath && entries.has(fullPath)) {
        results.push({
          name: nameMatch ? decodeXmlEntities(nameMatch[1]) : `Sheet${results.length + 1}`,
          path: fullPath,
        });
      }
    }
  }
  if (results.length > 0) return results;
  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) {
      results.push({ name: key.replace('xl/worksheets/', '').replace('.xml', ''), path: key });
    }
  }
  return results;
}

export async function parseMultiSheetSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array | string
): Promise<{
  sheets: Array<{ name: string; rows: string[][] }>;
  format: 'xlsx' | 'csv';
  usedWin1256: boolean;
}> {
  if (typeof buffer === 'string') {
    return {
      sheets: [{ name: 'Sheet1', rows: parseRfc4180CsvToRows(buffer) }],
      format: 'csv',
      usedWin1256: false,
    };
  }
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (isZipBuffer(bytes)) {
    const entries = findCentralDirectoryEntries(bytes);
    const [workbookXml, workbookRelsXml, sharedStringsXml] = await Promise.all([
      extractZipEntryText(bytes, entries.get('xl/workbook.xml')),
      extractZipEntryText(bytes, entries.get('xl/_rels/workbook.xml.rels')),
      extractZipEntryText(bytes, entries.get('xl/sharedStrings.xml')),
    ]);
    const sheetSpecs = resolveAllWorksheetEntries(entries, workbookXml, workbookRelsXml);
    if (sheetSpecs.length === 0) {
      throw new Error('لم يتم العثور على أي ورقة بيانات داخل ملف Excel');
    }
    const sharedStrings = parseSharedStringsXml(sharedStringsXml);
    const sheets: Array<{ name: string; rows: string[][] }> = [];
    for (const sp of sheetSpecs) {
      const sheetXml = await extractZipEntryText(bytes, entries.get(sp.path));
      if (sheetXml) {
        sheets.push({ name: sp.name, rows: parseWorksheetXmlToRows(sheetXml, sharedStrings) });
      }
    }
    return { sheets, format: 'xlsx', usedWin1256: false };
  }
  const single = await parseSpreadsheetFileBuffer(bytes);
  return {
    sheets: [{ name: 'Sheet1', rows: single.rows }],
    format: single.format,
    usedWin1256: single.usedWin1256,
  };
}

export async function parseSpreadsheetFileBuffer(
  buffer: ArrayBuffer | Uint8Array | string
): Promise<{
  rows: string[][];
  format: 'xlsx' | 'csv';
  usedWin1256: boolean;
}> {
  if (typeof buffer === 'string') {
    return { rows: parseRfc4180CsvToRows(buffer), format: 'csv', usedWin1256: false };
  }

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (isZipBuffer(bytes)) {
    const entries = findCentralDirectoryEntries(bytes);
    const [workbookXml, workbookRelsXml, sharedStringsXml] = await Promise.all([
      extractZipEntryText(bytes, entries.get('xl/workbook.xml')),
      extractZipEntryText(bytes, entries.get('xl/_rels/workbook.xml.rels')),
      extractZipEntryText(bytes, entries.get('xl/sharedStrings.xml')),
    ]);
    const sheetPath = resolveFirstWorksheetPath(entries, workbookXml, workbookRelsXml);
    const sheetXml = await extractZipEntryText(bytes, entries.get(sheetPath));
    if (!sheetXml) {
      throw new Error('تعذر قراءة بيانات الورقة الأولى من ملف Excel');
    }
    const sharedStrings = parseSharedStringsXml(sharedStringsXml);
    const rows = parseWorksheetXmlToRows(sheetXml, sharedStrings);
    return { rows, format: 'xlsx', usedWin1256: false };
  }

  // CSV / TSV fallback with UTF-16LE, UTF-8, and Windows-1256 Arabic auto-detection
  let text = '';
  let usedWin1256 = false;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
  } else {
    const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (utf8Text.includes('\uFFFD')) {
      try {
        text = new TextDecoder('windows-1256').decode(bytes);
        usedWin1256 = true;
      } catch {
        text = utf8Text;
      }
    } else {
      text = utf8Text;
    }
  }

  return { rows: parseRfc4180CsvToRows(text), format: 'csv', usedWin1256 };
}
