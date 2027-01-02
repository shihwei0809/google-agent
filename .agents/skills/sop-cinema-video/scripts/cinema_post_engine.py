"""
Reusable Cinema Post-Production & Voice Job Engine for `sop-cinema-video`.
Provides:
- Taiwanese Mandarin TTS text normalization (alphanumeric codes, eTag, integers, TW_BOPO)
- Voice job manifest export for Google Colab T4 (BreezyVoice / VoxCPM2)
- Full-bleed 1080p cinema Flow clip overlay (no thick presentation chrome)
- Cinema 3s push-in cover & ending clip rendering
- FFmpeg xfade + acrossfade concatenation
- FFmpeg sidechaincompress BGM auto-ducking mixer
- Gemini TTS API synthesis with Rule 10 model fallback chain
"""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFilter, ImageFont

VIDEO_W, VIDEO_H = 1920, 1080
FPS = 24

TW_BOPO: Dict[str, str] = {
    "連假": "連假[:ㄐㄧㄚ4]",
    "放假": "放假[:ㄐㄧㄚ4]",
    "請假": "請假[:ㄐㄧㄚ4]",
    "暑假": "暑假[:ㄐㄧㄚ4]",
    "寒假": "寒假[:ㄐㄧㄚ4]",
    "假期": "假[:ㄐㄧㄚ4]期",
    "假日": "假[:ㄐㄧㄚ4]日",
}

DIGITS_ZH = "零一二三四五六七八九"

GEMINI_TTS_MODELS = [
    "gemini-3.8-flash-tts",
    "gemini-3.7-flash-tts",
    "gemini-3.6-flash-tts",
    "gemini-2.5-flash-preview-tts",
]


def _find_font_path(bold: bool = False) -> str:
    candidates = (
        [
            r"C:\Windows\Fonts\msjhbd.ttc",
            r"C:\Windows\Fonts\NotoSansTC-VF.ttf",
            r"C:\Windows\Fonts\msjh.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
            "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\msjh.ttc",
            r"C:\Windows\Fonts\NotoSansTC-VF.ttf",
            r"C:\Windows\Fonts\mingliu.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
        ]
    )
    for p in candidates:
        if os.path.exists(p):
            return p
    raise FileNotFoundError("找不到繁體中文字型 (msjh.ttc / NotoSansTC / NotoSansCJK)")


_FONT_CACHE: Dict[Tuple[bool, int], ImageFont.FreeTypeFont] = {}


def _get_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    key = (bold, size)
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(_find_font_path(bold=bold), size)
    return _FONT_CACHE[key]


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> List[str]:
    lines: List[str] = []
    cur = ""
    for ch in text:
        test = cur + ch
        if draw.textlength(test, font=font) <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines


def _find_ffprobe(ffmpeg_exe: str) -> Optional[str]:
    import shutil

    probe = shutil.which("ffprobe")
    if probe:
        return probe
    cand = Path(ffmpeg_exe).with_name("ffprobe.exe" if os.name == "nt" else "ffprobe")
    return str(cand) if cand.exists() else None


def probe_duration(ffmpeg_exe: str, media_path: Path) -> float:
    ffprobe = _find_ffprobe(ffmpeg_exe)
    if ffprobe:
        out = subprocess.check_output(
            [
                ffprobe,
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(media_path),
            ],
            text=True,
        ).strip()
        if out:
            return max(0.2, float(out))
    return 5.0


def probe_has_audio(ffmpeg_exe: str, media_path: Path) -> bool:
    ffprobe = _find_ffprobe(ffmpeg_exe)
    if not ffprobe:
        return True
    out = subprocess.check_output(
        [
            ffprobe,
            "-v",
            "error",
            "-select_streams",
            "a",
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
            str(media_path),
        ],
        text=True,
    ).strip()
    return bool(out)


def int_zh(n: int) -> str:
    """Convert non-negative integer into natural Taiwanese Mandarin reading."""
    if n < 0:
        return "負" + int_zh(-n)
    if n < 10:
        return DIGITS_ZH[n]
    if n < 100:
        t, o = divmod(n, 10)
        return ("" if t == 1 else DIGITS_ZH[t]) + "十" + (DIGITS_ZH[o] if o else "")
    if n < 1000:
        h, r = divmod(n, 100)
        if r == 0:
            return DIGITS_ZH[h] + "百"
        if r < 10:
            return DIGITS_ZH[h] + "百零" + DIGITS_ZH[r]
        if r < 20:
            return DIGITS_ZH[h] + "百一" + int_zh(r)
        return DIGITS_ZH[h] + "百" + int_zh(r)
    return "".join(DIGITS_ZH[int(c)] for c in str(n))


def normalize_tw_tts_text(text: str) -> str:
    """Normalize SOP codes, English abbreviations, digits, and TW polyphones for TTS."""
    out = text.strip()

    # 1. Replace standard alphanumeric SOP expense/tax codes first
    code_map = {
        r"\bA01\b": "A零一",
        r"\bA05\b": "A零五",
        r"\bA06\b": "A零六",
        r"\bA07\b": "A零七",
        r"\bT01\b": "T零一",
        r"\bT02\b": "T零二",
        r"\bT04\b": "T零四",
        r"\bT05\b": "T零五",
    }
    for pat, rep in code_map.items():
        out = re.sub(pat, rep, out, flags=re.IGNORECASE)

    # Generic zero-padded single letter + 2 digits like B03 -> B零三
    out = re.sub(
        r"\b([A-Za-z])0([0-9])\b",
        lambda m: f"{m.group(1).upper()}零{DIGITS_ZH[int(m.group(2))]}",
        out,
    )

    # 2. Brand / system abbreviations commonly mispronounced by Chinese TTS
    out = re.sub(r"\be[- ]?Tag\b", "一Tag", out, flags=re.IGNORECASE)
    out = re.sub(r"\bBPM\b", "B P M", out)
    out = re.sub(r"\bEPM\b", "E P M", out)
    out = re.sub(r"\bPDF\b", "P D F", out, flags=re.IGNORECASE)
    out = re.sub(r"\bKey\s*入\b", "鍵入", out, flags=re.IGNORECASE)
    out = re.sub(r"\bKey\b", "鍵入", out, flags=re.IGNORECASE)

    # 3. Convert integer literals to Chinese words while preserving [:bopomofo] tags
    out = re.sub(
        r"\[:[^\]]*\]|\d+",
        lambda m: m.group(0) if m.group(0).startswith("[") else int_zh(int(m.group(0))),
        out,
    )

    # 4. Apply Taiwan bopomofo disambiguation safely
    for word, tagged in TW_BOPO.items():
        if tagged not in out:
            out = out.replace(word, tagged)

    # 5. Clean punctuation that causes unnatural pauses in TTS
    out = out.replace("……", "，").replace("——", "，").replace("～", "！")
    return re.sub(r"\s{2,}", " ", out).strip()


