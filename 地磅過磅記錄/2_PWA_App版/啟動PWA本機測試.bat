@echo off
cd /d "%~dp0"
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed. Please use 1_Web_網頁版\地磅過磅系統.html directly without Python.
    pause
    exit /b 1
)
python "%~dp0run_server.py"
pause
