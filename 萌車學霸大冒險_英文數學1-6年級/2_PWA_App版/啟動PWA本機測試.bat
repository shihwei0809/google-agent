@echo off
cd /d "%~dp0"
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not found. Opening python.org...
    start https://www.python.org/downloads/
    pause
    exit /b 1
)
python run_server.py
pause
