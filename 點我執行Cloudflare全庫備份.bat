@echo off
chcp 65001 >nul
powershell -ExecutionPolicy Bypass -File "C:\GOOGLE ANGET\scripts\backup_cloudflare_all.ps1"
echo.
pause
