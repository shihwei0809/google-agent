@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo ============================================================
echo   IPA 儲槽作業日報手動即時同步工具 (O 槽 -> 雲端 D1 + Teams)
echo ============================================================
echo.

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] 未偵測到 Python，請先安裝 Python 3.10+！
    start https://www.python.org/downloads/
    pause
    exit /b 1
)

python -c "import openpyxl, requests, dotenv" >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [INFO] 正在自動安裝缺少的 Python 套件...
    python -m pip install -r requirements.txt
)

echo [INFO] 正在執行今日日報同步（不等待重試，強制執行）...
python sync_tank_daily_to_ipa.py --no-retry --force
echo.
pause
