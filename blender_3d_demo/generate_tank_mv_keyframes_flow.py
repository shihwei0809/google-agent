"""
Google Flow (Nano Banana 2.1 · 0 點免費) 儲槽進出貨檢點 MV 17 鏡實景首幀工廠
================================================================================
使用固定演員班底 f25 (林若晴) 與 m25 (許承恩) 定裝照作為雙參考圖鎖臉，
自動跳過已存在於 tank_sop_mv/keyframes/ 的圖片，僅補齊剩餘鏡次並產出預覽總表。

用法：
  python -u generate_tank_mv_keyframes_flow.py
  python -u generate_tank_mv_keyframes_flow.py --only m06 m11
  python -u generate_tank_mv_keyframes_flow.py --force
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import time
from pathlib import Path
from typing import List, Optional, Tuple

from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402
from flow_image_factory import (  # noqa: E402
    build_contact_sheet,
    collect_canvas_image_urls,
    download_image_highres,
    generate_one_image_in_flow,
    switch_to_image_mode_nano_banana,
)

F25_REF = BASE_DIR / "actor_library" / "refs" / "f25_ref.jpg"
M25_REF = BASE_DIR / "actor_library" / "refs" / "m25_ref.jpg"
OUT_DIR = BASE_DIR / "tank_sop_mv" / "keyframes"

CHAR_PREFIX = (
    "Keep the EXACT two Taiwanese protagonists from the two reference images, BOTH strictly wearing FULL CHEMICAL PPE including a CHEMICAL PROTECTIVE SUIT at all times: "
    "(1) f25 (from reference image 1): 25-year-old Taiwanese woman, 172cm slender build, "
    "long dark-brown hair neatly tied back under a white safety helmet with fastened chin strap, "
    "clear chemical splash safety goggles, half-face dual-cartridge chemical respirator mask worn securely over her nose and mouth, "
    "wearing a full-body bright yellow chemical-resistant protective coverall suit (Tychem/PVC chemical suit, hood down around collar), "
    "heavy-duty black chemical-resistant protective gloves on BOTH hands (NO bare hands), and steel-toe chemical-resistant rubber safety boots; "
    "(2) m25 (from reference image 2): 25-year-old Taiwanese man, 178cm lean athletic build, "
    "short sharp haircut, COMPLETELY CLEAN-SHAVEN (NO beard, NO mustache, NO stubble), "
    "yellow safety helmet with fastened chin strap, clear chemical splash safety goggles, "
    "half-face dual-cartridge chemical respirator mask worn securely over his nose and mouth, "
    "wearing a full-body bright yellow chemical-resistant protective coverall suit (Tychem/PVC chemical suit, hood down around collar), "
    "heavy-duty black chemical-resistant protective gloves on BOTH hands (NO bare hands), and steel-toe chemical-resistant rubber safety boots. "
)

STYLE_SUFFIX = (
    " Photorealistic 35mm corporate industrial cinema film still, 16:9 widescreen, "
    "STRICTLY OUTDOORS at an open-air Taiwanese chemical tank farm with massive vertical silver storage tanks and sky daylight, "
    "NO indoor laboratory, NO indoor windows, NO white lab coat, NO bare hands, NO text, NO watermarks, NO speech bubbles."
)

SHOTS_17 = [
    (
        "m01_opening_tankfarm",
        "m01 開場進場",
        "Wide cinematic establishing shot at a sunlit modern Taiwanese chemical tank farm with gleaming silver storage tanks and neat color-coded pipelines; m25 and f25 (holding an inspection clipboard) walk side-by-side confidently toward the clean concrete tanker loading bay in golden morning daylight.",
    ),
    (
        "m02_ppe_check",
        "m02 PPE 檢查",
        "Medium shot at the outdoor concrete loading bay entrance with massive silver vertical storage tanks in the open-air background: m25 wearing his bright yellow chemical protective coverall suit, yellow helmet, goggles, and dual-cartridge respirator adjusts his heavy-duty chemical gloves while f25 in matching bright yellow chemical protective coverall suit, white helmet, goggles, dual-cartridge respirator, and chemical gloves holds an inspection clipboard performing a thorough partner PPE pre-shift check.",
    ),
    (
        "m05_tanker_positioning",
        "m05 槽車定位鎖管",
        "Medium-wide shot at the chemical tanker unloading bay: a clean silver chemical tanker truck is parked neatly; m25 crouches to place yellow wheel chocks and clip a static grounding clamp onto the chassis, while f25 stands near a wall-mounted red steel key lockbox verifying the truck keys are locked inside.",
    ),
    (
        "m06_sampling_rounds",
        "m06 取樣輪次",
        "Medium close-up beside the chemical tanker sampling valve: m25 in full PPE carefully draws a clear liquid sample into a clean glass sampling bottle while f25 (with goggles and nitrile gloves) holds up a stainless sample bottle rack inspecting the sample clarity.",
    ),
    (
        "m08_grounding_10ohm",
        "m08 10Ω 接地實測",
        "Medium close-up beside the grounding terminal post: m25 holds a digital earth resistance ohmmeter connected to the tanker copper grounding clamp showing a safe low reading, while f25 beside him writes the measured value onto an inspection clipboard.",
    ),
    (
        "m10_barcode_scan_couple",
        "m10 掃碼對刷接管",
        "Medium-wide shot STRICTLY OUTDOORS at an open-air chemical tank farm unloading bay: a silver chemical tanker truck is parked on the right, connected via ONE single continuous flexible stainless braided unloading hose directly to the fixed stainless transfer pump and storage tank inlet pipe on the left (NO two loose floating hoses). f25 in her yellow chemical protective coverall suit uses a rugged handheld PDA barcode scanner to scan the metal barcode tag on the tank inlet flange and hose coupling, while m25 in his yellow chemical protective coverall suit aligns and locks the hose coupling onto the pump/tank inlet valve.",
    ),
    (
        "m11_pump_startup",
        "m11 泵浦啟動口訣",
        "Dynamic medium close-up at the stainless chemical transfer pump skid: m25 turns a relief valve handle one-third open while watching the analog pressure gauge closely; f25 stands just beside checking the pipeline valve alignment.",
    ),
    (
        "m13_nitrogen_purge_signoff",
        "m13 氮氣排空簽核",
        "Medium shot at the unloading hose coupling after pumping: m25 confirms the pressure gauge reads zero and cleanly disconnects the nitrogen-purged hose over a stainless drip tray with zero spills; f25 signs off on the inspection form clipboard.",
    ),
    (
        "m14_isotank_arrival",
        "m14 ISO TANK 進場",
        "Wide shot of ONE realistic full-length 20-foot rectangular steel-framed stainless ISO TANK container sitting flush across the entire length of a matching 20-foot skeletal container chassis trailer (rear tandem/tri-axle tires positioned directly underneath the rear corner castings of the 20ft frame, realistic container-to-wheel proportions, NO stubby half-frame overhanging a flatbed): yellow wheel chocks, red fire extinguisher, orange safety cones, and grounding cable are clipped cleanly as m25 signals thumbs-up and f25 checks the perimeter before the tractor truck detaches.",
    ),
    (
        "m15_isotank_harness",
        "m15 高處防墜安全帶",
        "Medium shot at the top catwalk of STRICTLY ONE SINGLE 20-foot stainless ISO TANK container resting on a ground-level truck chassis (NEVER stacked containers): m25 in his bright yellow chemical protective coverall suit and black full-body safety harness is STANDING FULLY UPRIGHT with BOTH black rubber safety boots planted flat and solidly on the horizontal steel non-slip grating walkway on top of the ISO TANK (both feet firmly on the flat grating, legs straight, NOT kneeling, NOT climbing a ledge, NOT dangling or floating in mid-air), reaching his gloved right hand up to clip the safety harness carabiner onto the overhead steel fall-arrest safety rail. Beside the tank top, f25 in her matching yellow chemical protective coverall suit stands solidly on the adjacent flat steel loading gantry platform holding an inspection clipboard, checking that the harness hook is properly locked.",
    ),
    (
        "m17_isotank_qc_sign",
        "m17 品管簽章放行",
        "Medium close-up beside the ISO TANK sampling station: f25 examines a clear chemical sample bottle with a relieved approving nod and signs the QC approval section on a clipboard while m25 stands ready beside the unloading valve.",
    ),
    (
        "m19_outbound_arrival",
        "m19 出貨槽車進場",
        "Wide shot of a gleaming silver chemical tanker truck arriving at the outbound loading gantry bay in crisp daylight; f25 holds the outbound shipping notice verifying truck number and product while m25 guides the truck into position with clear hand signals.",
    ),
    (
        "m25_hose_cap_tidy",
        "m25 設備完整歸位",
        "Medium shot at the clean loading bay after completion: m25 secures the stainless dust cap onto the unloading hose and latches the safety ears tightly, while f25 checks that yellow wheel chocks and grounding reel are neatly stowed on a spotless dry concrete floor.",
    ),
    (
        "m26_isotank_outbound_flush",
        "m26 ISO 出貨 Flush",
        "Medium shot at the ISO TANK outbound loading bay: m25 operates the nitrogen purge valve while flushing clear liquid from the loading line into a clean white 1-ton IBC tote container, and f25 prepares a sterile glass bottle for QC sampling.",
    ),
    (
        "m33_weighbridge_hose_check",
        "m33 地磅與軟管檢視",
        "Natural coherent medium shot standing upright at the outdoor loading bay nitrogen hose rack, with a silver chemical tanker truck parked cleanly in the background: m25 in his yellow chemical protective coverall suit stands upright inspecting a flexible braided stainless nitrogen hose hanging neatly on the loading bay hose rack for cracks or deformation, while f25 in her yellow chemical protective coverall suit stands beside him checking a printed weighbridge weight ticket on her clipboard.",
    ),
    (
        "m34_gaa_heating_16c",
        "m34 冬季 GAA 保溫",
        "Cool crisp winter morning lighting at an insulated glacial acetic acid (GAA) storage tank with subtle cold morning mist in the air; m25 activates the hot-water circulation heating pump valve while f25 records the steam pressure gauge reading on the daily log clipboard.",
    ),
    (
        "m36_safe_sendoff",
        "m36 安全送行下莊",
        "Warm golden-hour sunset wide shot at the outdoor chemical tank farm loading bay exit: m25 and f25 stand side-by-side still wearing FULL PPE (yellow chemical protective coverall suits, helmets, goggles, dual-cartridge respirator masks, chemical gloves, safety boots) holding their completed signed inspection clipboards, waving as the silver chemical tanker drives safely toward the weighbridge.",
    ),
]


def find_existing_keyframe(key: str) -> Optional[Path]:
    for ext in (".jpg", ".png"):
        p = OUT_DIR / f"{key}{ext}"
        if p.exists() and p.stat().st_size > 20_000:
            return p
    return None


def main():
    parser = argparse.ArgumentParser(description="Google Flow Nano Banana 2.1 儲槽 MV 17 鏡首幀工廠")
    parser.add_argument("--only", nargs="+", help="僅生成指定鏡次 ID (例如 m06 m11)")
    parser.add_argument("--force", action="store_true", help="強制重新生成已存在的圖片")
    parser.add_argument("--thinking", choices=["低", "中", "高"], default="中")
    parser.add_argument("--project-url", default=flow_core.FLOW_URL)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if not F25_REF.exists() or not M25_REF.exists():
        raise FileNotFoundError(f"找不到演員定裝照：{F25_REF} / {M25_REF}")

    only_set = set(args.only) if args.only else None
    todo = []
    for key, label, scene_desc in SHOTS_17:
        shot_id = key.split("_")[0]
        if only_set and shot_id not in only_set and key not in only_set:
            continue
        existing = find_existing_keyframe(key)
        if existing and not args.force:
            print(f"⚡ 略過已存在：{existing.name} ({existing.stat().st_size:,} bytes)")
            continue
        todo.append((key, label, scene_desc))

    if todo:
        print(f"🍌 [Flow Keyframes] 準備生成 {len(todo)} 張首幀圖 (f25 + m25 鎖臉)...")
        flow_core.ensure_chrome_running(args.project_url)
        with sync_playwright() as p:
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
                page.goto(args.project_url, wait_until="domcontentloaded")

            flow_core.wait_for_authenticated_flow(page)
            flow_core.ensure_in_project(page)
            time.sleep(1.5)
            switch_to_image_mode_nano_banana(page, count=1, thinking=args.thinking)

            consecutive_failures = 0
            seen_hashes = set()
            for key, label, scene_desc in todo:
                out_png = OUT_DIR / f"{key}.png"
                prompt_text = f"{CHAR_PREFIX}{scene_desc}{STYLE_SUFFIX}"
                ok = generate_one_image_in_flow(
                    page=page,
                    prompt_text=prompt_text,
                    ref_images=[F25_REF, M25_REF],
                    out_png=out_png,
                    label=label,
                    timeout_sec=130,
                )
                if ok and out_png.exists():
                    h = hashlib.md5(out_png.read_bytes()).hexdigest()
                    if h in seen_hashes:
                        print(f"  ⚠️ [{label}] 偵測到與前一張相同 MD5，等待 5s 後重抓最新卡片...")
                        time.sleep(5.0)
                        cur_imgs = collect_canvas_image_urls(page)
                        if cur_imgs:
                            best = sorted(cur_imgs, key=lambda x: (x["y"], -x["w"]))[0]
                            download_image_highres(page, best, out_png)
                            h = hashlib.md5(out_png.read_bytes()).hexdigest()
                    seen_hashes.add(h)
                    consecutive_failures = 0
                else:
                    consecutive_failures += 1
                    print(f"❌ [{label}] 生成失敗 (連續失敗 {consecutive_failures} 次)")
                    if consecutive_failures > 2:
                        raise RuntimeError("Flow 連續失敗超過 2 次，請檢查瀏覽器狀態或選擇器。")
                time.sleep(2.0)

    results: List[Tuple[str, Path]] = []
    for key, label, _ in SHOTS_17:
        p = find_existing_keyframe(key)
        if p:
            results.append((label, p))
        else:
            results.append((label, OUT_DIR / f"{key}.png"))

    sheet_path = OUT_DIR / "_contact_sheet_17.jpg"
    build_contact_sheet(
        results,
        sheet_path,
        "儲槽進出貨檢點 MV — 17 鏡實景首幀總覽 (f25 林若晴 × m25 許承恩)",
        cols=4,
    )
    existing_count = sum(1 for _, p in results if p.exists())
    print(f"\n✅ 完成：{existing_count}/{len(SHOTS_17)} 張首幀圖就緒 -> {sheet_path}")


if __name__ == "__main__":
    main()