def export_voice_jobs_json(
    shots: List[dict],
    out_path: Path,
    project_name: str,
    default_voice_design: str = "一位親切專業的台灣職場講師，聲音自然清亮、吐字清晰、節奏明快",
    default_engine: str = "BreezyVoice",
    seeds: int = 3,
) -> Path:
    """Export normalized voice job specification JSON for Colab T4 voice cloning."""
    jobs = []
    for shot in shots:
        raw_text = (shot.get("narration") or "").strip()
        if not raw_text:
            continue
        jobs.append(
            {
                "name": shot["id"],
                "title": shot.get("title", shot["id"]),
                "text": normalize_tw_tts_text(raw_text),
                "raw_text": raw_text,
            }
        )
    payload = {
        "project": project_name,
        "default_engine": default_engine,
        "seeds": seeds,
        "ref_audio": "ref.wav",
        "ref_text": "",
        "voice_design": default_voice_design,
        "jobs": jobs,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def extract_first_url(text: str) -> Optional[str]:
    """Extract the first http(s) URL from text for automatic QR code generation."""
    if not text:
        return None
    m = re.search(r"https?://[^\s\u4e00-\u9fff）)》」』】、，。]+", text)
    return m.group(0).rstrip(".,;:") if m else None


def make_qr_card(
    url: str,
    qr_size: int = 210,
    caption: str = "手機掃碼立即連線",
    accent: Tuple[int, int, int] = (45, 212, 191),
) -> Image.Image:
    """Render a crisp high-contrast RGBA QR code card with white quiet zone and caption."""
    import qrcode

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0f172a", back_color="#ffffff").convert("RGBA")
    qr_img = qr_img.resize((qr_size, qr_size), Image.Resampling.NEAREST)

    pad = 16
    cap_h = 38 if caption else 0
    card_w = qr_size + pad * 2
    card_h = qr_size + pad * 2 + cap_h
    card = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle(
        [0, 0, card_w - 1, card_h - 1],
        radius=18,
        fill=(15, 23, 42, 238),
        outline=accent + (235,),
        width=3,
    )
    # White rounded backing for reliable phone camera scanning
    d.rounded_rectangle(
        [pad - 4, pad - 4, pad + qr_size + 4, pad + qr_size + 4],
        radius=12,
        fill=(255, 255, 255, 255),
    )
    card.paste(qr_img, (pad, pad), qr_img)
    if caption:
        c_font = _get_font(20, bold=True)
        cw = d.textlength(caption, font=c_font)
        d.text(((card_w - cw) / 2, pad + qr_size + 10), caption, fill=(248, 250, 252, 255), font=c_font)
    return card


def _generate_cinema_poster_image(
    out_png: Path,
    title: str,
    subtitle: str = "",
    badge: str = "ENTERPRISE CINEMA SOP",
    is_ending: bool = False,
    qr_url: Optional[str] = None,
) -> Path:
    """Create a sleek 1920x1080 dark cinema title/ending card using Pillow (auto-adds QR code if URL present)."""
    img = Image.new("RGB", (VIDEO_W, VIDEO_H), (9, 14, 26))
    draw = ImageDraw.Draw(img)

    # Subtle vertical slate gradient
    for y in range(VIDEO_H):
        t = y / max(1, VIDEO_H - 1)
        r = int(9 * (1 - t) + 18 * t)
        g = int(14 * (1 - t) + 30 * t)
        b = int(26 * (1 - t) + 52 * t)
        draw.line([(0, y), (VIDEO_W, y)], fill=(r, g, b))

    # Subtle cinema top/bottom hairline accents
    accent = (16, 185, 129) if is_ending else (245, 158, 11)
    draw.rectangle([160, 130, VIDEO_W - 160, 133], fill=accent)
    draw.rectangle([160, VIDEO_H - 133, VIDEO_W - 160, VIDEO_H - 130], fill=(56, 189, 248))

    resolved_qr = qr_url or extract_first_url(subtitle) or extract_first_url(title)

    # Top badge
    b_font = _get_font(24, bold=True)
    bw = int(draw.textlength(badge, font=b_font)) + 52
    bx1 = (VIDEO_W - bw) // 2
    badge_y = 185 if resolved_qr else 250
    draw.rounded_rectangle([bx1, badge_y, bx1 + bw, badge_y + 52], radius=26, fill=(20, 32, 54), outline=accent, width=2)
    draw.text(((VIDEO_W - draw.textlength(badge, font=b_font)) / 2, badge_y + 11), badge, fill=accent, font=b_font)

    # Main Title
    t_font = _get_font(72 if resolved_qr else 76, bold=True)
    title_lines = _wrap_text(draw, title, t_font, VIDEO_W - 320)
    if resolved_qr:
        ty = 285 if len(title_lines) > 1 else 305
    else:
        ty = 390 if len(title_lines) > 1 else 435
    for ln in title_lines[:3]:
        tw = draw.textlength(ln, font=t_font)
        draw.text(((VIDEO_W - tw) / 2, ty), ln, fill=(248, 250, 252), font=t_font)
        ty += 92

    # Subtitle
    sy = ty + 24
    if subtitle:
        s_font = _get_font(34, bold=False)
        sub_lines = _wrap_text(draw, subtitle, s_font, VIDEO_W - 380)
        for ln in sub_lines[:2]:
            sw = draw.textlength(ln, font=s_font)
            draw.text(((VIDEO_W - sw) / 2, sy), ln, fill=(186, 230, 253), font=s_font)
            sy += 48

    # Auto QR Code card whenever a link is shown
    if resolved_qr:
        qr_card = make_qr_card(resolved_qr, qr_size=240, caption="手機掃碼立即連線", accent=accent)
        qx = (VIDEO_W - qr_card.width) // 2
        qy = min(VIDEO_H - 155 - qr_card.height, sy + 28)
        img_rgba = img.convert("RGBA")
        img_rgba.paste(qr_card, (qx, qy), qr_card)
        img = img_rgba.convert("RGB")

    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_png)
    return out_png


