/**
 * Windows Raw WinSpool ESC/POS Cash Drawer Worker (`desktop/drawer-worker.js`)
 * Extracted from `desktop/printer.js` to keep all desktop modules clean and <= 500 lines.
 */

const { spawn } = require('child_process');
const readline = require('readline');

const VIRTUAL_PRINTER_PATTERNS = [
  /microsoft print to pdf/i, /microsoft xps/i, /onenote/i, /^fax$/i,
  /send to onenote/i, /adobe pdf/i, /foxit.*pdf/i, /pdfcreator/i, /cutepdf/i,
];

const OFFICE_A4_PRINTER_PATTERNS = [
  /\bhp\b.*(laserjet|deskjet|officejet|envy|smart tank|neverstop)/i,
  /\b(canon|brother|ricoh|kyocera|xerox|samsung|lexmark|konica)\b/i,
  /\bepson\b.*(l\d{3,4}|ecotank|workforce|expression|stylus)/i,
];

const BARCODE_LABEL_PRINTER_PATTERNS = [
  /\b(xp|gp|rp|tp)[-\s]?(235|245|350|360|365|370|420|450|460|470|490)b?\b/i,
  /\b(tsc|zebra|godex|argox|honeywell|datamax|sato|niimbot|barcode|label|sticker)\b/i,
];

function isVirtualPrinterName(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return VIRTUAL_PRINTER_PATTERNS.some((re) => re.test(clean));
}

function isBarcodeLabelPrinterName(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return BARCODE_LABEL_PRINTER_PATTERNS.some((re) => re.test(clean));
}

function isNonEscPosPrinterName(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return (
    isVirtualPrinterName(clean) ||
    isBarcodeLabelPrinterName(clean) ||
    OFFICE_A4_PRINTER_PATTERNS.some((re) => re.test(clean))
  );
}

// IMPORTANT: Keep all ESC p (1B 70 m t1 t2) timing bytes strictly <= 0x78 (< 127) with t2 >= t1!
// Many Xprinter / Rongta / Zywell STM32 firmwares parse t1/t2 as signed int8_t and silently drop 0xFA / 0xFF!
// Never prepend ESC @ (1B 40) before ESC p — hardware reset ticks the head/relay and can abort the solenoid kick.
const DRAWER_PROFILES = {
  standard: {
    label: 'قياسي ESC/POS (60ms — Pin 2 + Pin 5)',
    hexBytes: '1B,70,00,1E,78,1B,70,01,1E,78',
  },
  strong_100ms: {
    label: 'نبضة شاملة قوية 120ms (XPrinter / Rongta / Epson — Pin 2+5 + RealTime)',
    hexBytes: '1B,70,00,3C,78,1B,70,01,3C,78,10,14,01,00,04,10,14,01,01,04',
  },
  max_200ms: {
    label: 'نبضة قصوى شاملة 200ms (ESC/POS + ASCII + RealTime + Star)',
    hexBytes: '1B,70,00,64,78,1B,70,01,64,78,1B,70,30,3C,78,1B,70,31,3C,78,10,14,01,00,08,07',
  },
  driver_blank_job: {
    label: 'عبر تعريف ويندوز مباشرة (للطابعات غير الداعمة لـ RAW)',
    hexBytes: '',
  },
};

