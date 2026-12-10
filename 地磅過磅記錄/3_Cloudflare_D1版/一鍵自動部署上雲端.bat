@echo off
cd /d "%~dp0"
echo ====================================================
echo   Weighbridge Log System - Cloudflare D1 Deploy
echo ====================================================
powershell -ExecutionPolicy Bypass -File "%~dp0setup_env.ps1" -InitSchema -DeployCloudflare
pause
