"""
使用聯發科 BreezyVoice (Splend1dchan/BreezyVoice-Playground) 生成 r01–r03 台灣國語旁白
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from gradio_client import Client, handle_file

PROJECT_DIR = Path(__file__).resolve().parent
BASE_DIR = PROJECT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import mv_builder  # noqa: E402

REF_WAV = BASE_DIR / "tank_inbound_sop" / "ref.wav"
REF_TEXT = "大家好，我是這個頻道的作者，今天我要跟大家分享一個實用的AI工具。"
OUT_DIR = PROJECT_DIR / "audio_breezy"
WORK_DIR = PROJECT_DIR / "_build" / "breezy_tmp"

JOBS = [
    (
        "r01",
        "匯入勝一排程與訂單，上傳檢驗截圖自動抓批號，五十二個廠區代號精準對齊，一鍵產出三合一單與紅字修正卡。",
    ),
    (
        "r02",
        "拖曳上傳報表自動解析，原料大車與倉庫七大棧板雙軌彙整，異常波動直接標紅預警，一鍵匯出兩份完整簡報。",
    ),
    (
        "r03",
        "雲端網頁免安裝秒開，點開教材直接看圖文與紅框標註，遇到問題隨時問智慧助教，新人上手零負擔。",
    ),
]


def probe_duration(ffmpeg_exe: str, path: Path) -> float:
    p = subprocess.run(
        [ffmpeg_exe, "-i", str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", p.stderr)
    if not m:
        return 0.0
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def normalize_wav_to_mp3(ffmpeg_exe: str, wav_path: Path, out_mp3: Path) -> None:
    """裁掉頭尾多餘靜音並套用 -16 LUFS 響度標準化，轉為 48kHz stereo MP3。"""
    fc = (
        "aresample=24000,aformat=sample_fmts=fltp:channel_layouts=mono,"
        "silenceremove=start_periods=1:start_threshold=-42dB:detection=peak,"
        "areverse,silenceremove=start_periods=1:start_threshold=-42dB:detection=peak,areverse,"
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000"
    )
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-i", str(wav_path),
            "-af", fc,
            "-c:a", "libmp3lame", "-b:a", "192k", "-ac", "2",
            str(out_mp3),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def main() -> None:
    if not REF_WAV.exists():
        raise FileNotFoundError(f"找不到參考音檔：{REF_WAV}")

    ffmpeg_exe = mv_builder.find_ffmpeg()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    print("[Init] 連線至聯發科 MediaTek BreezyVoice 雲端引擎...")
    client = Client("Splend1dchan/BreezyVoice-Playground")

    for sid, text in JOBS:
        out_mp3 = OUT_DIR / f"{sid}.mp3"
        if out_mp3.exists() and out_mp3.stat().st_size > 15_000:
            dur = probe_duration(ffmpeg_exe, out_mp3)
            print(f"[Skip] {out_mp3.name} 已存在 (dur={dur:.2f}s)")
            continue

        raw_wav = WORK_DIR / f"{sid}_raw.wav"
        for attempt in range(1, 5):
            try:
                t0 = time.time()
                res_wav = client.predict(
                    tts_text=text,
                    prompt_text=REF_TEXT,
                    prompt_wav_upload=handle_file(str(REF_WAV)),
                    prompt_wav_record=None,
                    seed=42,
                    select_which="上傳檔案",
                    api_name="/generate_audio",
                )
                shutil.copy2(res_wav, raw_wav)
                print(f"  ✔ [{sid}] BreezyVoice 生成完成 ({time.time() - t0:.1f}s)")
                break
            except Exception as exc:
                wait_s = 8 * attempt
                print(f"  [Retry {attempt}/4] ZeroGPU 忙碌 ({exc})，等待 {wait_s}s 後重試...")
                time.sleep(wait_s)
                client = Client("Splend1dchan/BreezyVoice-Playground")
        else:
            raise RuntimeError(f"{sid} 重試 4 次仍失敗")

        normalize_wav_to_mp3(ffmpeg_exe, raw_wav, out_mp3)
        dur = probe_duration(ffmpeg_exe, out_mp3)
        print(f"  ✅ [{sid}] 輸出：{out_mp3.name} | {out_mp3.stat().st_size:,} bytes | {dur:.2f}s")
        time.sleep(0.8)

    print("🎉 聯發科 BreezyVoice r01–r03 台灣口音旁白全部完成！")


if __name__ == "__main__":
    main()
