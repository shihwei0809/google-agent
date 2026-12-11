"""透過 Google Flow (Nano Banana 2.1 · 0 點免費) 生成《地磅過磅記錄》4 顆實景關鍵幀供審查"""

from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
BLENDER_DIR = BASE_DIR.parent
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import flow_image_factory as img_factory  # noqa: E402

PROJECT_URL = "https://flow.google.com/project/ea0c7c7a-2419-406d-a789-5bc0e973b086"
OUT_DIR = BASE_DIR / "flow_keyframes"

KEYFRAMES = [
    {
        "id": "s01_weighbridge_dawn",
        "label": "S01 槽車上地磅",
        "ref_images": [],
        "prompt": (
            "16:9 widescreen photorealistic industrial documentary still, 35mm lens. "
            "Early morning at a clean modern Taiwanese chemical plant weighbridge station. "
            "A shiny stainless-steel chemical tank truck slowly driving onto a ground-level steel and concrete truck scale platform, "
            "small modern weighbridge booth beside it with warm interior light, clean asphalt yard, realistic lighting, no text overlay."
        ),
    },
    {
        "id": "s06_isotank_drop",
        "label": "S06 甩櫃放櫃（拖架支撐）",
        "ref_images": [
            Path(r"C:/Users/C606/.gemini/antigravity/brain/7fd35dfe-6fe6-470f-9e7e-b4040e468612/.user_uploaded/media_1796906239139_341d9467.jpg"),
            Path(r"C:/Users/C606/.gemini/antigravity/brain/7fd35dfe-6fe6-470f-9e7e-b4040e468612/.user_uploaded/media_1796906239124_61088919.jpg"),
        ],
        "prompt": (
            "16:9 widescreen photorealistic industrial documentary photo matching the exact style and equipment of the reference images. "
            "In a bright sunny Taiwanese chemical plant yard beside tall grey storage tanks, several blue-framed white ISO tank containers "
            "are parked side by side resting on their orange semi-trailer chassis and landing gear legs (drop-and-hook trailer parking, NO crane, NO reach stacker). "
            "In the foreground, a tractor truck head has just unhooked and is pulling away from a parked tank trailer resting on its landing legs with orange safety cones beside it. "
            "Clear blue sky, crisp industrial sunlight, photorealistic, no gibberish text."
        ),
    },
    {
        "id": "s09_packaging_pallet",
        "label": "S09 小包材鷗翼車裝載",
        "ref_images": [
            Path(r"C:/Users/C606/.gemini/antigravity/brain/7fd35dfe-6fe6-470f-9e7e-b4040e468612/.user_uploaded/media_1796906375405_18ea6935.jpg"),
        ],
        "prompt": (
            "16:9 widescreen photorealistic industrial documentary photo matching the exact truck and cargo in the reference image. "
            "A white wing-body semi-truck with its side wing door raised open at a Taiwanese factory loading yard, "
            "the flatbed neatly lined with a full row of black pallets holding blue chemical drums tightly wrapped in clear stretch film with white shipping labels, "
            "yellow wheel chocks placed under the rear tires, clean concrete yard, realistic daylight, no gibberish text."
        ),
    },
    {
        "id": "s17_truck_exit_sunset",
        "label": "S17 夕陽駛離廠區",
        "ref_images": [],
        "prompt": (
            "16:9 widescreen cinematic industrial film still, golden hour sunset. "
            "A stainless-steel chemical tank truck smoothly exiting a modern Taiwanese factory weighbridge gate onto a clean plant road, "
            "warm orange sunlight reflecting off the polished cylindrical tank, hopeful clean ending atmosphere, photorealistic, no text."
        ),
    },
]


def build_contact_sheet(paths: list[Path], out_grid: Path) -> None:
    tiles = []
    w, h = 960, 540
    for p in paths:
        if p.exists():
            im = Image.open(p).convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
        else:
            im = Image.new("RGB", (w, h), (30, 41, 59))
        draw = ImageDraw.Draw(im)
        draw.rectangle([12, 12, 340, 50], fill=(15, 23, 42))
        draw.text((22, 22), p.stem, fill=(248, 250, 252))
        tiles.append(im)
    grid = Image.new("RGB", (w * 2, h * 2), (15, 23, 42))
    for idx, tile in enumerate(tiles[:4]):
        grid.paste(tile, ((idx % 2) * w, (idx // 2) * h))
    grid.save(out_grid)
    print(f"GRID_SAVED: {out_grid}")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    flow_core.ensure_chrome_running(PROJECT_URL)

    generated: list[Path] = []
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{flow_core.CDP_PORT}")
        ctx = browser.contexts[0] if browser.contexts else browser.new_context()
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(PROJECT_URL, wait_until="domcontentloaded", timeout=60000)
        flow_core.wait_for_authenticated_flow(page)
        img_factory.switch_to_image_mode_nano_banana(page, count=1, thinking="中")

        for item in KEYFRAMES:
            out_png = OUT_DIR / f"{item['id']}.png"
            if out_png.exists() and out_png.stat().st_size > 20_000:
                print(f"[SKIP] 已存在 {out_png.name}")
                generated.append(out_png)
                continue
            ok = img_factory.generate_one_image_in_flow(
                page=page,
                prompt_text=item["prompt"],
                ref_images=item.get("ref_images", []),
                out_png=out_png,
                label=item["label"],
                timeout_sec=150,
            )
            if ok and out_png.exists():
                generated.append(out_png)
            else:
                print(f"[WARN] {item['id']} 生成失敗或逾時")

    if generated:
        build_contact_sheet([OUT_DIR / f"{k['id']}.png" for k in KEYFRAMES], OUT_DIR / "preview_grid_4shots.png")


if __name__ == "__main__":
    main()
