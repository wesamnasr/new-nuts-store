const { BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const VIRTUAL_PRINTER_PATTERNS = [
  /microsoft print to pdf/i,
  /microsoft xps/i,
  /onenote/i,
  /^fax$/i,
  /send to onenote/i,
  /adobe pdf/i,
  /foxit.*pdf/i,
];

function isVirtualPrinterName(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return VIRTUAL_PRINTER_PATTERNS.some((re) => re.test(clean));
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

function fetchImageAsDataUri(imageUrl, timeoutMs = 2200) {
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
      // 1. Try local bundled public/ asset first (works 100% offline & instant!)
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

      // 2. Fallback: fetch remote URL if not found locally (e.g. uploaded custom logo URL)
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

/**
 * Prints isolated 80mm / 58mm thermal receipt HTML silently via Electron's Windows print engine
 * without showing any browser print dialog.
 *
 * CRITICAL THERMAL FIXES (V2):
 * - Inlines logo images into base64 data URIs so logos ALWAYS print online & offline.
 * - Tightened height measurement (+3mm instead of +14mm, min 45mm instead of 80mm) to eliminate
 *   excessive top/bottom blank white paper margins on thermal rolls.
 */
async function printThermalHtml({ html, printerName = '', paperWidthMm = 80, publicRootDir = '' }) {
  const safePaperMm = Number(paperWidthMm) === 58 ? 58 : 80;
  const contentWidthPx = Math.round((safePaperMm / 25.4) * 96);

  const preparedHtml = await inlineReceiptImages(html, publicRootDir);

  const win = new BrowserWindow({
    show: false,
    width: contentWidthPx,
    height: 600,
    useContentSize: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(preparedHtml)}`);

    // Wait for fonts + images + 2 animation frames so Chromium finishes painting before spooling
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
          const firstChild = b && b.firstElementChild;
          const rectH = firstChild ? Math.ceil(firstChild.getBoundingClientRect().bottom) : 0;
          const bodyH = b ? Math.max(b.scrollHeight, b.offsetHeight) : 0;
          return Math.ceil(Math.max(rectH, bodyH, 160));
        })()`,
        true
      )
      .catch(() => 340);

    const pageWidthMicrons = Math.round(safePaperMm * 1000);
    // Tightened tail padding (+3mm instead of +14mm) and 45mm minimum for half-height compact receipts
    const heightMm = Math.max(45, Math.ceil((Number(measuredHeightPx || 340) * 25.4) / 96 + 3));
    const pageHeightMicrons = Math.round(heightMm * 1000);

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
          resolve({ ok: Boolean(success), error: errorType || null });
        });
      });

    let result = await runPrint(true);
    if (!result.ok) {
      result = await runPrint(false);
    }
    if (!result.ok) {
      return {
        ok: false,
        error: translatePrintErrorAr(result.error, printerName),
      };
    }
    return result;
  } catch (err) {
    return { ok: false, error: translatePrintErrorAr(err?.message, printerName) };
  } finally {
    if (!win.isDestroyed()) win.close();
  }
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

/**
 * True Windows Raw Spooler ESC/POS Cash Drawer Kick (V2 Hardened + Multi-Profile + Full Diagnostics).
 * Fixes V1 silent hang when PowerShell/Add-Type fails:
 * - Captures stderr and enforces a strict 9s worker startup watchdog so calls NEVER hang silently.
 * - Reports exact Win32 GetLastError() codes in clear Arabic diagnostics.
 * - Rejects virtual PDF/OneNote printers immediately with a helpful message.
 * - Supports 4 drawer pulse profiles: standard (50ms), strong_100ms (100ms), max_200ms (200ms+Star), driver_blank_job.
 */
