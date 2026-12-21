/**
 * Native Windows 203-DPI WinSpool RAW ESC/POS Thermal Raster Engine (`desktop/escpos-win.js`)
 *
 * Eliminates BOTH chronic Windows GDI thermal driver defects permanently:
 *  1. Top blank paper gap (caused by driver 80x297mm vertical centering & @page auto mismatches)
 *  2. Bottom half clipping (caused by DPI/scale mismatches, overflow:hidden & fixed page heights)
 *
 * Renders any receipt HTML (Sales, Compact Half, Return, Z-Report, Prep Ticket, Sticker) in an
 * offscreen Chromium BrowserWindow at exact 203-DPI dot width (576 dots = 80mm / 384 dots = 58mm),
 * auto-trims blank top/bottom whitespace, chunks into 128-dot GS v 0 monochrome raster bands,
 * appends clean feed + partial auto-cut, and streams directly via WinSpool RAW.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  getDrawerKickBuffer,
  isNonEscPosPrinterName,
  sendRawFileToPrinterOnce,
  shutdownDrawerWorker,
} = require('./drawer-worker');

function getElectronRuntime() {
  const electron = require('electron');
  return { BrowserWindow: electron.BrowserWindow, nativeImage: electron.nativeImage };
}

/**
 * Pure, unit-testable BGRA bitmap -> ESC/POS `GS v 0` monochrome raster encoder.
 * Auto-trims wasted blank white space at the top and bottom while guaranteeing every printed row
 * from top pixel to bottom pixel is preserved with zero clipping.
 */
function encodeBgraToEscPosRaster(bitmap, width, height, opts = {}) {
  const threshold = Number(opts.threshold) || 182;
  const trimLuminance = Number(opts.trimLuminance) || 225;
  const topPadDots = opts.topPadDots !== undefined ? Math.max(0, Number(opts.topPadDots)) : 4;
  const bottomPadDots = opts.bottomPadDots !== undefined ? Math.max(0, Number(opts.bottomPadDots)) : 12;
  const feedLines = opts.feedLines !== undefined ? Math.max(0, Math.min(12, Number(opts.feedLines))) : 4;
  const cutPaper = opts.cutPaper !== false;

  if (!bitmap || width <= 0 || height <= 0) {
    throw new Error('صورة الإيصال غير صالحة للطباعة الحرارية');
  }

  let firstDarkRow = -1;
  let lastDarkRow = -1;
  for (let y = 0; y < height; y++) {
    let rowHasInk = false;
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const alpha = bitmap[idx + 3];
      if (alpha === 0) continue;
      const b = bitmap[idx];
      const g = bitmap[idx + 1];
      const r = bitmap[idx + 2];
      const lum =
        alpha === 255
          ? 0.299 * r + 0.587 * g + 0.114 * b
          : (0.299 * r + 0.587 * g + 0.114 * b) * (alpha / 255) + 255 * (1 - alpha / 255);
      if (lum < trimLuminance) {
        rowHasInk = true;
        break;
      }
    }
    if (rowHasInk) {
      if (firstDarkRow === -1) firstDarkRow = y;
      lastDarkRow = y;
    }
  }

  const startY = firstDarkRow === -1 ? 0 : Math.max(0, firstDarkRow - topPadDots);
  const endY = firstDarkRow === -1 ? Math.min(height - 1, 24) : Math.min(height - 1, lastDarkRow + bottomPadDots);
  const trimmedHeight = Math.max(1, endY - startY + 1);
  const bytesPerRow = Math.ceil(width / 8);

  // ESC @ (Reset printer margins, line spacing, modes cleanly before printing)
  const chunks = [Buffer.from([0x1b, 0x40])];
  const bandHeight = 128;

  for (let yRel = 0; yRel < trimmedHeight; yRel += bandHeight) {
    const currentBandH = Math.min(bandHeight, trimmedHeight - yRel);
    const xL = bytesPerRow & 0xff;
    const xH = (bytesPerRow >> 8) & 0xff;
    const yL = currentBandH & 0xff;
    const yH = (currentBandH >> 8) & 0xff;

    const bandBuf = Buffer.alloc(8 + bytesPerRow * currentBandH);
    bandBuf[0] = 0x1d; // GS
    bandBuf[1] = 0x76; // v
    bandBuf[2] = 0x30; // 0
    bandBuf[3] = 0x00; // Normal 203-DPI density
    bandBuf[4] = xL;
    bandBuf[5] = xH;
    bandBuf[6] = yL;
    bandBuf[7] = yH;

    let offset = 8;
    for (let by = 0; by < currentBandH; by++) {
      const py = startY + yRel + by;
      const rowBase = py * width * 4;
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const px = bx * 8 + bit;
          if (px < width) {
            const idx = rowBase + px * 4;
            const alpha = bitmap[idx + 3];
            const lum =
              alpha === 0
                ? 255
                : (0.299 * bitmap[idx + 2] + 0.587 * bitmap[idx + 1] + 0.114 * bitmap[idx]) *
                    (alpha / 255) +
                  255 * (1 - alpha / 255);
            if (lum < threshold) {
              byteVal |= 1 << (7 - bit);
            }
          }
        }
        bandBuf[offset++] = byteVal;
      }
    }
    chunks.push(bandBuf);
  }

  if (feedLines > 0) {
    chunks.push(Buffer.from([0x1b, 0x64, feedLines])); // ESC d n (clear bottom past print head)
  }
  if (cutPaper) {
    chunks.push(Buffer.from([0x1d, 0x56, 0x42, 0x08])); // GS V 66 8 (feed to cutter + partial cut)
  }

  return {
    bytes: Buffer.concat(chunks),
    widthDots: width,
    heightDots: trimmedHeight,
    heightMm: Math.round((trimmedHeight / 8) * 10) / 10,
    firstDarkRow,
    lastDarkRow,
    trimmedTopRows: startY,
  };
}

