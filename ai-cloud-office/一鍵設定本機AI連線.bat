@echo off
chcp 65001 >nul
powershell -ExecutionPolicy Bypass -File "%~dp0一鍵設定本機AI連線.ps1"
pause
