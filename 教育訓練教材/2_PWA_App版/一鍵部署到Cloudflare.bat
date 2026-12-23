@echo off
chcp 65001 >nul
title Cloudflare PWA Deploy
color 0B
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "setup_env.ps1"
pause