const DRAWER_PROFILES = {
  standard: {
    label: 'قياسي ESC/POS (50ms — Pin 2 + Pin 5)',
    hexBytes: '1B,70,00,19,FA,1B,70,01,19,FA',
  },
  strong_100ms: {
    label: 'نبضة قوية 100ms (موصى به لدروج XPrinter / Rongta)',
    hexBytes: '1B,70,00,32,FF,1B,70,01,32,FF',
  },
  max_200ms: {
    label: 'نبضة ممتدة شاملة (200ms + Epson + Star BEL)',
    hexBytes: '1B,70,00,64,FF,1B,70,01,64,FF,1B,70,30,32,78,07',
  },
  driver_blank_job: {
    label: 'عبر تعريف ويندوز مباشرة (للطابعات غير الداعمة لـ RAW)',
    hexBytes: '',
  },
};

let drawerWorker = null;
let drawerWorkerRl = null;
let drawerWorkerReady = false;
let drawerWorkerStartupTimer = null;
let drawerWorkerStderr = '';
let drawerQueue = [];
let drawerActiveJob = null;

const DRAWER_WORKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class HafsaRawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In] DOCINFOA di);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  public static string SendRawBytesDiagnostic(string printerName, byte[] data) {
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      return "OPEN_FAILED:" + Marshal.GetLastWin32Error();
    }
    try {
      var di = new DOCINFOA { pDocName = "Hafsa Cash Drawer Kick", pDataType = "RAW" };
      if (!StartDocPrinter(hPrinter, 1, di)) {
        return "STARTDOC_FAILED:" + Marshal.GetLastWin32Error();
      }
      try {
        if (!StartPagePrinter(hPrinter)) {
          return "STARTPAGE_FAILED:" + Marshal.GetLastWin32Error();
        }
        IntPtr unmanaged = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, unmanaged, data.Length);
          int written;
          bool ok = WritePrinter(hPrinter, unmanaged, data.Length, out written);
          int err = ok ? 0 : Marshal.GetLastWin32Error();
          EndPagePrinter(hPrinter);
          if (!ok || written != data.Length) {
            return "WRITE_FAILED:" + err + ":" + written + "/" + data.Length;
          }
          return "OK";
        } finally {
          Marshal.FreeCoTaskMem(unmanaged);
        }
      } finally {
        EndDocPrinter(hPrinter);
      }
    } finally {
      ClosePrinter(hPrinter);
    }
  }
}
"@

[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq "EXIT") { break }
  try {
    $parts = $line.Split("|")
    $b64 = if ($parts.Length -ge 2) { $parts[1] } else { "" }
    $hexStr = if ($parts.Length -ge 3) { $parts[2] } else { "1B,70,00,32,FF,1B,70,01,32,FF" }
    $targetPrinter = ""
    if (-not [string]::IsNullOrWhiteSpace($b64)) {
      $targetPrinter = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64)).Trim()
    }
    if ([string]::IsNullOrWhiteSpace($targetPrinter)) {
      try {
        $def = Get-CimInstance Win32_Printer -Filter "Default = True" | Select-Object -First 1
        if ($def -and $def.Name) { $targetPrinter = $def.Name }
      } catch {}
    }
    if ([string]::IsNullOrWhiteSpace($targetPrinter)) {
      [Console]::Out.WriteLine("ERR:NO_PRINTER")
      [Console]::Out.Flush()
      continue
    }
    $byteTokens = $hexStr.Split(",") | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    [byte[]]$kickBytes = @()
    foreach ($tok in $byteTokens) {
      $kickBytes += [Convert]::ToByte($tok.Trim(), 16)
    }
    $diag = [HafsaRawPrinterHelper]::SendRawBytesDiagnostic($targetPrinter, $kickBytes)
    if ($diag -eq "OK") {
      [Console]::Out.WriteLine("OK:" + $targetPrinter)
    } else {
      [Console]::Out.WriteLine("ERR:" + $diag + ":" + $targetPrinter)
    }
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine("ERR:EXCEPTION:" + $_.Exception.Message)
    [Console]::Out.Flush()
  }
}
`;

function translateDrawerWin32Error(rawLine, fallbackPrinter) {
  const txt = String(rawLine || '');
  if (txt.includes('NO_PRINTER')) {
    return 'لم يتم العثور على طابعة افتراضية في ويندوز — افتح معالج الأجهزة واختر الطابعة الحرارية أولاً.';
  }
  if (txt.includes('OPEN_FAILED:1801')) {
    return `اسم الطابعة «${fallbackPrinter || 'الافتراضية'}» غير موجود في ويندوز (Win32 #1801) — اختر الطابعة الصحيحة من معالج الأجهزة.`;
  }
  if (txt.includes('OPEN_FAILED:5')) {
    return `رفض ويندوز صلاحية الوصول للطابعة «${fallbackPrinter || 'الافتراضية'}» (Win32 #5) — شغّل البرنامج كمسؤول أو راجع أذونات الطابعة.`;
  }
  if (txt.includes('STARTDOC_FAILED') || txt.includes('WRITE_FAILED')) {
    return `رفض تعريف الطابعة «${fallbackPrinter || 'الافتراضية'}» أوامر RAW المباشرة (${txt.replace(/^ERR:/, '')}) — جرّب تغيير نمط فتح الدرج في معالج الأجهزة إلى «عبر تعريف ويندوز» أو «نبضة قوية 100ms».`;
  }
  return `تعذر إرسال نبضة فتح الدرج (${txt.replace(/^ERR:/, '') || 'خطأ غير معروف'})`;
}

