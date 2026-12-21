#Requires -Version 5.1
<#
  Hafsa Roastery POS — Cash Drawer & Thermal Printer Auto-Fix Tool (`fix_cash_drawer.ps1`)
  - Ensures Windows Print Spooler is running
  - Detects all physical thermal printers (and USB printer hardware if driver is missing)
  - Disables Windows 11 auto-switching default printer ("Microsoft Print to PDF" hijack fix)
  - Sets the thermal printer as Windows Default AND locks `printerName` in Hafsa `desktop-config.json`
  - Fires live ESC/POS RJ11 kick profiles (strong_100ms -> max_200ms -> standard -> driver_blank_job)
    and saves the verified working profile automatically
#>

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$isNonInteractive = ($env:HAFSA_AUTO_DIAG -eq '1')
$roamingRoot = if ($env:HAFSA_ROAMING_OVERRIDE) { $env:HAFSA_ROAMING_OVERRIDE } else { $env:APPDATA }

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   Hafsa Roastery POS - Cash Drawer & Thermal Printer Fix" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# ---------------------------------------------------------------------------
# 1. Check & Start Windows Print Spooler
# ---------------------------------------------------------------------------
Write-Host "[1/5] Checking Windows Print Spooler service..." -ForegroundColor Cyan
try {
  $spooler = Get-Service -Name 'Spooler' -ErrorAction Stop
  if ($spooler.Status -ne 'Running') {
    Write-Host "  ! Spooler is $($spooler.Status) -> Starting..." -ForegroundColor Yellow
    Start-Service -Name 'Spooler' -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $spooler = Get-Service -Name 'Spooler' -ErrorAction Stop
  }
  Write-Host "  [OK] Print Spooler status: $($spooler.Status)" -ForegroundColor Green
} catch {
  Write-Host "  [WARN] Could not start Print Spooler automatically (try Run as Administrator)." -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# 2. Discover Installed Printers & Classify Thermal vs Virtual
# ---------------------------------------------------------------------------
Write-Host ""
Write-Host "[2/5] Scanning installed Windows printers..." -ForegroundColor Cyan

$virtualRegex = '(?i)(microsoft print to pdf|microsoft xps|onenote|^fax$|send to onenote|adobe pdf|foxit.*pdf|pdfcreator|cutepdf|pdf24)'
$thermalHintRegex = '(?i)(80|58|pos|receipt|thermal|xprinter|rongta|epson|tm-t|rp|xp|hprt|zywell|bixolon|star|gprinter|generic.*text)'

$allPrinters = @()
try {
  $allPrinters = @(Get-CimInstance -ClassName Win32_Printer -ErrorAction Stop)
} catch {
  try {
    $allPrinters = @(Get-WmiObject -Class Win32_Printer -ErrorAction Stop)
  } catch {}
}

$physicalPrinters = @()
$virtualPrinters = @()
foreach ($p in $allPrinters) {
  if ($p.Name -match $virtualRegex) {
    $virtualPrinters += $p
  } else {
    $score = 0
    if (-not $p.WorkOffline) { $score += 100 }
    if ($p.Name -match $thermalHintRegex) { $score += 50 }
    if ($p.PortName -match '(?i)^(USB|COM|LPT|TMUSB|ESDPRT|POS)') { $score += 25 }
    if ($p.Default) { $score += 10 }
    $physicalPrinters += [PSCustomObject]@{
      Name        = [string]$p.Name
      PortName    = [string]$p.PortName
      DriverName  = [string]$p.DriverName
      WorkOffline = [bool]$p.WorkOffline
      Default     = [bool]$p.Default
      PrinterObj  = $p
      Score       = $score
    }
  }
}

$physicalPrinters = @($physicalPrinters | Sort-Object -Property @{Expression='Score';Descending=$true}, @{Expression='Name';Ascending=$true})

if ($physicalPrinters.Count -eq 0) {
  Write-Host ""
  Write-Host "  [!] NO PHYSICAL THERMAL PRINTER FOUND IN WINDOWS!" -ForegroundColor Red
  Write-Host "  Only virtual printers exist right now:" -ForegroundColor Yellow
  foreach ($vp in $virtualPrinters) {
    $defMark = if ($vp.Default) { " [CURRENT DEFAULT]" } else { "" }
    Write-Host "    - $($vp.Name)$defMark" -ForegroundColor DarkGray
  }

  Write-Host ""
  Write-Host "  Checking connected USB printer devices on this PC..." -ForegroundColor Cyan
  try {
    $usbHints = @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object {
      $n = [string]$_.Name
      $id = [string]$_.DeviceID
      ($n -notmatch '(?i)(microsoft print to pdf|microsoft xps|onenote|^fax$|root print queue|acpi|thermal zone|thermal subsystem|composite)') -and (
        $id -match '^USBPRINT\\' -or
        $n -match '(?i)(usb printing support|rongta|xprinter|\bpos[-\s]?(58|80)|\breceipt\b|\bepson\b|\bzywell\b|\bbixolon\b|\bgprinter\b|\bxp-|\brp-)' -or
        ($_.ConfigManagerErrorCode -ne 0 -and $id -match '^USB\\')
      )
    })
    if ($usbHints.Count -gt 0) {
      Write-Host "  Found USB printer/hardware entries:" -ForegroundColor Yellow
      foreach ($u in $usbHints) {
        $errTxt = if ($u.ConfigManagerErrorCode -ne 0) { " [DRIVER MISSING / ERROR #$($u.ConfigManagerErrorCode)]" } else { " [CONNECTED]" }
        Write-Host "    * $($u.Name)$errTxt" -ForegroundColor White
      }
      Write-Host ""
      Write-Host "  ==> ACTION REQUIRED:" -ForegroundColor Yellow
      Write-Host "      Install the thermal printer Windows driver (e.g. Xprinter / Rongta 80mm driver)," -ForegroundColor White
      Write-Host "      then run this script again to bind it and test the cash drawer." -ForegroundColor White
    } else {
      Write-Host "  No USB thermal printer detected by Windows at all." -ForegroundColor Red
      Write-Host "  ==> CHECK: (1) Printer power switch ON  (2) USB cable plugged firmly into PC" -ForegroundColor Yellow
      Write-Host "             (3) Try another USB port on the back of the Lenovo PC." -ForegroundColor Yellow
    }
  } catch {}

  if (-not $isNonInteractive) {
    $openSet = Read-Host "`nOpen Windows Printers & Scanners settings now? (Y/N)"
    if ($openSet -match '^(y|Y)') {
      Start-Process 'ms-settings:printers'
    }
  }
  exit 2
}

