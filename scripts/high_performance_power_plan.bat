@echo off
chcp 65001 >nul
title Hafsa Roastery POS - High Performance Power Mode

echo ========================================================
echo   Hafsa Roastery POS - Activating High Performance Plan
echo ========================================================

powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c

echo.
echo Done! Windows High Performance CPU Power Plan is active.
pause