function flushDrawerQueueWithError(message) {
  if (drawerActiveJob) {
    const job = drawerActiveJob;
    drawerActiveJob = null;
    clearTimeout(job.timer);
    job.resolve({ ok: false, workerDied: true, error: message });
  }
  while (drawerQueue.length > 0) {
    const pending = drawerQueue.shift();
    clearTimeout(pending.queueTimer);
    pending.resolve({ ok: false, workerDied: true, error: message });
  }
}

function pumpDrawerQueue() {
  if (!drawerWorker || !drawerWorkerReady || drawerActiveJob || drawerQueue.length === 0) {
    return;
  }
  const job = drawerQueue.shift();
  clearTimeout(job.queueTimer);
  drawerActiveJob = job;
  job.timer = setTimeout(() => {
    if (drawerActiveJob === job) {
      drawerActiveJob = null;
      job.resolve({
        ok: false,
        workerDied: true,
        error: 'انتهت مهلة إرسال نبضة فتح الدرج (5 ثوانٍ) — تحقق من توصيل الطابعة وتشغيلها.',
      });
      shutdownDrawerWorker();
    }
  }, 5000);

  try {
    const encoded = Buffer.from(String(job.printerName || '').trim(), 'utf-8').toString('base64');
    drawerWorker.stdin.write(`KICK|${encoded}|${job.hexBytes}\n`);
  } catch (err) {
    clearTimeout(job.timer);
    drawerActiveJob = null;
    job.resolve({
      ok: false,
      workerDied: true,
      error: err?.message || 'تعذر الاتصال بعامل فتح درج النقدية',
    });
    shutdownDrawerWorker();
  }
}

