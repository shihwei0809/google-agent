"""
鴻勝數位三核心（三合一 × 季年報 × SOP線上教學）1080p MV 一鍵混剪合成器
========================================================================
順序：s01 -> s02 -> r01 -> s03 -> r02 -> s04 -> r03 -> s05
- 若 three_systems_mv/audio_breezy/r01~r03.mp3 存在且 > 40KB，自動疊入聯發科 BreezyVoice 台灣國語旁白
- 否則以動感科技背景音樂 (BGM) + 繁中重點大字條呈現實機操作段落
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

PROJECT_DIR = Path(__file__).resolve().parent
BASE_DIR = PROJECT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import mv_builder  # noqa: E402

W, H, FPS = 1920, 1080, 24
BUILD_DIR = PROJECT_DIR / "_build"
OUT_VIDEO = PROJECT_DIR / "鴻勝數位三核心_介紹MV_1080p.mp4"


def probe_media(ffmpeg_exe: str, path: Path) -> tuple[float, bool]:
    """回傳 (時長秒數, 是否含音軌)。"""
    p = subprocess.run(
        [ffmpeg_exe, "-i", str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", p.stderr)
    dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0
    has_audio = "Audio:" in p.stderr
    return dur, has_audio


def synthesize_auto_bgm(wav_path: Path, total_sec: float) -> None:
    """用 numpy 合成 120 BPM 柔和現代感企業科技和弦脈動 BGM (48kHz stereo WAV)。"""
    sr = 48000
    n_samples = int((total_sec + 2.0) * sr)
    t = np.linspace(0, total_sec + 2.0, n_samples, endpoint=False)

    # Cmaj7 - Am7 - Fmaj7 - G6 循環和弦（每小節 2 秒，120 BPM）
    chords = [
        [261.63, 329.63, 392.00, 493.88],
        [220.00, 261.63, 329.63, 392.00],
        [174.61, 220.00, 261.63, 329.63],
        [196.00, 246.94, 293.66, 329.63],
    ]
    beat_sec = 0.5  # 120 BPM
    beat_idx = (t / beat_sec).astype(int)
    bar_idx = (beat_idx // 4) % len(chords)

    # 溫暖 Pad 和弦
    pad = np.zeros_like(t)
    for b_i, chord in enumerate(chords):
        mask = bar_idx == b_i
        if not np.any(mask):
            continue
        t_m = t[mask]
        val = np.zeros_like(t_m)
        for freq in chord:
            val += 0.22 * np.sin(2 * np.pi * freq * t_m)
        pad[mask] = val

    # 輕快 8 分音符分解節奏（Pluck）
    step_sec = 0.25
    step_pos = (t % step_sec) / step_sec
    step_env = np.exp(-6.5 * step_pos)
    note_idx = (t / step_sec).astype(int) % 4
    pluck = np.zeros_like(t)
    for b_i, chord in enumerate(chords):
        for n_i in range(4):
            mask = (bar_idx == b_i) & (note_idx == n_i)
            if np.any(mask):
                freq = chord[n_i] * 2.0
                pluck[mask] = 0.16 * step_env[mask] * np.sin(2 * np.pi * freq * t[mask])

    # 柔和底鼓脈動（四四拍）
    beat_pos = (t % beat_sec) / beat_sec
    kick_env = np.exp(-14.0 * beat_pos)
    kick_freq = 55.0 + 65.0 * np.exp(-25.0 * beat_pos)
    kick = 0.25 * kick_env * np.sin(2 * np.pi * kick_freq * beat_pos)

    mix = 0.45 * pad + 0.40 * pluck + 0.35 * kick
    # 頭尾柔順淡入淡出
    fade_n = int(1.0 * sr)
    mix[:fade_n] *= np.linspace(0.0, 1.0, fade_n)
    mix[-fade_n:] *= np.linspace(1.0, 0.0, fade_n)
    mix = np.clip(mix * 0.65, -0.95, 0.95)

    stereo = np.stack([mix, mix], axis=1)
    pcm = (stereo * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def generate_ass_subtitles(segments: list[dict], ass_path: Path) -> None:
    """依各段實際時長生成精準對齊的繁中 .ass 字幕。"""
    header = f"""[Script Info]
