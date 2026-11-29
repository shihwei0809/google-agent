@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
echo ========================================================================
echo   全自動執行：《雨停後的信》角色鎖定 (@RuoQing) + 360p 省點 + MV 組裝
echo ========================================================================
python -u flow_characters_runner.py --project story_30s_storyboard_studio
if errorlevel 1 (
    echo [錯誤] 執行未完成，請檢查上方訊息。
    pause
    exit /b 1
)
echo.
echo 完成！
pause
