@echo off
chcp 65001 >nul
cd /d "%~dp0\.."

echo ========================================================================
echo   《雨停後的信》30秒 MV — Storyboard Studio 版一鍵組裝與 A/B 對比
echo ========================================================================
echo.

set "CLIP_DIR=story_30s_storyboard_studio\flow_clips"
set /a FOUND=0
for %%I in (s01 s02 s03 s04 s05 s06) do (
    if exist "%CLIP_DIR%\%%I_flow.mp4" (
        echo   [OK] %%I_flow.mp4
        set /a FOUND+=1
    ) else (
        echo   [缺] %%I_flow.mp4
    )
)
echo.
echo   已偵測到 %FOUND% / 6 支 Flow 影片。
if %FOUND%==0 (
    echo   [提醒] flow_clips 內尚無影片，將嘗試使用 storyboard_frames 補位；若皆無則無法產出畫面。
)
echo.

echo [1/2] 正在組裝 1080p Storyboard Studio 版 MV...
python -u mv_builder.py --project story_30s_storyboard_studio --out "雨停後的信_30秒_Storyboard_Studio_版_MV_1080p.mp4"
if errorlevel 1 (
    echo [錯誤] MV 組裝失敗，請檢查上方訊息。
    pause
    exit /b 1
)

echo.
echo [2/2] 檢查是否可產出 A/B 左右並排對比影片...
python -u -c "import subprocess; from pathlib import Path; import mv_builder; left=Path('story_30s_demo/雨停後的信_30秒副歌故事版_MV_1080p.mp4'); right=Path('story_30s_storyboard_studio/雨停後的信_30秒_Storyboard_Studio_版_MV_1080p.mp4'); audio=Path('story_30s_storyboard_studio/audio/chorus_30s.mp3'); out=Path('story_30s_storyboard_studio/AB對比_Agent雙鎖_vs_StoryboardStudio.mp4'); assert left.exists() and right.exists() and audio.exists(), '缺少對比來源檔，略過 A/B 合成'; ff=mv_builder.find_ffmpeg(); cmd=[ff,'-y','-i',str(left),'-i',str(right),'-i',str(audio),'-filter_complex','[0:v]scale=960:540,setsar=1[l];[1:v]scale=960:540,setsar=1[r];[l][r]hstack=inputs=2[v]','-map','[v]','-map','2:a','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest',str(out)]; subprocess.run(cmd, check=True); print('✅ 已產出 A/B 對比影片:', out)"

echo.
echo 完成！
pause
