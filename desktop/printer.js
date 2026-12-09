/**
 * Silent 80mm / 58mm Thermal Receipt Printer & Cash-Only Drawer Policy (`desktop/printer.js`)
 *
 * Hardware Governance (`UX_CONSTITUTION.md` §3 & `AGENTS.md`):
 * - Silent 80mm thermal printing with offline-safe base64 logo inlining and tight margins.
 * - Defense-in-depth Cash-Only drawer policy (`shouldAllowCashDrawerKick`):
 *   Auto-kicks RJ11 cash drawer ONLY for fresh cash / split-with-cash receipts or cash returns.
 *   NEVER auto-opens for Card/Visa, Vodafone Cash, InstaPay, Credit, VIP Wallet, Reprints,
 *   Z-Reports, Scale Stickers, or Barista Prep Tickets.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const {
  DRAWER_PROFILES,
  isVirtualPrinterName,
  isNonEscPosPrinterName,
  translateDrawerWin32Error,
  warmupDrawerWorker,
  shutdownDrawerWorker,
  openCashDrawerRawOnce,
} = require('./drawer-worker');
const { printThermalEscPosRaw } = require('./escpos-win');

function getElectronBrowserWindow() {
  // Lazy-require Electron so pure helpers can be unit-tested directly inside Node without Electron runtime
  const electron = require('electron');
  return electron.BrowserWindow;
}

function normalizeDrawerArgs(printerNameOrOpts = '', profileId = 'strong_100ms') {
  if (printerNameOrOpts && typeof printerNameOrOpts === 'object') {
    const pName = typeof printerNameOrOpts.printerName === 'string' ? printerNameOrOpts.printerName.trim() : '';
    const pProfile =
      typeof printerNameOrOpts.profileId === 'string' && printerNameOrOpts.profileId.trim()
        ? printerNameOrOpts.profileId.trim()
        : typeof profileId === 'string' && profileId.trim()
          ? profileId.trim()
          : 'strong_100ms';
    return { printerName: pName, profileId: pProfile };
  }
  return {
    printerName: typeof printerNameOrOpts === 'string' ? printerNameOrOpts.trim() : '',
    profileId: typeof profileId === 'string' && profileId.trim() ? profileId.trim() : 'strong_100ms',
  };
}

function shouldAllowCashDrawerKick(payload) {
  if (!payload || payload.openDrawer !== true || payload.isReprint === true) return false;
  const mode = typeof payload.mode === 'string' ? payload.mode.trim().toLowerCase() : 'receipt';
  if (mode === 'sticker' || mode === 'zreport' || mode === 'prep_ticket') return false;
  if (mode === 'expense') return true;
  if (mode === 'return') {
    const rm = String(payload.refundMethod || '').trim().toLowerCase();
    return rm === 'cash' || rm === 'cod' || rm === 'cash_drawer';
  }
  if (payload.paymentMethod !== undefined && payload.paymentMethod !== null) {
    const method = String(payload.paymentMethod).trim().toLowerCase();
    if (method === 'cod' || method === 'cash') return true;
    if (method === 'split') {
      const splits = Array.isArray(payload.paymentSplits) ? payload.paymentSplits : [];
      return splits.some((s) => {
        const m = String(s?.method || '').trim().toLowerCase();
        return (m === 'cod' || m === 'cash') && Number(s?.amount) > 0;
      });
    }
    return false;
  }
  return mode === 'receipt';
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function fetchImageAsDataUri(imageUrl, timeoutMs = 900) {
  return new Promise((resolve) => {
    try {
      const client = imageUrl.startsWith('https://') ? https : http;
      const req = client.get(imageUrl, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(null);
          return;
        }
        const mime =
          (res.headers['content-type'] || '').split(';')[0].trim() || guessMimeType(imageUrl);
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
            resolve(null);
            return;
          }
          resolve(`data:${mime};base64,${buf.toString('base64')}`);
        });
      });
      req.on('error', () => resolve(null));
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(null);
      });
    } catch {
      resolve(null);
    }
  });
}

/**
 * Inlines <img src="..."> inside receipt HTML into data: URIs so logos print 100% reliably
 * inside Electron's data:text/html silent print window (both online & offline!).
 */
