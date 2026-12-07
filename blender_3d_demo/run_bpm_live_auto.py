"""
BPM 一般費用報銷單｜Flow AI 真人 × 後製合成版全自動生圖＆生片腳本
==================================================================
階段 1 (--stage images, 預設, 0 點數):
  使用 Nano Banana 2.1 + actor_library (m35 林致遠 / f35 蘇品妍) 自動生成 12 張 16:9 關鍵幀與封面/封底，
  並合成 contact_sheet_all_12.jpg 供人工確認。
階段 2 (--stage videos, 50 點數):
  確認圖片滿意後，以 Omni 1.2 Flash (360p → 免費升頻 720p) 生成 live_v01 ~ live_v05.mp4，
  並自動呼叫 build_bpm_live_composite.py 合成最終 1080p 成片。

用法：
  python run_bpm_live_auto.py --stage images
  python run_bpm_live_auto.py --stage images --only p02_2 cover --force
  python run_bpm_live_auto.py --stage videos
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Dict, List

from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import flow_image_factory as img_factory  # noqa: E402
import mv_flow_runner as runner  # noqa: E402

BPM_DIR = BASE_DIR / "bpm_sop"
FRAMES_DIR = BPM_DIR / "flow_frames"
LIVE_AUTO_DIR = FRAMES_DIR / "live_auto"
FLOW_CLIPS_DIR = BPM_DIR / "flow_clips"

M35_REF = BASE_DIR / "actor_library" / "refs" / "m35_ref.jpg"
F35_REF = BASE_DIR / "actor_library" / "refs" / "f35_ref.jpg"

M35_LOCK = (
    "the exact 35-year-old Taiwanese man from the first reference image "
    "(tall fit broad-shouldered build, short sharp neat side-parted black hair, "
    "COMPLETELY CLEAN-SHAVEN smooth jaw, wearing a tailored light-blue Oxford button-down shirt "
    "with sleeves neatly rolled to the elbows, dark charcoal dress pants, and a dark-blue corporate ID lanyard)"
)
F35_LOCK = (
    "the exact 35-year-old Taiwanese woman from the second reference image "
    "(long smooth dark chestnut hair, tiny beauty mark beneath her right eye, "
    "wearing a neat cream-white business blazer)"
)

IMAGE_SPECS: List[dict] = [
    {
        "id": "p01_1",
        "label": "P01-1 (V01首幀) 廠區車旁看手機",
        "refs": ["m35"],
        "prompt": (
            f"35mm corporate micro-film photorealistic still, 16:9 rule-of-thirds composition. "
            f"Keep {M35_LOCK}. He is positioned strictly in the LEFT ONE-THIRD of the frame, "
            "standing outside a modern high-tech chemical plant glass gate beside a parked silver business sedan "
            "in crisp morning sunlight, looking down calmly at a black smartphone in his hand. "
            "The RIGHT TWO-THIRDS of the frame is intentionally kept as a clean, dark-slate blurred depth-of-field "
            "background (softly defocused glass facade and dark foliage shadows) with ample clean negative space "
            "for post-production HUD overlays. Natural skin texture, sharp focus on subject, ZERO text, ZERO watermarks."
        ),
    },
    {
        "id": "p01_2",
        "label": "P01-2 (V01尾幀) 抬頭微笑指向右",
        "refs": ["m35", "p01_1"],
        "prompt": (
            f"Direct 5-second continuation of the second reference image. Keep {M35_LOCK} strictly in the "
            "LEFT ONE-THIRD of the 16:9 frame at the exact same morning plant gate beside the silver sedan. "
            "He has put away his phone, looks up with a confident warm smile and slight nod, turning his gaze "
            "toward the RIGHT TWO-THIRDS empty space while gesturing gently to the right with his open right hand. "
            "The RIGHT TWO-THIRDS remains clean dark blurred background with ZERO clutter, ZERO text, ZERO watermarks."
        ),
    },
    {
        "id": "p02_1",
        "label": "P02-1 (V02首幀) 辦公桌前專注點頭",
        "refs": ["m35"],
        "prompt": (
            f"35mm modern office micro-film still, 16:9 rule-of-thirds composition. Keep {M35_LOCK}. "
            "He is seated at a dark walnut office desk strictly in the LEFT ONE-THIRD of the frame, "
            "with the back of a sleek laptop screen emitting only a clean uniform soft deep-blue glow "
            "(strictly NO readable text or garbled UI). He has a calm, focused, trustworthy expression. "
            "The RIGHT TWO-THIRDS of the frame is a clean dark-navy blurred evening office glass bokeh background "
            "reserved for post-production BPM HUD cards. Natural lighting, ZERO text, ZERO watermarks."
        ),
    },
    {
        "id": "p02_2",
        "label": "P02-2 (V02尾幀) 看向右側重點手勢",
        "refs": ["m35", "p02_1"],
        "prompt": (
            f"Direct continuation of the second reference image. Keep {M35_LOCK} seated strictly in the "
            "LEFT ONE-THIRD of the 16:9 frame at the exact same dark walnut desk. He smiles warmly and looks "
            "toward the RIGHT TWO-THIRDS empty space while raising his right hand near chest height in a crisp, "
            "friendly explaining gesture. The RIGHT TWO-THIRDS stays clean dark-navy blurred glass bokeh "
            "(ideal for both HUD overlay and bottom-right PiP crop). ZERO text, ZERO garbled graphics."
        ),
    },
    {
        "id": "p03_1",
        "label": "P03-1 (V03首幀) 重疊單據微皺眉",
        "refs": ["m35"],
        "prompt": (
            f"35mm workplace micro-film still, 16:9 rule-of-thirds composition. Keep {M35_LOCK} seated "
            "strictly in the LEFT ONE-THIRD of the frame at a dark office desk under warm soft desk lighting. "
            "He looks down at two overlapping blank white paper receipts in his hands with a slight puzzled frown "
            "and thoughtful expression. The RIGHT TWO-THIRDS of the frame is a clean dark-slate blurred office "
            "glass background with plenty of negative space. ZERO readable text, ZERO watermarks."
        ),
    },
    {
        "id": "p03_2",
        "label": "P03-2 (V03尾幀) 拆分兩份豁然開朗",
        "refs": ["m35", "p03_1"],
        "prompt": (
            f"Direct continuation of the second reference image. Keep {M35_LOCK} strictly in the "
            "LEFT ONE-THIRD of the 16:9 frame in the exact same office setting. His brow relaxes into a relieved, "
            "bright smile as both hands cleanly separate the blank receipts into two distinct neat stacks, "
            "gazing toward the RIGHT TWO-THIRDS space with a reassuring nod. Lighting shifts to clear, calm "
            "warm-white balance. RIGHT TWO-THIRDS remains clean dark blurred background, ZERO text."
        ),
    },
    {
        "id": "p04_1",
        "label": "P04-1 (V04首幀) 手持空白票據講解",
        "refs": ["m35"],
        "prompt": (
            f"35mm commercial presenter medium close-up, 16:9 rule-of-thirds composition. Keep {M35_LOCK} "
            "positioned strictly in the LEFT ONE-THIRD of the frame with generous headroom and clean framing "
            "for PiP cropping, against a clean dark-navy blurred modern office backdrop. He smiles warmly toward "
            "the camera as if explaining clearly, holding a clean blank white high-speed rail ticket card in his "
            "left hand (ZERO printed text or garbled letters). RIGHT TWO-THIRDS is clean dark bokeh, ZERO text."
        ),
    },
    {
        "id": "p04_2",
        "label": "P04-2 (V04尾幀) 比劃重點互動手勢",
        "refs": ["m35", "p04_1"],
        "prompt": (
            f"Direct continuation of the second reference image. Keep {M35_LOCK} strictly in the "
            "LEFT ONE-THIRD of the 16:9 frame against the exact same clean dark-navy blurred office backdrop. "
            "He holds a clean blank receipt card in one hand while raising the other hand slightly to count off "
            "key points with a friendly, articulate presenter smile. Subject stays locked inside the left third "
            "with ZERO sudden camera jump. ZERO text, ZERO watermarks."
        ),
    },
    {
        "id": "p05_1",
        "label": "P05-1 (V05首幀) 備齊申請表微笑點頭",
        "refs": ["m35"],
        "prompt": (
            f"35mm warm corporate film still, 16:9 rule-of-thirds composition. Keep {M35_LOCK} standing "
            "strictly in the LEFT ONE-THIRD of the frame beside a bright modern wooden office counter, "
            "holding a neatly stapled blank white expense report packet with blank paper receipts clipped on top, "
            "smiling calmly and nodding toward the RIGHT TWO-THIRDS space. RIGHT TWO-THIRDS is soft warm-lit "
            "blurred glass office partition negative space. ZERO text, ZERO watermarks."
        ),
    },
    {
        "id": "p05_2",
        "label": "P05-2 (V05尾幀) 人事櫃檯交件蓋綠章",
        "refs": ["m35", "f35"],
        "prompt": (
            f"35mm warm corporate micro-film closing shot, balanced 16:9 composition. At a sunlit modern wooden "
            f"HR service counter, {M35_LOCK} stands on the left politely handing the neatly stapled blank white "
            f"expense packet with both hands across the counter to {F35_LOCK} on the right, who smiles warmly "
            "while receiving it; in the foreground corner of the clean desk, a wooden round stamp presses a crisp "
            "emerald-green circular approval mark onto the blank corner of a document. Uplifting morning sunlight, "
            "photorealistic, ZERO garbled text."
        ),
    },
    {
        "id": "cover",
        "label": "封面海報 (16:9)",
        "refs": ["m35"],
        "prompt": (
            f"16:9 horizontal corporate micro-film movie poster design, deep midnight-navy and warm amber-gold "
            f"cinematic lighting contrast. On the LEFT ONE-THIRD stands {M35_LOCK}, smiling confidently while "
            "holding a dark briefcase and smartphone; subtle softly blurred Taiwan highway eTag gantry and modern "
            "glass office building behind. On the RIGHT HALF in clean, bold, high-end metallic gold sans-serif "
            "Traditional Chinese typography: '出差報帳不退件', with a crisp white subtitle below: "
            "'BPM 一般費用報銷單｜真人互動實務版'. Clean luxury layout, ZERO garbled characters."
        ),
    },
    {
        "id": "ending",
        "label": "封底字卡 (16:9)",
        "refs": [],
        "prompt": (
            "16:9 horizontal warm cinematic end-credit card design, softly defocused modern corporate glass office "
            "morning light and warm wooden desk bokeh background, deep slate-navy and warm gold palette. "
            "Centered clean Traditional Chinese typography in refined gold and pure white sans-serif font: "
            "'謝謝收看', with a clean smaller subtitle below: '申請人備齊正本・人事核對・會計審核入帳'. "
            "Minimalist thin gold hairline border frame, high-end corporate aesthetic, ZERO garbled text."
        ),
    },
]

VIDEO_SPECS: List[dict] = [
    {
        "id": "live_v01",
        "first": "p01_1.png",
        "last": "p01_2.png",
        "out": "live_v01.mp4",
        "section": "Shot 01 HUD｜廠區車旁手機截圖",
        "prompt": (
            "35mm商業微電影寫實穩定鏡頭，從首幀站在左側三分之一的淺藍牛津襯衫主角低頭確認手機路線開始，"
            "主角從容抬頭微笑點頭，身體微向右側轉並自然舉手輕輕往右側虛空比劃，流暢過渡到尾幀的自信引導神情。"
            "全程人物穩居畫面左側三分之一，右側三分之二始終保持乾淨深色景深虛化留白供後製疊加 HUD 圖卡，"
            "表情自然連貫、衣紋光影真實、無文字亂碼，Omni 1.2 Flash 360p 10秒。"
        ),
    },
    {
        "id": "live_v02",
        "first": "p02_1.png",
        "last": "p02_2.png",
        "out": "live_v02.mp4",
        "section": "Shot 02 HUD + Shot 03 PiP｜辦公室自信講解",
        "prompt": (
            "35mm職場教學微電影穩定鏡頭，由首幀坐在左側三分之一辦公桌前的淺藍襯衫主角專注微點頭開場，"
            "主角隨即抬眼看向畫面右側並露出專業親切微笑，手勢自然流暢地輕點提示重點，無縫接續到尾幀的講解神態。"
            "全程人物頭部與肩線穩居左半邊三分之一安全區內（方便後製同時用於 HUD 側邊講解與右下 PiP 裁切小窗），"
            "右側三分之二乾淨留白無雜物、無任何亂碼文字，Omni 1.2 Flash 360p 10秒。"
        ),
    },
    {
        "id": "live_v03",
        "first": "p03_1.png",
        "last": "p03_2.png",
        "out": "live_v03.mp4",
        "section": "Shot 04 HUD｜拆分里程與 eTag 反轉",
        "prompt": (
            "35mm職場微電影平穩推鏡，從首幀位於畫面左側三分之一的主角低頭對重疊單據微皺眉開始，"
            "主角靈光一閃眼睛一亮、眉頭舒展，雙手俐落把重疊資料拆開成兩份清楚分列並微笑看向右側，"
            "平滑過渡至尾幀的從容點頭畫面，環境光線同步轉為清澈安心的暖白柔光。人物全程穩居左側三分之一，"
            "右側三分之二乾淨留白供後製疊加 A07 與 A05 對照圖卡，Omni 1.2 Flash 360p 10秒。"
        ),
    },
    {
        "id": "live_v04",
        "first": "p04_1.png",
        "last": "p04_2.png",
        "out": "live_v04.mp4",
        "section": "Shot 05 + 06 PiP｜手持票據講師窗",
        "prompt": (
            "35mm企業講師寫實穩定鏡頭，由首幀站在左側三分之一的淺藍牛津襯衫主角手持高鐵車票紙卡微笑講解開場，"
            "主角語氣神態自然、輕微點頭並換手示意發票憑證，流暢過渡到尾幀比劃重點手勢的親切互動表情。"
            "人物頭部與手勢全程鎖定在左半邊安全區內，無大幅度晃動或出框，專為後製右下角圓角講師子母窗（PiP）設計，"
            "無雜訊文字，Omni 1.2 Flash 360p 10秒。"
        ),
    },
    {
        "id": "live_v05",
        "first": "p05_1.png",
        "last": "p05_2.png",
        "out": "live_v05.mp4",
        "section": "Shot 07 HUD + Shot 08 滿版收尾｜送簽交件核准",
        "prompt": (
            "35mm暖調企業微電影流暢運鏡，從首幀位於畫面左側三分之一、手持裝訂整齊申請表的淺藍牛津襯衫主角微笑點頭確認開場，"
            "攝影機緩慢向右平移拉開景別，過渡到尾幀主角將紙本正本禮貌遞交給微笑人事專員、隨即見證綠色核准印章落印的溫馨收尾畫面。"
            "光影明亮溫潤、主角臉型與服裝全程與定妝照高度一致，無任何亂碼文字，Omni 1.2 Flash 360p 10秒。"
        ),
    },
]


def _connect_flow_page(p, project_url: str):
    browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{flow_core.CDP_PORT}")
    context = browser.contexts[0] if browser.contexts else browser.new_context()
    page = None
    for c in browser.contexts:
        for pg in c.pages:
            if "flow.google.com" in (pg.url or ""):
                page = pg
                break
        if page:
            break
    if page is None:
        page = context.pages[0] if context.pages else context.new_page()
        page.goto(project_url, wait_until="domcontentloaded")
    flow_core.wait_for_authenticated_flow(page)
    flow_core.ensure_in_project(page)
    time.sleep(1.5)
    return page


def run_images_stage(only: List[str] | None, force: bool, thinking: str, project_url: str) -> None:
    LIVE_AUTO_DIR.mkdir(parents=True, exist_ok=True)
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)

    ref_lookup: Dict[str, Path] = {
        "m35": M35_REF,
        "f35": F35_REF,
    }
    for spec in IMAGE_SPECS:
        ref_lookup[spec["id"]] = LIVE_AUTO_DIR / f"{spec['id']}.png"

    targets = [s for s in IMAGE_SPECS if not only or s["id"] in only]
    if not targets:
        raise SystemExit(f"❌ --only 找不到符合的項目：{only}")

    print(f"🍌 [BPM Live Auto · 階段 1 生圖] 目標 {len(targets)} 張 (Nano Banana 2.1 · 0 點數)")
    flow_core.ensure_chrome_running(project_url)

    with sync_playwright() as p:
        page = _connect_flow_page(p, project_url)
        img_factory.switch_to_image_mode_nano_banana(page, count=1, thinking=thinking)

        for spec in targets:
            sid = spec["id"]
            out_png = LIVE_AUTO_DIR / f"{sid}.png"
            if out_png.exists() and out_png.stat().st_size > 20_000 and not force:
                print(f"⚡ 略過已存在：{out_png.name} ({out_png.stat().st_size:,} bytes)")
                continue

            refs = [ref_lookup[r] for r in spec["refs"] if r in ref_lookup and ref_lookup[r].exists()]
            ok = img_factory.generate_one_image_in_flow(
                page=page,
                prompt_text=spec["prompt"],
                ref_images=refs,
                out_png=out_png,
                label=spec["label"],
                timeout_sec=120,
            )
            if not ok:
                print(f"  ❌ 生成失敗：{sid}")

    # Sync cover.png and ending.png to bpm_sop/flow_frames/
    for special in ("cover", "ending"):
        src = LIVE_AUTO_DIR / f"{special}.png"
        dst = FRAMES_DIR / f"{special}.png"
        if src.exists() and src.stat().st_size > 20_000:
            shutil.copy2(src, dst)
            print(f"📌 已同步：{dst}")

    all_items = [(s["label"], LIVE_AUTO_DIR / f"{s['id']}.png") for s in IMAGE_SPECS]
    sheet_path = LIVE_AUTO_DIR / "contact_sheet_all_12.jpg"
    img_factory.build_contact_sheet(
        all_items,
        sheet_path,
        "BPM 一般費用報銷單｜Flow AI 真人後製版 12 張關鍵幀總覽（m35 / f35 鎖臉）",
        cols=4,
    )
    print(f"\n✅ 階段 1 生圖完成！總覽圖：{sheet_path}")


def run_videos_stage(only: List[str] | None, force: bool, project_url: str) -> None:
    FLOW_CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    targets = [v for v in VIDEO_SPECS if not only or v["id"] in only]
    if not targets:
        raise SystemExit(f"❌ --only 找不到符合的影片：{only}")

    print(f"🎬 [BPM Live Auto · 階段 2 生片] 目標 {len(targets)} 段 (Omni 1.2 Flash 360p→720p)")
    flow_core.ensure_chrome_running(project_url)

    with sync_playwright() as p:
        page = _connect_flow_page(p, project_url)
        for v in targets:
            vid = v["id"]
            out_mp4 = FLOW_CLIPS_DIR / v["out"]
            if out_mp4.exists() and out_mp4.stat().st_size > 50_000 and not force:
                print(f"⚡ 略過已存在：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
                continue

            known_urls = set(runner.collect_flow_video_urls_with_hover(page, max_cards=6))
            scene = {
                "id": vid,
                "section": v["section"],
                "start": 0.0,
                "end": 10.0,
                "keyframe": str((LIVE_AUTO_DIR / v["first"]).relative_to(BASE_DIR)),
                "last_keyframe": str((LIVE_AUTO_DIR / v["last"]).relative_to(BASE_DIR)),
                "chars": [],
                "flow_prompt_en": v["prompt"],
                "flow_clip": str(out_mp4.relative_to(BASE_DIR)),
            }
            runner.submit_scene_on_page(
                page=page,
                project_dir=BASE_DIR,
                characters_cfg={},
                scene=scene,
                model="omni12",
                resolution="360p",
                duration=10,
                no_submit=False,
            )
            ok = runner.wait_and_download_one(
                page=page,
                sid=vid,
                known_urls=known_urls,
                out_mp4=out_mp4,
                timeout_sec=300,
                prefer_720p_upscale=True,
            )
            if not ok:
                print(f"  ❌ 影片生成或下載失敗：{vid}")

    print("\n🎞️ 啟動後製合成管線 build_bpm_live_composite.py ...")
    subprocess.run([sys.executable, str(BASE_DIR / "build_bpm_live_composite.py")], cwd=str(BASE_DIR), check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="BPM 真人後製合成版｜全自動生圖＆生片總控")
    parser.add_argument("--stage", choices=["images", "videos"], default="images")
    parser.add_argument("--only", nargs="+", help="僅執行指定 ID（如 p01_1 p02_2 或 live_v01）")
    parser.add_argument("--force", action="store_true", help="強制覆寫已存在檔案")
    parser.add_argument("--thinking", choices=["低", "中", "高"], default="中")
    parser.add_argument("--project-url", default=flow_core.FLOW_URL)
    parser.add_argument("--grab-only", help="僅從指定專案網址抓取已送出完成的影片 (例如 live_v01)")
    args = parser.parse_args()

    if args.grab_only:
        target = next((v for v in VIDEO_SPECS if v["id"] == args.grab_only), None)
        if not target:
            raise SystemExit(f"❌ 找不到影片：{args.grab_only}")
        out_mp4 = FLOW_CLIPS_DIR / target["out"]
        FLOW_CLIPS_DIR.mkdir(parents=True, exist_ok=True)
        flow_core.ensure_chrome_running(args.project_url)
        with sync_playwright() as p:
            page = _connect_flow_page(p, args.project_url)
            runner.wait_and_download_one(
                page=page,
                sid=target["id"],
                known_urls=set(),
                out_mp4=out_mp4,
                timeout_sec=180,
                prefer_720p_upscale=True,
            )
        return

    if args.stage == "images":
        run_images_stage(args.only, args.force, args.thinking, args.project_url)
    else:
        run_videos_stage(args.only, args.force, args.project_url)


if __name__ == "__main__":
    main()
