"""
使用 Vertex AI Veo API（折抵 GCP 免費抵免額）生成儲槽進出貨檢點 MV 實景影片
================================================================================
預設採用最低費率 --draft 模式（veo-3.1-lite-generate-001 · 4秒 · 關音訊），
先低成本驗證動作與物理正確性；確認沒問題後再以 --prod 升級高階模型並輸出至 flow_clips/。

用法：
  python -u tank_sop_mv/gen_tank_veo_vertex.py --draft --only m10 m14 m15
  python -u tank_sop_mv/gen_tank_veo_vertex.py --prod --only m10 m14 m15
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime
from pathlib import Path
from typing import List, Tuple

from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent
STORYBOARD_PATH = BASE_DIR / "storyboard.json"
USAGE_LOG_PATH = BASE_DIR / "api_usage_log.json"
DRAFT_DIR = BASE_DIR / "veo_draft_clips"
PROD_DIR = BASE_DIR / "flow_clips"

PROJECT_ID = "geminiapi-496605"
LOCATION = "us-central1"

DRAFT_MODELS: List[Tuple[str, float]] = [
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-fast-generate-001", 0.10),
]
PROD_MODELS: List[Tuple[str, float]] = [
    ("veo-3.1-fast-generate-001", 0.10),
    ("veo-3.1-generate-001", 0.25),
]
USD_TO_NTD = 32.0
MAX_RUN_NTD = 250.0


def load_usage_log() -> dict:
    if USAGE_LOG_PATH.exists():
        return json.loads(USAGE_LOG_PATH.read_text(encoding="utf-8"))
    return {"entries": []}


def save_usage_log(data: dict) -> None:
    USAGE_LOG_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def record_usage(scene_id: str, mode: str, model: str, sec: int, usd_per_sec: float) -> Tuple[float, float]:
    est_usd = round(sec * usd_per_sec, 4)
    est_ntd = round(est_usd * USD_TO_NTD, 2)
    data = load_usage_log()
    month_prefix = datetime.now().strftime("%Y-%m")
    data["entries"].append(
        {
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "project": PROJECT_ID,
            "mode": mode,
            "scene_id": scene_id,
            "model": model,
            "duration_sec": sec,
            "est_usd": est_usd,
            "est_ntd": est_ntd,
        }
    )
    monthly_ntd = round(
        sum(e["est_ntd"] for e in data["entries"] if e["timestamp"].startswith(month_prefix)),
        2,
    )
    data["monthly_summary"] = {month_prefix: {"total_ntd": monthly_ntd}}
    save_usage_log(data)
    return est_ntd, monthly_ntd


def generate_one(
    client: genai.Client,
    scene_id: str,
    mode: str,
    prompt: str,
    out_mp4: Path,
    models: List[Tuple[str, float]],
    duration_sec: int,
    with_audio: bool,
    image_path: Path,
) -> None:
    last_err = None
    for model_name, usd_per_sec in models:
        try:
            print(
                f"[{scene_id}] 呼叫 Vertex AI {model_name} (I2V, {duration_sec}s, audio={with_audio}, keyframe={image_path.name}) ...",
                flush=True,
            )
            cfg = types.GenerateVideosConfig(
                aspect_ratio="16:9",
                duration_seconds=duration_sec,
                number_of_videos=1,
                generate_audio=with_audio,
            )
            op = client.models.generate_videos(
                model=model_name,
                prompt=prompt,
                image=types.Image.from_file(location=str(image_path)),
                config=cfg,
            )
            while not op.done:
                time.sleep(10)
                op = client.operations.get(op)
                print(f"[{scene_id}] 等待生成中 ({model_name})...", flush=True)

            if op.error:
                raise RuntimeError(f"Operation error: {op.error}")

            gen_videos = op.response.generated_videos if op.response else None
            if not gen_videos:
                raise RuntimeError("API 回傳空影片清單（可能觸發安全過濾）")

            vid = gen_videos[0].video
            out_mp4.parent.mkdir(parents=True, exist_ok=True)
            if getattr(vid, "video_bytes", None):
                out_mp4.write_bytes(vid.video_bytes)
            else:
                client.files.download(file=vid)
                vid.save(str(out_mp4))

            rate = usd_per_sec * (1.5 if with_audio else 1.0)
            est_ntd, monthly_ntd = record_usage(scene_id, mode, model_name, duration_sec, rate)
            print(
                f"[{scene_id}] ✅ 完成：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes) | 預估 NT${est_ntd} | 本月累計 NT${monthly_ntd}",
                flush=True,
            )
            return
        except Exception as exc:
            last_err = f"{model_name}: {exc}"
            print(f"[{scene_id}] ⚠️ {last_err}", flush=True)
    raise RuntimeError(f"[{scene_id}] 所有 Veo 模型均失敗，最後錯誤：{last_err}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Vertex AI Veo 儲槽 SOP 影片生成（支援 --draft 最低成本測試與 --prod 升級）")
    parser.add_argument("--draft", action="store_true", help="最低費率測試模式（veo-3.1-lite · 4秒 · 關音訊）")
    parser.add_argument("--prod", action="store_true", help="正式高階模式（veo-3.1-fast/standard · 6秒 · 輸出至 flow_clips/）")
    parser.add_argument("--only", nargs="+", required=True, help="指定鏡號，例如 --only m10 m14 m15")
    parser.add_argument("--duration", type=int, default=0, help="覆寫秒數（預設 draft=4s, prod=6s）")
    parser.add_argument("--with-audio", action="store_true", help="開啟 Veo 原生音訊（預設關閉）")
    parser.add_argument("--force", action="store_true", help="強制覆寫已存在的 MP4")
    args = parser.parse_args()

    is_prod = bool(args.prod and not args.draft)
    mode = "prod" if is_prod else "draft"
    duration_sec = args.duration if args.duration > 0 else (6 if is_prod else 4)
    models = PROD_MODELS if is_prod else DRAFT_MODELS
    out_dir = PROD_DIR if is_prod else DRAFT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    sb = json.loads(STORYBOARD_PATH.read_text(encoding="utf-8"))
    target_set = set(args.only)
    scenes = [s for s in sb["scenes"] if s["id"] in target_set]
    if not scenes:
        raise ValueError(f"找不到指定鏡號：{target_set}")

    todo = []
    for sc in scenes:
        sid = sc["id"]
        out_mp4 = out_dir / (f"{sid}_flow.mp4" if is_prod else f"{sid}_draft.mp4")
        if out_mp4.exists() and out_mp4.stat().st_size > 50_000 and not args.force:
            print(f"⚡ 略過已存在：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
            continue
        kf = BASE_DIR / sc["keyframe"]
        if not kf.exists():
            raise FileNotFoundError(f"{sid} 找不到首幀圖：{kf}")
        todo.append((sc, kf, out_mp4))

    if not todo:
        print("✅ 所選鏡號均已存在。")
        return

    rate = models[0][1] * (1.5 if args.with_audio else 1.0)
    est_total_ntd = len(todo) * duration_sec * rate * USD_TO_NTD
    if est_total_ntd > MAX_RUN_NTD:
        raise RuntimeError(f"預估費用 NT${est_total_ntd:.1f} 超過單次硬煞車上限 NT${MAX_RUN_NTD}")

    print(f"🚀 [Vertex AI Veo] 模式={mode} | 鏡數={len(todo)} | 秒數={duration_sec}s | 預估扣抵 GCP 抵免額約 NT${est_total_ntd:.1f}")
    client = genai.Client(vertexai=True, project=PROJECT_ID, location=LOCATION)
    for sc, kf, out_mp4 in todo:
        generate_one(
            client=client,
            scene_id=sc["id"],
            mode=mode,
            prompt=sc["flow_prompt_en"],
            out_mp4=out_mp4,
            models=models,
            duration_sec=duration_sec,
            with_audio=args.with_audio,
            image_path=kf,
        )

    print(f"\n🎉 完成！輸出目錄：{out_dir}")


if __name__ == "__main__":
    main()
