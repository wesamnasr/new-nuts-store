import type {
  BarcodeLabelConfig,
  BarcodeLabelOutputMode,
} from '@/core/domain/types';
import type { BarcodeLabelPrintItem } from '@/lib/barcode-label-config';
import {
  buildBarcodePageCanvases,
  expandLabelCopies,
} from '@/lib/barcode-label-canvas';

const MM_TO_PT = 72 / 25.4;

export interface PdfJpegPageInput {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
}

/**
 * Pure TypeScript PDF 1.4 binary writer (Zero external dependencies).
 * Wraps high-DPI JPEG page images with exact millimeter MediaBox dimensions.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPageInput[]): Uint8Array {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('Cannot build PDF with zero pages');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str: string) => {
    pushBytes(encoder.encode(str));
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const offsets: number[] = [0];
  const pageObjectIds: number[] = [];

  const firstPageObjId = 3;
  for (let i = 0; i < pages.length; i++) {
    pageObjectIds.push(firstPageObjId + i * 3);
  }

  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = offset;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Count ${pages.length} /Kids [${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] >>\nendobj\n`
  );

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const pageId = firstPageObjId + i * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;

    const wPt = Number(p.widthPt.toFixed(2));
    const hPt = Number(p.heightPt.toFixed(2));
    const drawStream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const drawBytes = encoder.encode(drawStream);

    offsets[pageId] = offset;
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    offsets[contentId] = offset;
    pushStr(`${contentId} 0 obj\n<< /Length ${drawBytes.length} >>\nstream\n`);
    pushBytes(drawBytes);
    pushStr('endstream\nendobj\n');

    offsets[imgId] = offset;
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(
        p.widthPx
      )} /Height ${Math.round(
        p.heightPx
      )} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${
        p.jpegBytes.length
      } >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  }

  const xrefOffset = offset;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id++) {
    const offStr = String(offsets[id] || 0).padStart(10, '0');
    pushStr(`${offStr} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function base64DataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

export async function downloadBarcodeLabelsPdf(
  items: BarcodeLabelPrintItem[],
  config: Required<BarcodeLabelConfig>,
  opts: {
    outputMode: BarcodeLabelOutputMode;
    storeName: string;
    fileName?: string;
  }
): Promise<{ pageCount: number; labelCount: number }> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('PDF download requires browser environment');
  }
  const expanded = expandLabelCopies(items);
  if (expanded.length === 0) {
    throw new Error('لا توجد ملصقات محددة للتصدير');
  }

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const pageCanvases = buildBarcodePageCanvases(
    expanded,
    config,
    opts.outputMode,
    opts.storeName
  );
  const jpegPages: PdfJpegPageInput[] = pageCanvases.map(({ canvas, widthMm, heightMm }) => {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
    return {
      jpegBytes: base64DataUrlToUint8Array(dataUrl),
      widthPx: canvas.width,
      heightPx: canvas.height,
      widthPt: widthMm * MM_TO_PT,
      heightPt: heightMm * MM_TO_PT,
    };
  });

  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);
  const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);

  const safeBase = (opts.fileName || 'hafsa-barcode-labels')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\.pdf$/i, '');

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${safeBase}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

  return { pageCount: jpegPages.length, labelCount: expanded.length };
}

export async function printBarcodeLabels(
  items: BarcodeLabelPrintItem[],
  config: Required<BarcodeLabelConfig>,
  opts: {
    outputMode: BarcodeLabelOutputMode;
    storeName: string;
  }
): Promise<{ pageCount: number; labelCount: number }> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('Print requires browser environment');
  }
  const expanded = expandLabelCopies(items);
  if (expanded.length === 0) {
    throw new Error('لا توجد ملصقات محددة للطباعة');
  }

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const pageCanvases = buildBarcodePageCanvases(
    expanded,
    config,
    opts.outputMode,
    opts.storeName
  );
  const firstPage = pageCanvases[0];
  const imgDataUrls = pageCanvases.map((p) => p.canvas.toDataURL('image/png'));

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    throw new Error('تعذر تهيئة نافذة الطباعة');
  }

  const pagesHtml = imgDataUrls
    .map(
      (src) =>
        `<div class="label-page"><img src="${src}" alt="Barcode Label" /></div>`
    )
    .join('');

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>طباعة باركود - ${opts.storeName || 'محمصة حفصة'}</title>
<style>
  @page {
    size: ${firstPage.widthMm}mm ${firstPage.heightMm}mm;
    margin: 0;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
  }
  .label-page {
    width: ${firstPage.widthMm}mm;
    height: ${firstPage.heightMm}mm;
    page-break-after: always;
    break-after: page;
    overflow: hidden;
  }
  .label-page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .label-page img {
    width: ${firstPage.widthMm}mm;
    height: ${firstPage.heightMm}mm;
    display: block;
  }
</style>
</head>
<body>${pagesHtml}</body>
</html>`);
  doc.close();

  await new Promise<void>((resolve) => {
    const imgs = Array.from(doc.querySelectorAll('img'));
    let pending = imgs.length;
    if (pending === 0) {
      resolve();
      return;
    }
    const done = () => {
      pending--;
      if (pending <= 0) resolve();
    };
    imgs.forEach((img) => {
      if (img.complete) done();
      else {
        img.onload = done;
        img.onerror = done;
      }
    });
    setTimeout(resolve, 1500);
  });

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.contentWindow.onafterprint = cleanup;
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
  setTimeout(cleanup, 15000);

  return { pageCount: pageCanvases.length, labelCount: expanded.length };
}
