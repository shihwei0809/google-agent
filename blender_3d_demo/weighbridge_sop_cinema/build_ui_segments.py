"""將 ui_burst/ 20 張連續操作截圖合成 1.5–2.5 秒高節奏 UI 教學片段（1920x1080 30fps）

特色：
- 自動將局部卡片截圖置中放置於深色科技漸層桌面背景＋圓角陰影卡片框內（不會被硬拉伸變形）
- 支援前後狀態圖瞬間切換＋滑鼠游標移動＋點擊縮放波紋（Click Ripple）
- 輸出至 ui_segments/ 供後續與 Veo 實景、BreezyVoice 旁白與 Flow Music 混剪
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
BURST_DIR = BASE_DIR / "ui_burst"
SEG_DIR = BASE_DIR / "ui_segments"
TMP_FRAMES_DIR = BASE_DIR / "_ui_tmp_frames"

W, H = 1920, 1080
FPS = 30


def make_bg() -> Image.Image:
    """建立 1920x1080 深藍灰質感桌面背景"""
    bg = Image.new("RGB", (W, H), (15, 23, 42))
    draw = ImageDraw.Draw(bg)
    # 微妙斜向光暈層
    for r in range(600, 0, -25):
        alpha_step = int(18 * (1 - r / 600))
        color = (15 + alpha_step, 23 + alpha_step * 2, 42 + alpha_step * 3)
        draw.ellipse([W // 2 - r * 2, H // 2 - r, W // 2 + r * 2, H // 2 + r], fill=color)
    return bg


BG_BASE = make_bg()


def fit_card_on_canvas(img_path: Path, zoom: float = 1.0, pad: int = 44) -> Image.Image:
    """將任意尺寸 UI 截圖等比放進圓角陰影桌面卡片中（1920x1080）"""
    src = Image.open(img_path).convert("RGBA")
    max_w = W - pad * 2
    max_h = H - pad * 2
    scale = min(max_w / src.width, max_h / src.height) * zoom
    nw = max(1, int(src.width * scale))
    nh = max(1, int(src.height * scale))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)

    # 圓角遮罩
    radius = 18
    mask = Image.new("L", (nw, nh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, nw - 1, nh - 1], radius=radius, fill=255)

    canvas = BG_BASE.copy().convert("RGBA")
    x = (W - nw) // 2
    y = (H - nh) // 2

    # 柔和陰影
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [x + 6, y + 12, x + nw + 6, y + nh + 12],
        radius=radius,
        fill=(0, 0, 0, 145),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    canvas.alpha_composite(shadow)

    card = Image.new("RGBA", (nw, nh), (255, 255, 255, 255))
    card.paste(resized, (0, 0), mask)
    canvas.paste(card, (x, y), mask)
    return canvas.convert("RGB")


def draw_cursor_and_ripple(frame: Image.Image, cx: int, cy: int, ripple_t: float | None = None) -> Image.Image:
    """在畫面上繪製乾淨白色箭頭游標與點擊擴散波紋"""
    out = frame.convert("RGBA")
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)

    if ripple_t is not None and 0.0 <= ripple_t <= 1.0:
        rad = int(12 + 46 * ripple_t)
        alpha = int(210 * (1.0 - ripple_t))
        d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=(56, 189, 248, alpha), width=4)
        rad2 = int(6 + 24 * ripple_t)
        d.ellipse([cx - rad2, cy - rad2, cx + rad2, cy + rad2], fill=(56, 189, 248, alpha // 3))

    # 箭頭游標（帶深色外框確保白底/深底都清晰）
    pts = [
        (cx, cy),
        (cx, cy + 28),
        (cx + 8, cy + 22),
        (cx + 15, cy + 34),
        (cx + 20, cy + 31),
        (cx + 13, cy + 19),
        (cx + 22, cy + 19),
    ]
    d.polygon(pts, fill=(255, 255, 255, 255), outline=(15, 23, 42, 255))
    out.alpha_composite(overlay)
    return out.convert("RGB")


def ease_in_out(t: float) -> float:
    return t * t * (3.0 - 2.0 * t)


def render_transition_clip(
    seg_id: str,
    before_img: Path,
    after_img: Path | None,
    duration_sec: float,
    cursor_from: tuple[int, int],
    cursor_to: tuple[int, int],
    click_at: float = 0.45,
    zoom_start: float = 0.96,
    zoom_end: float = 1.02,
) -> Path:
    """輸出單段短切 UI 動畫（游標滑動 → 點擊波紋 → 切換至 after_img）"""
    SEG_DIR.mkdir(parents=True, exist_ok=True)
    seg_frames = TMP_FRAMES_DIR / seg_id
    if seg_frames.exists():
        for f in seg_frames.glob("*.jpg"):
            f.unlink()
    seg_frames.mkdir(parents=True, exist_ok=True)

    total_frames = max(15, int(round(duration_sec * FPS)))
    click_frame = int(total_frames * click_at)

    # 先快取 3 個 zoom 階或直接每幀插值（因為數量少，快取基底圖後 crop/resize 極快）
    base_before = fit_card_on_canvas(before_img, zoom=1.0)
    base_after = fit_card_on_canvas(after_img, zoom=1.0) if after_img else base_before

    for i in range(total_frames):
        t = i / max(1, total_frames - 1)
        z = zoom_start + (zoom_end - zoom_start) * ease_in_out(t)
        src = base_before if i < click_frame else base_after

        if abs(z - 1.0) > 1e-3:
            cw = int(W / z)
            ch = int(H / z)
            x0 = max(0, (W - cw) // 2)
            y0 = max(0, (H - ch) // 2)
            frame = src.crop((x0, y0, x0 + cw, y0 + ch)).resize((W, H), Image.Resampling.BILINEAR)
        else:
            frame = src.copy()

        # 游標在 click_frame 前移動到位，click_frame 後顯示點擊波紋
        move_t = min(1.0, i / max(1, click_frame))
        e_move = ease_in_out(move_t)
        cx = int(cursor_from[0] + (cursor_to[0] - cursor_from[0]) * e_move)
        cy = int(cursor_from[1] + (cursor_to[1] - cursor_from[1]) * e_move)

        ripple_t = None
        if click_frame <= i < click_frame + int(0.35 * FPS):
            ripple_t = (i - click_frame) / max(1, int(0.35 * FPS))

        frame = draw_cursor_and_ripple(frame, cx, cy, ripple_t)
        frame.save(seg_frames / f"f_{i:04d}.jpg", quality=92)

    out_mp4 = SEG_DIR / f"{seg_id}.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(seg_frames / "f_%04d.jpg"),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"  [UI] ✅ {out_mp4.name} ({duration_sec:.1f}s, {out_mp4.stat().st_size:,} bytes)", flush=True)
    return out_mp4


def main() -> None:
    specs = [
        ("s02_overview", "s02_01_overview_top.png", "s02_02_kpi_header.png", 2.0, (420, 260), (960, 220), 0.55, 0.94, 1.00),
        ("s03_t100_import", "s03_01_t100_before.png", "s03_02_t100_loaded_3days.png", 2.0, (480, 260), (640, 310), 0.40, 0.97, 1.02),
        ("s04_t100_filter", "s03_02_t100_loaded_3days.png", "s04_01_t100_filter_all.png", 2.0, (640, 310), (880, 310), 0.40, 0.98, 1.03),
        ("s05_general", "s05_01_mode_general.png", "s05_02_general_filled.png", 2.0, (460, 420), (1120, 620), 0.40, 0.97, 1.02),
        ("s07_drop_in", "s07_01_drop_tank_hint.png", "s07_02_drop_filled.png", 1.8, (540, 520), (1180, 660), 0.42, 0.97, 1.02),
        ("s07b_drop_saved", "s07_02_drop_filled.png", "s07_03_saved_inplant_and_warn.png", 1.8, (1180, 660), (960, 740), 0.35, 0.98, 1.01),
        ("s08_drop_checkout", "s08_01_co_drawer_open.png", "s08_02_co_new_head_warn.png", 2.5, (560, 480), (1120, 580), 0.40, 0.96, 1.03),
        ("s10_pkg_pick", "s10_01_pkg_drawer_open.png", "s10_02_pkg_pick_drawer.png", 2.0, (700, 520), (960, 560), 0.40, 0.96, 1.02),
        ("s11_pkg_expr", "s10_02_pkg_pick_drawer.png", "s11_01_pkg_expr_balanced.png", 2.5, (960, 560), (1080, 700), 0.42, 0.97, 1.03),
        ("s12_masters", "s12_01_masters_tanks.png", "s12_02_pkg_pallet_masters.png", 2.4, (540, 320), (960, 560), 0.45, 0.97, 1.02),
        # v1.1.3+：成品綁定棧板＋每板裝載數（輸入框 → 儲存 → 列表亮綠色整板徽章）
        ("s12b_pallet_bind", "s12b_01_pm_bind_preview.png", "s12b_02_pm_bind_saved.png", 2.6, (488, 411), (349, 548), 0.50, 0.97, 1.02),
        # v1.1.3+：結案抽屜整板整合預估 → 一鍵帶入預估棧板扣重
        ("s12c_combo_est", "s12c_01_combo_est.png", "s12c_02_combo_applied.png", 2.6, (1100, 860), (1623, 904), 0.55, 0.97, 1.02),
        ("s13_done_filter", "s13_01_done_date_filter.png", None, 2.0, (560, 300), (1160, 360), 0.50, 0.97, 1.03),
        ("s14_excel_erp", "s14_01_excel_export_tab.png", None, 2.5, (620, 360), (1080, 560), 0.45, 0.96, 1.03),
        ("s15_backup_warn", "s15_01_backup_warn_top.png", "s16_01_backup_banner_zoom.png", 2.2, (760, 260), (1140, 200), 0.45, 0.97, 1.02),
        ("s18_outro", "s02_01_overview_top.png", None, 2.5, (960, 540), (960, 540), 0.99, 1.02, 0.95),
    ]

    import sys as _sys
    only = set(_sys.argv[1:])  # 可指定只重建部分片段，例：python build_ui_segments.py s12b_pallet_bind s12c_combo_est
    for seg_id, b_name, a_name, dur, c_from, c_to, clk, zs, ze in specs:
        if only and seg_id not in only:
            continue
        b_path = BURST_DIR / b_name
        a_path = (BURST_DIR / a_name) if a_name else None
        render_transition_clip(seg_id, b_path, a_path, dur, c_from, c_to, clk, zs, ze)

    print(f"\nUI_SEGMENTS_DONE: 共產出 {len(specs)} 支 UI 動態片段至 {SEG_DIR}")


if __name__ == "__main__":
    main()
