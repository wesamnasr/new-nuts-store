@echo off
chcp 65001 >nul
title Hafsa Roastery POS - Disable Windows Auto Startup
setlocal EnableDelayedExpansion

echo ============================================================
echo   Hafsa Roastery POS - Disable Windows Auto-Startup
echo ============================================================
echo.

echo [1/3] Removing Windows Registry startup entries...
powershell -NoProfile -Command ^
  "$paths = @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'); " ^
  "$removed = 0; " ^
  "foreach ($p in $paths) { " ^
  "  if (Test-Path $p) { " ^
  "    $props = (Get-ItemProperty -Path $p -ErrorAction SilentlyContinue).PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' }; " ^
  "    foreach ($prop in $props) { " ^
  "      $n = [string]$prop.Name; $v = [string]$prop.Value; " ^
  "      if ($n -match 'hafsa' -or $v -match 'hafsa') { " ^
  "        try { Remove-ItemProperty -Path $p -Name $n -Force -ErrorAction Stop; Write-Host ('  - Removed: ' + $p + ' -> ' + $n); $removed++ } catch {} " ^
  "      } " ^
  "    } " ^
  "  } " ^
  "}; " ^
  "if ($removed -eq 0) { Write-Host '  - No Hafsa startup Registry entries found.' }"

echo.
echo [2/3] Checking Windows Startup folders for shortcuts...
for %%D in (
  "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
  "%ProgramData%\Microsoft\Windows\Start Menu\Programs\Startup"
) do (
  if exist "%%~D" (
    for %%F in ("%%~D\*Hafsa*" "%%~D\*hafsa*") do (
      if exist "%%~F" (
        del /f /q "%%~F" >nul 2>&1
        if not exist "%%~F" echo   - Removed shortcut: %%~nxF
      )
    )
  )
)

echo.
echo [3/3] Locking openAtLogin=false in Hafsa desktop config...
powershell -NoProfile -Command ^
  "$dirs = @((Join-Path $env:APPDATA 'hafsa-roastery'), (Join-Path $env:APPDATA 'Hafsa Roastery POS')); " ^
  "foreach ($d in $dirs) { " ^
  "  if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }; " ^
  "  $cfgPath = Join-Path $d 'desktop-config.json'; " ^
  "  $obj = [ordered]@{}; " ^
  "  if (Test-Path $cfgPath) { " ^
  "    try { " ^
  "      $raw = Get-Content -Path $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json; " ^
  "      foreach ($p in $raw.PSObject.Properties) { $obj[$p.Name] = $p.Value } " ^
  "    } catch {} " ^
  "  }; " ^
  "  $obj['openAtLogin'] = $false; " ^
  "  $json = ($obj | ConvertTo-Json -Depth 10); " ^
  "  [System.IO.File]::WriteAllText($cfgPath, $json, (New-Object System.Text.UTF8Encoding($false))); " ^
  "  Write-Host ('  - Updated: ' + $cfgPath + ' (openAtLogin = false)') " ^
  "}"

echo.
echo ============================================================
echo   DONE - Hafsa Roastery POS will no longer start with Windows.
echo ============================================================
if "%HAFSA_NO_PAUSE%"=="" pause
exit /b 0
