/**
 * Zero-Dependency Native Excel (.xlsx) Workbook Generator (`src/lib/excel-export.ts`)
 *
 * Solves the single-column CSV issue permanently on Arabic / Egyptian / European Windows Excel:
 * - Produces genuine Office Open XML (.xlsx) ZIP archives using standard STORE entries + CRC-32.
 * - Sets native Arabic RTL sheet direction (`rightToLeft="1"`).
 * - Protects barcodes, phone numbers, and leading-zero codes with explicit Excel Text format (`@`)
 *   so 13-digit barcodes (`6224001658044`) never corrupt into `6.224E+12` and phone numbers never lose `0`.
 * - Preserves real numeric cells (`t="n"`) for prices, quantities, and balances so Excel `SUM()` works natively.
 * - Works identically in Browser, Electron Desktop, and Node.js API Routes with zero npm dependencies.
 */

export type ExcelCellInput = string | number | boolean | null | undefined;

export interface ExcelSheetSpec {
  name: string;
  rows: ExcelCellInput[][];
  /** Zero-based column indices that must ALWAYS be stored as protected Text (`@`) (e.g. barcodes, phones, PLU). */
  textColumnIndices?: number[];
}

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

function createZipStoreArchive(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // method 0 = STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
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

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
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

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name: string, fallbackIndex: number): string {
  const clean = (name || '')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31);
  return clean || `ورقة ${fallbackIndex + 1}`;
}

function isSafeNumericString(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return false;
  const unsigned = trimmed.startsWith('-') ? trimmed.slice(1) : trimmed;
  const intPart = unsigned.split('.')[0];
  // Protect leading-zero codes (e.g. Egyptian phone "010...") & long barcodes (>= 8 digits) as Text!
  if (intPart.length > 1 && intPart.startsWith('0')) return false;
  if (intPart.length >= 8) return false;
  return Number.isFinite(Number(trimmed));
}

function sanitizeFormulaCellText(text: string): string {
  // Neutralize CSV/Excel formula injection (CWE-1236) while keeping negative numbers handled numerically
  if (/^\s*[=+\-@]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function buildWorksheetXml(sheet: ExcelSheetSpec): string {
  const rows = sheet.rows || [];
  const textCols = new Set(sheet.textColumnIndices || []);
  const colWidths: number[] = [];

  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const len = String(row[c] ?? '').length;
      const estimated = Math.min(46, Math.max(12, len + 4));
      if (!colWidths[c] || estimated > colWidths[c]) {
        colWidths[c] = estimated;
      }
    }
  }

  const colsXml =
    colWidths.length > 0
      ? `<cols>${colWidths
          .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
          .join('')}</cols>`
      : '';

  const rowXmlParts: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const isHeader = r === 0;
    const cellParts: string[] = [];

    for (let c = 0; c < row.length; c++) {
      const ref = `${colIndexToLetter(c)}${r + 1}`;
      const raw = row[c];
      if (raw === undefined || raw === null || raw === '') {
        const styleId = isHeader ? 1 : textCols.has(c) ? 2 : 0;
        cellParts.push(`<c r="${ref}" s="${styleId}"/>`);
        continue;
      }

      if (isHeader) {
        const text = escapeXml(String(raw));
        cellParts.push(`<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${text}</t></is></c>`);
        continue;
      }

      if (typeof raw === 'number' && Number.isFinite(raw) && !textCols.has(c)) {
        const intLen = Math.trunc(Math.abs(raw)).toString().length;
        if (intLen < 8) {
          cellParts.push(`<c r="${ref}" t="n" s="3"><v>${raw}</v></c>`);
          continue;
        }
      }

      const strVal = String(raw);
      if (!textCols.has(c) && typeof raw !== 'boolean' && isSafeNumericString(strVal)) {
        cellParts.push(`<c r="${ref}" t="n" s="3"><v>${Number(strVal.trim())}</v></c>`);
        continue;
      }

      const safeText = escapeXml(sanitizeFormulaCellText(strVal));
      const styleId = textCols.has(c) ? 2 : 0;
      cellParts.push(
        `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${safeText}</t></is></c>`
      );
    }

    const rowHeightAttr = isHeader ? ' ht="26" customHeight="1"' : '';
    rowXmlParts.push(`<row r="${r + 1}"${rowHeightAttr}>${cellParts.join('')}</row>`);
  }

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView rightToLeft="1" tabSelected="1" workbookViewId="0"/></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="20"/>` +
    colsXml +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    `</worksheet>`
  );
}

function buildStylesXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><color rgb="FF0F172A"/><name val="Tahoma"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF231710"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border>` +
    `<left style="thin"><color rgb="FFE2E8F0"/></left>` +
    `<right style="thin"><color rgb="FFE2E8F0"/></right>` +
    `<top style="thin"><color rgb="FFE2E8F0"/></top>` +
    `<bottom style="thin"><color rgb="FFE2E8F0"/></bottom>` +
    `<diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>` +
    `<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>` +
    `</cellXfs>` +
    `</styleSheet>`
  );
}