def _render_still_push_clip(
    ffmpeg_exe: str,
    image_path: Path,
    out_mp4: Path,
    duration: float = 3.0,
    fps: int = FPS,
    fade_in: bool = True,
    fade_out: bool = False,
) -> Path:
    total_frames = max(int(round(duration * fps)), fps)
    vf_parts = [
        "scale=3840:2160:force_original_aspect_ratio=increase",
        "crop=3840:2160",
        f"zoompan=z='min(zoom+0.0007,1.05)':d={total_frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={VIDEO_W}x{VIDEO_H}:fps={fps}",
        "format=yuv420p",
    ]
    if fade_in:
        vf_parts.append("fade=t=in:st=0:d=0.45")
    if fade_out and duration > 0.6:
        vf_parts.append(f"fade=t=out:st={max(0.0, duration - 0.5):.2f}:d=0.5")

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(image_path),
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-vf",
        ",".join(vf_parts),
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-t",
        f"{duration:.2f}",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        str(out_mp4),
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return out_mp4


def render_cover_clip(
    ffmpeg_exe: str,
    out_mp4: Path,
    title: str,
    subtitle: str = "",
    cover_img: Optional[Path] = None,
    duration: float = 3.0,
    fps: int = FPS,
    qr_url: Optional[str] = None,
) -> Path:
    """Render 3s push-in cinema cover clip (uses cover_img if present, else generates poster)."""
    tmp_poster = None
    src_img = cover_img if (cover_img and cover_img.exists()) else None
    if src_img is None:
        tmp_poster = out_mp4.with_suffix(".cover.png")
        src_img = _generate_cinema_poster_image(
            tmp_poster,
            title=title,
            subtitle=subtitle,
            badge="SOP 微電影實務指南",
            is_ending=False,
            qr_url=qr_url,
        )
    try:
        return _render_still_push_clip(
            ffmpeg_exe,
            src_img,
            out_mp4,
            duration=duration,
            fps=fps,
            fade_in=True,
            fade_out=False,
        )
    finally:
        if tmp_poster and tmp_poster.exists():
            tmp_poster.unlink(missing_ok=True)


def render_ending_clip(
    ffmpeg_exe: str,
    out_mp4: Path,
    title: str = "謝謝收看",
    subtitle: str = "報銷零退件｜請記得將正本交由人事核對",
    end_img: Optional[Path] = None,
    duration: float = 3.0,
    fps: int = FPS,
    qr_url: Optional[str] = None,
) -> Path:
    """Render 3s push-in cinema ending clip (uses end_img if present, else generates card)."""
    tmp_poster = None
    src_img = end_img if (end_img and end_img.exists()) else None
    if src_img is None:
        tmp_poster = out_mp4.with_suffix(".ending.png")
        src_img = _generate_cinema_poster_image(
            tmp_poster,
            title=title,
            subtitle=subtitle,
            badge="THANK YOU FOR WATCHING",
            is_ending=True,
            qr_url=qr_url,
        )
    try:
        return _render_still_push_clip(
            ffmpeg_exe,
            src_img,
            out_mp4,
            duration=duration,
            fps=fps,
            fade_in=False,
            fade_out=True,
        )
    finally:
        if tmp_poster and tmp_poster.exists():
            tmp_poster.unlink(missing_ok=True)


