"""2027 鴻勝化學家庭日｜Vertex AI Veo 3.1 圖生影批次腳本（折抵 GCP 抵用金＋自動寫入總帳本）"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent
LEDGER_DIR = Path(r"C:\GOOGLE ANGET\blender_3d_demo")
if str(LEDGER_DIR) not in sys.path:
    sys.path.insert(0, str(LEDGER_DIR))
import vertex_ledger

FRAMES_DIR = BASE_DIR / "flow_frames"
OUT_DIR = BASE_DIR / "flow_clips"

PROJECT_ID = "geminiapi-496605"
LOCATION = "us-central1"

PROD_MODELS = [
    ("veo-3.1-fast-generate-001", 0.10),
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-generate-001", 0.25),
]
DRAFT_MODELS = [
    ("veo-3.1-lite-generate-001", 0.08),
    ("veo-3.1-fast-generate-001", 0.10),
]
USD_TO_NTD = 32.0

SCENES = [
    {
        "id": "s01",
        "title": "陽光草地開場",
        "frame": "Shot01_陽光草地開場.jpg",
        "prompt": "35mm cinema lens, slow smooth dolly push-in following the father, mother, and 6-year-old girl walking forward happily hand-in-hand toward the camera along the sunlit Taichung farm path. Strictly keep the same 180-degree axis with wooden pavilions on frame-left and bunting flags on frame-right, NO mirror flip. Natural cheerful steps, gentle wind swaying the colorful bunting flags and hair strands, warm golden morning lens flare, photorealistic, NO text, NO watermarks.",
    },
    {
        "id": "s02",
        "title": "農場入口迎接",
        "frame": "Shot02_農場入口迎接.jpg",
        "prompt": "35mm cinema lens, gentle slow push-in. The young Taiwanese man and woman smile warmly toward the camera at the wooden farm archway with welcoming open-hand gestures as festive bunting flags sway gently in the bright morning breeze. Keep wooden archway on frame-left, NO mirror flip, natural skin and fabric motion, NO text, NO watermarks.",
    },
    {
        "id": "s03",
        "title": "竹筒飯DIY與堆土窯",
        "frame": "Shot03_竹筒飯DIY與堆土窯.jpg",
        "prompt": "35mm cinema lens, medium close-up with gentle smooth pan slightly right. Under the wooden pavilion, the man holds the green bamboo tube steady while the woman smiles warmly and scoops seasoned glutinous rice into the tube with a spoon; in the soft-focus background on frame-right, colleagues naturally stack clay clods onto the earth kiln. Authentic natural hand movements, warm daylight, NO text, NO watermarks.",
    },
    {
        "id": "s04",
        "title": "多肉陶盆與陀螺彩繪",
        "frame": "Shot04_多肉陶盆與陀螺彩繪.jpg",
        "prompt": "50mm cinema lens, gentle slow push-in toward the woman and the 6-year-old girl painting the wooden spinning top together at the sunlit workshop table. Keep open window ALWAYS on frame-left and the woman ALWAYS on frame-right. Smooth brushstroke motion on the spinning top, joyful smiling exchange, soft-focus families strolling outside in warm daylight, NO text.",
    },
    {
        "id": "s05",
        "title": "開窯品嘗土窯美食",
        "frame": "Shot05_開窯品嘗土窯美食.jpg",
        "prompt": "35mm cinema lens, subtle slow push-in at the sunlit picnic table. The man carefully parts open the steaming foil-wrapped roasted sweet potato as gentle white steam curls upward into the golden afternoon light, while the woman leans in happily clapping softly with an amazed smile. Distant earth kiln emits subtle wisps of smoke in bokeh background, natural appetizing motion, NO text.",
    },
    {
        "id": "s06",
        "title": "車內導航出發",
        "frame": "Shot06_車內導航出發.jpg",
        "prompt": "35mm cinema lens, subtle handheld breathing inside the parked family SUV. The woman turns happily toward the man showing the colorful map route on her smartphone while the man nods cheerfully with hands resting calmly on the steering wheel. Soft tree shadows shift gently outside, NO readable text, NO watermarks.",
    },
    {
        "id": "s07",
        "title": "員工報到眷屬休息",
        "frame": "Shot07_員工報到眷屬休息.jpg",
        "prompt": "35mm cinema lens, steady medium shot with slight rack-focus warmth. In foreground left, the man smoothly taps his smartphone screen with a relaxed smile; in background right, the woman and the little girl sip water comfortably on the shaded wooden bench. Keep the man on frame-left and woman on frame-right, NO text.",
    },
    {
        "id": "s08",
        "title": "亮出憑證三秒通關",
        "frame": "Shot08_亮出憑證三秒通關.jpg",
        "prompt": "35mm cinema lens, subtle smooth side-step right. The man on frame-left tilts his smartphone pass slightly toward the smiling teal-shirt staff member on frame-right, who nods warmly and gestures welcome. Smooth natural hand movement, crisp daylight, NO text.",
    },
    {
        "id": "s09",
        "title": "手動補簽協助",
        "frame": "Shot09_手動補簽協助.jpg",
        "prompt": "50mm cinema lens, gentle medium close-up. The woman on frame-left smiles reassuringly and points gently toward the smartphone held by the smiling male colleague on frame-right as he taps the screen smoothly. Warm supportive expressions, soft outdoor bokeh, NO text.",
    },
    {
        "id": "s10",
        "title": "查看分組行程",
        "frame": "Shot10_查看分組行程.jpg",
        "prompt": "35mm cinema lens, subtle slow arc around the man and woman standing shoulder-to-shoulder on the sunlit lawn. The man scrolls his smartphone gently while the woman points lightly at the screen and smiles, nodding happily as they plan their farm activities, NO text.",
    },
    {
        "id": "s11",
        "title": "上午分流DIY與遊園導覽",
        "frame": "Shot11_上午分流DIY與遊園導覽.jpg",
        "prompt": "35mm cinema lens, smooth gentle tracking follow. Foreground left: the woman and the 6-year-old girl walk cheerfully toward the craft pavilion carrying terracotta succulent pots and a wooden top; background right: the man and colleagues stroll smoothly along the sunlit garden tour path. Natural daylight, NO text.",
    },
    {
        "id": "s12",
        "title": "下午開窯時刻",
        "frame": "Shot12_下午開窯時刻.jpg",
        "prompt": "35mm cinema lens, steady medium shot. Wearing white cotton gloves, the man carefully lifts the steaming foil-wrapped food package from the opened earth kiln using the long shovel as white steam rises, while the woman and colleagues cheer and clap happily beside him, NO text.",
    },
    {
        "id": "s13",
        "title": "行前裝備Check長褲球鞋防蚊",
        "frame": "Shot13_行前裝備Check長褲球鞋防蚊.jpg",
        "prompt": "35mm cinema lens, gentle upward tilt-and-push in bright morning light. The man adjusts his daypack strap giving a cheerful thumbs-up while the woman smiles warmly holding up the green-and-white spray bottle, showing off their comfortable outdoor long pants and sneakers, NO text.",
    },
    {
        "id": "s14",
        "title": "環保小尖兵撕膜疊杯回收",
        "frame": "Shot14_環保小尖兵撕膜疊杯回收.jpg",
        "prompt": "35mm cinema lens, gentle steady medium shot at the picnic area. The woman and the 6-year-old girl smoothly peel the cup lid, stack the clear empty cups together, and place them neatly into the green recycling bin with proud smiles. Bright natural daylight, NO text.",
    },
    {
        "id": "s15",
        "title": "現場HR服務台",
        "frame": "Shot15_現場HR服務台.jpg",
        "prompt": "35mm cinema lens, subtle smooth push-in. The man holding his smartphone smiles with relief as the friendly HR service desk staff member beside the shaded booth gestures warmly pointing the direction along the tree-lined farm path, NO text.",
    },
    {
        "id": "s16",
        "title": "賦歸回程車上填寫滿意度",
        "frame": "Shot16_賦歸回程車上填寫滿意度.jpg",
        "prompt": "35mm cinema lens, gentle smooth vehicle motion inside the SUV at golden sunset. The woman taps her smartphone happily with a content smile while cradling the terracotta succulent pot on her lap; soft tree-lined road scenery glides gently past the car windows, NO readable text.",
    },
    {
        "id": "s17",
        "title": "夕陽草地大合照",
        "frame": "Shot17_夕陽草地大合照.jpg",
        "prompt": "35mm cinema lens, warm golden hour sunset lighting, gentle slow pull-out group shot. The man, woman holding the terracotta succulent pot, the little girl holding the painted spinning top, and all smiling colleagues and families wave warmly toward the camera together on the green farm lawn. Soft sunset rim light, gentle breeze fluttering the bunting flags overhead, NO text.",
    },
    {
        "id": "s18",
        "title": "片尾封底純淨海報背景",
        "frame": "Shot18_片尾封底純淨海報背景.jpg",
        "prompt": "35mm cinema lens, ultra-slow dreamy breathing zoom-in. Warm golden sunset light shimmers gently across the lush green leisure farm meadow while soft-focus colorful bunting flags sway lazily in the top corners. Clean uncluttered center, NO text, NO people, NO logos.",
    },
]


def record_usage(scene_id: str, model: str, sec: int, usd_per_sec: float) -> tuple[float, float, float]:
    return vertex_ledger.record_usage(
        subproject="family_day_2027",
        scene_id=scene_id,
        model=model,
        sec=sec,
        usd_per_sec=usd_per_sec,
        mode="prod",
        gcp_project=PROJECT_ID,
        usd_to_ntd=USD_TO_NTD,
    )


def generate_one(
    client: genai.Client,
    scene_id: str,
    prompt: str,
    out_mp4: Path,
    models: list[tuple[str, float]],
    duration_sec: int,
    with_audio: bool,
    image_path: Path,
):
    last_err = None
    for model_name, usd_per_sec in models:
        try:
            print(f"[{scene_id}] 呼叫 Vertex AI：{model_name} (I2V, {duration_sec}s, audio={with_audio}) | 首幀={image_path.name}", flush=True)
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
                print(f"[{scene_id}] 生成中 ({model_name})...", flush=True)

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
            est_ntd, monthly_ntd, remaining_ntd = record_usage(scene_id, model_name, duration_sec, rate)
            print(f"[{scene_id}] ✅ 完成：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes) | 預估 NT${est_ntd} | 本月累計 NT${monthly_ntd} | 剩餘抵用金 NT${remaining_ntd}", flush=True)
            return
        except Exception as e:
            last_err = f"{model_name}: {e}"
            print(f"[{scene_id}] ⚠️ {last_err}", flush=True)
    raise RuntimeError(f"[{scene_id}] 所有 Veo 模型均失敗，最後錯誤：{last_err}")


def main():
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="2027 鴻勝化學家庭日 Vertex AI Veo 批次生成")
    parser.add_argument("--only", nargs="+", default=[], help="只生成指定鏡號，例如 --only s01 s02")
    parser.add_argument("--duration", type=int, default=6, help="每段秒數（預設 6 秒）")
    parser.add_argument("--draft", action="store_true", help="使用 Lite 省錢模型")
    parser.add_argument("--with-audio", action="store_true", help="開啟原生音訊（預設關閉）")
    parser.add_argument("--skip-existing", action="store_true", default=True, help="已存在則跳過")
    parser.add_argument("--force", action="store_true", help="強制覆寫已存在影片")
    parser.add_argument("--max-budget", type=float, default=550.0, help="單次執行硬煞車上限 (NTD)")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    models = DRAFT_MODELS if args.draft else PROD_MODELS
    target_ids = set(args.only) if args.only else {s["id"] for s in SCENES}
    targets = [s for s in SCENES if s["id"] in target_ids]
    if not targets:
        raise ValueError(f"找不到指定鏡號：{target_ids}")

    todo = []
    for sc in targets:
        idx = int(sc["id"].lstrip("s"))
        out_mp4 = OUT_DIR / f"v{idx:02d}_{sc['title']}.mp4"
        if out_mp4.exists() and out_mp4.stat().st_size > 10000 and not args.force:
            print(f"[{sc['id']}] ⏭️ 已存在，略過：{out_mp4.name}", flush=True)
            continue
        frame_path = FRAMES_DIR / sc["frame"]
        if not frame_path.exists():
            raise FileNotFoundError(f"找不到首幀圖：{frame_path}")
        todo.append((sc, frame_path, out_mp4))

    if not todo:
        print("全部指定鏡次皆已存在，無需重新生成。")
        return

    rate = models[0][1] * (1.5 if args.with_audio else 1.0)
    est_total = len(todo) * args.duration * rate * USD_TO_NTD
    print(f"準備生成 {len(todo)} 鏡 × {args.duration}s（預估 NT${est_total:.2f}，上限煞車 NT${args.max_budget:.0f}）", flush=True)
    if est_total > args.max_budget:
        raise RuntimeError(f"預估費用 NT${est_total:.2f} 超過單次上限 NT${args.max_budget:.0f}")

    client = genai.Client(vertexai=True, project=PROJECT_ID, location=LOCATION)
    for sc, frame_path, out_mp4 in todo:
        generate_one(client, sc["id"], sc["prompt"], out_mp4, models, args.duration, args.with_audio, frame_path)

    print("FAMILY_DAY_VEO_DONE:", OUT_DIR, flush=True)


if __name__ == "__main__":
    main()