Title: 鴻勝數位三核心 介紹MV
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Badge,Microsoft JhengHei,36,&H00FFE699,&H00FFFFFF,&H00101828,&HAA0B1220,1,0,0,0,100,100,2,0,3,2.0,1.5,7,54,54,42,1
Style: Dialogue,Microsoft JhengHei,46,&H00FFFFFF,&H0000D7FF,&H0010141E,&H88000000,1,0,0,0,100,100,2,0,1,3.0,2.0,2,80,80,54,1
Style: DemoHighlight,Microsoft JhengHei,44,&H0000F2FE,&H00FFFFFF,&H0008101C,&HCC0B1220,1,0,0,0,100,100,2,0,3,2.5,2.0,2,80,80,48,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    for seg in segments:
        t0 = mv_builder.fmt_ass_time(seg["start"])
        t1 = mv_builder.fmt_ass_time(seg["end"])
        badge = seg.get("badge", "")
        text = seg.get("subtitle", "")
        style = "DemoHighlight" if seg["is_demo"] else "Dialogue"
        if badge:
            lines.append(f"Dialogue: 1,{t0},{t1},Badge,,0,0,0,,{{\\fad(200,200)}}{badge}\n")
        if text:
            lines.append(f"Dialogue: 0,{t0},{t1},{style},,0,0,0,,{{\\fad(200,200)}}{text}\n")
    ass_path.write_text("".join(lines), encoding="utf-8-sig")


