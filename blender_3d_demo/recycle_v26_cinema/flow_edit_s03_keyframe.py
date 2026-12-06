"""透過 Google Flow (Nano Banana 2.1 · 0 點免費) 自動編修 s03_keyframe.png 泵浦低端吸入口接管"""

import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BLENDER_DIR = Path(__file__).resolve().parent.parent
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import flow_image_factory as img_factory  # noqa: E402

PROJECT_URL = "https://flow.google.com/project/ea0c7c7a-2419-406d-a789-5bc0e973b086"
SRC_PNG = Path(r"C:\GOOGLE ANGET\回收液入料記錄\docs\v26_visual_assets\flow_clips_veo\s03_keyframe_v5.png")
OUT_PNG = Path(r"C:\GOOGLE ANGET\回收液入料記錄\docs\v26_visual_assets\flow_clips_veo\s03_keyframe_v6.png")

PROMPT = (
    "保持原圖中的所有人物比例與姿勢、雙人完整化學 PPE、所有設備、單一一條連續卸料軟管、泵浦正面吸入口與 1/2 英吋朝下排氣小閥、"
    "40x30 公分不鏽鋼承接盤、4 英吋小壓力錶、儲槽磁翻板液位計、右側槽車與雙支黑色方管腳柱完全不變；僅修改雙人的鞋子："
    "將左側灰衣女性人員（F25）的黑色高筒雨鞋，以及右側黃衣男性人員（M25）的黃色高筒雨鞋，全部改為「低筒黑色皮革工業鋼頭安全鞋（一般工安低筒安全鞋，非高筒雨鞋）」，"
    "兩人的防護衣褲管自然向下蓋住鞋口上方。"
)


def main():
    if not SRC_PNG.exists():
        raise FileNotFoundError(f"找不到底圖：{SRC_PNG}")

    flow_core.ensure_chrome_running(PROJECT_URL)
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{flow_core.CDP_PORT}")
        ctx = browser.contexts[0] if browser.contexts else browser.new_context()
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(PROJECT_URL, wait_until="domcontentloaded", timeout=60000)
        flow_core.wait_for_authenticated_flow(page)
        img_factory.switch_to_image_mode_nano_banana(page, count=1, thinking="中")
        ok = img_factory.generate_one_image_in_flow(
            page=page,
            prompt_text=PROMPT,
            ref_images=[SRC_PNG],
            out_png=OUT_PNG,
            label="s03_keyframe_fix",
            timeout_sec=150,
        )
        if not ok:
            raise RuntimeError("Flow 圖片編修失敗或逾時")
    print("FLOW_IMAGE_EDIT_DONE:", OUT_PNG, OUT_PNG.stat().st_size)


if __name__ == "__main__":
    main()