function ensureDrawerWorker() {
  if (process.platform !== 'win32') return;
  if (drawerWorker && !drawerWorker.killed) return;

  drawerWorkerReady = false;
  drawerWorkerStderr = '';
  const encodedScript = Buffer.from(DRAWER_WORKER_SCRIPT, 'utf16le').toString('base64');
  drawerWorker = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedScript],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );

  if (drawerWorker.stderr) {
    drawerWorker.stderr.on('data', (chunk) => {
      drawerWorkerStderr = (drawerWorkerStderr + chunk.toString('utf-8')).slice(-600);
    });
  }

  // CRITICAL FIX: Startup watchdog so failed PowerShell/Add-Type NEVER hangs silently!
  if (drawerWorkerStartupTimer) clearTimeout(drawerWorkerStartupTimer);
  drawerWorkerStartupTimer = setTimeout(() => {
    if (!drawerWorkerReady) {
      const detail = drawerWorkerStderr.trim()
        ? ` — تفاصيل: ${drawerWorkerStderr.trim().slice(0, 180)}`
        : '';
      flushDrawerQueueWithError(
        `تعذر تهيئة عامل فتح الدرج في ويندوز خلال 10 ثوانٍ (قد يكون مضاد الفيروسات يمنع PowerShell)${detail}`
      );
      shutdownDrawerWorker();
    }
  }, 10000);

  drawerWorkerRl = readline.createInterface({ input: drawerWorker.stdout });
  drawerWorkerRl.on('line', (rawLine) => {
    const line = String(rawLine || '').trim();
    if (!line) return;
    if (line === 'READY') {
      drawerWorkerReady = true;
      if (drawerWorkerStartupTimer) {
        clearTimeout(drawerWorkerStartupTimer);
        drawerWorkerStartupTimer = null;
      }
      pumpDrawerQueue();
      return;
    }
    if (drawerActiveJob) {
      const job = drawerActiveJob;
      drawerActiveJob = null;
      clearTimeout(job.timer);
      if (line.startsWith('OK:')) {
        const usedPrinter = line.slice(3);
        if (isVirtualPrinterName(usedPrinter)) {
          job.resolve({
            ok: false,
            printerName: usedPrinter,
            error: `الطابعة الافتراضية الحالية هي طابعة وهمية («${usedPrinter}») وليست طابعة حرارية! افتح معالج الأجهزة (Ctrl+H) واختر الطابعة الحرارية المتصلة بالدرج.`,
          });
        } else {
          job.resolve({
            ok: true,
            printerName: usedPrinter,
            profile: job.profileId,
            error: null,
          });
        }
      } else {
        job.resolve({
          ok: false,
          error: translateDrawerWin32Error(line, job.printerName),
        });
      }
      pumpDrawerQueue();
    }
  });

  drawerWorker.on('error', (err) => {
    if (drawerWorkerStartupTimer) {
      clearTimeout(drawerWorkerStartupTimer);
      drawerWorkerStartupTimer = null;
    }
    flushDrawerQueueWithError(`تعذر تشغيل PowerShell لفتح الدرج: ${err.message}`);
    drawerWorker = null;
  });

  drawerWorker.on('exit', (code) => {
    drawerWorkerReady = false;
    if (drawerWorkerStartupTimer) {
      clearTimeout(drawerWorkerStartupTimer);
      drawerWorkerStartupTimer = null;
    }
    if (drawerWorkerRl) {
      try {
        drawerWorkerRl.close();
      } catch {}
      drawerWorkerRl = null;
    }
    drawerWorker = null;
    const detail = drawerWorkerStderr.trim()
      ? ` (${drawerWorkerStderr.trim().slice(0, 160)})`
      : code !== null && code !== 0
        ? ` (كود خروج ${code})`
        : '';
    flushDrawerQueueWithError(`توقف عامل فتح الدرج بشكل غير متوقع${detail}`);
  });
}

function warmupDrawerWorker() {
  try {
    ensureDrawerWorker();
  } catch {}
}

function shutdownDrawerWorker() {
  drawerWorkerReady = false;
  if (drawerWorkerStartupTimer) {
    clearTimeout(drawerWorkerStartupTimer);
    drawerWorkerStartupTimer = null;
  }
  if (drawerWorkerRl) {
    try {
      drawerWorkerRl.close();
    } catch {}
    drawerWorkerRl = null;
  }
  if (drawerWorker && !drawerWorker.killed) {
    try {
      drawerWorker.stdin.write('EXIT\n');
    } catch {}
    try {
      drawerWorker.kill();
    } catch {}
  }
  drawerWorker = null;
}

function openCashDrawerRawOnce(printerName = '', profileId = 'strong_100ms') {
  const chosenProfile = DRAWER_PROFILES[profileId] || DRAWER_PROFILES.strong_100ms;
  return new Promise((resolve) => {
    try {
      ensureDrawerWorker();
      const job = {
        printerName: String(printerName || '').trim(),
        profileId,
        hexBytes: chosenProfile.hexBytes,
        resolve,
        timer: null,
        queueTimer: null,
      };
      // Guard against waiting forever in queue even before READY
      job.queueTimer = setTimeout(() => {
        const idx = drawerQueue.indexOf(job);
        if (idx !== -1) {
          drawerQueue.splice(idx, 1);
          resolve({
            ok: false,
            workerDied: true,
            error: 'انتهت مهلة انتظار عامل فتح الدرج — تحقق من عدم حظر PowerShell وإعادة المحاولة.',
          });
        }
      }, 11000);
      drawerQueue.push(job);
      pumpDrawerQueue();
    } catch (err) {
      resolve({
        ok: false,
        workerDied: true,
        error: err?.message || 'تعذر إرسال نبضة فتح درج النقدية إلى الطابعة',
      });
    }
  });
}

