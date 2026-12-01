const { BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const readline = require('readline');

/**
 * Prints isolated 80mm / 58mm thermal receipt HTML silently via Electron's Windows print engine
 * without showing any browser print dialog.
 *
 * CRITICAL THERMAL ALIGNMENT FIX:
 * - Waits for fonts, images, and layout paint before measuring exact receipt height.
 * - Passes explicit `pageSize` in microns matching the 80mm/58mm roll so Chromium never centers
 *   the receipt inside an A4 (210mm) virtual sheet (which previously produced blank paper + a 3mm edge sliver).
 * - Automatically retries once without custom `pageSize` if a legacy Windows spooler driver rejects custom sizes,
 *   relying on flush-left CSS (`html { direction: ltr } body { direction: rtl; margin-left: 0 }`) so it still fills 0..72mm.
 */
async function printThermalHtml({ html, printerName = '', paperWidthMm = 80 }) {
  const safePaperMm = Number(paperWidthMm) === 58 ? 58 : 80;
  const contentWidthPx = Math.round((safePaperMm / 25.4) * 96);

  const win = new BrowserWindow({
    show: false,
    width: contentWidthPx,
    height: 800,
    useContentSize: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    // Wait for fonts + images + 2 animation frames so Chromium finishes painting before spooling
    const measuredHeightPx = await win.webContents
      .executeJavaScript(
        `(async () => {
          try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]); } catch {}
          try {
            const imgs = Array.from(document.images || []);
            await Promise.race([
              Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; }))),
              new Promise(r => setTimeout(r, 1500))
            ]);
          } catch {}
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 90))));
          const b = document.body;
          const d = document.documentElement;
          return Math.ceil(Math.max(b ? b.scrollHeight : 0, b ? b.offsetHeight : 0, d ? d.scrollHeight : 0, 260));
        })()`,
        true
      )
      .catch(() => 480);

    const pageWidthMicrons = Math.round(safePaperMm * 1000);
    const heightMm = Math.max(80, Math.ceil((Number(measuredHeightPx || 480) * 25.4) / 96 + 14));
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
      // Fallback for drivers that reject custom micron pageSize (CSS is already flush-left 0..72mm)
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
 * True Windows Raw Spooler ESC/POS Cash Drawer Kick (ZERO paper wasted!).
 * Uses a persistent, pre-compiled background PowerShell worker so C# P/Invoke compiles
 * ONCE per desktop session and subsequent drawer kicks execute in < 30ms instead of 2–4 seconds.
 * Sends raw bytes via winspool.drv (Pin 2: 1B 70 00 19 FA + Pin 5: 1B 70 01 19 FA)
 * directly to the configured 80mm thermal printer's RJ11 DK port.
 */
let drawerWorker = null;
let drawerWorkerRl = null;
let drawerWorkerReady = false;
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

  public static bool SendRawBytes(string printerName, byte[] data) {
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) return false;
    try {
      var di = new DOCINFOA { pDocName = "Mizan Cash Drawer Kick", pDataType = "RAW" };
      if (!StartDocPrinter(hPrinter, 1, di)) return false;
      try {
        if (!StartPagePrinter(hPrinter)) return false;
        IntPtr unmanaged = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, unmanaged, data.Length);
          int written;
          bool ok = WritePrinter(hPrinter, unmanaged, data.Length, out written);
          EndPagePrinter(hPrinter);
          return ok && written == data.Length;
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

[byte[]]$kickBytes = @(0x1B, 0x70, 0x00, 0x19, 0xFA, 0x1B, 0x70, 0x01, 0x19, 0xFA)
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq "EXIT") { break }
  try {
    $b64 = ""
    if ($line.StartsWith("KICK:")) { $b64 = $line.Substring(5) }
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
    $sent = [HafsaRawPrinterHelper]::SendRawBytes($targetPrinter, $kickBytes)
    if ($sent) {
      [Console]::Out.WriteLine("OK:" + $targetPrinter)
    } else {
      [Console]::Out.WriteLine("ERR:WRITE_FAILED:" + $targetPrinter)
    }
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine("ERR:" + $_.Exception.Message)
    [Console]::Out.Flush()
  }
}
`;

function pumpDrawerQueue() {
  if (!drawerWorker || !drawerWorkerReady || drawerActiveJob || drawerQueue.length === 0) {
    return;
  }
  const job = drawerQueue.shift();
  drawerActiveJob = job;
  job.timer = setTimeout(() => {
    if (drawerActiveJob === job) {
      drawerActiveJob = null;
      job.resolve({
        ok: false,
        error: 'انتهت مهلة إرسال نبضة فتح الدرج — تحقق من توصيل الطابعة الحرارية',
      });
      shutdownDrawerWorker();
    }
  }, 5000);

  try {
    const encoded = Buffer.from(String(job.printerName || '').trim(), 'utf-8').toString('base64');
    drawerWorker.stdin.write(`KICK:${encoded}\n`);
  } catch (err) {
    clearTimeout(job.timer);
    drawerActiveJob = null;
    job.resolve({
      ok: false,
      error: err?.message || 'تعذر الاتصال بعامل فتح درج النقدية',
    });
    shutdownDrawerWorker();
  }
}

function ensureDrawerWorker() {
  if (process.platform !== 'win32') return;
  if (drawerWorker && !drawerWorker.killed) return;

  drawerWorkerReady = false;
  const encodedScript = Buffer.from(DRAWER_WORKER_SCRIPT, 'utf16le').toString('base64');
  drawerWorker = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedScript],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );

  drawerWorkerRl = readline.createInterface({ input: drawerWorker.stdout });
  drawerWorkerRl.on('line', (rawLine) => {
    const line = String(rawLine || '').trim();
    if (!line) return;
    if (line === 'READY') {
      drawerWorkerReady = true;
      pumpDrawerQueue();
      return;
    }
    if (drawerActiveJob) {
      const job = drawerActiveJob;
      drawerActiveJob = null;
      clearTimeout(job.timer);
      if (line.startsWith('OK:')) {
        job.resolve({ ok: true, printerName: line.slice(3), error: null });
      } else if (line.includes('NO_PRINTER')) {
        job.resolve({
          ok: false,
          error:
            'لم يتم العثور على طابعة افتراضية في ويندوز — اختر الطابعة الحرارية أولاً من معالج الأجهزة',
        });
      } else {
        job.resolve({
          ok: false,
          error: line.replace(/^ERR:/, '') || 'تعذر إرسال نبضة فتح درج النقدية إلى الطابعة',
        });
      }
      pumpDrawerQueue();
    }
  });

  drawerWorker.on('exit', () => {
    drawerWorkerReady = false;
    if (drawerWorkerRl) {
      try {
        drawerWorkerRl.close();
      } catch {}
      drawerWorkerRl = null;
    }
    drawerWorker = null;
    if (drawerActiveJob) {
      const job = drawerActiveJob;
      drawerActiveJob = null;
      clearTimeout(job.timer);
      job.resolve({
        ok: false,
        error: 'توقف عامل فتح الدرج بشكل غير متوقع — أعد المحاولة',
      });
    }
    while (drawerQueue.length > 0) {
      const pending = drawerQueue.shift();
      pending.resolve({ ok: false, error: 'تعذر تشغيل عامل فتح درج النقدية' });
    }
  });
}

function warmupDrawerWorker() {
  try {
    ensureDrawerWorker();
  } catch {}
}

function shutdownDrawerWorker() {
  drawerWorkerReady = false;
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

function openCashDrawerOnce(printerName = '') {
  return new Promise((resolve) => {
    try {
      ensureDrawerWorker();
      drawerQueue.push({ printerName: String(printerName || '').trim(), resolve, timer: null });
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

async function openCashDrawer(printerName = '') {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      error: 'فتح الدرج عبر WinSpool مدعوم على نظام ويندوز فقط',
    };
  }

  const firstTry = await openCashDrawerOnce(printerName);
  if (firstTry.ok) return firstTry;

  // Automatic single-retry recovery if the persistent PowerShell worker exited unexpectedly
  const shouldRetry =
    firstTry.workerDied ||
    String(firstTry.error || '').includes('توقف عامل فتح الدرج') ||
    String(firstTry.error || '').includes('مهلة');
  if (shouldRetry) {
    shutdownDrawerWorker();
    return openCashDrawerOnce(printerName);
  }
  return firstTry;
}

/**
 * Prints a crisp 80mm Arabic test receipt silently to verify alignment, Arabic fonts, and thermal cutter.
 */
async function printTestReceipt(printerName = '') {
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
      padding: 3mm 2mm 5mm 2mm !important;
      font-family: 'Tahoma', 'Segoe UI', Arial, sans-serif;
      color: #000;
      background: #fff;
      font-size: 12px;
      line-height: 1.5;
      text-align: center;
    }
    h1 { font-size: 16px; font-weight: 900; margin-bottom: 2px; }
    .sub { font-size: 11px; margin-bottom: 6px; }
    .line { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; font-size: 11px; margin: 2px 0; }
    .ok { font-size: 13px; font-weight: 900; border: 1.5px solid #000; padding: 4px; margin: 8px 0; }
  </style>
</head>
<body>
  <h1>محمصة حفصة للبن والمكسرات</h1>
  <div class="sub">مركز بني مزار — أمام مسجد الزراعيين</div>
  <div class="line"></div>
  <div class="ok">اختبار الطباعة الصامتة 80mm ناجح 100%</div>
  <div class="row"><span>الطابعة:</span><span>${printerName || 'الافتراضية'}</span></div>
  <div class="row"><span>الوقت:</span><span>${nowStr}</span></div>
  <div class="row"><span>فتح الدرج:</span><span>ESC/POS للنقدي فقط</span></div>
  <div class="line"></div>
  <div class="sub">hafsahnuts.com • جاهز للتشغيل الفعلي</div>
</body>
</html>`;

  return printThermalHtml({ html, printerName, paperWidthMm: 80 });
}

module.exports = {
  printThermalHtml,
  openCashDrawer,
  printTestReceipt,
  warmupDrawerWorker,
  shutdownDrawerWorker,
};