function injectOffscreenRasterStyle(html, printableMm) {
  const override = `<style id="hafsa-escpos-raster-reset">
    html { direction: ltr !important; width: ${printableMm}mm !important; height: auto !important; margin: 0 !important; padding: 0 !important; background: #ffffff !important; overflow: visible !important; }
    body { direction: rtl !important; width: ${printableMm}mm !important; max-width: ${printableMm}mm !important; height: auto !important; max-height: none !important; min-height: 0 !important; margin: 0 !important; background: #ffffff !important; overflow: visible !important; break-inside: auto !important; page-break-inside: auto !important; }
  </style>`;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${override}</head>`);
  }
  return `${override}${html}`;
}

function captureOffscreenFrame(webContents, expectedWidth, expectedHeight, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let lastImage = null;
    const cleanup = () => {
      try {
        webContents.removeListener('paint', onPaint);
      } catch {}
    };
    const finish = (img) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      if (img && !img.isEmpty()) resolve(img);
      else reject(new Error('تعذر التقاط صورة الفاتورة للطباعة الحرارية'));
    };
    const onPaint = (_event, _dirty, image) => {
      if (!image || image.isEmpty()) return;
      lastImage = image;
      const sz = image.getSize();
      if (
        Math.abs(sz.width - expectedWidth) <= 4 &&
        Math.abs(sz.height - expectedHeight) <= 4
      ) {
        // Wait one brief tick so any final glyphs/images settle
        setTimeout(() => finish(lastImage), 35);
      }
    };
    webContents.on('paint', onPaint);
    const timer = setTimeout(async () => {
      if (lastImage && !lastImage.isEmpty()) {
        finish(lastImage);
        return;
      }
      try {
        const fb = await webContents.capturePage();
        finish(fb);
      } catch (err) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      }
    }, timeoutMs);
    try {
      webContents.invalidate();
    } catch {}
  });
}

async function renderHtmlToEscPosBytes({ html, paperWidthMm = 80, cutPaper = true }) {
  const safePaperMm = Number(paperWidthMm) === 58 ? 58 : 80;
  const printableMm = safePaperMm === 58 ? 48 : 72;
  const targetDotsWidth = safePaperMm === 58 ? 384 : 576;
  const cssWidthPx = Math.round((printableMm / 25.4) * 96);
  const preparedHtml = injectOffscreenRasterStyle(html, printableMm);
  const { BrowserWindow } = getElectronRuntime();

  const win = new BrowserWindow({
    show: false,
    frame: false,
    width: cssWidthPx,
    height: 800,
    useContentSize: true,
    enableLargerThanScreen: true,
    webPreferences: {
      offscreen: true,
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(preparedHtml)}`);
    const measured = await win.webContents.executeJavaScript(
      `(async () => {
        try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 900))]); } catch {}
        try {
          const imgs = Array.from(document.images || []);
          await Promise.race([
            Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; }))),
            new Promise(r => setTimeout(r, 1200))
          ]);
        } catch {}
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 45))));
        const b = document.body;
        const d = document.documentElement;
        const bRect = b.getBoundingClientRect();
        let maxBottom = Math.max(b.scrollHeight, b.offsetHeight, bRect.bottom);
        for (const el of b.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.height > 0 && r.bottom > maxBottom) maxBottom = r.bottom;
        }
        return {
          dpr: window.devicePixelRatio || 1,
          width: Math.max(120, Math.ceil(bRect.width || b.scrollWidth || ${cssWidthPx})),
          height: Math.max(80, Math.ceil(maxBottom + 8)),
          docH: Math.ceil(d.scrollHeight || maxBottom),
        };
      })()`,
      true
    );

    const dpr = Number(measured.dpr) || 1;
    const zoom = targetDotsWidth / (measured.width * dpr);
    win.webContents.setZoomFactor(zoom);
    const zoomedW = Math.max(100, Math.ceil(measured.width * zoom));
    const totalZoomedH = Math.max(80, Math.ceil(measured.height * zoom));

    let fullBitmap;
    let finalWidth = targetDotsWidth;
    let finalHeight = totalZoomedH;

    if (totalZoomedH <= 7200) {
      const framePromise = captureOffscreenFrame(win.webContents, zoomedW, totalZoomedH, 1600);
      win.setContentSize(zoomedW, totalZoomedH);
      const captured = await framePromise;
      const sized =
        captured.getSize().width === targetDotsWidth
          ? captured
          : captured.resize({ width: targetDotsWidth, quality: 'best' });
      const sz = sized.getSize();
      finalWidth = sz.width;
      finalHeight = sz.height;
      fullBitmap = sized.toBitmap();
    } else {
      // Ultra-long receipt (> 90cm): tile vertically with scrollTo so zero rows are ever dropped
      const sliceZoomedH = 3200;
      const sliceCssH = Math.floor(sliceZoomedH / zoom);
      const tileBuffers = [];
      let totalRows = 0;
      for (let cssY = 0; cssY < measured.height; cssY += sliceCssH) {
        const remainingCss = Math.min(sliceCssH, measured.height - cssY);
        const curZoomH = Math.max(32, Math.ceil(remainingCss * zoom));
        win.setContentSize(zoomedW, curZoomH);
        await win.webContents.executeJavaScript(`window.scrollTo(0, ${cssY})`, true);
        const tile = await captureOffscreenFrame(win.webContents, zoomedW, curZoomH, 1200);
        const sizedTile =
          tile.getSize().width === targetDotsWidth
            ? tile
            : tile.resize({ width: targetDotsWidth, quality: 'best' });
        const tsz = sizedTile.getSize();
        tileBuffers.push(sizedTile.toBitmap());
        totalRows += tsz.height;
      }
      finalWidth = targetDotsWidth;
      finalHeight = totalRows;
      fullBitmap = Buffer.concat(tileBuffers);
    }

    return encodeBgraToEscPosRaster(fullBitmap, finalWidth, finalHeight, { cutPaper });
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

