"""使用 nano-banana-pro-preview 對 s03_keyframe.png 進行局部編修（補齊 F25 PPE + 修正泵浦吸入口軟管接法）"""

import json
import os
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

USAGE_LOG_PATH = BASE_DIR / "api_usage_log.json"
OUT_PNG = Path(r"C:\GOOGLE ANGET\回收液入料記錄\docs\v26_visual_assets\flow_clips_veo\s03_keyframe.png")
F25_REF = Path(r"C:\GOOGLE ANGET\blender_3d_demo\actor_library\refs\f25_ref.jpg")

EDIT_PROMPT = (
    "Edit the first image (the petrochemical unloading bay scene) while keeping the tank trailer with twin black square-tube landing gear legs, "
    "the yellow-suited male operator, the 40x30 cm stainless-steel drip tray, the vertical magnetic tank gauge, and the small 4-inch pressure gauge intact. "
    "Make ONLY these two exact corrections:\n"
    "1. Replace the left light-gray-suited person with the exact Taiwanese female character from the second reference image (F25), "
    "wearing FULL chemical PPE matching the yellow-suited operator: white hard hat, sealed clear splash goggles over her eyes, "
    "dual-cartridge organic-vapor respirator gas mask firmly strapped over her nose and mouth, light-gray hooded chemical suit zipped to the neck, "
    "dark-green chemical-resistant rubber gloves on both hands, and black safety boots, holding a smartphone on standby.\n"
    "2. Fix the centrifugal pump piping connection: the flexible chemical transfer hose coming from the bottom of the tank trailer on the right "
    "MUST connect into the LOWER FRONT horizontal suction inlet port of the centrifugal pump (right above the stainless-steel drip tray, where the M25 operator's gloved hand is checking the tiny 1/2-inch downward bleed/vent valve). "
    "The UPPER vertical discharge pipe of the pump (with the small 4-inch pressure gauge) must be a fixed rigid stainless-steel pipe going UP and LEFT into the storage tank—do NOT connect the flexible hose to the upper pipe."
)


def record_image_cost(model: str, est_usd: float = 0.05):
    est_ntd = round(est_usd * 32.0, 2)
    data = json.loads(USAGE_LOG_PATH.read_text(encoding="utf-8")) if USAGE_LOG_PATH.exists() else {"entries": []}
    month_prefix = datetime.now().strftime("%Y-%m")
    data["entries"].append({
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "project": "geminiapi-496605",
        "scene_id": "s03_keyframe_edit",
        "model": model,
        "duration_sec": 0,
        "est_usd": est_usd,
        "est_ntd": est_ntd,
    })
    monthly_ntd = round(sum(e["est_ntd"] for e in data["entries"] if e["timestamp"].startswith(month_prefix)), 2)
    data["monthly_summary"] = {month_prefix: {"total_ntd": monthly_ntd}}
    USAGE_LOG_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return est_ntd, monthly_ntd


def main():
    if not OUT_PNG.exists():
        raise FileNotFoundError(f"找不到原首幀圖：{OUT_PNG}")
    if not F25_REF.exists():
        raise FileNotFoundError(f"找不到 F25 參考圖：{F25_REF}")

    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    model = "nano-banana-pro-preview"
    contents = [
        types.Part.from_bytes(data=OUT_PNG.read_bytes(), mime_type="image/png"),
        types.Part.from_bytes(data=F25_REF.read_bytes(), mime_type="image/jpeg"),
        EDIT_PROMPT,
    ]
    resp = client.models.generate_content(
        model=model,
        contents=contents,
        config=types.GenerateContentConfig(
            response_modalities=["IMAGE"],
            image_config=types.ImageConfig(aspect_ratio="16:9"),
        ),
    )
    saved = False
    for part in resp.candidates[0].content.parts:
        if getattr(part, "inline_data", None) and part.inline_data.data:
            OUT_PNG.write_bytes(part.inline_data.data)
            saved = True
            break
    if not saved:
        raise RuntimeError("未回傳圖片資料")
    est_ntd, monthly_ntd = record_image_cost(model)
    print(f"KEYFRAME_EDIT_DONE: {OUT_PNG} ({OUT_PNG.stat().st_size:,} bytes) | 預估 NT${est_ntd} | 本月累計 NT${monthly_ntd}")


if __name__ == "__main__":
    main()