Write-Host "  Found $($physicalPrinters.Count) physical printer(s):" -ForegroundColor Green
for ($i = 0; $i -lt $physicalPrinters.Count; $i++) {
  $item = $physicalPrinters[$i]
  $stateStr = if ($item.WorkOffline) { "OFFLINE" } else { "ONLINE" }
  $defStr = if ($item.Default) { " | DEFAULT" } else { "" }
  $recStr = if ($i -eq 0) { "  <-- RECOMMENDED" } else { "" }
  $color = if ($item.WorkOffline) { "Yellow" } else { "White" }
  Write-Host ("  [{0}] {1}  (Port: {2} | {3}{4}){5}" -f ($i + 1), $item.Name, $item.PortName, $stateStr, $defStr, $recStr) -ForegroundColor $color
}

$selected = $physicalPrinters[0]
if (-not $isNonInteractive -and $physicalPrinters.Count -gt 1) {
  Write-Host ""
  $choice = Read-Host "Choose printer number (press Enter for recommended [1]: $($selected.Name))"
  if ($choice -match '^\d+$') {
    $idx = [int]$choice - 1
    if ($idx -ge 0 -and $idx -lt $physicalPrinters.Count) {
      $selected = $physicalPrinters[$idx]
    }
  }
}

$targetPrinter = $selected.Name
Write-Host ""
Write-Host "  Selected Thermal Printer: $targetPrinter (Port: $($selected.PortName))" -ForegroundColor Green

# Warn if offline and try clearing paused status
if ($selected.WorkOffline) {
  Write-Host "  [WARN] Printer is currently marked OFFLINE in Windows! Check power/USB cable." -ForegroundColor Yellow
}
try {
  if ($selected.PrinterObj.PrinterStatus -eq 1 -or $selected.PrinterObj.WorkOffline) {
    $null = Invoke-CimMethod -InputObject $selected.PrinterObj -MethodName Resume -ErrorAction SilentlyContinue
  }
} catch {}

# ---------------------------------------------------------------------------
# 3. Disable Windows 11 Auto-Default Hijack & Set Default Printer
# ---------------------------------------------------------------------------
Write-Host ""
Write-Host "[3/5] Locking Windows Default Printer (preventing Microsoft Print to PDF hijack)..." -ForegroundColor Cyan