async function inlineReceiptImages(html, publicRootDir = '') {
  if (!html || typeof html !== 'string') return html;
  const imgSrcRegex = /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi;
  const matches = [];
  let match;
  while ((match = imgSrcRegex.exec(html)) !== null) {
    matches.push({ full: match[0], prefix: match[1], src: match[2], suffix: match[3] });
  }
  if (matches.length === 0) return html;

  let baseHref = '';
  const baseMatch = html.match(/<base\s+href=["']([^"']+)["']/i);
  if (baseMatch && baseMatch[1]) {
    baseHref = baseMatch[1].replace(/\/+$/, '');
  }

  let output = html;
  const cache = new Map();

  for (const m of matches) {
    const rawSrc = (m.src || '').trim();
    if (!rawSrc || rawSrc.startsWith('data:')) continue;
    if (cache.has(rawSrc)) {
      const cached = cache.get(rawSrc);
      if (cached) {
        output = output.split(m.full).join(`${m.prefix}${cached}${m.suffix}`);
      }
      continue;
    }

    let resolvedDataUri = null;
    try {
      let relPath = '';
      if (rawSrc.startsWith('/')) {
        relPath = rawSrc.split('?')[0].replace(/^\/+/, '');
      } else if (/^https?:\/\//i.test(rawSrc)) {
        try {
          const u = new URL(rawSrc);
          if (u.pathname.startsWith('/images/')) {
            relPath = u.pathname.replace(/^\/+/, '');
          }
        } catch {}
      }

      if (relPath && publicRootDir) {
        const localFile = path.join(publicRootDir, relPath);
        if (fs.existsSync(localFile) && fs.statSync(localFile).isFile()) {
          const buf = fs.readFileSync(localFile);
          resolvedDataUri = `data:${guessMimeType(localFile)};base64,${buf.toString('base64')}`;
        }
      }

      if (!resolvedDataUri) {
        const remoteTarget = /^https?:\/\//i.test(rawSrc)
          ? rawSrc
          : baseHref && rawSrc.startsWith('/')
            ? `${baseHref}${rawSrc}`
            : '';
        if (remoteTarget) {
          resolvedDataUri = await fetchImageAsDataUri(remoteTarget);
        }
      }
    } catch {}

    cache.set(rawSrc, resolvedDataUri);
    if (resolvedDataUri) {
      output = output.split(m.full).join(`${m.prefix}${resolvedDataUri}${m.suffix}`);
    }
  }

  return output;
}

function translatePrintErrorAr(rawError, printerName) {
  const msg = String(rawError || '').toLowerCase();
  const label = printerName ? `«${printerName}»` : 'الطابعة الافتراضية';
  if (msg.includes('invalid_printer') || msg.includes('not found')) {
    return `الطابعة ${label} غير موجودة في ويندوز — افتح معالج الأجهزة (Ctrl+H) واختر الطابعة الحرارية المتصلة`;
  }
  if (msg.includes('cancelled')) {
    return 'تم إلغاء أمر الطباعة';
  }
  return `تعذرت الطباعة على ${label} — تأكد من توصيل كابل USB وتشغيل الطابعة ووجود ورق بكر ثم أعد المحاولة`;
}

function injectExactThermalPageStyle(html, paperWidthMm, heightMm) {
  const safeW = Number(paperWidthMm) === 58 ? 58 : 80;
  const safeH = Math.max(55, Math.ceil(Number(heightMm) || 120));
  const cleaned = String(html || '').replace(/size\s*:\s*\d+mm\s+auto\s*;?/gi, '');
  const exactStyle = `<style id="hafsa-exact-page">
    @page { size: ${safeW}mm ${safeH}mm; margin: 0mm !important; }
    html, body { height: auto !important; max-height: none !important; overflow: visible !important; break-inside: auto !important; page-break-inside: auto !important; margin-top: 0 !important; }
  </style>`;
  if (/<\/head>/i.test(cleaned)) {
    return cleaned.replace(/<\/head>/i, `${exactStyle}</head>`);
  }
  return `${exactStyle}${cleaned}`;
}

