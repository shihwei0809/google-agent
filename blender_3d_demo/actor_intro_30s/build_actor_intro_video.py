"""
六位固定演員班底・30秒自我介紹總片組裝器 (1080p 24fps)
=====================================================
用法：
  python actor_intro_30s/build_actor_intro_video.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent
BASE_DIR = PROJECT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import mv_builder  # noqa: E402

W, H, FPS = 1920, 1080, 24
CLIP_DURATION = 5.0


def probe_clip(ffprobe_exe: str, video_path: Path) -> dict:
    """探測影片時長、解析度與是否含音軌。"""
    out = subprocess.check_output(
        [
            ffprobe_exe,
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,width,height",
            "-of",
            "json",
            str(video_path),
        ],
        text=True,
        encoding="utf-8",
    )
    info = json.loads(out)
    duration = float(info.get("format", {}).get("duration") or 0.0)
    streams = info.get("streams", [])
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    return {
        "duration": duration,
        "width": v_stream.get("width", 0),
        "height": v_stream.get("height", 0),
        "has_audio": has_audio,
    }


def generate_ass_subtitles(data: dict, ass_path: Path) -> None:
    """產生含角色名牌（左上）與繁中台詞（中下）的 .ass 字幕檔。"""
    title = data.get("title", "六位固定演員班底・30秒自我介紹")
    header = f"""[Script Info]
Title: {title}
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Nameplate,Microsoft JhengHei,38,&H00FFE699,&H00FFFFFF,&H00121212,&H99000000,1,0,0,0,100,100,2,0,3,2.0,1.5,7,54,54,44,1
Style: Dialogue,Microsoft JhengHei,50,&H00FFFFFF,&H0000D7FF,&H00141414,&H80000000,1,0,0,0,100,100,2,0,1,3.0,2.0,2,80,80,58,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    for sc in data["scenes"]:
        t0 = mv_builder.fmt_ass_time(float(sc["start"]))
        t1 = mv_builder.fmt_ass_time(float(sc["end"]))
        label = (sc.get("actor_label") or sc.get("section") or "").strip()
        dialogue = (sc.get("dialogue_zh") or "").strip()
        if label:
            lines.append(
                f"Dialogue: 1,{t0},{t1},Nameplate,,0,0,0,,{{\\fad(250,250)}}{label}\n"
            )
        if dialogue:
            lines.append(
                f"Dialogue: 0,{t0},{t1},Dialogue,,0,0,0,,{{\\fad(200,200)}}{dialogue}\n"
            )
    ass_path.write_text("".join(lines), encoding="utf-8-sig")


def normalize_clip(
    ffmpeg_exe: str,
    src_mp4: Path,
    dst_mp4: Path,
    has_audio: bool,
    sid: str,
) -> None:
    """將單一片段統一為 1920x1080 24fps 5.0秒，並標準化原生音軌（或補靜音）。"""
    vf = (
        f"scale={W}:{H}:force_original_aspect_ratio=increase,"
        f"crop={W}:{H},setsar=1,fps={FPS},"
        f"tpad=stop_mode=clone:stop_duration={CLIP_DURATION},"
        f"trim=duration={CLIP_DURATION},setpts=PTS-STARTPTS"
    )

    if has_audio:
        cmd = [
            ffmpeg_exe,
            "-y",
            "-i",
            str(src_mp4),
            "-vf",
            vf,
            "-af",
            f"loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur={CLIP_DURATION},atrim=0:{CLIP_DURATION},asetpts=PTS-STARTPTS",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-ac",
            "2",
            str(dst_mp4),
        ]
    else:
        print(f"  [警告] {sid} ({src_mp4.name}) 無音軌，自動補入 5 秒靜音軌。")
        cmd = [
            ffmpeg_exe,
            "-y",
            "-i",
            str(src_mp4),
            "-f",
            "lavfi",
            "-t",
            str(CLIP_DURATION),
            "-i",
            "anullsrc=r=48000:cl=stereo",
            "-vf",
            vf,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-shortest",
            str(dst_mp4),
        ]

    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def main() -> None:
    ffmpeg_exe = mv_builder.find_ffmpeg()
    ffprobe_exe = mv_builder.find_ffprobe(ffmpeg_exe)

    sb_path = PROJECT_DIR / "storyboard.json"
    data = json.loads(sb_path.read_text(encoding="utf-8"))
    scenes = data["scenes"]

    work_dir = PROJECT_DIR / "_build"
    work_dir.mkdir(parents=True, exist_ok=True)

    norm_files: list[Path] = []
    audio_missing: list[str] = []

    print("=== [1/3] 檢查並標準化 6 段 5 秒角色自我介紹影片 ===")
    for sc in scenes:
        sid = sc["id"]
        src = PROJECT_DIR / sc["flow_clip"]
        if not src.exists():
            raise FileNotFoundError(f"找不到片段：{src}")

        info = probe_clip(ffprobe_exe, src)
        print(
            f"  [{sid}] {src.name} | {info['width']}x{info['height']} | "
            f"{info['duration']:.2f}s | audio={'YES' if info['has_audio'] else 'NO'}"
        )
        if not info["has_audio"]:
            audio_missing.append(sid)

        dst = work_dir / f"{sid}_norm.mp4"
        normalize_clip(ffmpeg_exe, src, dst, info["has_audio"], sid)
        norm_files.append(dst)

    if audio_missing:
        print(f"  ⚠️ 無原生音軌片段：{', '.join(audio_missing)}")

    print("\n=== [2/3] 產生角色名牌與繁中字幕 (.ass) ===")
    ass_path = work_dir / "subtitles.ass"
    generate_ass_subtitles(data, ass_path)

    concat_list = work_dir / "concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{p.resolve().as_posix()}'" for p in norm_files),
        encoding="utf-8",
    )

    raw_concat = work_dir / "concat_raw.mp4"
    subprocess.run(
        [
            ffmpeg_exe,
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(raw_concat),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    print("\n=== [3/3] 壓印字幕並輸出 1080p 30 秒總片 ===")
    out_mp4 = PROJECT_DIR / "六位固定演員班底_30秒自我介紹總片_1080p.mp4"
    ass_escaped = str(ass_path.resolve()).replace("\\", "/").replace(":", "\\:")
    subprocess.run(
        [
            ffmpeg_exe,
            "-y",
            "-i",
            str(raw_concat),
            "-vf",
            f"ass='{ass_escaped}'",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "copy",
            str(out_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    final_info = probe_clip(ffprobe_exe, out_mp4)
    print(
        f"\n✅ 組裝完成：{out_mp4}\n"
        f"   解析度：{final_info['width']}x{final_info['height']} | "
        f"時長：{final_info['duration']:.2f}s | audio={'YES' if final_info['has_audio'] else 'NO'}"
    )


if __name__ == "__main__":
    main()
