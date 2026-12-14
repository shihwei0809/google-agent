@echo off
chcp 65001 >nul
cd /d "%~dp0"
python --version >nul 2>&1 || (
    echo [ERROR] Python not found. Opening download page...
    start https://www.python.org/downloads/
    pause
    exit /b 1
)
python run_server.py
pause
