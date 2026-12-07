"""
BPM 一般費用報銷單｜Flow AI 真人 × 後製合成版自動化剪輯管線
==============================================================
使用 5 段 Google Flow AI 真人片 (live_v01 ~ live_v05.mp4) 搭配
bpm_sop/figures/* 真實系統截圖與 bpm_sop/audio/shot01~08.mp3，
透過 HUD 側邊滑入 / PiP 右下講師窗 / 滿版電影轉場一鍵輸出 1080p 成片。

用法：
  python build_bpm_live_composite.py --preview   # 快速測試 Shot 01 (HUD) + Shot 03 (PiP)
  python build_bpm_live_composite.py             # 輸出完整 1080p 成片
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
CINEMA_SCRIPTS = BASE_DIR.parent / ".agents" / "skills" / "sop-cinema-video" / "scripts"
if str(CINEMA_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(CINEMA_SCRIPTS))

from cinema_post_engine import (
    concat_with_xfade,
    mix_bgm_with_ducking,
    probe_duration,
    render_cinema_flow_clip,
    render_cover_clip,
    render_ending_clip,
    render_hud_composite_clip,
    render_pip_speaker_clip,
)

OUT_ROOT = BASE_DIR / "bpm_sop"
FIG_DIR = OUT_ROOT / "figures"
FLOW_CLIPS_DIR = OUT_ROOT / "flow_clips"
FLOW_FRAMES_DIR = OUT_ROOT / "flow_frames"
AUDIO_DIR = OUT_ROOT / "audio"
WORK_DIR = OUT_ROOT / "live_composite_work"
MANIFEST_PATH = OUT_ROOT / "storyboard_manifest.json"
FINAL_OUT_PATH = OUT_ROOT / "BPM_一般費用報銷單_真人後製合成版.mp4"
PREVIEW_OUT_PATH = WORK_DIR / "preview_hud_pip.mp4"

SHOT_COMPOSITE_PLAN: Dict[str, dict] = {
    "shot01": {
        "mode": "hud",
        "flow": "live_v01.mp4",
        "badge": "01 / 08｜行前準備",
        "figures": ["fig07_route_go.jpg", "fig08_route_back.jpg", "fig06_etag_official_pdf.png"],
        "fallback_fig": "fig06_etag_record.jpg",
    },
    "shot02": {
        "mode": "hud",
        "flow": "live_v02.mp4",
        "badge": "02 / 08｜帶入出差單",
        "figures": ["fig01_entry_epm.png", "fig02_trip_selector.jpg"],
    },
    "shot03": {
        "mode": "pip",
        "flow": "live_v02.mp4",
        "badge": "03 / 08｜私車公用 A05",
        "figures": ["fig03_a05_mileage.jpg"],
    },
    "shot04": {
        "mode": "hud",
        "flow": "live_v03.mp4",
        "badge": "04 / 08｜eTag 獨立 A07",
        "figures": ["fig06_etag_official_pdf.png", "fig04_a05_list_check.jpg"],
        "fallback_fig": "fig06_etag_record.jpg",
    },
    "shot05": {
        "mode": "pip",
        "flow": "live_v04.mp4",
        "badge": "05 / 08｜高鐵車資 A01",
        "figures": ["fig10_a01_hsr.png"],
    },
    "shot06": {
        "mode": "pip",
        "flow": "live_v04.mp4",
        "badge": "06 / 08｜停車費與稅別",
        "figures": ["fig11_a06_parking.png"],
    },
    "shot07": {
        "mode": "hud",
        "flow": "live_v05.mp4",
        "badge": "07 / 08｜總檢核與送簽",
        "figures": ["fig09_multi_list.jpg"],
    },
    "shot08": {
        "mode": "full",
        "flow": "live_v05.mp4",
        "badge": "08 / 08｜正本交件核准",
        "figures": [],
    },
}


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise FileNotFoundError("找不到 ffmpeg，請先安裝 FFmpeg 或 imageio-ffmpeg") from exc


def resolve_figures(plan: dict, manifest_figs: List[dict]) -> tuple[List[Path], List[str]]:
    caption_by_name = {Path(item["file"]).name: item.get("caption", "") for item in manifest_figs}
    paths: List[Path] = []
    captions: List[str] = []
    for fname in plan.get("figures", []):
        p = FIG_DIR / fname
        if not p.exists() and fname == "fig06_etag_official_pdf.png" and plan.get("fallback_fig"):
            p = FIG_DIR / plan["fallback_fig"]
        if p.exists():
            paths.append(p)
            captions.append(caption_by_name.get(p.name, p.stem))
    return paths, captions


def print_flow_inventory() -> None:
    print("\n=== Flow AI 真人素材盤點 (bpm_sop/flow_clips/) ===")
    for idx in range(1, 6):
        name = f"live_v0{idx}.mp4"
        p = FLOW_CLIPS_DIR / name
        status = "OK (已就位)" if p.exists() else "MISSING (將自動以質感佔位槽替代)"
        print(f"  - {name:<14} : {status}")
    print("==================================================\n")


def render_single_shot(
    ffmpeg_exe: str,
    shot: dict,
    step_idx: int,
    total_steps: int,
) -> Path:
    sid = shot["id"]
    plan = SHOT_COMPOSITE_PLAN[sid]
    mode = plan["mode"]
    flow_path = FLOW_CLIPS_DIR / plan["flow"]
    flow_arg: Optional[Path] = flow_path if flow_path.exists() else None
    audio_path = AUDIO_DIR / f"{sid}.mp3"
    audio_arg: Optional[Path] = audio_path if audio_path.exists() else None
    out_mp4 = WORK_DIR / f"{sid}_{mode}.mp4"

    fig_paths, captions = resolve_figures(plan, shot.get("figures", []))
    subtitle = shot.get("subtitle", "")
    badge = plan["badge"]
    key_points = shot.get("key_points", [])

    print(f"[合成] {sid} ({mode.upper()}) -> {out_mp4.name} | flow={'有' if flow_arg else '佔位'}")

    if mode == "hud":
        return render_hud_composite_clip(
            ffmpeg_exe=ffmpeg_exe,
            flow_mp4=flow_arg,
            figure_paths=fig_paths,
            audio_path=audio_arg,
            out_mp4=out_mp4,
            subtitle=subtitle,
            chapter_badge=badge,
            key_points=key_points,
            captions=captions,
            step_idx=step_idx,
            total_steps=total_steps,
            placeholder_label=f"{plan['flow']} (左 1/3 真人)",
        )
    if mode == "pip":
        return render_pip_speaker_clip(
            ffmpeg_exe=ffmpeg_exe,
            flow_mp4=flow_arg,
            figure_paths=fig_paths,
            audio_path=audio_arg,
            out_mp4=out_mp4,
            subtitle=subtitle,
            chapter_badge=badge,
            key_points=key_points,
            captions=captions,
            step_idx=step_idx,
            total_steps=total_steps,
            crop_left_third=True,
            placeholder_label=f"{plan['flow']} (PiP 講師)",
        )

    # mode == "full"
    if flow_arg is not None:
        return render_cinema_flow_clip(
            ffmpeg_exe=ffmpeg_exe,
            flow_mp4=flow_arg,
            audio_path=audio_arg,
            out_mp4=out_mp4,
            duration=None,
            subtitle=subtitle,
            chapter_badge=badge,
        )
    return render_hud_composite_clip(
        ffmpeg_exe=ffmpeg_exe,
        flow_mp4=None,
        figure_paths=[],
        audio_path=audio_arg,
        out_mp4=out_mp4,
        subtitle=subtitle,
        chapter_badge=badge,
        key_points=key_points,
        captions=["申請人備齊正本 → 人事核對 → 會計審核"],
        step_idx=step_idx,
        total_steps=total_steps,
        placeholder_label=f"{plan['flow']} (滿版收尾)",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="BPM 一般費用報銷單｜Flow AI 真人後製合成管線")
    parser.add_argument("--preview", action="store_true", help="僅合成 Shot 01 (HUD) + Shot 03 (PiP) 供快速驗證")
    parser.add_argument("--no-bgm", action="store_true", help="不混音背景音樂 bpm_sop/bgm.mp3")
    args = parser.parse_args()

    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"找不到分鏡設定檔：{MANIFEST_PATH}")

    ffmpeg_exe = find_ffmpeg()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    shots = manifest.get("shots", [])
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    print_flow_inventory()

    if args.preview:
        target_ids = {"shot01", "shot03"}
        selected = [(idx + 1, s) for idx, s in enumerate(shots) if s["id"] in target_ids]
        clips = [render_single_shot(ffmpeg_exe, s, step_idx, len(shots)) for step_idx, s in selected]
        concat_with_xfade(ffmpeg_exe, clips, PREVIEW_OUT_PATH, fade_sec=0.4)
        dur = probe_duration(ffmpeg_exe, PREVIEW_OUT_PATH)
        print(f"\n✅ 預覽版輸出完成：{PREVIEW_OUT_PATH}（{dur:.2f}s）")
        return

    cover_img = FLOW_FRAMES_DIR / "cover.png"
    ending_img = FLOW_FRAMES_DIR / "ending.png"
    cover_mp4 = render_cover_clip(
        ffmpeg_exe=ffmpeg_exe,
        out_mp4=WORK_DIR / "00_cover.mp4",
        title="BPM 一般費用報銷單｜真人互動實務版",
        subtitle="Flow AI 真人講解 × 高清真實系統表單後製合成",
        cover_img=cover_img if cover_img.exists() else None,
        duration=3.0,
    )

    shot_clips = [
        render_single_shot(ffmpeg_exe, s, idx + 1, len(shots))
        for idx, s in enumerate(shots)
        if s["id"] in SHOT_COMPOSITE_PLAN
    ]

    ending_mp4 = render_ending_clip(
        ffmpeg_exe=ffmpeg_exe,
        out_mp4=WORK_DIR / "99_ending.mp4",
        title="謝謝收看",
        subtitle="申請人備齊正本・人事核對無誤・會計審核撥款",
        end_img=ending_img if ending_img.exists() else None,
        duration=3.0,
    )

    raw_concat = WORK_DIR / "concat_raw.mp4"
    concat_with_xfade(ffmpeg_exe, [cover_mp4, *shot_clips, ending_mp4], raw_concat, fade_sec=0.4)

    bgm_path = OUT_ROOT / "bgm.mp3"
    if not args.no_bgm and bgm_path.exists():
        print("[混音] 套用 BGM 語音自動閃避 (sidechaincompress)...")
        mix_bgm_with_ducking(ffmpeg_exe, raw_concat, bgm_path, FINAL_OUT_PATH)
    else:
        shutil.copy2(raw_concat, FINAL_OUT_PATH)

    dur = probe_duration(ffmpeg_exe, FINAL_OUT_PATH)
    print(f"\n✅ 完整 1080p 成片輸出完成：{FINAL_OUT_PATH}（{dur:.2f}s）")


if __name__ == "__main__":
    main()
