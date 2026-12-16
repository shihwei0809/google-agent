@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   Outlook 365 每日信件重點整理 - Teams 推播
echo ============================================================
python outlook_daily_brief.py %*
if errorlevel 1 (
    echo [ERROR] 執行失敗，請查看 logs 資料夾內的紀錄。
    exit /b 1
)
echo [OK] 已完成重點整理並推播至 Teams！
exit /b 0