function getDrawerKickBuffer(profileId = 'strong_100ms') {
  const prof = DRAWER_PROFILES[profileId] || DRAWER_PROFILES.strong_100ms;
  if (!prof.hexBytes) return Buffer.alloc(0);
  return Buffer.from(
    prof.hexBytes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((h) => parseInt(h, 16))
  );
}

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
    $cmd = if ($parts.Length -ge 1) { $parts[0] } else { "KICK" }
    $b64 = if ($parts.Length -ge 2) { $parts[1] } else { "" }
    $arg3 = if ($parts.Length -ge 3) { $parts[2] } else { "1B,70,00,32,FF,1B,70,01,32,FF" }
    $targetPrinter = ""
    if (-not [string]::IsNullOrWhiteSpace($b64)) {
      $targetPrinter = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64)).Trim()
    }
    if ([string]::IsNullOrWhiteSpace($targetPrinter)) {
      try {
        $allP = @(Get-CimInstance Win32_Printer)
        $nonVirt = @($allP | Where-Object { $_.Name -notmatch "(?i)(microsoft print to pdf|microsoft xps|onenote|^fax$|adobe pdf|foxit|pdfcreator|cutepdf|laserjet|deskjet|officejet|smart tank|\bcanon\b|\bbrother\b|\bricoh\b|\bkyocera\b|\bxerox\b|\bsamsung\b|\blexmark\b|\bkonica\b|ecotank|\b(xp|gp|rp|tp)[-\s]?(235|245|350|360|365|370|420|450|460|470|490)b?\b|barcode|label|sticker|\btsc\b|\bzebra\b|\bgodex\b)" })
        $pick = ($nonVirt | Where-Object { -not $_.WorkOffline -and $_.Default } | Select-Object -First 1)
        if (-not $pick) { $pick = ($nonVirt | Where-Object { -not $_.WorkOffline -and $_.Name -match "(?i)(80|58|pos|receipt|thermal|xprinter|rongta|epson|tm-t|rp|xp|hprt|zywell|bixolon)" } | Select-Object -First 1) }
        if (-not $pick) { $pick = ($nonVirt | Where-Object { -not $_.WorkOffline } | Select-Object -First 1) }
        if (-not $pick) { $pick = ($nonVirt | Select-Object -First 1) }
        if (-not $pick) { $pick = ($allP | Where-Object { $_.Default } | Select-Object -First 1) }
        if ($pick -and $pick.Name) { $targetPrinter = $pick.Name }
      } catch {}
    }
    if ([string]::IsNullOrWhiteSpace($targetPrinter)) {
      [Console]::Out.WriteLine("ERR:NO_PRINTER")
      [Console]::Out.Flush()
      continue
    }
    if ($cmd -eq "RAWFILE") {
      if ($targetPrinter -match "(?i)(microsoft print to pdf|microsoft xps|onenote|^fax$|adobe pdf|foxit.*pdf|pdfcreator|cutepdf|laserjet|deskjet|officejet|smart tank|\bcanon\b|\bbrother\b|\bricoh\b|\bkyocera\b|\bxerox\b|\bsamsung\b|\blexmark\b|\bkonica\b|ecotank)") {
        [Console]::Out.WriteLine("ERR:NON_ESCPOS:" + $targetPrinter)
        [Console]::Out.Flush()
        continue
      }
      $rawPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($arg3)).Trim()
      if (-not (Test-Path -LiteralPath $rawPath)) {
        [Console]::Out.WriteLine("ERR:FILE_MISSING:" + $targetPrinter)
        [Console]::Out.Flush()
        continue
      }
      [byte[]]$rawBytes = [System.IO.File]::ReadAllBytes($rawPath)
      $diag = [HafsaRawPrinterHelper]::SendRawBytesDiagnostic($targetPrinter, $rawBytes)
    } else {
      $byteTokens = $arg3.Split(",") | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
      [byte[]]$kickBytes = @()
      foreach ($tok in $byteTokens) {
        $kickBytes += [Convert]::ToByte($tok.Trim(), 16)
      }
      $diag = [HafsaRawPrinterHelper]::SendRawBytesDiagnostic($targetPrinter, $kickBytes)
    }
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
    if (job.kind === 'rawfile') {
      const encodedPath = Buffer.from(String(job.filePath || ''), 'utf-8').toString('base64');
      drawerWorker.stdin.write(`RAWFILE|${encoded}|${encodedPath}\n`);
    } else {
      drawerWorker.stdin.write(`KICK|${encoded}|${job.hexBytes}\n`);
    }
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
  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedScript],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );
  drawerWorker = proc;

  if (proc.stderr) {
    proc.stderr.on('data', (chunk) => {
      if (drawerWorker === proc) {
        drawerWorkerStderr = (drawerWorkerStderr + chunk.toString('utf-8')).slice(-600);
      }
    });
  }

  if (drawerWorkerStartupTimer) clearTimeout(drawerWorkerStartupTimer);
  drawerWorkerStartupTimer = setTimeout(() => {
    if (drawerWorker === proc && !drawerWorkerReady) {
      const detail = drawerWorkerStderr.trim()
        ? ` — تفاصيل: ${drawerWorkerStderr.trim().slice(0, 180)}`
        : '';
      flushDrawerQueueWithError(
        `تعذر تهيئة عامل فتح الدرج في ويندوز خلال 10 ثوانٍ (قد يكون مضاد الفيروسات يمنع PowerShell)${detail}`
      );
      shutdownDrawerWorker();
    }
  }, 10000);

  const rl = readline.createInterface({ input: proc.stdout });
  drawerWorkerRl = rl;
  rl.on('line', (rawLine) => {
    if (drawerWorker !== proc) return;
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
          nonEscPos: line.includes('NON_ESCPOS'),
          error: translateDrawerWin32Error(line, job.printerName),
        });
      }
      pumpDrawerQueue();
    }
  });

  proc.on('error', (err) => {
    if (drawerWorker !== proc) return;
    if (drawerWorkerStartupTimer) {
      clearTimeout(drawerWorkerStartupTimer);
      drawerWorkerStartupTimer = null;
    }
    drawerWorker = null;
    flushDrawerQueueWithError(`تعذر تشغيل PowerShell لفتح الدرج: ${err.message}`);
  });

  proc.on('exit', (code) => {
    try { rl.close(); } catch {}
    if (drawerWorker !== proc) return;
    drawerWorkerReady = false;
    if (drawerWorkerStartupTimer) {
      clearTimeout(drawerWorkerStartupTimer);
      drawerWorkerStartupTimer = null;
    }
    drawerWorkerRl = null;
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
  const oldProc = drawerWorker;
  drawerWorker = null;
  if (oldProc && !oldProc.killed) {
    try { oldProc.stdin.write('EXIT\n'); } catch {}
    try { oldProc.kill(); } catch {}
  }
}

function enqueueDrawerJob(spec, timeoutMsg, failMsg) {
  return new Promise((resolve) => {
    try {
      ensureDrawerWorker();
      const job = { ...spec, resolve, timer: null, queueTimer: null };
      job.queueTimer = setTimeout(() => {
        const idx = drawerQueue.indexOf(job);
        if (idx !== -1) {
          drawerQueue.splice(idx, 1);
          resolve({ ok: false, workerDied: true, error: timeoutMsg });
        }
      }, 11000);
      drawerQueue.push(job);
      pumpDrawerQueue();
    } catch (err) {
      resolve({ ok: false, workerDied: true, error: err?.message || failMsg });
    }
  });
}

function openCashDrawerRawOnce(printerName = '', profileId = 'strong_100ms') {
  const chosenProfile = DRAWER_PROFILES[profileId] || DRAWER_PROFILES.strong_100ms;
  return enqueueDrawerJob(
    { printerName: String(printerName || '').trim(), profileId, hexBytes: chosenProfile.hexBytes },
    'انتهت مهلة انتظار عامل فتح الدرج — تحقق من عدم حظر PowerShell وإعادة المحاولة.',
    'تعذر إرسال نبضة فتح درج النقدية إلى الطابعة'
  );
}

function sendRawFileToPrinterOnce(printerName = '', filePath = '') {
  return enqueueDrawerJob(
    { kind: 'rawfile', printerName: String(printerName || '').trim(), filePath: String(filePath || ''), profileId: 'escpos_raw' },
    'انتهت مهلة إرسال بيانات الطباعة الحرارية إلى الطابعة.',
    'تعذر إرسال بيانات الطباعة الحرارية إلى الطابعة'
  );
}

module.exports = {
  DRAWER_PROFILES,
  getDrawerKickBuffer,
  isVirtualPrinterName,
  isBarcodeLabelPrinterName,
  isNonEscPosPrinterName,
  translateDrawerWin32Error,
  warmupDrawerWorker,
  shutdownDrawerWorker,
  openCashDrawerRawOnce,
  sendRawFileToPrinterOnce,
};