def resolve_scene_breezy_audio(ffmpeg_exe: str, item_id: str) -> Path | None:
    """偵測 s01~s05 是否有聯發科 BreezyVoice 台灣口語音檔（支援 s01/s05 男女雙人自動拼接）。"""
    breezy_dir = PROJECT_DIR / "audio_breezy"
    direct = breezy_dir / f"{item_id}.mp3"
    if direct.exists() and direct.stat().st_size > 15_000:
        return direct

    if item_id in ("s01", "s05"):
        f_mp3 = breezy_dir / f"{item_id}_f.mp3"
        m_mp3 = breezy_dir / f"{item_id}_m.mp3"
        if f_mp3.exists() and f_mp3.stat().st_size > 15_000 and m_mp3.exists() and m_mp3.stat().st_size > 15_000:
            f_dur, _ = probe_media(ffmpeg_exe, f_mp3)
            min_handoff_ms = 3800 if item_id == "s01" else 3200
            m_delay_ms = max(int((f_dur + 0.35) * 1000), min_handoff_ms)
            stitched = BUILD_DIR / f"stitched_{item_id}.mp3"
            subprocess.run(
                [
                    ffmpeg_exe, "-y",
                    "-i", str(f_mp3), "-i", str(m_mp3),
                    "-filter_complex",
                    (
                        f"[0:a]adelay=200|200[a0];"
                        f"[1:a]adelay={m_delay_ms}|{m_delay_ms}[a1];"
                        f"[a0][a1]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
                    ),
                    "-map", "[aout]",
                    "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(stitched),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return stitched
    return None


def main() -> None:
    ffmpeg_exe = mv_builder.find_ffmpeg()
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    sb = json.loads((PROJECT_DIR / "storyboard.json").read_text(encoding="utf-8"))
    scene_map = {s["id"]: s for s in sb["scenes"]}

    demo_specs = {
        "r01": {
            "video": PROJECT_DIR / "real_demos" / "r01_three_in_one.mp4",
            "audio": PROJECT_DIR / "audio_breezy" / "r01.mp3",
            "badge": "實機示範｜三合一單自動產生系統",
            "subtitle": "52 廠區自動對齊 ｜ COA OCR 精準嵌圖 ｜ 防覆蓋一鍵歸檔",
        },
        "r02": {
            "video": PROJECT_DIR / "real_demos" / "r02_quarterly_report.mp4",
            "audio": PROJECT_DIR / "audio_breezy" / "r02.mp3",
            "badge": "實機示範｜鴻勝資材部季年報智慧分析",
            "subtitle": "BI PDF / Excel 秒解析 ｜ 雙軌報表預警 ｜ 一鍵匯出雙 PPT",
        },
        "r03": {
            "video": PROJECT_DIR / "real_demos" / "r03_sop_training.mp4",
            "audio": PROJECT_DIR / "audio_breezy" / "r03.mp3",
            "badge": "實機示範｜SOP 線上教育訓練平台",
            "subtitle": "Cloudflare PWA 秒開 ｜ 畫布紅框直傳雲端 ｜ Gemini AI 助教 24H",
        },
    }

    order = ["s01", "s02", "r01", "s03", "r02", "s04", "r03", "s05"]
    norm_clips: list[Path] = []
    timeline_segs: list[dict] = []
    cur_t = 0.0

    print("🎬 開始統一正規化 8 段影片 (1920x1080 · 24fps · 48kHz)...")
    for item_id in order:
        norm_mp4 = BUILD_DIR / f"norm_{item_id}.mp4"
        is_demo = item_id.startswith("r")

        if not is_demo:
            sc = scene_map[item_id]
            lipsync_mp4 = PROJECT_DIR / "lipsynced_clips" / f"{item_id}_flow.mp4"
            use_lipsync = lipsync_mp4.exists() and lipsync_mp4.stat().st_size > 100_000
            src_mp4 = lipsync_mp4 if use_lipsync else (PROJECT_DIR / sc["flow_clip"])
            dur, has_aud = probe_media(ffmpeg_exe, src_mp4)
            vf = (
                f"scale={W}:{H}:force_original_aspect_ratio=increase,"
                f"crop={W}:{H},fps={FPS},setsar=1,format=yuv420p"
            )
            breezy_aud = None if use_lipsync else resolve_scene_breezy_audio(ffmpeg_exe, item_id)
            if use_lipsync:
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4),
                    "-vf", vf,
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                voice_note = "LatentSync 聯發科台灣口音對嘴"
            elif breezy_aud is not None:
                aud_dur, _ = probe_media(ffmpeg_exe, breezy_aud)
                if aud_dur > dur - 0.15:
                    tempo = min(1.18, aud_dur / max(0.5, dur - 0.20))
                    af = f"atempo={tempo:.3f},apad,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000"
                else:
                    af = "adelay=150|150,apad,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000"
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4), "-i", str(breezy_aud),
                    "-map", "0:v", "-map", "1:a",
                    "-vf", vf,
                    "-af", af,
                    "-t", f"{dur:.2f}",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                voice_note = "聯發科 BreezyVoice 台灣口語"
            elif has_aud:
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4),
                    "-vf", vf,
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                voice_note = "有原生對白"
            else:
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4),
                    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                    "-vf", vf,
                    "-shortest",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                voice_note = "無對白"
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            actual_dur, _ = probe_media(ffmpeg_exe, norm_mp4)
            timeline_segs.append({
                "id": item_id,
                "is_demo": False,
                "start": cur_t,
                "end": cur_t + actual_dur,
                "badge": sc.get("actor_label", ""),
                "subtitle": sc.get("dialogue_zh", ""),
                "has_voice": True,
            })
            cur_t += actual_dur
            print(f"  ✔ [{item_id}] AI 主持段：{actual_dur:.2f}s ({voice_note})")
        else:
            spec = demo_specs[item_id]
            src_mp4 = spec["video"]
            aud_mp3 = spec["audio"]
            if not (aud_mp3.exists() and aud_mp3.stat().st_size > 40_000):
                fallback_mp3 = PROJECT_DIR / "final_audio" / f"{item_id}.mp3"
                if fallback_mp3.exists() and fallback_mp3.stat().st_size > 40_000:
                    aud_mp3 = fallback_mp3
            vid_dur, _ = probe_media(ffmpeg_exe, src_mp4)
            has_valid_voice = aud_mp3.exists() and aud_mp3.stat().st_size > 40_000

            if has_valid_voice:
                aud_dur, _ = probe_media(ffmpeg_exe, aud_mp3)
                target_dur = max(vid_dur, aud_dur + 0.6)
                pad_dur = max(0.0, target_dur - vid_dur)
                vf = (
                    f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
                    f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps={FPS},setsar=1,"
                    f"tpad=stop_mode=clone:stop_duration={pad_dur:.2f},format=yuv420p"
                )
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4), "-i", str(aud_mp3),
                    "-vf", vf,
                    "-af", "adelay=250|250,apad,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000",
                    "-t", f"{target_dur:.2f}",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                note = f"含聯發科 BreezyVoice 旁白 ({aud_dur:.2f}s)"
            else:
                target_dur = vid_dur
                vf = (
                    f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
                    f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps={FPS},setsar=1,format=yuv420p"
                )
                cmd = [
                    ffmpeg_exe, "-y", "-i", str(src_mp4),
                    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                    "-vf", vf,
                    "-t", f"{target_dur:.2f}",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    str(norm_mp4),
                ]
                note = "動感 BGM 實機展示（可隨時於 audio_breezy/ 補入旁白升級）"

            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            actual_dur, _ = probe_media(ffmpeg_exe, norm_mp4)
            timeline_segs.append({
                "id": item_id,
                "is_demo": True,
                "start": cur_t,
                "end": cur_t + actual_dur,
                "badge": spec["badge"],
                "subtitle": spec["subtitle"],
                "has_voice": has_valid_voice,
            })
            cur_t += actual_dur
            print(f"  ✔ [{item_id}] 實機操作段：{actual_dur:.2f}s | {note}")

        norm_clips.append(norm_mp4)

    # 串接 8 段影片
    concat_txt = BUILD_DIR / "concat_list.txt"
    concat_txt.write_text(
        "\n".join(f"file '{c.resolve().as_posix()}'" for c in norm_clips),
        encoding="utf-8",
    )
    raw_concat = BUILD_DIR / "concat_raw.mp4"
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt),
            "-c:v", "copy", "-c:a", "copy", str(raw_concat),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # 準備 BGM（優先使用使用者自訂 bgm.mp3，否則自動合成科技感和弦 BGM）
    custom_bgm = PROJECT_DIR / "bgm.mp3"
    if custom_bgm.exists() and custom_bgm.stat().st_size > 20_000:
        bgm_src = custom_bgm
        print(f"🎵 使用自訂 BGM：{custom_bgm.name}")
    else:
        bgm_src = BUILD_DIR / "auto_bgm.wav"
        synthesize_auto_bgm(bgm_src, cur_t)
        print("🎵 已合成 120 BPM 柔和科技感背景音樂 (auto_bgm.wav)")

    # 依時間軸動態控制 BGM 閃避音量：有人聲講話壓低至 0.09，純實機展示拉高至 0.42
    vol_expr_parts = []
    for seg in timeline_segs:
        if not seg["has_voice"]:
            vol_expr_parts.append(f"between(t,{seg['start']:.2f},{seg['end']:.2f})*0.42")
    if vol_expr_parts:
        vol_expr = f"0.09+({'+'.join(vol_expr_parts)})*0.78"
    else:
        vol_expr = "0.09"

    # 生成繁中 .ass 字幕
    ass_path = BUILD_DIR / "subtitles.ass"
    generate_ass_subtitles(timeline_segs, ass_path)

    # 最終燒錄字幕 + 雙軌混音輸出 1080p
    ass_esc = ass_path.resolve().as_posix().replace(":", r"\:")
    print(f"🔥 正在壓製最終 1080p MV 成片：{OUT_VIDEO.name} (總長約 {cur_t:.1f}s)...")
    subprocess.run(
        [
            ffmpeg_exe, "-y",
            "-i", str(raw_concat),
            "-stream_loop", "-1", "-i", str(bgm_src),
            "-filter_complex",
            (
                f"[0:v]ass='{ass_esc}'[vout];"
                f"[1:a]aresample=48000,volume='{vol_expr}':eval=frame,afade=t=out:st={max(0.0, cur_t - 1.5):.2f}:d=1.5[bgm];"
                f"[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
            ),
            "-map", "[vout]",
            "-map", "[aout]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k",
            str(OUT_VIDEO),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    final_dur, final_aud = probe_media(ffmpeg_exe, OUT_VIDEO)
    print("\n" + "=" * 64)
    print(f"🎉 成片已完成：{OUT_VIDEO}")
    print(f"   檔案大小：{OUT_VIDEO.stat().st_size:,} bytes | 總時長：{final_dur:.2f}s | 含音軌：{final_aud}")
    print("=" * 64)


if __name__ == "__main__":
    main()