async function printThermalGdi({ html, printerName = '', paperWidthMm = 80 }) {
  const safePaperMm = Number(paperWidthMm) === 58 ? 58 : 80;
  const contentWidthPx = Math.round((safePaperMm / 25.4) * 96);
  const BrowserWindow = getElectronBrowserWindow();

  const win = new BrowserWindow({
    show: false,
    width: contentWidthPx,
    height: 900,
    useContentSize: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    const measuredHeightPx = await win.webContents
      .executeJavaScript(
        `(async () => {
          try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 900))]); } catch {}
          try {
            const imgs = Array.from(document.images || []);
            await Promise.race([
              Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; }))),
              new Promise(r => setTimeout(r, 1200))
            ]);
          } catch {}
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 70))));
          const b = document.body;
          const d = document.documentElement;
          let maxBottom = Math.max(b ? b.scrollHeight : 0, b ? b.offsetHeight : 0, d ? d.scrollHeight : 0);
          if (b) {
            for (const el of b.querySelectorAll('*')) {
              const r = el.getBoundingClientRect();
              if (r.height > 0 && r.bottom > maxBottom) maxBottom = r.bottom;
            }
          }
          return Math.ceil(Math.max(maxBottom, 180));
        })()`,
        true
      )
      .catch(() => 480);

    const pageWidthMicrons = Math.round(safePaperMm * 1000);
    // +16mm print-DPI safety margin so Arabic line wrapping NEVER clips the bottom of any receipt in GDI mode
    const heightMm = Math.max(60, Math.ceil((Number(measuredHeightPx || 480) * 25.4) / 96 + 16));
    const pageHeightMicrons = Math.round(heightMm * 1000);

    // Inject exact valid @page { size: Wmm Hmm } so Chromium never ignores invalid `80mm auto`
    await win.webContents
      .executeJavaScript(
        `(() => {
          const old = document.getElementById('hafsa-exact-page');
          if (old) old.remove();
          const st = document.createElement('style');
          st.id = 'hafsa-exact-page';
          st.textContent = '@page { size: ${safePaperMm}mm ${heightMm}mm; margin: 0mm !important; } html, body { height: auto !important; max-height: none !important; overflow: visible !important; break-inside: auto !important; page-break-inside: auto !important; margin-top: 0 !important; }';
          document.head.appendChild(st);
        })()`,
        true
      )
      .catch(() => {});

    const runPrint = (withCustomPageSize) =>
      new Promise((resolve) => {
        const opts = {
          silent: true,
          printBackground: true,
          deviceName: printerName || undefined,
          margins: { marginType: 'none' },
          landscape: false,
          scaleFactor: 100,
          ...(withCustomPageSize
            ? { pageSize: { width: pageWidthMicrons, height: pageHeightMicrons } }
            : {}),
        };
        win.webContents.print(opts, (success, errorType) => {
          resolve({ ok: Boolean(success), engine: 'gdi_driver', heightMm, error: errorType || null });
        });
      });

    let result = await runPrint(true);
    if (!result.ok) {
      result = await runPrint(false);
    }
    if (!result.ok) {
      return {
        ok: false,
        engine: 'gdi_driver',
        error: translatePrintErrorAr(result.error, printerName),
      };
    }
    return result;
  } catch (err) {
    return { ok: false, engine: 'gdi_driver', error: translatePrintErrorAr(err?.message, printerName) };
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

async function printThermalHtml({
  html,
  printerName = '',
  paperWidthMm = 80,
  publicRootDir = '',
  printEngine = 'auto',
  kickDrawer = false,
  drawerProfile = 'strong_100ms',
}) {
  const preparedHtml = await inlineReceiptImages(html, publicRootDir);
  const mode = String(printEngine || 'auto').trim().toLowerCase();
  const tryRawFirst =
    process.platform === 'win32' &&
    (mode === 'escpos_raw' || (mode !== 'gdi_driver' && !isNonEscPosPrinterName(printerName)));

  if (tryRawFirst) {
    try {
      const rawRes = await printThermalEscPosRaw({
        html: preparedHtml,
        printerName,
        paperWidthMm,
        cutPaper: true,
        kickDrawer: Boolean(kickDrawer) && drawerProfile !== 'driver_blank_job',
        drawerProfile,
      });
      if (rawRes.ok) return rawRes;
      if (mode === 'escpos_raw' && !rawRes.nonEscPos) return rawRes;
    } catch {
      if (mode === 'escpos_raw') {
        return {
          ok: false,
          engine: 'escpos_raw',
          error: translatePrintErrorAr('raw_failed', printerName),
        };
      }
    }
  }

  return printThermalGdi({ html: preparedHtml, printerName, paperWidthMm });
}

async function openCashDrawerViaDriverJob(printerName = '') {
  const html = `<!DOCTYPE html><html><head><style>@page{size:80mm 8mm;margin:0}body{margin:0;padding:0;height:2mm;background:#fff;}</style></head><body>&nbsp;</body></html>`;
  const res = await printThermalGdi({ html, printerName, paperWidthMm: 80 });
  if (res.ok) {
    return {
      ok: true,
      printerName: printerName || 'الطابعة الافتراضية',
      profile: 'driver_blank_job',
      error: null,
    };
  }
  return {
    ok: false,
    profile: 'driver_blank_job',
    error: res.error || 'تعذر فتح الدرج عبر تعريف الطابعة',
  };
}

async function openCashDrawer(printerNameOrOpts = '', profileId = 'strong_100ms') {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      error: 'فتح الدرج عبر WinSpool مدعوم على نظام ويندوز فقط',
    };
  }

  const normalized = normalizeDrawerArgs(printerNameOrOpts, profileId);
  const cleanPrinter = normalized.printerName;
  const resolvedProfile = normalized.profileId;

  if (cleanPrinter && isVirtualPrinterName(cleanPrinter)) {
    return {
      ok: false,
      error: `الطابعة المختارة «${cleanPrinter}» هي طابعة وهمية وليست طابعة حرارية — اختر الطابعة الحرارية أولاً من معالج الأجهزة.`,
    };
  }

  if (resolvedProfile === 'driver_blank_job') {
    return openCashDrawerViaDriverJob(cleanPrinter);
  }

  const firstTry = await openCashDrawerRawOnce(cleanPrinter, resolvedProfile);
  if (firstTry.ok) return firstTry;

  const shouldRetry =
    firstTry.workerDied ||
    String(firstTry.error || '').includes('توقف عامل فتح الدرج') ||
    String(firstTry.error || '').includes('مهلة');
  if (shouldRetry) {
    shutdownDrawerWorker();
    return openCashDrawerRawOnce(cleanPrinter, resolvedProfile);
  }
  return firstTry;
}

async function printTestReceipt(printerName = '', publicRootDir = '', printEngine = 'auto') {
  const nowStr = new Date().toLocaleString('ar-EG');
  const html = `<!DOCTYPE html>
<html lang="ar" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { margin: 0 !important; }
    * { box-sizing: border-box; margin: 0; padding: 0; color: #000 !important; }
    html { direction: ltr !important; width: 100% !important; height: auto !important; margin: 0 !important; padding: 0 !important; background: #fff !important; overflow: visible !important; }
    body {
      direction: rtl !important;
      width: 72mm !important;
      max-width: 72mm !important;
      height: auto !important;
      margin: 0 !important;
      margin-left: 0 !important;
      margin-right: auto !important;
      padding: 0.6mm 1.5mm 2mm 1.5mm !important;
      font-family: 'Tahoma', 'Segoe UI', Arial, sans-serif;
      color: #000;
      background: #fff;
      font-size: 11px;
      line-height: 1.35;
      text-align: center;
      overflow: visible !important;
    }
    img { width: 42px; height: 42px; object-fit: contain; display: block; margin: 0 auto 3px auto; filter: grayscale(100%) contrast(130%); }
    h1 { font-size: 15px; font-weight: 900; margin-bottom: 1px; }
    .sub { font-size: 10px; margin-bottom: 4px; }
    .line { border-top: 1px dashed #000; margin: 4px 0; }
    .row { display: flex; justify-content: space-between; font-size: 10.5px; margin: 1.5px 0; }
    .ok { font-size: 12px; font-weight: 900; border: 1.5px solid #000; padding: 3px; margin: 5px 0; }
  </style>
</head>
<body>
  <div dir="rtl">
    <img src="/images/brand/hafsa-logo-icon.png" alt="" />
    <h1>محمصة حفصة للبن والمكسرات</h1>
    <div class="sub">مركز بني مزار — أمام مسجد الزراعيين</div>
    <div class="line"></div>
    <div class="ok">اختبار الطباعة الصامتة والشعار ناجح 100%</div>
    <div class="row"><span>الطابعة:</span><span>${printerName || 'الافتراضية'}</span></div>
    <div class="row"><span>الوقت:</span><span>${nowStr}</span></div>
    <div class="line"></div>
    <div class="sub">hafsahnuts.com • جاهز للتشغيل الفعلي — نهاية البون ✓</div>
  </div>
</body>
</html>`;

  return printThermalHtml({ html, printerName, paperWidthMm: 80, publicRootDir, printEngine });
}

module.exports = {
  DRAWER_PROFILES,
  isVirtualPrinterName,
  isNonEscPosPrinterName,
  normalizeDrawerArgs,
  shouldAllowCashDrawerKick,
  inlineReceiptImages,
  injectExactThermalPageStyle,
  translatePrintErrorAr,
  translateDrawerWin32Error,
  printThermalGdi,
  printThermalHtml,
  openCashDrawer,
  printTestReceipt,
  warmupDrawerWorker,
  shutdownDrawerWorker,
};
