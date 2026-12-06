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


FLOW_CLIPS_DIR = PROJECT_DIR / "flow_clips"


def normalize_clip_for_xfade(
    ffmpeg_exe: str, src: Path, dst: Path, dur: float, crop_mode: str = "increase", start_ss: float = 0.0
) -> Path:
    """將素材統一轉成 1920x1080 24fps yuv420p 靜音片段，供 xfade 精準串接。"""
    if crop_mode == "increase":
        vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},setsar=1,format=yuv420p"
    else:
        vf = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps={FPS},setsar=1,format=yuv420p"
    cmd = [ffmpeg_exe, "-y"]
    if start_ss > 0:
        cmd += ["-ss", f"{start_ss:.2f}"]
    cmd += [
        "-i", str(src),
        "-t", f"{dur:.2f}",
        "-vf", vf,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-an",
        str(dst),
    ]
    subprocess.run(
        cmd,
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return dst


def build_r01_three_in_one(ffmpeg_exe: str) -> Path:
    """組合電影操作延伸鏡頭 (r01_c1/c2/c3) × 真實三合一系統 UI 截圖（無重疊殘影）。"""
    out_mp4 = REAL_DIR / "r01_three_in_one.mp4"
    font = get_font(34)

    # 1. 產出單張精修版真實 UI 截圖卡片（僅使用最清晰的 image_shinyi_import.png，杜絕文字疊影）
    src = SHINYI_ASSETS / "image_shinyi_import.png"
    if not src.exists():
        raise FileNotFoundError(f"找不到三合一截圖：{src}")
    caption = "勝一訂單與排程一鍵匯入（52 廠區自動對齊）"
    canvas = Image.new("RGB", (W, H), (11, 18, 32))
    draw = ImageDraw.Draw(canvas)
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
    draw.rounded_rectangle([px - 8, py - 8, px + nw + 8, py + nh + 8], radius=16, outline=(0, 212, 255), width=4)
    canvas.paste(shot_resized, (px, py))

    bbox = draw.textbbox((0, 0), caption, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pill_w, pill_h = tw + 64, th + 28
    pill_x = (W - pill_w) // 2
    pill_y = 44
    draw.rounded_rectangle([pill_x, pill_y, pill_x + pill_w, pill_y + pill_h], radius=pill_h // 2, fill=(15, 35, 65), outline=(0, 242, 254), width=3)
    draw.text((pill_x + 32, pill_y + 12), caption, font=font, fill=(240, 250, 255))

    ui_png = WORK_DIR / "r01_ui_clean.png"
    canvas.save(ui_png, quality=95)
    ui_seg = WORK_DIR / "r01_ui_seg.mp4"
    ui_dur = 3.2
    frames = int(ui_dur * FPS)
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-loop", "1", "-i", str(ui_png),
            "-vf", (
                f"zoompan=z='min(zoom+0.0006,1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
                f"d={frames}:s={W}x{H}:fps={FPS},format=yuv420p"
            ),
            "-t", f"{ui_dur:.2f}",
            "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-an", str(ui_seg),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # 2. 準備電影操作鏡頭（r01_c1 -> 真實 UI 截圖 -> r01_c2 -> r01_c3）
    parts: list[tuple[Path, float]] = []
    c1 = FLOW_CLIPS_DIR / "r01_c1_flow.mp4"
    c2 = FLOW_CLIPS_DIR / "r01_c2_flow.mp4"
    c3 = FLOW_CLIPS_DIR / "r01_c3_flow.mp4"
    if c1.exists():
        parts.append((normalize_clip_for_xfade(ffmpeg_exe, c1, WORK_DIR / "r01_c1_norm.mp4", 3.5), 3.5))
    parts.append((ui_seg, ui_dur))
    if c2.exists():
        parts.append((normalize_clip_for_xfade(ffmpeg_exe, c2, WORK_DIR / "r01_c2_norm.mp4", 3.5), 3.5))
    if c3.exists():
        parts.append((normalize_clip_for_xfade(ffmpeg_exe, c3, WORK_DIR / "r01_c3_norm.mp4", 3.5), 3.5))

    # 3. 使用短 0.2s 轉場串接（俐落不重疊殘影）
    fade_sec = 0.20
    cmd = [ffmpeg_exe, "-y"]
    for p, _ in parts:
        cmd += ["-i", str(p)]
    fc_lines = []
    prev_lbl = "[0:v]"
    cur_t = parts[0][1]
    for i in range(1, len(parts)):
        out_lbl = "[vout]" if i == len(parts) - 1 else f"[v{i}]"
        offset = max(0.1, cur_t - fade_sec)
        fc_lines.append(f"{prev_lbl}[{i}:v]xfade=transition=fade:duration={fade_sec:.2f}:offset={offset:.2f}{out_lbl}")
        prev_lbl = out_lbl
        cur_t = offset + parts[i][1]
    fc = ";".join(fc_lines)
    if len(parts) == 1:
        shutil.copy2(parts[0][0], out_mp4)
    else:
        cmd += [
            "-filter_complex", fc + ",format=yuv420p" if False else fc,
            "-map", "[vout]",
            "-r", str(FPS),
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-an",
            str(out_mp4),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"  ✅ [r01] 已產出三合一電影操作×實機混剪：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
    return out_mp4


def build_hybrid_pair(
    ffmpeg_exe: str,
    flow_clip: Path,
    raw_demo: Path,
    out_mp4: Path,
    label: str,
    flow_sec: float = 4.5,
    raw_sec: float = 6.5,
    raw_start_ss: float = 0.0,
    fade_sec: float = 0.35,
) -> Path:
    """將電影操作延伸鏡頭 (前段) 與 Playwright 實機錄影 (後段) 以 xfade 混剪。"""
    if not flow_clip.exists():
        shutil.copy2(raw_demo, out_mp4)
        print(f"  ⚠️ [{label}] 找不到 {flow_clip.name}，保留原實機錄影")
        return out_mp4

    p1 = normalize_clip_for_xfade(ffmpeg_exe, flow_clip, WORK_DIR / f"{out_mp4.stem}_p1.mp4", flow_sec, "increase")
    p2 = normalize_clip_for_xfade(
        ffmpeg_exe, raw_demo, WORK_DIR / f"{out_mp4.stem}_p2.mp4", raw_sec, "decrease", start_ss=raw_start_ss
    )
    offset = flow_sec - fade_sec
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-i", str(p1), "-i", str(p2),
            "-filter_complex", f"[0:v][1:v]xfade=transition=fade:duration={fade_sec:.2f}:offset={offset:.2f},format=yuv420p[vout]",
            "-map", "[vout]",
            "-r", str(FPS),
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-an",
            str(out_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print(f"  ✅ [{label}] 已產出電影過場×實機混剪：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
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
    import argparse

    parser = argparse.ArgumentParser(description="產出 r01-r03 實機操作 × 電影操作混剪片段")
    parser.add_argument("--hybrid-only", action="store_true", help="略過重跑 Playwright 錄影，直接使用既有 raw 錄影與 Flow 電影鏡頭混剪")
    args = parser.parse_args()

    REAL_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    ffmpeg_exe = mv_builder.find_ffmpeg()

    print("🎬 開始產出 r01–r03 電影操作 × 實機展示混剪片段 (1920x1080 · 24fps)...")
    build_r01_three_in_one(ffmpeg_exe)

    r02_raw = REAL_DIR / "r02_playwright_raw.mp4"
    r03_raw = REAL_DIR / "r03_playwright_raw.mp4"
    if not args.hybrid_only or not r02_raw.exists():
        record_web_demo(
            ffmpeg_exe=ffmpeg_exe,
            url="https://hs-material-quarterly-report.pages.dev",
            fallback_url=Path(r"c:\GOOGLE ANGET\季年報資料\1_Web_網頁版\index.html").as_uri(),
            out_mp4=r02_raw,
            actions_fn=actions_r02_quarterly,
            label="r02 季年報",
        )
    if not args.hybrid_only or not r03_raw.exists():
        record_web_demo(
            ffmpeg_exe=ffmpeg_exe,
            url="https://education-training-pwa.pages.dev",
            fallback_url=None,
            out_mp4=r03_raw,
            actions_fn=actions_r03_sop,
            label="r03 SOP教學",
        )

    build_hybrid_pair(
        ffmpeg_exe=ffmpeg_exe,
        flow_clip=FLOW_CLIPS_DIR / "r02_c1_flow.mp4",
        raw_demo=r02_raw,
        out_mp4=REAL_DIR / "r02_quarterly_report.mp4",
        label="r02 季年報",
    )
    build_hybrid_pair(
        ffmpeg_exe=ffmpeg_exe,
        flow_clip=FLOW_CLIPS_DIR / "r03_c1_flow.mp4",
        raw_demo=r03_raw,
        out_mp4=REAL_DIR / "r03_sop_training.mp4",
        label="r03 SOP教學",
        raw_sec=6.0,
        raw_start_ss=3.0,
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
    print("✅ 3 段實機操作混剪影片與預覽截圖全部完成！")


if __name__ == "__main__":
    main()