/**
 * Builds a complete, standards-compliant multi-sheet Office Open XML (.xlsx) Uint8Array.
 */
export function buildXlsxUint8Array(sheets: ExcelSheetSpec[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'البيانات', rows: [[]] }];
  const usedNames = new Set<string>();
  const resolvedSheets = safeSheets.map((s, idx) => {
    let name = sanitizeSheetName(s.name, idx);
    let suffix = 2;
    while (usedNames.has(name)) {
      name = sanitizeSheetName(`${s.name.slice(0, 27)} ${suffix++}`, idx);
    }
    usedNames.add(name);
    return { ...s, name };
  });

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    resolvedSheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>` +
    resolvedSheets
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('') +
    `</sheets></workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    resolvedSheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${resolvedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const entries: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypesXml) },
    { name: '_rels/.rels', data: encodeUtf8(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRelsXml) },
    { name: 'xl/styles.xml', data: encodeUtf8(buildStylesXml()) },
    ...resolvedSheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encodeUtf8(buildWorksheetXml(s)),
    })),
  ];

  return createZipStoreArchive(entries);
}

/**
 * Parses an RFC-4180 CSV/TSV string (with optional UTF-8 BOM & `sep=` hint) into a 2D cell array.
 */
export function parseRfc4180CsvToRows(csvText: string): string[][] {
  let clean = (csvText || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];

  // Strip optional Excel `sep=,` / `sep=;` directive line
  let forcedDelimiter: ',' | ';' | '\t' | null = null;
  const firstNewlineIdx = clean.search(/\r?\n/);
  const firstLine = (firstNewlineIdx === -1 ? clean : clean.slice(0, firstNewlineIdx)).trim();
  const sepMatch = /^sep=([,;\t])$/i.exec(firstLine);
  if (sepMatch) {
    forcedDelimiter = sepMatch[1] as ',' | ';' | '\t';
    clean = firstNewlineIdx === -1 ? '' : clean.slice(firstNewlineIdx).replace(/^\r?\n/, '');
  }

  const headerProbe = (clean.split(/\r?\n/)[0] || '');
  const delimiter: ',' | ';' | '\t' =
    forcedDelimiter ||
    (() => {
      let commas = 0;
      let semis = 0;
      let tabs = 0;
      let inQ = false;
      for (let i = 0; i < headerProbe.length; i++) {
        const ch = headerProbe[i];
        if (ch === '"') inQ = !inQ;
        else if (!inQ) {
          if (ch === ',') commas++;
          else if (ch === ';') semis++;
          else if (ch === '\t') tabs++;
        }
      }
      if (tabs > commas && tabs > semis) return '\t';
      if (semis > commas && semis >= tabs) return ';';
      return ',';
    })();

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function csvTextToXlsxUint8Array(
  csvText: string,
  sheetName = 'البيانات',
  textColumnIndices?: number[]
): Uint8Array {
  const rows = parseRfc4180CsvToRows(csvText);
  return buildXlsxUint8Array([{ name: sheetName, rows, textColumnIndices }]);
}

export function normalizeXlsxFilename(filename: string): string {
  const clean = (filename || 'export').trim();
  if (/\.xlsx$/i.test(clean)) return clean;
  if (/\.csv$/i.test(clean)) return clean.replace(/\.csv$/i, '.xlsx');
  return `${clean}.xlsx`;
}

export function downloadExcelWorkbook(sheets: ExcelSheetSpec[], filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const bytes = buildXlsxUint8Array(sheets);
  const cleanName = normalizeXlsxFilename(filename);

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
        }) => Promise<{ ok?: boolean }>;
      };
    }
  ).mizanDesktop;

  if (desktopBridge?.isDesktop && typeof desktopBridge.saveBinaryFile === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    void desktopBridge.saveBinaryFile({
      base64: btoa(binary),
      defaultFilename: cleanName,
      title: 'حفظ ملف Excel على الجهاز',
      filterName: 'Excel Workbook (.xlsx)',
      extensions: ['xlsx'],
    });
    return;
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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvAsExcelXlsx(
  csvContent: string,
  filename: string,
  sheetName = 'البيانات',
  textColumnIndices?: number[]
): void {
  const rows = parseRfc4180CsvToRows(csvContent);
  downloadExcelWorkbook([{ name: sheetName, rows, textColumnIndices }], filename);
}

export function createXlsxHttpResponse(xlsxBytes: Uint8Array, filename: string): Response {
  return new Response(xlsxBytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${normalizeXlsxFilename(filename)}"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  });
}
