@echo off
chcp 65001 >nul
title Hafsa Roastery POS - Cash Drawer Repair and Calibration Tool
setlocal

if not exist "%~dp0fix_cash_drawer.ps1" (
  echo [ERROR] Missing companion file: fix_cash_drawer.ps1
  echo Make sure BOTH fix_cash_drawer.bat and fix_cash_drawer.ps1 are in the same folder!
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0fix_cash_drawer.ps1"
set "EXIT_CODE=%ERRORLEVEL%"

if "%HAFSA_NO_PAUSE%"=="" (
  echo.
  pause
)
exit /b %EXIT_CODE%
