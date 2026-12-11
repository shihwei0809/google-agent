"""使用 Vertex AI Veo API (折抵 GCP 抵用金並寫入共用 vertex_ledger 總帳) 生成《地磅過磅記錄》實景動態"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from google import genai
from google.genai import types

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
BLENDER_DIR = BASE_DIR.parent
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

import vertex_ledger  # noqa: E402

KEYFRAME_DIR = BASE_DIR / "flow_keyframes"
DRAFT_DIR = BASE_DIR / "veo_draft_clips"
PROD_DIR = BASE_DIR / "veo_prod_clips"

PROJECT_ID = "geminiapi-496605"
LOCATION = "us-central1"

DRAFT_MODELS = [
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-fast-generate-001", 0.10),
]
PROD_MODELS = [
    ("veo-3.1-fast-generate-001", 0.10),
    ("veo-3.1-generate-001", 0.25),
]
USD_TO_NTD = 32.0

SCENES = [
    {
        "id": "s01",
        "image": KEYFRAME_DIR / "s01_weighbridge_dawn.png",
        "prompt": (
            "Smooth low-angle tracking shot, the stainless-steel chemical tank truck rolls steadily onto the ground-level weighbridge scale platform "
            "and comes to a gentle stop beside the lit weighbridge booth, realistic suspension motion and morning sunlight, no text."
        ),
    },
    {
        "id": "s06",
        "image": KEYFRAME_DIR / "s06_isotank_drop.png",
        "prompt": (
            "Steady documentary camera pan, the unhooked white tractor truck head slowly drives forward away from the parked ISO tank semi-trailer "
            "resting firmly on its landing gear legs in front of the storage tanks, crisp industrial daylight, no text."
        ),
    },
    {
        "id": "s09",
        "image": KEYFRAME_DIR / "s09_packaging_pallet.png",
        "prompt": (
            "The white wing-body semi-truck, all its tires, and the yellow wheel chocks wedged under the tires remain 100% stationary and completely parked still throughout the entire shot (the truck does NOT move). "
            "Only the camera performs a slow smooth push-in toward the row of stretch-wrapped blue chemical drum pallets, while a warehouse worker in a high-visibility safety vest and hard hat walks alongside checking the pallet shipping labels with a clipboard, no text."
        ),
    },
    {
        "id": "s17",
        "image": KEYFRAME_DIR / "s17_truck_exit_sunset.png",
        "prompt": (
            "Smooth cinematic follow shot as the stainless-steel tank truck drives forward past the raised weighbridge gate barrier "
            "onto the clean plant exit road bathed in warm golden-hour sunset light, no text."
        ),
    },
]


def generate_one(
    client: genai.Client,
    scene_id: str,
    mode: str,
    image_path: Path,
    prompt: str,
    out_mp4: Path,
    models: list[tuple[str, float]],
    duration_sec: int,
    with_audio: bool,
) -> None:
    if not image_path.exists():
        raise FileNotFoundError(f"找不到首幀參考圖：{image_path}")

    last_err = None
    for model_name, usd_per_sec in models:
        try:
            print(f"[{scene_id}] 呼叫 Vertex AI {model_name} ({mode}, {duration_sec}s, audio={with_audio}) ...", flush=True)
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
            est_ntd, monthly_ntd, remaining_ntd = vertex_ledger.record_usage(
                subproject="weighbridge_sop",
                scene_id=scene_id,
                model=model_name,
                sec=duration_sec,
                usd_per_sec=rate,
                mode=mode,
                gcp_project=PROJECT_ID,
                usd_to_ntd=USD_TO_NTD,
            )
            print(
                f"[{scene_id}] ✅ 完成：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes) | "
                f"預估 NT${est_ntd} | 本月累計 NT${monthly_ntd} | 總帳剩餘 NT${remaining_ntd}",
                flush=True,
            )
            return
        except Exception as e:
            last_err = f"{model_name}: {e}"
            print(f"[{scene_id}] ⚠️ {last_err}", flush=True)
    raise RuntimeError(f"[{scene_id}] 所有 Veo 模型均失敗：{last_err}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prod", action="store_true", help="使用正式畫質模型與較長秒數（預設為 --draft 省錢模式）")
    parser.add_argument("--sec", type=int, default=0, help="覆寫生成秒數（預設 draft=4s, prod=6s）")
    parser.add_argument("--audio", action="store_true", help="開啟原生音訊（預設關閉省一半費用）")
    parser.add_argument("--only", nargs="*", help="只跑指定 scene_id，例如 --only s01 s06")
    parser.add_argument("--force", action="store_true", help="覆寫已存在影片")
    args = parser.parse_args()

    mode = "prod" if args.prod else "draft"
    models = PROD_MODELS if args.prod else DRAFT_MODELS
    duration_sec = args.sec if args.sec > 0 else (6 if args.prod else 4)
    out_dir = PROD_DIR if args.prod else DRAFT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    client = genai.Client(vertexai=True, project=PROJECT_ID, location=LOCATION)

    for sc in SCENES:
        sid = sc["id"]
        if args.only and sid not in args.only:
            continue
        out_mp4 = out_dir / f"{sid}_{mode}.mp4"
        if out_mp4.exists() and out_mp4.stat().st_size > 10_000 and not args.force:
            print(f"[{sid}] ⏭️ 已存在 {out_mp4.name}，跳過（加 --force 可重洗）")
            continue
        generate_one(
            client=client,
            scene_id=sid,
            mode=mode,
            image_path=sc["image"],
            prompt=sc["prompt"],
            out_mp4=out_mp4,
            models=models,
            duration_sec=duration_sec,
            with_audio=args.audio,
        )


if __name__ == "__main__":
    main()
