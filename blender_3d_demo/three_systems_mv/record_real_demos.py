"""
自動產出 r01–r03 實機操作影片（9.0s / 1920x1080 / 24fps MP4）
=================================================================
- r01_three_in_one.mp4     : 勝一三合一單產生系統真實截圖 Lanczos 銳化 + Ken Burns 微推鏡
- r02_quarterly_report.mp4 : Playwright 實機錄製 季年報智慧分析系統
- r03_sop_training.mp4     : Playwright 實機錄製 SOP 線上教學平台
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

PROJECT_DIR = Path(__file__).resolve().parent
BASE_DIR = PROJECT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import mv_builder  # noqa: E402

W, H, FPS = 1920, 1080, 24
REAL_DIR = PROJECT_DIR / "real_demos"
WORK_DIR = PROJECT_DIR / "_build_demos"
SHINYI_ASSETS = Path(r"c:\GOOGLE ANGET\勝一三合一單產生系統\manual_assets")


def get_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for fp in [
        r"C:\Windows\Fonts\msjhbd.ttc",
        r"C:\Windows\Fonts\msjh.ttc",
        r"C:\Windows\Fonts\kaiu.ttf",
    ]:
        if Path(fp).exists():
            try:
                return ImageFont.truetype(fp, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_r01_three_in_one(ffmpeg_exe: str) -> Path:
    """用勝一三合一單產生系統真實操作截圖組裝 9.0 秒平滑 Ken Burns 實機展示。"""
    out_mp4 = REAL_DIR / "r01_three_in_one.mp4"
    slides = [
        ("image_shinyi_import.png", "步驟 1｜勝一訂單與排程一鍵匯入"),
        ("image_coa.png", "步驟 2｜COA 檢驗截圖 OCR 自動辨識"),
        ("image7.png", "步驟 3｜52 廠區代號與 10-11 碼批號自動對齊"),
        ("image6.png", "步驟 4｜一鍵批次產出三合一單與修正卡"),
    ]
    seg_sec = 2.5
    fade_sec = 0.35
    font = get_font(34)
    seg_videos: list[Path] = []

    for idx, (img_name, caption) in enumerate(slides):
        src = SHINYI_ASSETS / img_name
        if not src.exists():
            raise FileNotFoundError(f"找不到三合一截圖：{src}")

        # 製作深色科技感 1920x1080 底圖 + Lanczos 高清置中截圖 + 頂部膠囊標籤
        canvas = Image.new("RGB", (W, H), (11, 18, 32))
        draw = ImageDraw.Draw(canvas)
        # 科技感格線背景
        for gx in range(0, W, 80):
            draw.line([(gx, 0), (gx, H)], fill=(18, 30, 52), width=1)
        for gy in range(0, H, 80):
            draw.line([(0, gy), (W, gy)], fill=(18, 30, 52), width=1)

        shot = Image.open(src).convert("RGB")
        max_w, max_h = 1660, 820
        ratio = min(max_w / shot.width, max_h / shot.height)
        nw, nh = int(shot.width * ratio), int(shot.height * ratio)
        shot_resized = shot.resize((nw, nh), Image.Resampling.LANCZOS)

        px = (W - nw) // 2
        py = 135 + (max_h - nh) // 2
        # 外框光暈與卡片邊框
        draw.rounded_rectangle(
            [px - 8, py - 8, px + nw + 8, py + nh + 8],
            radius=16,
            outline=(0, 212, 255),
            width=4,
        )
        canvas.paste(shot_resized, (px, py))

        # 頂部膠囊標題
        bbox = draw.textbbox((0, 0), caption, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        pill_w, pill_h = tw + 64, th + 28
        pill_x = (W - pill_w) // 2
        pill_y = 44
        draw.rounded_rectangle(
            [pill_x, pill_y, pill_x + pill_w, pill_y + pill_h],
            radius=pill_h // 2,
            fill=(15, 35, 65),
            outline=(0, 242, 254),
            width=3,
        )
        draw.text((pill_x + 32, pill_y + 12), caption, font=font, fill=(240, 250, 255))

        frame_png = WORK_DIR / f"r01_slide_{idx}.png"
        canvas.save(frame_png, quality=95)

        seg_mp4 = WORK_DIR / f"r01_seg_{idx}.mp4"
        frames = int(seg_sec * FPS)
        # Ken Burns 微推鏡 (1.00 -> 1.05)
        vf = (
            f"zoompan=z='min(zoom+0.0008,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d={frames}:s={W}x{H}:fps={FPS},format=yuv420p"
        )
        subprocess.run(
            [
                ffmpeg_exe, "-y", "-loop", "1", "-i", str(frame_png),
                "-vf", vf, "-t", f"{seg_sec:.2f}",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18", str(seg_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        seg_videos.append(seg_mp4)

    # xfade 串接 4 段 -> 取精準 9.00 秒
    cmd = [ffmpeg_exe, "-y"]
    for sv in seg_videos:
        cmd += ["-i", str(sv)]
    off1 = seg_sec - fade_sec
    off2 = off1 + (seg_sec - fade_sec)
    off3 = off2 + (seg_sec - fade_sec)
    fc = (
        f"[0:v][1:v]xfade=transition=fade:duration={fade_sec}:offset={off1:.2f}[v01];"
        f"[v01][2:v]xfade=transition=fade:duration={fade_sec}:offset={off2:.2f}[v02];"
        f"[v02][3:v]xfade=transition=fade:duration={fade_sec}:offset={off3:.2f},format=yuv420p[vout]"
    )
    cmd += [
        "-filter_complex", fc,
        "-map", "[vout]",
        "-t", "9.00",
        "-r", str(FPS),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"  ✅ [r01] 已產出三合一實機截圖動效：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
    return out_mp4


def inject_demo_cursor(page) -> None:
    """注入醒目的青色發光模擬游標，讓瀏覽器錄影更具實操臨場感。"""
    page.evaluate(
        """
        () => {
            if (document.getElementById('mv-demo-cursor')) return;
            const c = document.createElement('div');
            c.id = 'mv-demo-cursor';
            Object.assign(c.style, {
                position: 'fixed', left: '960px', top: '540px',
                width: '26px', height: '26px', borderRadius: '50%',
                background: 'rgba(0, 242, 254, 0.85)',
                border: '3px solid #ffffff',
                boxShadow: '0 0 18px rgba(0, 242, 254, 0.95)',
                pointerEvents: 'none', zIndex: '999999',
                transform: 'translate(-50%, -50%)',
                transition: 'transform 0.12s ease'
            });
            document.body.appendChild(c);
            document.addEventListener('mousemove', (e) => {
                c.style.left = e.clientX + 'px';
                c.style.top = e.clientY + 'px';
            });
            document.addEventListener('mousedown', () => {
                c.style.transform = 'translate(-50%, -50%) scale(0.75)';
            });
            document.addEventListener('mouseup', () => {
                c.style.transform = 'translate(-50%, -50%) scale(1)';
            });
        }
        """
    )


def dismiss_pwa_banners(page) -> None:
    for txt in ["稍後", "關閉", "我知道了", "Later"]:
        try:
            btn = page.locator(f"button:has-text('{txt}')").first
            if btn.is_visible(timeout=600):
                btn.click(force=True)
                time.sleep(0.3)
        except Exception:
            pass


def smooth_move_and_scroll(page, x: int, y: int, scroll_y: int | None = None, steps: int = 18) -> None:
    page.mouse.move(x, y, steps=steps)
    if scroll_y is not None:
        page.evaluate(f"window.scrollTo({{top: {scroll_y}, behavior: 'smooth'}})")


def record_web_demo(
    ffmpeg_exe: str,
    url: str,
    fallback_url: str | None,
    out_mp4: Path,
    actions_fn,
    label: str,
) -> Path:
    raw_dir = WORK_DIR / f"pw_{out_mp4.stem}"
    if raw_dir.exists():
        shutil.rmtree(raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = None
        for ch in ("chrome", "msedge", None):
            try:
                kw = {"headless": True}
                if ch:
                    kw["channel"] = ch
                browser = p.chromium.launch(**kw)
                break
            except Exception:
                continue
        if browser is None:
            raise RuntimeError("無法啟動 Chrome / Edge / Chromium 進行錄影")
        context = browser.new_context(
            viewport={"width": W, "height": H},
            record_video_dir=str(raw_dir),
            record_video_size={"width": W, "height": H},
            device_scale_factor=1,
        )
        page = context.new_page()
        loaded = False
        try:
            page.goto(url, wait_until="networkidle", timeout=20000)
            loaded = True
        except Exception as exc:
            print(f"  [提示] {label} 主網址連線慢或失敗 ({exc})，嘗試備援網址...")
            if fallback_url:
                page.goto(fallback_url, wait_until="domcontentloaded", timeout=15000)
                loaded = True
        if not loaded:
            raise RuntimeError(f"{label} 無法載入頁面")

        time.sleep(1.2)
        dismiss_pwa_banners(page)
        inject_demo_cursor(page)
        actions_fn(page)
        time.sleep(0.6)

        video_path = Path(page.video.path())
        context.close()
        browser.close()

    # 去頭 1.6s (略過初期載入與關閉橫幅瞬間)，轉成精準 9.0 秒 1920x1080 24fps MP4
    subprocess.run(
        [
            ffmpeg_exe, "-y",
            "-ss", "1.6",
            "-i", str(video_path),
            "-t", "9.00",
            "-vf", f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps={FPS},format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-an",
            str(out_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print(f"  ✅ [{label}] 已產出 Playwright 實機錄影：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
    return out_mp4


def actions_r02_quarterly(page) -> None:
    # 1. 首頁 KPI 瀏覽 + 往下捲動看圖表
    smooth_move_and_scroll(page, 520, 320, scroll_y=0, steps=15)
    time.sleep(1.5)
    smooth_move_and_scroll(page, 960, 520, scroll_y=480, steps=20)
    time.sleep(2.2)

    # 2. 嘗試點擊「倉庫」/「棧板」頁籤切換雙軌報表
    clicked_tab = False
    for kw in ["倉庫棧板", "倉庫", "棧板", "異常", "PPT"]:
        try:
            btn = page.locator(f"button:has-text('{kw}'), a:has-text('{kw}')").first
            if btn.is_visible(timeout=800):
                box = btn.bounding_box()
                if box:
                    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=16)
                    time.sleep(0.35)
                btn.click(force=True)
                clicked_tab = True
                break
        except Exception:
            pass
    time.sleep(2.4 if clicked_tab else 1.8)

    # 3. 再往下看明細或回到頂端找「匯出 PPT」按鈕停留
    smooth_move_and_scroll(page, 1180, 420, scroll_y=220, steps=18)
    time.sleep(1.8)
    for kw in ["匯出 PPT", "匯出", "PPT"]:
        try:
            btn = page.locator(f"button:has-text('{kw}')").first
            if btn.is_visible(timeout=700):
                box = btn.bounding_box()
                if box:
                    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=15)
                    break
        except Exception:
            pass
    time.sleep(2.2)


def actions_r03_sop(page) -> None:
    # 1. 瀏覽 SOP 平台首頁清單，點開第一份教材卡片
    smooth_move_and_scroll(page, 420, 360, scroll_y=0, steps=15)
    time.sleep(1.8)

    clicked_doc = False
    for sel in [
        "button:has-text('調撥')",
        "button:has-text('地磅')",
        "button:has-text('出貨')",
        "aside button",
        "main button",
        "[role='button']",
    ]:
        try:
            cand = page.locator(sel).first
            if cand.is_visible(timeout=900):
                box = cand.bounding_box()
                if box and box["width"] > 40:
                    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=16)
                    time.sleep(0.3)
                    cand.click(force=True)
                    clicked_doc = True
                    break
        except Exception:
            pass
    time.sleep(2.4 if clicked_doc else 1.8)

    # 2. 向下捲動展示圖文與標註
    smooth_move_and_scroll(page, 840, 520, scroll_y=420, steps=20)
    time.sleep(2.4)

    # 3. 尋找 AI 助教 / 提問框或標註按鈕高亮展示
    for sel in [
        "textarea",
        "input[placeholder*='問']",
        "input[placeholder*='AI']",
        "button:has-text('AI')",
        "button:has-text('標註')",
    ]:
        try:
            el = page.locator(sel).first
            if el.is_visible(timeout=700):
                box = el.bounding_box()
                if box:
                    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=15)
                    el.click(force=True)
                    if sel in ("textarea", "input[placeholder*='問']", "input[placeholder*='AI']"):
                        page.keyboard.type("請問這一步要注意什麼？", delay=45)
                    break
        except Exception:
            pass
    time.sleep(2.4)


def main() -> None:
    REAL_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    ffmpeg_exe = mv_builder.find_ffmpeg()

    print("🎬 開始產出 r01–r03 實機操作片段 (1920x1080 · 9.0s)...")
    build_r01_three_in_one(ffmpeg_exe)
    record_web_demo(
        ffmpeg_exe=ffmpeg_exe,
        url="https://hs-material-quarterly-report.pages.dev",
        fallback_url=Path(r"c:\GOOGLE ANGET\季年報資料\1_Web_網頁版\index.html").as_uri(),
        out_mp4=REAL_DIR / "r02_quarterly_report.mp4",
        actions_fn=actions_r02_quarterly,
        label="r02 季年報",
    )
    record_web_demo(
        ffmpeg_exe=ffmpeg_exe,
        url="https://education-training-pwa.pages.dev",
        fallback_url=None,
        out_mp4=REAL_DIR / "r03_sop_training.mp4",
        actions_fn=actions_r03_sop,
        label="r03 SOP教學",
    )

    # 抽取 t=4.5s 預覽圖供檢查
    verify_dir = PROJECT_DIR / "_verify"
    verify_dir.mkdir(parents=True, exist_ok=True)
    for name in ["r01_three_in_one.mp4", "r02_quarterly_report.mp4", "r03_sop_training.mp4"]:
        mp4 = REAL_DIR / name
        jpg = verify_dir / f"{mp4.stem}_preview.jpg"
        subprocess.run(
            [ffmpeg_exe, "-y", "-ss", "4.5", "-i", str(mp4), "-frames:v", "1", "-q:v", "2", str(jpg)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    print("✅ 3 段實機操作影片與預覽截圖全部完成！")


if __name__ == "__main__":
    main()
