@echo off
cd /d "%~dp0"
title Enterprise SOP Video PWA Local Server

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not found! Opening Python download page...
    start https://www.python.org/downloads/
    pause
    exit /b 1
)

python run_server.py
pause