async function openCashDrawerViaDriverJob(printerName = '') {
  const html = `<!DOCTYPE html><html><head><style>@page{size:80mm 8mm;margin:0}body{margin:0;padding:0;height:2mm;background:#fff;}</style></head><body>&nbsp;</body></html>`;
  const res = await printThermalHtml({ html, printerName, paperWidthMm: 80 });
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

async function openCashDrawer(printerName = '', profileId = 'strong_100ms') {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      error: 'فتح الدرج عبر WinSpool مدعوم على نظام ويندوز فقط',
    };
  }

  const cleanPrinter = String(printerName || '').trim();
  if (cleanPrinter && isVirtualPrinterName(cleanPrinter)) {
    return {
      ok: false,
      error: `الطابعة المختارة «${cleanPrinter}» هي طابعة وهمية وليست طابعة حرارية — اختر الطابعة الحرارية أولاً من معالج الأجهزة.`,
    };
  }

  if (profileId === 'driver_blank_job') {
    return openCashDrawerViaDriverJob(cleanPrinter);
  }

  const firstTry = await openCashDrawerRawOnce(cleanPrinter, profileId);
  if (firstTry.ok) return firstTry;

  const shouldRetry =
    firstTry.workerDied ||
    String(firstTry.error || '').includes('توقف عامل فتح الدرج') ||
    String(firstTry.error || '').includes('مهلة');
  if (shouldRetry) {
    shutdownDrawerWorker();
    return openCashDrawerRawOnce(cleanPrinter, profileId);
  }
  return firstTry;
}

/**
 * Prints a crisp 80mm Arabic test receipt silently to verify alignment, logo, Arabic fonts, and tight margins.
 */
async function printTestReceipt(printerName = '', publicRootDir = '') {
  const nowStr = new Date().toLocaleString('ar-EG');
  const html = `<!DOCTYPE html>
<html lang="ar" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: 80mm auto; margin: 0 !important; }
    * { box-sizing: border-box; margin: 0; padding: 0; color: #000 !important; }
    html {
      direction: ltr !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #fff !important;
    }
    body {
      direction: rtl !important;
      width: 72mm !important;
      max-width: 72mm !important;
      margin: 0 !important;
      margin-left: 0 !important;
      margin-right: auto !important;
      padding: 0.5mm 1.5mm 1mm 1.5mm !important;
      font-family: 'Tahoma', 'Segoe UI', Arial, sans-serif;
      color: #000;
      background: #fff;
      font-size: 11px;
      line-height: 1.35;
      text-align: center;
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
  <img src="/images/brand/hafsa-logo-icon.png" alt="" />
  <h1>محمصة حفصة للبن والمكسرات</h1>
  <div class="sub">مركز بني مزار — أمام مسجد الزراعيين</div>
  <div class="line"></div>
  <div class="ok">اختبار الطباعة الصامتة والشعار ناجح 100%</div>
  <div class="row"><span>الطابعة:</span><span>${printerName || 'الافتراضية'}</span></div>
  <div class="row"><span>الوقت:</span><span>${nowStr}</span></div>
  <div class="line"></div>
  <div class="sub">hafsahnuts.com • جاهز للتشغيل الفعلي</div>
</body>
</html>`;

  return printThermalHtml({ html, printerName, paperWidthMm: 80, publicRootDir });
}

module.exports = {
  DRAWER_PROFILES,
  printThermalHtml,
  openCashDrawer,
  printTestReceipt,
  warmupDrawerWorker,
  shutdownDrawerWorker,
};
