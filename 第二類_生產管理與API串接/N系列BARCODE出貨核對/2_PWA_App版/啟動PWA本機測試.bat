@echo off
chcp 65001 >nul
cd /d "%~dp0"

python --version >nul 2>&1
if errorlevel 1 (
    echo ❌ 未偵測到 Python，請先安裝 Python 3！
    start https://www.python.org/downloads/
    pause
    exit /b 1
)

echo 🚀 正在啟動 N系列 BARCODE 出貨核對 PWA 本機測試伺服器...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8080"
python run_server.py
pause