async function printThermalEscPosRaw({
  html,
  printerName = '',
  paperWidthMm = 80,
  cutPaper = true,
  kickDrawer = false,
  drawerProfile = 'strong_100ms',
}) {
  if (process.platform !== 'win32') {
    return { ok: false, nonEscPos: true, error: 'WinSpool RAW مدعوم على ويندوز فقط' };
  }
  const cleanPrinter = String(printerName || '').trim();
  if (cleanPrinter && isNonEscPosPrinterName(cleanPrinter)) {
    return { ok: false, nonEscPos: true, error: 'طابعة غير حرارية — التحويل التلقائي للطباعة العادية' };
  }

  const encoded = await renderHtmlToEscPosBytes({ html, paperWidthMm, cutPaper });
  const kickBuf = kickDrawer ? getDrawerKickBuffer(drawerProfile) : Buffer.alloc(0);
  // Place kickBuf AFTER the leading ESC @ (1B 40) reset (never before it!) so hardware reset
  // cannot abort the solenoid pulse mid-kick while still popping the drawer immediately on print start.
  const hasLeadingReset =
    encoded.bytes.length >= 2 && encoded.bytes[0] === 0x1b && encoded.bytes[1] === 0x40;
  const finalBytes =
    kickBuf.length > 0
      ? hasLeadingReset
        ? Buffer.concat([encoded.bytes.subarray(0, 2), kickBuf, encoded.bytes.subarray(2)])
        : Buffer.concat([encoded.bytes, kickBuf])
      : encoded.bytes;
  const tmpFile = path.join(
    os.tmpdir(),
    `hafsa-escpos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.bin`
  );
  try {
    fs.writeFileSync(tmpFile, finalBytes);
    let sendRes = await sendRawFileToPrinterOnce(cleanPrinter, tmpFile);
    if (!sendRes.ok && sendRes.workerDied) {
      shutdownDrawerWorker();
      sendRes = await sendRawFileToPrinterOnce(cleanPrinter, tmpFile);
    }
    if (sendRes.ok) {
      return {
        ok: true,
        engine: 'escpos_raw',
        printerName: sendRes.printerName || cleanPrinter || 'الطابعة الافتراضية',
        heightMm: encoded.heightMm,
        drawerKicked: kickBuf.length > 0,
        error: null,
      };
    }
    return {
      ok: false,
      engine: 'escpos_raw',
      nonEscPos: Boolean(sendRes.nonEscPos),
      error: sendRes.error || 'تعذر إرسال الطباعة الحرارية الخام',
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {}
  }
}

module.exports = {
  encodeBgraToEscPosRaster,
  injectOffscreenRasterStyle,
  renderHtmlToEscPosBytes,
  printThermalEscPosRaw,
};
