@echo off
cd /d "%~dp0"
title Colab T4 Voice and Lipsync Packager
echo ============================================================================
echo   Colab T4 Voice and Lipsync Packager (BreezyVoice + LatentSync)
echo ============================================================================
echo.
echo [1/3] Packing flow_clips\s01_flow.mp4 ~ s05_flow.mp4 into flow_clips_for_colab.zip ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; Compress-Archive -Path 'flow_clips\s01_flow.mp4','flow_clips\s02_flow.mp4','flow_clips\s03_flow.mp4','flow_clips\s04_flow.mp4','flow_clips\s05_flow.mp4' -DestinationPath 'flow_clips_for_colab.zip' -Force"
if errorlevel 1 (
    echo [ERROR] Failed to pack flow_clips. Check s01_flow.mp4 ~ s05_flow.mp4.
    pause
    exit /b 1
)
echo   OK: flow_clips_for_colab.zip
echo.
echo [2/3] Copying colab_t4_voice_lipsync.ipynb to current folder ...
copy /Y "..\..\.agents\skills\sop-cinema-video\templates\colab_t4_voice_lipsync.ipynb" "colab_t4_voice_lipsync.ipynb" >nul
if errorlevel 1 (
    echo [WARN] Could not copy colab_t4_voice_lipsync.ipynb automatically.
) else (
    echo   OK: colab_t4_voice_lipsync.ipynb
)
echo.
echo [3/3] Opening folder and Google Colab ...
start "" explorer "%cd%"
start "" "https://colab.research.google.com/"
echo.
echo ----------------------------------------------------------------------------
echo   4 Steps in Google Colab:
echo   1. Click File - Upload notebook - choose colab_t4_voice_lipsync.ipynb
echo   2. Runtime - Change runtime type - select T4 GPU - Run all (Ctrl+F9)
echo   3. At Cell 3 upload prompt, select BOTH:
echo      - voice_jobs.json
echo      - flow_clips_for_colab.zip
echo   4. Extract mv_voice_and_lipsync_ready.zip here, then run the rebuild bat.
echo ----------------------------------------------------------------------------
pause