if (-not $isNonInteractive) {
  try {
    $winKey = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows'
    if (Test-Path $winKey) {
      Set-ItemProperty -Path $winKey -Name 'LegacyDefaultPrinterMode' -Type DWord -Value 1 -Force -ErrorAction SilentlyContinue
      Write-Host "  [OK] Disabled 'Let Windows manage my default printer' (LegacyDefaultPrinterMode = 1)" -ForegroundColor Green
    }
  } catch {}

  try {
    $res = Invoke-CimMethod -InputObject $selected.PrinterObj -MethodName SetDefaultPrinter -ErrorAction Stop
    Write-Host "  [OK] Windows Default Printer set to: $targetPrinter" -ForegroundColor Green
  } catch {
    try {
      $wsh = New-Object -ComObject WScript.Network
      $wsh.SetDefaultPrinter($targetPrinter)
      Write-Host "  [OK] Windows Default Printer set to: $targetPrinter" -ForegroundColor Green
    } catch {
      Write-Host "  [WARN] Could not change Windows Default Printer: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
} else {
  Write-Host "  [AUTO-DIAG] Skipped modifying Windows system default printer in diagnostic mode." -ForegroundColor DarkGray
}

# Helper to persist printerName + printEngine + drawerProfile to both Hafsa userData dirs
function Save-HafsaDesktopPrinterConfig {
  param(
    [string]$PrinterName,
    [string]$DrawerProfile = 'strong_100ms',
    [string]$PrintEngine = 'auto'
  )
  $dirs = @(
    (Join-Path $roamingRoot 'hafsa-roastery'),
    (Join-Path $roamingRoot 'Hafsa Roastery POS')
  )
  foreach ($d in $dirs) {
    if (-not (Test-Path $d)) {
      New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
    $cfgPath = Join-Path $d 'desktop-config.json'
    $obj = [ordered]@{}
    if (Test-Path $cfgPath) {
      try {
        $raw = Get-Content -Path $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($prop in $raw.PSObject.Properties) {
          $obj[$prop.Name] = $prop.Value
        }
      } catch {}
    }
    $obj['printerName'] = $PrinterName
    $obj['printEngine'] = $PrintEngine
    $obj['drawerProfile'] = $DrawerProfile
    $json = ($obj | ConvertTo-Json -Depth 10)
    [System.IO.File]::WriteAllText($cfgPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "  [OK] Saved to $cfgPath (printerName=$PrinterName, drawerProfile=$DrawerProfile)" -ForegroundColor Green
  }
}

Write-Host ""
Write-Host "[4/5] Binding thermal printer inside Hafsa Roastery POS config..." -ForegroundColor Cyan
Save-HafsaDesktopPrinterConfig -PrinterName $targetPrinter -DrawerProfile 'strong_100ms' -PrintEngine 'auto'

# ---------------------------------------------------------------------------
# 5. Live Cash Drawer Kick Testing (WinSpool RAW + GDI Driver Fallback)
# ---------------------------------------------------------------------------
Write-Host ""
Write-Host "[5/5] Testing cash drawer kick pulses on [$targetPrinter]..." -ForegroundColor Cyan

if ($isNonInteractive) {
  Write-Host "  [AUTO-DIAG] Skipping live physical pulse send in non-interactive test mode." -ForegroundColor DarkGray
  Write-Host "  [OK] Script syntax, printer discovery, and config persistence verified." -ForegroundColor Green
  exit 0
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class HafsaDrawerRepairHelper {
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

  public static string SendRaw(string printerName, byte[] data) {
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
        IntPtr ptr = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, ptr, data.Length);
          int written;
          bool ok = WritePrinter(hPrinter, ptr, data.Length, out written);
          int err = ok ? 0 : Marshal.GetLastWin32Error();
          EndPagePrinter(hPrinter);
          if (!ok || written != data.Length) {
            return "WRITE_FAILED:" + err + ":" + written + "/" + data.Length;
          }
          return "OK";
        } finally {
          Marshal.FreeCoTaskMem(ptr);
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

function Send-GdiBlankDrawerJob {
  param([string]$PrinterName)
  try {
    Add-Type -AssemblyName System.Drawing
    $doc = New-Object System.Drawing.Printing.PrintDocument
    $doc.PrinterSettings.PrinterName = $PrinterName
    $doc.DocumentName = "Hafsa Drawer Driver Trigger"
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    $doc.add_PrintPage({
      param($sender, $e)
      $e.HasMorePages = $false
    })
    $doc.Print()
    $doc.Dispose()
    return "OK"
  } catch {
    return "GDI_FAILED:" + $_.Exception.Message
  }
}

$profiles = @(
  @{ Id = 'strong_100ms';     SaveAs = 'strong_100ms';     Label = '1) Pure Pin 2 Signed-Safe 120ms (1B 70 00 3C 78 — NO Reset)';      Hex = '1B,70,00,3C,78' },
  @{ Id = 'pin5_signed';      SaveAs = 'strong_100ms';     Label = '2) Pure Pin 5 Signed-Safe 120ms (1B 70 01 3C 78 — NO Reset)';      Hex = '1B,70,01,3C,78' },
  @{ Id = 'pin2_epson_fa';    SaveAs = 'max_200ms';        Label = '3) Classic Epson Pin 2 (1B 70 00 32 FA — 100ms/500ms)';           Hex = '1B,70,00,32,FA' },
  @{ Id = 'pin5_epson_fa';    SaveAs = 'max_200ms';        Label = '4) Classic Epson Pin 5 (1B 70 01 32 FA — 100ms/500ms)';           Hex = '1B,70,01,32,FA' },
  @{ Id = 'pin2_max_200ms';   SaveAs = 'max_200ms';        Label = '5) Maximum 200ms Pin 2+5 (1B 70 00 64 78 + 01 64 78)';             Hex = '1B,70,00,64,78,1B,70,01,64,78' },
  @{ Id = 'realtime_dle';     SaveAs = 'max_200ms';        Label = '6) Real-Time DLE DC4 400ms + ASCII Pin 2 (10 14 01 00 04)';        Hex = '10,14,01,00,04,10,14,01,01,04,1B,70,30,32,78' },
  @{ Id = 'driver_blank_job'; SaveAs = 'driver_blank_job'; Label = '7) Windows Printer Driver Trigger (Printer Properties Cash Drawer)'; Hex = '' }
)

$workingProfile = $null
foreach ($prof in $profiles) {
  Write-Host ""
  Write-Host "  --> Sending test [$($prof.Id)]: $($prof.Label)" -ForegroundColor Yellow
  if ($prof.Hex) {
    [byte[]]$bytes = @($prof.Hex.Split(',') | ForEach-Object { [Convert]::ToByte($_.Trim(), 16) })
    $status = [HafsaDrawerRepairHelper]::SendRaw($targetPrinter, $bytes)
  } else {
    $status = Send-GdiBlankDrawerJob -PrinterName $targetPrinter
  }

  if ($status -eq 'OK') {
    Write-Host "      Command accepted by Windows Spooler (OK)." -ForegroundColor Green
  } else {
    Write-Host "      Driver returned: $status" -ForegroundColor Red
  }

  $ans = Read-Host "      Did the cash drawer OPEN? (Y = Yes / N = Try next pulse)"
  if ($ans -match '^(y|Y)') {
    $workingProfile = $prof.SaveAs
    Write-Host "      [MATCH!] Winning pulse: $($prof.Id) -> saving profile [$workingProfile]" -ForegroundColor Green
    break
  }
}

Write-Host ""
if ($workingProfile) {
  Save-HafsaDesktopPrinterConfig -PrinterName $targetPrinter -DrawerProfile $workingProfile -PrintEngine 'auto'
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  SUCCESS! Cash drawer calibrated and saved permanently." -ForegroundColor Green
  Write-Host "  Printer : $targetPrinter" -ForegroundColor White
  Write-Host "  Profile : $workingProfile" -ForegroundColor White
  Write-Host "============================================================" -ForegroundColor Green

  $restartAns = Read-Host "`nRestart Hafsa Roastery POS now so it loads the new printer immediately? (Y/N)"
  if ($restartAns -match '^(y|Y)') {
    $exePath = @(
      "$env:ProgramFiles\Hafsa Roastery POS\Hafsa Roastery POS.exe",
      "$env:LOCALAPPDATA\Programs\Hafsa Roastery POS\Hafsa Roastery POS.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    taskkill /IM "Hafsa Roastery POS.exe" /F 2>$null | Out-Null
    Start-Sleep -Seconds 1
    if ($exePath) {
      Start-Process -FilePath $exePath
      Write-Host "  [OK] Reopened Hafsa Roastery POS." -ForegroundColor Green
    }
  }
  exit 0
} else {
  Write-Host "============================================================" -ForegroundColor Yellow
  Write-Host "  Printer was saved, but drawer did not open during tests." -ForegroundColor Yellow
  Write-Host "============================================================" -ForegroundColor Yellow
  Write-Host "  Please check these 4 physical & driver items:" -ForegroundColor White
  Write-Host "  1) Cash drawer KEY lock is in the VERTICAL (unlocked/auto) position." -ForegroundColor White
  Write-Host "  2) RJ11 cable is plugged into the small [DK] port on the BACK of the thermal printer" -ForegroundColor White
  Write-Host "     (NOT the wider Ethernet/LAN port!)." -ForegroundColor White
  Write-Host "  3) Thermal printer is powered ON, paper lid CLOSED, and prints a Windows Test Page." -ForegroundColor White
  Write-Host "  4) In Windows -> Printer Properties -> Device Settings -> Cash Select / Cash Drawer," -ForegroundColor White
  Write-Host "     enable 'Cash Drawer #1 Before Printing' and click Apply." -ForegroundColor White
  exit 1
}
