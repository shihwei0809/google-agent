@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>&1
if %errorlevel% neq 0 (
    echo [錯誤] 尚未安裝 Python，正在開啟下載頁面...
    start https://www.python.org/downloads/
    pause
    exit /b 1
)
echo 正在啟動優缺失巡檢記錄系統 (PWA 本機測試版)...
python run_server.py
pause