def render_cinema_flow_clip(
    ffmpeg_exe: str,
    flow_mp4: Path,
    audio_path: Optional[Path],
    out_mp4: Path,
    duration: Optional[float],
    subtitle: str,
    chapter_badge: str = "",
    fps: int = FPS,
) -> Path:
    """Render full-bleed 1920x1080 Google Flow clip with translucent cinema subtitles (no thick chrome)."""
    if duration is None:
        if audio_path and audio_path.exists():
            duration = probe_duration(ffmpeg_exe, audio_path) + 0.45
        else:
            duration = probe_duration(ffmpeg_exe, flow_mp4)

    overlay = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)

    if chapter_badge:
        b_font = _get_font(22, bold=True)
        bw = int(od.textlength(chapter_badge, font=b_font)) + 44
        bx1 = VIDEO_W - bw - 36
        od.rounded_rectangle(
            [bx1, 28, VIDEO_W - 36, 74],
            radius=22,
            fill=(15, 23, 42, 165),
            outline=(245, 158, 11, 200),
            width=2,
        )
        od.text((bx1 + 22, 38), chapter_badge, fill=(248, 250, 252, 240), font=b_font)

    if subtitle.strip():
        sub_font = _get_font(34, bold=True)
        lines = _wrap_text(od, subtitle.strip(), sub_font, VIDEO_W - 280)[:2]
        card_h = 68 if len(lines) == 1 else 112
        card_y2 = VIDEO_H - 30
        card_y1 = card_y2 - card_h
        max_lw = max(od.textlength(ln, font=sub_font) for ln in lines)
        card_w = min(VIDEO_W - 120, max(720, int(max_lw) + 96))
        cx1 = (VIDEO_W - card_w) // 2
        od.rounded_rectangle(
            [cx1, card_y1, cx1 + card_w, card_y2],
            radius=18,
            fill=(10, 16, 28, 185),
            outline=(148, 163, 184, 90),
            width=1,
        )
        sy = card_y1 + (16 if len(lines) == 2 else 14)
        for ln in lines:
            lw = od.textlength(ln, font=sub_font)
            od.text(((VIDEO_W - lw) / 2, sy), ln, fill=(248, 250, 252, 255), font=sub_font)
            sy += 44

    hud_png = out_mp4.with_suffix(".cinema_hud.png")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    overlay.save(hud_png)

    use_external_audio = audio_path is not None and audio_path.exists()
    if use_external_audio:
        audio_input = ["-i", str(audio_path)]
        audio_map = ["-map", "2:a", "-af", "aformat=sample_rates=44100:channel_layouts=stereo,apad"]
    elif probe_has_audio(ffmpeg_exe, flow_mp4):
        audio_input = []
        audio_map = ["-map", "0:a", "-af", "aformat=sample_rates=44100:channel_layouts=stereo,apad"]
    else:
        audio_input = ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"]
        audio_map = ["-map", "2:a"]

    cmd = [
        ffmpeg_exe,
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        str(flow_mp4),
        "-i",
        str(hud_png),
        *audio_input,
        "-filter_complex",
        f"[0:v]scale={VIDEO_W}:{VIDEO_H}:force_original_aspect_ratio=increase,crop={VIDEO_W}:{VIDEO_H},fps={fps},format=yuv420p[bg];"
        "[bg][1:v]overlay=0:0[v]",
        "-map",
        "[v]",
        *audio_map,
        "-t",
        f"{duration:.2f}",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        str(out_mp4),
    ]
    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    finally:
        hud_png.unlink(missing_ok=True)
    return out_mp4


def _render_sharp_figure(img_path: Path, box_w: int, box_h: int) -> Image.Image:
    """Load and resize an image with Lanczos + UnsharpMask for crisp UI/form text."""
    with Image.open(img_path) as im:
        src = im.convert("RGBA")
    sw, sh = src.size
    scale = min(box_w / max(1, sw), box_h / max(1, sh))
    nw = max(1, int(round(sw * scale)))
    nh = max(1, int(round(sh * scale)))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    return resized.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120, threshold=2))


def _draw_cinema_chrome(
    overlay: Image.Image,
    subtitle: str,
    chapter_badge: str = "",
    step_idx: int = 0,
    total_steps: int = 0,
) -> None:
    """Draw 6px top progress bar, top-right chapter capsule, and bottom glass subtitle."""
    od = ImageDraw.Draw(overlay)

    if total_steps > 0 and step_idx > 0:
        ratio = max(0.0, min(1.0, step_idx / total_steps))
        od.rectangle([0, 0, VIDEO_W, 6], fill=(15, 23, 42, 160))
        od.rectangle([0, 0, int(round(VIDEO_W * ratio)), 6], fill=(245, 158, 11, 235))

    if chapter_badge:
        b_font = _get_font(22, bold=True)
        bw = int(od.textlength(chapter_badge, font=b_font)) + 44
        bx1 = VIDEO_W - bw - 36
        od.rounded_rectangle(
            [bx1, 24, VIDEO_W - 36, 70],
            radius=22,
            fill=(15, 23, 42, 185),
            outline=(245, 158, 11, 210),
            width=2,
        )
        od.text((bx1 + 22, 34), chapter_badge, fill=(248, 250, 252, 245), font=b_font)

    if subtitle.strip():
        sub_font = _get_font(34, bold=True)
        lines = _wrap_text(od, subtitle.strip(), sub_font, VIDEO_W - 280)[:2]
        card_h = 68 if len(lines) == 1 else 112
        card_y2 = VIDEO_H - 28
        card_y1 = card_y2 - card_h
        max_lw = max(od.textlength(ln, font=sub_font) for ln in lines)
        card_w = min(VIDEO_W - 120, max(760, int(max_lw) + 96))
        cx1 = (VIDEO_W - card_w) // 2
        od.rounded_rectangle(
            [cx1, card_y1, cx1 + card_w, card_y2],
            radius=18,
            fill=(10, 16, 28, 200),
            outline=(148, 163, 184, 100),
            width=1,
        )
        sy = card_y1 + (16 if len(lines) == 2 else 14)
        for ln in lines:
            lw = od.textlength(ln, font=sub_font)
            od.text(((VIDEO_W - lw) / 2, sy), ln, fill=(248, 250, 252, 255), font=sub_font)
            sy += 44


def _draw_key_point_pills(
    draw: ImageDraw.ImageDraw,
    key_points: List[str],
    start_x: int,
    y: int,
    max_x: int,
) -> None:
    """Draw up to 3 compact key-point pills in amber, cyan, and emerald."""
    palette = [
        ((38, 28, 12, 215), (245, 158, 11, 225), (253, 230, 138, 255)),
        ((12, 34, 52, 215), (56, 189, 248, 225), (186, 230, 253, 255)),
        ((10, 42, 34, 215), (16, 185, 129, 225), (167, 243, 208, 255)),
    ]
    p_font = _get_font(22, bold=True)
    cx = start_x
    for idx, kp in enumerate(key_points[:3]):
        text = kp.strip()
        if not text:
            continue
        tw = int(draw.textlength(text, font=p_font))
        pw = tw + 34
        if cx + pw > max_x:
            break
        fill_c, out_c, txt_c = palette[idx % len(palette)]
        draw.rounded_rectangle([cx, y, cx + pw, y + 40], radius=20, fill=fill_c, outline=out_c, width=2)
        draw.text((cx + 17, y + 8), text, fill=txt_c, font=p_font)
        cx += pw + 12


