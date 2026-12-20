@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================================
echo   資材 OCAP 異常通報與常態化分析系統 (PWA 本機 HTTPS 版)
echo ========================================================

python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [錯誤] 尚未安裝 Python，正在開啟下載頁面...
    start https://www.python.org/downloads/
    pause
    exit /b 1
)

python -c "import cryptography" >nul 2>&1
if %errorlevel% neq 0 (
    echo [安裝] 正在安裝 cryptography 以支援區網自簽 HTTPS...
    python -m pip install cryptography
)

if not exist "data" mkdir data
python run_server.py
pause
