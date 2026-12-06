"""將 v01~v03 Flow 微電影過場與 v26 實機教學＋F25 BreezyVoice 旁白混剪為路線 B 終極版"""

import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

DOCS_DIR = Path(__file__).resolve().parent
ASSETS_DIR = DOCS_DIR / "v26_visual_assets"
FLOW_DIR = ASSETS_DIR / "flow_clips"
CINEMA_DIR = ASSETS_DIR / "route_b_build"
OUT_MP4 = DOCS_DIR / "回收液入料記錄_v26_路線B微電影混剪版.mp4"

FONT_PATH = "C:/Windows/Fonts/msjhbd.ttc"

FLOW_ITEMS = [
    ("v01", "【情境】半夜放櫃尾車無人看守，如何確認是重櫃還是空櫃？"),
    ("v02", "【防呆】待洩車輛紅底置頂提醒，一眼確認重櫃並拍照留痕"),
    ("v03", "【複查】微開朝下排氣口確認無液體殘留（空櫃），拍後液位綠燈歸檔"),
]


def make_caption_overlay(tag: str, text: str) -> Path:
    CINEMA_DIR.mkdir(parents=True, exist_ok=True)
    out_png = CINEMA_DIR / f"overlay_{tag}.png"
    img = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 底部半透明深藍黑字幕條
    bar_top, bar_bottom = 636, 704
    draw.rounded_rectangle(
        [(48, bar_top), (1232, bar_bottom)],
        radius=12,
        fill=(12, 22, 38, 210),
        outline=(56, 189, 248, 220),
        width=2,
    )

    font = ImageFont.truetype(FONT_PATH, 26)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (1280 - tw) // 2
    ty = bar_top + ((bar_bottom - bar_top) - th) // 2 - 4
    draw.text((tx, ty), text, font=font, fill=(255, 255, 255, 255))
    img.save(out_png)
    return out_png


def probe_duration(path: Path) -> float:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(r.stdout.strip())


def has_audio(path: Path) -> bool:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a",
         "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return bool(r.stdout.strip())


def normalize_flow_clip(tag: str, text: str) -> Path:
    src = FLOW_DIR / f"{tag}.mp4"
    if not src.exists():
        raise FileNotFoundError(f"找不到 Flow 片段：{src}")
    overlay = make_caption_overlay(tag, text)
    dur = probe_duration(src)
    dst = CINEMA_DIR / f"norm_{tag}.mp4"

    if has_audio(src):
        cmd = [
            "ffmpeg", "-y", "-i", str(src), "-i", str(overlay),
            "-filter_complex",
            f"[0:v]scale=1280:720:flags=lanczos,fps=30,format=yuv420p[bg];"
            f"[bg][1:v]overlay=0:0[v];"
            f"[0:a]volume=0.35,aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur={dur:.3f}[a]",
            "-map", "[v]", "-map", "[a]",
            "-t", f"{dur:.3f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "19",
            "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart", str(dst),
        ]
    else:
        cmd = [
            "ffmpeg", "-y", "-i", str(src), "-i", str(overlay),
            "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
            "-filter_complex",
            f"[0:v]scale=1280:720:flags=lanczos,fps=30,format=yuv420p[bg];"
            f"[bg][1:v]overlay=0:0[v]",
            "-map", "[v]", "-map", "2:a",
            "-t", f"{dur:.3f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "19",
            "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart", str(dst),
        ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return dst


def main():
    CINEMA_DIR.mkdir(parents=True, exist_ok=True)
    norm_flows = {tag: normalize_flow_clip(tag, text) for tag, text in FLOW_ITEMS}

    def clip(n: int) -> Path:
        p = ASSETS_DIR / f"clip_{n:02d}.mp4"
        if not p.exists():
            raise FileNotFoundError(f"找不到實機片段：{p}")
        return p

    sequence = [
        norm_flows["v01"],
        clip(1), clip(2), clip(3), clip(4),
        norm_flows["v02"],
        clip(5), clip(6), clip(7),
        norm_flows["v03"],
        clip(8),
    ]

    concat_txt = CINEMA_DIR / "concat_route_b.txt"
    concat_txt.write_text("\n".join(f"file '{p.as_posix()}'" for p in sequence), encoding="utf-8")

    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0",
         "-i", str(concat_txt), "-c", "copy", "-movflags", "+faststart", str(OUT_MP4)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
    )
    print("ROUTE_B_CINEMA_DONE:", OUT_MP4)


if __name__ == "__main__":
    main()
