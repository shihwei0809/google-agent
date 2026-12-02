@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
echo ========================================================================
echo   鴻勝數位三核心（三合一 x 季年報 x SOP線上教學）1080p MV 一鍵重組
echo ========================================================================
echo.
python -u three_systems_mv\build_three_systems_mv.py
echo.
if %errorlevel% equ 0 (
    echo [完成] 已產出：three_systems_mv\鴻勝數位三核心_介紹MV_1080p.mp4
    explorer /select,"%~dp0鴻勝數位三核心_介紹MV_1080p.mp4"
) else (
    echo [錯誤] 合成失敗，請檢查上方訊息。
)
pause