def _build_hud_card_png(
    out_png: Path,
    fig_path: Optional[Path],
    key_points: List[str],
    caption: str,
    fallback_title: str = "",
) -> Path:
    """Render a 1196x816 dark-glass HUD card with double cyan/amber border and sharp figure."""
    card_w, card_h = 1196, 816
    card = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)

    cd.rounded_rectangle(
        [0, 0, card_w - 1, card_h - 1],
        radius=22,
        fill=(10, 18, 34, 228),
        outline=(56, 189, 248, 170),
        width=3,
    )
    cd.rounded_rectangle(
        [4, 4, card_w - 5, card_h - 5],
        radius=19,
        outline=(245, 158, 11, 210),
        width=2,
    )

    if key_points:
        _draw_key_point_pills(cd, key_points, start_x=24, y=20, max_x=card_w - 24)

    top_y = 74 if key_points else 24
    bot_h = 56 if caption else 22
    box_w = card_w - 48
    box_h = card_h - top_y - bot_h

    if fig_path and fig_path.exists():
        sharp = _render_sharp_figure(fig_path, box_w, box_h)
        fx = (card_w - sharp.width) // 2
        fy = top_y + (box_h - sharp.height) // 2
        card.paste(sharp, (fx, fy), sharp)
        cd.rectangle(
            [fx - 2, fy - 2, fx + sharp.width + 1, fy + sharp.height + 1],
            outline=(245, 158, 11, 180),
            width=2,
        )
    else:
        t_font = _get_font(40, bold=True)
        lines = _wrap_text(cd, fallback_title or "BPM 實務檢核重點", t_font, box_w - 80)[:4]
        ly = top_y + max(40, (box_h - len(lines) * 58) // 2)
        for ln in lines:
            lw = cd.textlength(ln, font=t_font)
            cd.text(((card_w - lw) / 2, ly), ln, fill=(248, 250, 252, 245), font=t_font)
            ly += 58

    if caption:
        c_font = _get_font(22, bold=False)
        cd.rounded_rectangle(
            [24, card_h - 48, card_w - 24, card_h - 14],
            radius=10,
            fill=(15, 23, 42, 210),
        )
        cd.text((40, card_h - 42), caption, fill=(186, 230, 253, 245), font=c_font)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    card.save(out_png)
    return out_png


def render_hud_composite_clip(
    ffmpeg_exe: str,
    flow_mp4: Optional[Path],
    figure_paths: List[Path],
    audio_path: Optional[Path],
    out_mp4: Path,
    duration: Optional[float] = None,
    subtitle: str = "",
    chapter_badge: str = "",
    key_points: Optional[List[str]] = None,
    captions: Optional[List[str]] = None,
    step_idx: int = 0,
    total_steps: int = 0,
    placeholder_label: str = "",
    fps: int = FPS,
) -> Path:
    """Composite left-1/3 Flow presenter with right-2/3 ease-out sliding HUD form cards."""
    has_flow = flow_mp4 is not None and flow_mp4.exists()
    if duration is None:
        if audio_path and audio_path.exists():
            duration = probe_duration(ffmpeg_exe, audio_path) + 0.45
        elif has_flow and flow_mp4 is not None:
            duration = probe_duration(ffmpeg_exe, flow_mp4)
        else:
            duration = 8.0

    kps = key_points or []
    caps = captions or []
    valid_figs = [Path(p) for p in figure_paths if Path(p).exists()]

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    stem = out_mp4.stem
    tmp_files: List[Path] = []

    try:
        chrome = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        if has_flow:
            # Gentle dark tint on right 2/3 so HUD card pops while keeping left presenter bright
            tint = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
            td = ImageDraw.Draw(tint)
            for x in range(620, VIDEO_W):
                t = min(1.0, (x - 620) / 140.0)
                td.line([(x, 0), (x, VIDEO_H)], fill=(8, 13, 24, int(115 * t)))
            chrome = Image.alpha_composite(chrome, tint)

        _draw_cinema_chrome(chrome, subtitle=subtitle, chapter_badge=chapter_badge, step_idx=step_idx, total_steps=total_steps)
        chrome_png = out_mp4.with_name(f"{stem}.hud_chrome.png")
        chrome.save(chrome_png)
        tmp_files.append(chrome_png)

        card_pngs: List[Path] = []
        if valid_figs:
            for idx, fig in enumerate(valid_figs):
                cap = caps[idx] if idx < len(caps) else ""
                c_png = out_mp4.with_name(f"{stem}.hud_card_{idx}.png")
                _build_hud_card_png(c_png, fig, kps, cap)
                card_pngs.append(c_png)
                tmp_files.append(c_png)
        else:
            c_png = out_mp4.with_name(f"{stem}.hud_card_0.png")
            _build_hud_card_png(c_png, None, kps, caps[0] if caps else "", fallback_title=subtitle)
            card_pngs.append(c_png)
            tmp_files.append(c_png)

        inputs: List[str] = []
        if has_flow and flow_mp4 is not None:
            inputs.extend(["-stream_loop", "-1", "-i", str(flow_mp4)])
            bg_filter = f"[0:v]scale={VIDEO_W}:{VIDEO_H}:force_original_aspect_ratio=increase,crop={VIDEO_W}:{VIDEO_H},fps={fps},format=yuv420p[v0]"
        else:
            bg_img = Image.new("RGB", (VIDEO_W, VIDEO_H), (9, 14, 26))
            bd = ImageDraw.Draw(bg_img)
            for y in range(VIDEO_H):
                t = y / max(1, VIDEO_H - 1)
                bd.line([(0, y), (VIDEO_W, y)], fill=(int(9 + 10 * t), int(14 + 16 * t), int(26 + 24 * t)))
            bd.rounded_rectangle([44, 140, 620, 880], radius=24, fill=(16, 26, 46), outline=(56, 189, 248), width=2)
            p_font = _get_font(28, bold=True)
            s_font = _get_font(22, bold=False)
            bd.text((88, 450), "Flow AI 真人槽位", fill=(245, 158, 11), font=p_font)
            if placeholder_label:
                bd.text((88, 500), placeholder_label, fill=(186, 230, 253), font=s_font)
            bg_png = out_mp4.with_name(f"{stem}.hud_bg.png")
            bg_img.save(bg_png)
            tmp_files.append(bg_png)
            inputs.extend(["-loop", "1", "-i", str(bg_png)])
            bg_filter = f"[0:v]fps={fps},format=yuv420p[v0]"

        chrome_idx = 1
        inputs.extend(["-i", str(chrome_png)])

        card_start_idx = 2
        for c_png in card_pngs:
            inputs.extend(["-loop", "1", "-i", str(c_png)])

        use_external_audio = audio_path is not None and audio_path.exists()
        audio_idx = card_start_idx + len(card_pngs)
        if use_external_audio:
            inputs.extend(["-i", str(audio_path)])
            audio_map = [
                "-map",
                f"{audio_idx}:a",
                "-af",
                f"aformat=sample_rates=44100:channel_layouts=stereo,adelay=150|150,apad=whole_dur={duration:.3f}",
            ]
        elif has_flow and flow_mp4 is not None and probe_has_audio(ffmpeg_exe, flow_mp4):
            audio_map = [
                "-map",
                "0:a",
                "-af",
                f"aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur={duration:.3f}",
            ]
        else:
            inputs.extend(["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"])
            audio_map = ["-map", f"{audio_idx}:a"]

        filter_parts = [bg_filter]
        cur_v = "[v0]"
        n_cards = len(card_pngs)
        seg_dur = duration / max(1, n_cards)

        for idx in range(n_cards):
            c_in = card_start_idx + idx
            seg_start = idx * seg_dur
            seg_end = (idx + 1) * seg_dur + 0.05
            nxt_v = f"[vc{idx}]"
            x_expr = (
                f"if(lt(t-{seg_start:.3f},0.50),"
                f"1920-(1920-680)*(1-pow(1-(t-{seg_start:.3f})/0.50,3)),680)"
            )
            filter_parts.append(
                f"{cur_v}[{c_in}:v]overlay=x='{x_expr}':y=92:enable='between(t,{seg_start:.3f},{seg_end:.3f})'{nxt_v}"
            )
            cur_v = nxt_v

        filter_parts.append(f"{cur_v}[{chrome_idx}:v]overlay=0:0[vout]")

        cmd = [
            ffmpeg_exe,
            "-y",
            *inputs,
            "-filter_complex",
            ";".join(filter_parts),
            "-map",
            "[vout]",
            *audio_map,
            "-t",
            f"{duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "192k",
            str(out_mp4),
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        return out_mp4
    finally:
        for p in tmp_files:
            p.unlink(missing_ok=True)


def render_pip_speaker_clip(
    ffmpeg_exe: str,
    flow_mp4: Optional[Path],
    figure_paths: List[Path],
    audio_path: Optional[Path],
    out_mp4: Path,
    duration: Optional[float] = None,
    subtitle: str = "",
    chapter_badge: str = "",
    key_points: Optional[List[str]] = None,
    captions: Optional[List[str]] = None,
    step_idx: int = 0,
    total_steps: int = 0,
    crop_left_third: bool = True,
    placeholder_label: str = "",
    fps: int = FPS,
) -> Path:
    """Render full-screen crisp UI/form screenshot with rounded bottom-right Flow presenter PiP."""
    has_flow = flow_mp4 is not None and flow_mp4.exists()
    if duration is None:
        if audio_path and audio_path.exists():
            duration = probe_duration(ffmpeg_exe, audio_path) + 0.45
        elif has_flow and flow_mp4 is not None:
            duration = probe_duration(ffmpeg_exe, flow_mp4)
        else:
            duration = 8.0

    pip_w, pip_h = 384, 240
    pip_x, pip_y = 1492, 668
    kps = key_points or []
    caps = captions or []
    valid_figs = [Path(p) for p in figure_paths if Path(p).exists()]

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    stem = out_mp4.stem
    tmp_files: List[Path] = []

    try:
        canvas_pngs: List[Path] = []
        loop_items: List[Optional[Path]] = list(valid_figs) if valid_figs else [None]

        for idx, fig in enumerate(loop_items):
            canvas = Image.new("RGBA", (VIDEO_W, VIDEO_H), (9, 14, 26, 255))
            cd = ImageDraw.Draw(canvas)
            for y in range(VIDEO_H):
                t = y / max(1, VIDEO_H - 1)
                cd.line([(0, y), (VIDEO_W, y)], fill=(int(9 + 10 * t), int(14 + 16 * t), int(26 + 24 * t), 255))

            if kps:
                _draw_key_point_pills(cd, kps, start_x=44, y=26, max_x=VIDEO_W - 420)

            box_x1, box_y1, box_x2, box_y2 = 44, 92, 1876, 906
            cd.rounded_rectangle(
                [box_x1, box_y1, box_x2, box_y2],
                radius=18,
                fill=(13, 21, 38, 255),
                outline=(56, 189, 248, 180),
                width=2,
            )
            if fig is not None:
                sharp = _render_sharp_figure(fig, box_x2 - box_x1 - 36, box_y2 - box_y1 - 36)
                fx = box_x1 + (box_x2 - box_x1 - sharp.width) // 2
                fy = box_y1 + (box_y2 - box_y1 - sharp.height) // 2
                canvas.paste(sharp, (fx, fy), sharp)
                cd.rectangle(
                    [fx - 2, fy - 2, fx + sharp.width + 1, fy + sharp.height + 1],
                    outline=(245, 158, 11, 185),
                    width=2,
                )

            cap = caps[idx] if idx < len(caps) else ""
            if cap:
                c_font = _get_font(22, bold=False)
                cw = int(cd.textlength(cap, font=c_font)) + 36
                cd.rounded_rectangle([60, box_y2 - 48, 60 + cw, box_y2 - 12], radius=10, fill=(10, 16, 28, 220))
                cd.text((78, box_y2 - 42), cap, fill=(186, 230, 253, 255), font=c_font)

            if not has_flow:
                cd.rounded_rectangle(
                    [pip_x, pip_y, pip_x + pip_w, pip_y + pip_h],
                    radius=22,
                    fill=(15, 23, 42, 235),
                    outline=(245, 158, 11, 220),
                    width=3,
                )
                p_font = _get_font(24, bold=True)
                s_font = _get_font(20, bold=False)
                cd.text((pip_x + 32, pip_y + 84), "Flow AI 真人講師窗", fill=(245, 158, 11, 255), font=p_font)
                if placeholder_label:
                    cd.text((pip_x + 32, pip_y + 128), placeholder_label, fill=(186, 230, 253, 240), font=s_font)

            _draw_cinema_chrome(canvas, subtitle=subtitle, chapter_badge=chapter_badge, step_idx=step_idx, total_steps=total_steps)
            c_png = out_mp4.with_name(f"{stem}.pip_canvas_{idx}.png")
            canvas.save(c_png)
            canvas_pngs.append(c_png)
            tmp_files.append(c_png)

        inputs: List[str] = []
        filter_parts: List[str] = []

        n_canvases = len(canvas_pngs)
        for c_png in canvas_pngs:
            inputs.extend(["-loop", "1", "-i", str(c_png)])

        filter_parts.append(f"[0:v]fps={fps},format=yuv420p[base0]")
        cur_v = "[base0]"
        if n_canvases > 1:
            seg_dur = duration / n_canvases
            for idx in range(1, n_canvases):
                seg_start = idx * seg_dur
                seg_end = (idx + 1) * seg_dur + 0.05
                nxt_v = f"[base{idx}]"
                filter_parts.append(
                    f"{cur_v}[{idx}:v]overlay=0:0:enable='between(t,{seg_start:.3f},{seg_end:.3f})'{nxt_v}"
                )
                cur_v = nxt_v

        next_idx = n_canvases
        flow_idx: Optional[int] = None
        if has_flow and flow_mp4 is not None:
            flow_idx = next_idx
            inputs.extend(["-stream_loop", "-1", "-i", str(flow_mp4)])
            next_idx += 1

            mask_img = Image.new("L", (pip_w, pip_h), 0)
            ImageDraw.Draw(mask_img).rounded_rectangle([0, 0, pip_w - 1, pip_h - 1], radius=22, fill=255)
            mask_png = out_mp4.with_name(f"{stem}.pip_mask.png")
            mask_img.save(mask_png)
            tmp_files.append(mask_png)

            border_img = Image.new("RGBA", (pip_w, pip_h), (0, 0, 0, 0))
            bd = ImageDraw.Draw(border_img)
            bd.rounded_rectangle([0, 0, pip_w - 1, pip_h - 1], radius=22, outline=(56, 189, 248, 190), width=4)
            bd.rounded_rectangle([3, 3, pip_w - 4, pip_h - 4], radius=20, outline=(245, 158, 11, 225), width=2)
            border_png = out_mp4.with_name(f"{stem}.pip_border.png")
            border_img.save(border_png)
            tmp_files.append(border_png)

            mask_idx = next_idx
            inputs.extend(["-loop", "1", "-i", str(mask_png)])
            border_idx = next_idx + 1
            inputs.extend(["-i", str(border_png)])
            next_idx += 2

            crop_expr = "crop=iw*0.58:ih:0:0," if crop_left_third else ""
            filter_parts.append(
                f"[{flow_idx}:v]{crop_expr}scale={pip_w}:{pip_h}:force_original_aspect_ratio=increase,"
                f"crop={pip_w}:{pip_h},fps={fps},format=rgba[pip_raw]"
            )
            filter_parts.append(f"[{mask_idx}:v]format=gray[pip_mask]")
            filter_parts.append("[pip_raw][pip_mask]alphamerge[pip_round]")
            filter_parts.append(f"{cur_v}[pip_round]overlay={pip_x}:{pip_y}[vpip]")
            filter_parts.append(f"[vpip][{border_idx}:v]overlay={pip_x}:{pip_y}[vout]")
        else:
            filter_parts.append(f"{cur_v}null[vout]")

        use_external_audio = audio_path is not None and audio_path.exists()
        audio_idx = next_idx
        if use_external_audio:
            inputs.extend(["-i", str(audio_path)])
            audio_map = [
                "-map",
                f"{audio_idx}:a",
                "-af",
                f"aformat=sample_rates=44100:channel_layouts=stereo,adelay=150|150,apad=whole_dur={duration:.3f}",
            ]
        elif has_flow and flow_mp4 is not None and flow_idx is not None and probe_has_audio(ffmpeg_exe, flow_mp4):
            audio_map = [
                "-map",
                f"{flow_idx}:a",
                "-af",
                f"aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur={duration:.3f}",
            ]
        else:
            inputs.extend(["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"])
            audio_map = ["-map", f"{audio_idx}:a"]

        cmd = [
            ffmpeg_exe,
            "-y",
            *inputs,
            "-filter_complex",
            ";".join(filter_parts),
            "-map",
            "[vout]",
            *audio_map,
            "-t",
            f"{duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "192k",
            str(out_mp4),
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        return out_mp4
    finally:
        for p in tmp_files:
            p.unlink(missing_ok=True)


def concat_with_xfade(
    ffmpeg_exe: str,
    clip_paths: List[Path],
    out_mp4: Path,
    fade_sec: float = 0.4,
    fps: int = FPS,
) -> Path:
    """Concatenate clips smoothly with FFmpeg xfade + acrossfade."""
    import shutil

    valid_clips = [Path(p) for p in clip_paths if Path(p).exists()]
    if not valid_clips:
        raise ValueError("concat_with_xfade: 沒有可用的影片片段")

    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    if len(valid_clips) == 1:
        shutil.copy2(valid_clips[0], out_mp4)
        return out_mp4

    durations = [probe_duration(ffmpeg_exe, p) for p in valid_clips]
    min_dur = min(durations)
    fade = max(0.1, min(fade_sec, min_dur * 0.4))

    inputs: List[str] = []
    prep_filters: List[str] = []
    for idx, clip in enumerate(valid_clips):
        inputs.extend(["-i", str(clip)])
        prep_filters.append(f"[{idx}:v]settb=AVTB,fps={fps},format=yuv420p,setsar=1[v{idx}]")
        if probe_has_audio(ffmpeg_exe, clip):
            prep_filters.append(
                f"[{idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS[a{idx}]"
            )
        else:
            prep_filters.append(
                f"anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:{durations[idx]:.3f},asetpts=PTS-STARTPTS[a{idx}]"
            )

    xfade_filters: List[str] = []
    cur_v = "[v0]"
    cur_a = "[a0]"
    cumulative_dur = durations[0]

    for idx in range(1, len(valid_clips)):
        offset = max(0.05, cumulative_dur - fade)
        next_v = f"[vx{idx}]" if idx < len(valid_clips) - 1 else "[vout]"
        next_a = f"[ax{idx}]" if idx < len(valid_clips) - 1 else "[aout]"
        xfade_filters.append(
            f"{cur_v}[v{idx}]xfade=transition=fade:duration={fade:.3f}:offset={offset:.3f}{next_v}"
        )
        xfade_filters.append(
            f"{cur_a}[a{idx}]acrossfade=d={fade:.3f}:c1=tri:c2=tri{next_a}"
        )
        cur_v = next_v
        cur_a = next_a
        cumulative_dur = cumulative_dur + durations[idx] - fade

    filter_complex = ";".join(prep_filters + xfade_filters)
    cmd = [
        ffmpeg_exe,
        "-y",
        *inputs,
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        str(out_mp4),
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return out_mp4


def mix_bgm_with_ducking(
    ffmpeg_exe: str,
    video_mp4: Path,
    bgm_path: Path,
    out_mp4: Path,
    bgm_vol: float = 0.18,
) -> Path:
    """Mix instrumental BGM under video narration with sidechaincompress auto-ducking."""
    dur = probe_duration(ffmpeg_exe, video_mp4)
    fade_out_start = max(0.0, dur - 2.0)
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    filter_complex = (
        f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,"
        f"atrim=0:{dur:.3f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:st=0:d=1.2,"
        f"afade=t=out:st={fade_out_start:.3f}:d=2.0,"
        f"volume={bgm_vol:.3f}[bgm_pre];"
        f"[0:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=2[voice_out][voice_sc];"
        f"[bgm_pre][voice_sc]sidechaincompress=threshold=0.03:ratio=6:attack=80:release=450[bgm_ducked];"
        f"[voice_out][bgm_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]"
    )

    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(video_mp4),
        "-stream_loop",
        "-1",
        "-i",
        str(bgm_path),
        "-filter_complex",
        filter_complex,
        "-map",
        "0:v",
        "-map",
        "[aout]",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        "-shortest",
        str(out_mp4),
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return out_mp4


def synthesize_gemini_tts(
    text: str,
    out_mp3: Path,
    ffmpeg_exe: str,
    voice_name: str = "Kore",
    api_key: Optional[str] = None,
) -> str:
    """Synthesize speech via Gemini TTS API with Rule 10 Flash model fallback chain."""
    key = (api_key or os.environ.get("GEMINI_API_KEY", "")).strip()
    if not key:
        raise RuntimeError("缺少環境變數 GEMINI_API_KEY，無法呼叫 Gemini TTS（已自動保護零金鑰寫死規範）。")

    last_error = ""
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    prompt_text = f"請用自然、親切且專業的台灣國語語調朗讀以下內容：\n{text}"

    for model in GEMINI_TTS_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
        body = json.dumps(
            {
                "contents": [{"parts": [{"text": prompt_text}]}],
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {
                            "prebuiltVoiceConfig": {"voiceName": voice_name},
                        }
                    },
                },
            }
        ).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            inline = next((p.get("inlineData") for p in parts if p.get("inlineData")), None)
            if not inline or not inline.get("data"):
                last_error = f"{model}: 回應未包含音訊 inlineData"
                continue
            raw_bytes = base64.b64decode(inline["data"])
            mime = (inline.get("mimeType") or "").lower()
            tmp_fd, tmp_name = tempfile.mkstemp(suffix=".raw")
            os.close(tmp_fd)
            tmp_path = Path(tmp_name)
            try:
                tmp_path.write_bytes(raw_bytes)
                if "pcm" in mime or "l16" in mime:
                    rate_match = re.search(r"rate=(\d+)", mime)
                    sr = rate_match.group(1) if rate_match else "24000"
                    cmd = [
                        ffmpeg_exe,
                        "-y",
                        "-f",
                        "s16le",
                        "-ar",
                        sr,
                        "-ac",
                        "1",
                        "-i",
                        str(tmp_path),
                        "-ar",
                        "44100",
                        "-ac",
                        "2",
                        "-b:a",
                        "192k",
                        str(out_mp3),
                    ]
                else:
                    cmd = [
                        ffmpeg_exe,
                        "-y",
                        "-i",
                        str(tmp_path),
                        "-ar",
                        "44100",
                        "-ac",
                        "2",
                        "-b:a",
                        "192k",
                        str(out_mp3),
                    ]
                subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            finally:
                tmp_path.unlink(missing_ok=True)
            return model
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="ignore")[:300]
            last_error = f"{model} HTTP {exc.code}: {err_body}"
        except Exception as exc:
            last_error = f"{model}: {exc}"

    raise RuntimeError(f"Gemini TTS 全模型降級失敗，最後錯誤：{last_error}")
