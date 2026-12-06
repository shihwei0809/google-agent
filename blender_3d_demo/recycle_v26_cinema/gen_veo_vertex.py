"""使用 Vertex AI Veo API (折抵 GCP 抵用金) 生成過場影片，支援 --draft 省錢測試與自動記帳"""

import argparse
import json
import time
from datetime import datetime
from pathlib import Path

from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent
STORYBOARD_PATH = BASE_DIR / "storyboard.json"
USAGE_LOG_PATH = BASE_DIR / "api_usage_log.json"
OUT_DIR = Path(r"C:\GOOGLE ANGET\回收液入料記錄\docs\v26_visual_assets\flow_clips_veo")

PROJECT_ID = "geminiapi-496605"
LOCATION = "us-central1"

PROD_MODELS = [
    ("veo-3.1-fast-generate-001", 0.10),   # 無音訊預估較低費率
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-generate-001", 0.25),
]
DRAFT_MODELS = [
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-fast-generate-001", 0.10),
]
USD_TO_NTD = 32.0
MAX_RUN_NTD = 300.0


def load_usage_log() -> dict:
    if USAGE_LOG_PATH.exists():
        return json.loads(USAGE_LOG_PATH.read_text(encoding="utf-8"))
    return {"entries": []}


def save_usage_log(data: dict):
    USAGE_LOG_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def record_usage(scene_id: str, model: str, sec: int, usd_per_sec: float) -> tuple[float, float]:
    est_usd = round(sec * usd_per_sec, 4)
    est_ntd = round(est_usd * USD_TO_NTD, 2)
    data = load_usage_log()
    month_prefix = datetime.now().strftime("%Y-%m")
    data["entries"].append({
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "project": PROJECT_ID,
        "scene_id": scene_id,
        "model": model,
        "duration_sec": sec,
        "est_usd": est_usd,
        "est_ntd": est_ntd,
    })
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
    prompt: str,
    out_mp4: Path,
    models: list[tuple[str, float]],
    duration_sec: int,
    with_audio: bool,
    image_path: Path | None = None,
):
    last_err = None
    for model_name, usd_per_sec in models:
        try:
            mode_tag = "I2V" if image_path else "T2V"
            print(f"[{scene_id}] 嘗試 Vertex AI 模型：{model_name} ({mode_tag}, {duration_sec}s, audio={with_audio}) ...", flush=True)
            cfg = types.GenerateVideosConfig(
                aspect_ratio="16:9",
                duration_seconds=duration_sec,
                number_of_videos=1,
                generate_audio=with_audio,
            )
            kwargs = dict(model=model_name, prompt=prompt, config=cfg)
            if image_path:
                kwargs["image"] = types.Image.from_file(location=str(image_path))
            op = client.models.generate_videos(**kwargs)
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
            if getattr(vid, "video_bytes", None):
                out_mp4.write_bytes(vid.video_bytes)
            else:
                client.files.download(file=vid)
                vid.save(str(out_mp4))

            rate = usd_per_sec * (1.5 if with_audio else 1.0)
            est_ntd, monthly_ntd = record_usage(scene_id, model_name, duration_sec, rate)
            print(f"[{scene_id}] ✅ 完成：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes) | 預估 NT${est_ntd} | 本月累計 NT${monthly_ntd}", flush=True)
            return
        except Exception as e:
            last_err = f"{model_name}: {e}"
            print(f"[{scene_id}] ⚠️ {last_err}", flush=True)
    raise RuntimeError(f"[{scene_id}] 所有 Veo 模型均失敗，最後錯誤：{last_err}")


def main():
    parser = argparse.ArgumentParser(description="Vertex AI Veo 影片生成（含 --draft 省錢測試與費用記帳）")
    parser.add_argument("--draft", action="store_true", help="省錢測試模式（veo-3.1-lite + 4秒 + 關音訊）")
    parser.add_argument("--only", nargs="+", default=[], help="只生成指定鏡號，例如 --only s03")
    parser.add_argument("--duration", type=int, default=0, help="覆寫秒數（預設 draft=4s, 正式=6s）")
    parser.add_argument("--with-audio", action="store_true", help="開啟 Veo 原生音訊（預設關閉，改由自有腳本配音）")
    parser.add_argument("--image", type=str, default="", help="首幀圖路徑（圖生影）")
    parser.add_argument("--prompt", type=str, default="", help="覆寫提示詞")
    parser.add_argument("--out", type=str, default="", help="指定輸出 MP4 路徑")
    args = parser.parse_args()

    image_path = Path(args.image).resolve() if args.image else None
    if image_path and not image_path.exists():
        raise FileNotFoundError(f"找不到首幀圖：{image_path}")

    duration_sec = args.duration if args.duration > 0 else (4 if args.draft else 6)
    models = DRAFT_MODELS if args.draft else PROD_MODELS

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sb = json.loads(STORYBOARD_PATH.read_text(encoding="utf-8"))
    target_ids = set(args.only) if args.only else {"s01", "s02", "s03"}
    scenes = [s for s in sb["scenes"] if s["id"] in target_ids]
    if not scenes:
        raise ValueError(f"找不到指定鏡號：{target_ids}")

    rate = models[0][1] * (1.5 if args.with_audio else 1.0)
    est_total_ntd = len(scenes) * duration_sec * rate * USD_TO_NTD
    if est_total_ntd > MAX_RUN_NTD:
        raise RuntimeError(f"預估費用 NT${est_total_ntd:.1f} 超過單次硬煞車上限 NT${MAX_RUN_NTD}")

    client = genai.Client(vertexai=True, project=PROJECT_ID, location=LOCATION)
    for sc in scenes:
        idx = int(sc["id"].lstrip("s"))
        tag = "_draft" if args.draft else ""
        out_mp4 = Path(args.out).resolve() if args.out else (OUT_DIR / f"v{idx:02d}{tag}.mp4")
        prompt_text = args.prompt or sc["flow_prompt_en"]
        generate_one(client, sc["id"], prompt_text, out_mp4, models, duration_sec, args.with_audio, image_path=image_path)

    print("VEO_VERTEX_ALL_DONE:", OUT_DIR)


if __name__ == "__main__":
    main()
