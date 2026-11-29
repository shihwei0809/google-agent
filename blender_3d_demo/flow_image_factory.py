"""
Google Flow (Nano Banana 2.1 · 0 點免費) 連續故事關鍵幀工廠
=========================================================
支援兩種專業 AI 連續動畫生圖策略，用於 6 鏡首尾雙鎖（7 張圖 K0~K6）：
  1. --mode chain : 參考圖鏈式生圖（每張 K(n) 掛載 K0 角色錨點 + K(n-1) 上一幀）
  2. --mode grid  : 3×3 連續分鏡組圖（單次擴散統一全片風格/角色/光影）→ 自動精準裁切 7 張 16:9 關鍵幀
  3. --mode both  : 兩種都跑並產出並列對比總覽圖

用法：
  python flow_image_factory.py --project story_30s_demo --mode both
  python flow_image_factory.py --project story_30s_demo --mode chain --force
  python flow_image_factory.py --project story_30s_demo --mode grid --force
"""

import argparse
import io
import json
import re
import shutil
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import mv_flow_runner as runner  # noqa: E402


# 預設《雨停後的信（30秒副歌故事版）》7 張連續關鍵幀腳本 (K0 ~ K6)
DEFAULT_7_KEYFRAMES = [
    {
        "id": "k0",
        "t": 0.0,
        "label": "K0 (0s) 門口推門",
        "source_override": "frames/s01_cafe_door.png",
        "prompt": (
            "Cinematic 35mm film still, 16:9, photorealistic Taiwanese urban romance. "
            "A 25-year-old Taiwanese woman with shoulder-length dark brown hair wearing a beige trench coat "
            "over a cream ribbed knit sweater, holding a folded clear plastic umbrella in her left hand, "
            "right hand gripping the brass handle of a warm wooden-framed glass cafe door on a rainy blue twilight street, "
            "warm amber tungsten glow spilling from inside the cozy cafe onto her face, anamorphic bokeh, no text."
        ),
    },
    {
        "id": "k1",
        "t": 5.0,
        "label": "K1 (5s) 踏入店內望向窗桌",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same face, shoulder-length dark brown hair, beige trench coat, cream ribbed knit sweater, folded clear umbrella) "
            "and the EXACT same warm amber wooden cafe interior. She has now stepped just inside the open wooden glass cafe door "
            "(the rainy blue twilight street is visible behind her through the glass door), holding the folded clear umbrella calmly by her side, "
            "looking gently toward the right side of the cozy cafe where a quiet wooden corner table sits beside a rain-streaked window "
            "with a white ceramic coffee cup and a sealed kraft-paper envelope resting on it. Warm amber pendant lights, 35mm film grain, photorealistic, no text."
        ),
    },
    {
        "id": "k2",
        "t": 10.0,
        "label": "K2 (10s) 走近木桌伸手取信",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same face, hair, beige trench coat, cream ribbed knit sweater) inside the EXACT same cozy warm-lit wooden cafe. "
            "Medium shot: she has walked up to the wooden corner table beside the rain-streaked glass window, leaning slightly forward "
            "and gently reaching her right hand down to pick up the sealed kraft-paper envelope resting next to the warm white ceramic coffee cup. "
            "Soft amber tungsten pendant lights reflecting on the wood table, rainy blue twilight outside the window, 35mm film look, photorealistic, no text."
        ),
    },
    {
        "id": "k3",
        "t": 15.0,
        "label": "K3 (15s) 坐下拆信抽出卡片",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same face, dark brown hair, beige trench coat, cream ribbed knit sweater) at the EXACT same wooden corner window table in the cafe. "
            "Medium close-up: she is now seated in the wooden chair beside the rain-speckled glass window, both hands gently holding the opened "
            "kraft-paper envelope and pulling out a cream handwritten letter card, eyes lowered toward the card with tender quiet emotion. "
            "White ceramic coffee cup on the wooden table in foreground, warm amber bokeh lamps inside, cool dusk outside the glass, 35mm photorealistic, no text."
        ),
    },
    {
        "id": "k4",
        "t": 20.0,
        "label": "K4 (20s) 微笑望窗外放晴夕陽",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same face, dark brown hair, beige trench coat, cream ribbed knit sweater) seated at the EXACT same wooden cafe window table. "
            "Intimate close-up: holding the cream handwritten letter card softly near her chest, a gentle relieved smile softens her eyes and lips "
            "as she turns her face toward the cafe glass window. Outside the rain has just stopped and warm golden-hour sunset rays break through "
            "the clouds, casting a soft glowing golden rim light across her cheek, hair, and the water droplets on the glass. 35mm film look, photorealistic, no text."
        ),
    },
    {
        "id": "k5",
        "t": 25.0,
        "label": "K5 (25s) 收信起身推開門迎夕陽",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same face, dark brown hair, beige trench coat, cream ribbed knit sweater) inside the EXACT same wooden cafe near the entrance door. "
            "Medium shot from inside looking toward the wooden glass exit door: she has stood up, tucking the cream letter safely into her beige trench coat pocket "
            "with her left hand while her right hand pushes the brass door handle open from inside, radiant hopeful smile on her face as brilliant warm golden-hour "
            "post-rain sunset sunlight floods into the wooden cafe interior. 35mm cinematic film still, photorealistic, no text."
        ),
    },
    {
        "id": "k6",
        "t": 30.0,
        "label": "K6 (30s) 步出雨後金色夕陽街景",
        "prompt": (
            "Direct 5-second cinematic continuation from the reference frames. Keep the EXACT same 25-year-old Taiwanese woman "
            "(exact same dark brown hair, beige trench coat, cream ribbed knit sweater) right outside the EXACT same wooden-framed glass cafe storefront. "
            "Wide peaceful closing shot from three-quarter rear-side angle: she steps gracefully out of the warm cafe onto the wet glistening Taiwanese city sidewalk "
            "after the rain, looking forward into the distance bathed in glowing golden-hour sunset light, wet asphalt reflecting warm amber and soft sky-blue clouds, "
            "hopeful cinematic 35mm film still, anamorphic bokeh, photorealistic, no text."
        ),
    },
]

GRID_PROMPT_3X3 = (
    "Using the exact same 25-year-old Taiwanese woman (exact face, shoulder-length dark brown hair, beige trench coat over cream ribbed knit sweater) "
    "and the exact same cozy wooden-framed glass Taiwanese cafe from the reference image, generate a seamless 3x3 cinematic film storyboard contact sheet "
    "(3 columns by 3 rows, 9 equal edge-to-edge 16:9 panels, ZERO white borders, ZERO black gutters, ZERO text, ZERO panel numbers, ZERO captions). "
    "Photorealistic 35mm film stills with continuous lighting progression from rainy blue twilight to warm amber cafe interior to glowing golden-hour sunset after rain:\n"
    "Row 1 Left (Panel 1): Outside the warm wooden glass cafe door in rainy blue twilight, she grips the brass handle with her right hand and holds a folded clear umbrella in her left hand, about to push open the door.\n"
    "Row 1 Center (Panel 2): She steps just inside the warm amber-lit wooden cafe doorway with the rainy street behind the glass door, holding her folded clear umbrella, turning her gaze right toward a cozy corner window table.\n"
    "Row 1 Right (Panel 3): Medium shot inside the warm wooden cafe as she approaches the corner window table and gently reaches her right hand toward a sealed kraft-paper envelope resting next to a white ceramic coffee cup.\n"
    "Row 2 Left (Panel 4): Medium close-up seated at the wooden corner window table beside rain-speckled glass, both hands opening the kraft-paper envelope and pulling out a cream handwritten letter card, eyes lowered tenderly.\n"
    "Row 2 Center (Panel 5): Intimate close-up at the window table, holding the cream handwritten letter card gently near her chest with a warm relieved smile as she turns toward the window and golden-hour sunset rays break through clearing clouds onto her face.\n"
    "Row 2 Right (Panel 6): Medium shot near the wooden glass cafe exit door from inside, tucking the letter into her beige trench coat pocket while pushing open the brass handle as bright golden sunset sunlight floods into the cafe.\n"
    "Row 3 Left (Panel 7): Wide peaceful closing shot outside the cafe on the wet glistening Taiwanese city sidewalk bathed in golden-hour post-rain sunset light, she steps out gracefully looking forward with hope.\n"
    "Row 3 Center (Panel 8): Wide serene camera pull-back down the glistening golden-hour wet Taiwanese street as she walks calmly forward in her beige trench coat under warm sunset glow.\n"
    "Row 3 Right (Panel 9): Atmospheric poetic final shot of warm golden-hour sunset clouds and soft amber sunbeams reflecting across the rain-washed Taiwanese street and cozy cafe storefront."
)


def switch_to_image_mode_nano_banana(page, count: int = 1, thinking: str = "中"):
    """切換 Google Flow 新版工作區至 Nano Banana 2.1 圖片模式 (16:9 · x1 · 0 點)"""
    agent_btn = page.locator("button[aria-label='Flow 代理'], button[aria-label='Flow Agent']").first
    try:
        if agent_btn.is_visible(timeout=4000):
            txt = (agent_btn.inner_text() or "").strip()
            if "spark_off" not in txt:
                agent_btn.click()
                print("  [切換] 已關閉「Flow 代理」，進入直接圖片生成模式 (Nano Banana 2.1)！")
                time.sleep(1.5)
    except Exception as exc:
        print(f"  [提示] 檢查 Flow 代理開關時略過：{exc}")

    trig = page.locator("button[aria-label='設定觸發條件'], button[aria-label*='Settings']").first
    if not trig.is_visible(timeout=5000):
        print("  [警告] 找不到「設定觸發條件」按鈕，直接以目前模式繼續。")
        return

    cur_label = (trig.inner_text() or "").strip()
    print(f"  [模式] 目前設定按鈕：{cur_label}")
    trig.click()
    time.sleep(0.8)

    try:
        # 1. 圖片
        img_radio = page.locator("[role='radio']:has-text('圖片'), [role='radio']:has-text('Image')").first
        if img_radio.is_visible(timeout=1500):
            img_radio.click()
            time.sleep(0.35)
        # 2. 16:9
        ratio_radio = page.locator("[role='radio']:has-text('16:9')").first
        if ratio_radio.is_visible(timeout=1500):
            ratio_radio.click()
            time.sleep(0.35)
        # 3. 思考程度（低/中/高）
        if thinking:
            think_radio = page.locator(f"[role='radio']:text-is('{thinking}')").first
            if think_radio.is_visible(timeout=1000):
                think_radio.click()
                time.sleep(0.35)
        # 4. 數量 x 1
        cnt_radio = page.locator(f"[role='radio']:has-text('x {count}')").first
        if cnt_radio.is_visible(timeout=1500):
            cnt_radio.click()
            time.sleep(0.35)
    finally:
        page.keyboard.press("Escape")
        time.sleep(0.5)

    new_label = (trig.inner_text() or "").strip().replace("\n", " ")
    print(f"  [OK] 圖片生成模式已就緒：{new_label}")


def clear_composer(page):
    """徹底清空提示詞輸入框與既有的參考圖 chip"""
    box = page.locator('[contenteditable="true"], textarea:not([name="g-recaptcha-response"])').locator("visible=true").last
    box.wait_for(state="visible", timeout=10000)
    box.click(force=True)
    time.sleep(0.2)
    # 連做兩次全選刪除，確保連帶圖片 chip 也一併清空
    for _ in range(3):
        page.keyboard.press("Control+A")
        page.keyboard.press("Backspace")
        time.sleep(0.15)
    # 若仍有殘留 chip 的關閉按鈕，一併移除
    try:
        for _ in range(6):
            rem = page.locator("button[aria-label*='移除'], button[aria-label*='Remove'], button[aria-label*='刪除素材']").first
            if rem.is_visible(timeout=250):
                rem.click(force=True)
                time.sleep(0.2)
            else:
                break
    except Exception:
        pass


def collect_canvas_image_urls(page) -> list[dict]:
    """收集專案媒體區所有大型圖片 (naturalWidth >= 256)，排除頭像與小圖示"""
    try:
        return page.evaluate(
            """
            () => {
              const out = [];
              const seen = new Set();
              document.querySelectorAll('img').forEach((img, idx) => {
                const src = img.currentSrc || img.src || '';
                if (!src || seen.has(src)) return;
                if (src.startsWith('data:image/svg')) return;
                const w = img.naturalWidth || 0;
                const h = img.naturalHeight || 0;
                const rect = img.getBoundingClientRect();
                // 排除輸入框內的小 chip 縮圖 (rect.y > window.innerHeight - 160 且寬度小)
                if (rect.width < 120 || rect.height < 65) return;
                if (w < 256 || h < 140) return;
                seen.add(src);
                out.push({ src, w, h, x: Math.round(rect.x), y: Math.round(rect.y), idx });
              });
              return out;
            }
            """
        )
    except Exception:
        return []


def download_image_highres(page, img_info: dict, dest: Path) -> bool:
    """優先嘗試透過卡片選單下載原圖（支援 2K/4K），否則直接帶 Cookie 拉取 img URL"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = img_info["src"]

    # 方法 A：嘗試點擊最新第 1 張卡片「更多選項 -> 下載」看有無原圖/2K 下載
    try:
        # 尋找最靠近該圖片右上角或第 0 個媒體卡的「更多選項」按鈕
        more_btns = page.locator("button[aria-label='更多選項']")
        # 頂部導覽列也有 1 個更多選項 (y < 60)，過濾掉 y < 70 的
        target_btn = None
        cnt = more_btns.count()
        for i in range(cnt):
            btn = more_btns.nth(i)
            try:
                box = btn.bounding_box(timeout=500)
                if box and box["y"] >= 70:
                    target_btn = btn
                    break
            except Exception:
                continue
        if target_btn is not None:
            target_btn.click(force=True, timeout=3000)
            time.sleep(0.5)
            dl_item = page.locator("[role='menuitem']:has-text('下載'), button:has-text('下載'), [role='menuitem']:has-text('Download')").first
            if dl_item.is_visible(timeout=1500):
                # 先看有沒有子選單（例如 2K / 4K / 1K）
                dl_item.hover(force=True, timeout=2000)
                time.sleep(0.5)
                sub_2k = page.locator("[role='menuitem']:has-text('2K'), [role='menuitem']:has-text('4K'), [role='menuitem']:has-text('原始')").first
                click_target = sub_2k if sub_2k.is_visible(timeout=600) else dl_item
                try:
                    with page.expect_download(timeout=25_000) as dl_info:
                        click_target.click(force=True)
                    dl = dl_info.value
                    tmp_path = dest.with_suffix(".dl_tmp")
                    dl.save_as(str(tmp_path))
                    if tmp_path.exists() and tmp_path.stat().st_size > 20_000:
                        # 統一轉存標準 PNG
                        with Image.open(tmp_path) as im:
                            im.convert("RGB").save(dest, format="PNG")
                        tmp_path.unlink(missing_ok=True)
                        print(f"    ↳ [原圖下載] {dest.name} ({im.size[0]}x{im.size[1]}, {dest.stat().st_size:,} bytes)")
                        return True
                except Exception:
                    page.keyboard.press("Escape")
                    time.sleep(0.3)
            else:
                page.keyboard.press("Escape")
                time.sleep(0.2)
    except Exception:
        try:
            page.keyboard.press("Escape")
        except Exception:
            pass

    # 方法 B：Playwright APIRequestContext 帶 Cookie 直拉 <img> src
    try:
        resp = page.context.request.get(url, timeout=60_000)
        if resp.ok:
            raw = resp.body()
            if len(raw) > 15_000:
                with Image.open(io.BytesIO(raw)) as im:
                    im_rgb = im.convert("RGB")
                    im_rgb.save(dest, format="PNG")
                    print(f"    ↳ [直拉下載] {dest.name} ({im_rgb.size[0]}x{im_rgb.size[1]}, {dest.stat().st_size:,} bytes)")
                    return True
    except Exception as exc:
        print(f"    ↳ [警告] 直拉圖片失敗：{exc}")
    return False


def generate_one_image_in_flow(
    page,
    prompt_text: str,
    ref_images: list[Path],
    out_png: Path,
    label: str,
    timeout_sec: int = 120,
) -> bool:
    """在 Google Flow Nano Banana 2.1 生成單張圖片並自動下載"""
    print(f"\n🎨 [{label}] 準備生成圖片 ...")
    clear_composer(page)

    for idx, rp in enumerate(ref_images):
        if rp and rp.exists():
            runner.attach_image_new_flow_ui(page, rp, f"{label} 參考圖{idx+1}")

    box = page.locator('[contenteditable="true"], textarea:not([name="g-recaptcha-response"])').locator("visible=true").last
    box.click(force=True)
    page.keyboard.press("End")
    page.keyboard.insert_text(" " + prompt_text)
    time.sleep(0.4)

    # 上傳完參考圖之後、送出前才拍快照，避免誤把剛上傳的參考圖當成生成成品
    known_srcs = {item["src"] for item in collect_canvas_image_urls(page)}
    flow_core.trigger_generate(page)

    print(f"  [監聽] 等待 [{label}] Nano Banana 2.1 生成圖片（上限 {timeout_sec}s）...")
    time.sleep(5.0)
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        cur_imgs = collect_canvas_image_urls(page)
        new_imgs = [im for im in cur_imgs if im["src"] not in known_srcs]
        if new_imgs:
            # 等 1.5 秒確保卡片渲染穩定
            time.sleep(1.5)
            # 挑尺寸最大或最上方（最新）的那張
            best = sorted(new_imgs, key=lambda x: (x["y"], -x["w"]))[0]
            if download_image_highres(page, best, out_png):
                return True
        time.sleep(3.0)

    print(f"  ⏳ [{label}] 逾時未偵測到新圖片。")
    return False


def smart_crop_3x3_grid(grid_png: Path, out_dir: Path, num_panels: int = 7, target_size=(1280, 720)) -> list[Path]:
    """將 3x3 分鏡組圖自動去邊裁切為獨立 16:9 關鍵幀 (k0.png ~ k6.png)"""
    out_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    with Image.open(grid_png) as raw_im:
        im = raw_im.convert("RGB")
        W, H = im.size
        cell_w = W / 3.0
        cell_h = H / 3.0
        # 內縮 1.8% 安全邊界，消除模型可能產生的細黑線/白框
        pad_x = max(2, int(round(cell_w * 0.018)))
        pad_y = max(2, int(round(cell_h * 0.018)))

        for i in range(min(num_panels, 9)):
            row = i // 3
            col = i % 3
            x0 = int(round(col * cell_w)) + pad_x
            y0 = int(round(row * cell_h)) + pad_y
            x1 = int(round((col + 1) * cell_w)) - pad_x
            y1 = int(round((row + 1) * cell_h)) - pad_y
            crop = im.crop((x0, y0, x1, y1))
            # 維持 16:9 中心裁切後 Lanczos 升頻到標準 1280x720
            cw, ch = crop.size
            target_ar = target_size[0] / target_size[1]
            cur_ar = cw / ch
            if cur_ar > target_ar:
                new_w = int(round(ch * target_ar))
                dx = (cw - new_w) // 2
                crop = crop.crop((dx, 0, dx + new_w, ch))
            elif cur_ar < target_ar:
                new_h = int(round(cw / target_ar))
                dy = (ch - new_h) // 2
                crop = crop.crop((0, dy, cw, dy + new_h))
            upscaled = crop.resize(target_size, Image.Resampling.LANCZOS)
            out_p = out_dir / f"k{i}.png"
            upscaled.save(out_p, format="PNG")
            saved.append(out_p)
            print(f"  ✂️ [Grid 裁切] Panel {i+1} ({x0},{y0})-({x1},{y1}) -> {out_p.name} ({target_size[0]}x{target_size[1]})")
    return saved


def build_contact_sheet(images: list[tuple[str, Path]], out_jpg: Path, title: str, cols: int = 4):
    """將多張關鍵幀拼成一目了然的預覽總表圖"""
    valid = [(lbl, p) for lbl, p in images if p.exists()]
    if not valid:
        return
    tw, th = 480, 270
    pad = 16
    header_h = 56
    label_h = 30
    rows = (len(valid) + cols - 1) // cols
    canvas_w = cols * tw + (cols + 1) * pad
    canvas_h = header_h + rows * (th + label_h + pad) + pad
    canvas = Image.new("RGB", (canvas_w, canvas_h), (18, 20, 26))
    draw = ImageDraw.Draw(canvas)
    try:
        font_title = ImageFont.truetype(r"C:\Windows\Fonts\msjhbd.ttc", 26)
        font_lbl = ImageFont.truetype(r"C:\Windows\Fonts\msjh.ttc", 18)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.text((pad, 14), title, fill=(245, 245, 250), font=font_title)
    for idx, (lbl, p) in enumerate(valid):
        r = idx // cols
        c = idx % cols
        x = pad + c * (tw + pad)
        y = header_h + r * (th + label_h + pad)
        with Image.open(p) as im:
            thumb = im.convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
        canvas.paste(thumb, (x, y))
        draw.text((x + 4, y + th + 5), lbl, fill=(215, 225, 240), font=font_lbl)

    out_jpg.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_jpg, format="JPEG", quality=92)
    print(f"🖼️ 預覽總表已輸出：{out_jpg}")


def _adapt_prompt_for_actor(base_prompt: str, actor_anchor: str, is_first: bool) -> str:
    """將預設敘事提示詞綁定指定固定演員（如 f25）之髮型與五官錨點"""
    adapted = (
        base_prompt
        .replace("shoulder-length dark brown hair", "long straight silky dark-brown hair past her shoulders")
        .replace("dark brown hair", "long straight silky dark-brown hair past her shoulders")
    )
    if is_first:
        lock = (
            f"Character identity lock: the protagonist MUST be {actor_anchor} "
            f"(exact face, eyes, subtle tiny beauty mark under her right eye, and long straight hair from the attached reference sheet). "
        )
    else:
        lock = (
            f"Character identity lock: the protagonist MUST be {actor_anchor} from the first attached reference image. "
            "Direct 5-second spatial and lighting continuation from the second attached reference image "
            "(keep the exact same wooden cafe interior, beige trench coat over cream ribbed knit sweater, props, and camera continuity). "
        )
    return lock + adapted


def run_method_chain(
    page,
    project_dir: Path,
    force: bool = False,
    actor: dict | None = None,
) -> list[tuple[str, Path]]:
    """方法 1：參考圖鏈式生圖 (K0 -> K1 -> K2 -> K3 -> K4 -> K5 -> K6)"""
    out_dir = project_dir / "frames_chain"
    out_dir.mkdir(parents=True, exist_ok=True)
    results: list[tuple[str, Path]] = []

    actor_ref: Path | None = actor["abs_ref_image"] if actor else None
    actor_anchor: str = actor.get("anchor_en", "") if actor else ""

    k0_path = out_dir / "k0.png"
    k0_item = DEFAULT_7_KEYFRAMES[0]
    if actor and actor_ref and actor_ref.exists():
        if k0_path.exists() and k0_path.stat().st_size > 20_000 and not force:
            print(f"⚡ [Method 1 · Chain] 略過已存在：{k0_path.name}")
        else:
            ok = generate_one_image_in_flow(
                page=page,
                prompt_text=_adapt_prompt_for_actor(k0_item["prompt"], actor_anchor, is_first=True),
                ref_images=[actor_ref],
                out_png=k0_path,
                label=f"Chain {k0_item['label']} ({actor['id']})",
            )
            if not ok:
                print(f"  ❌ [Method 1 · Chain] {k0_item['id']} 生成失敗！")
    else:
        anchor_src = project_dir / k0_item["source_override"]
        if anchor_src.exists() and (force or not k0_path.exists()):
            shutil.copy2(anchor_src, k0_path)
            print(f"📌 [Method 1 · Chain] K0 直接沿用原始錨點圖：{anchor_src.name} -> {k0_path.name}")
    results.append((k0_item["label"], k0_path))

    prev_path = k0_path
    for item in DEFAULT_7_KEYFRAMES[1:]:
        kid = item["id"]
        out_png = out_dir / f"{kid}.png"
        if out_png.exists() and out_png.stat().st_size > 20_000 and not force:
            print(f"⚡ [Method 1 · Chain] 略過已存在：{out_png.name}")
        else:
            if actor and actor_ref and actor_ref.exists():
                refs = [actor_ref, prev_path]
                prompt_txt = _adapt_prompt_for_actor(item["prompt"], actor_anchor, is_first=False)
                lbl = f"Chain {item['label']} ({actor['id']})"
            else:
                refs = [k0_path] if prev_path == k0_path else [k0_path, prev_path]
                prompt_txt = item["prompt"]
                lbl = f"Chain {item['label']}"
            ok = generate_one_image_in_flow(
                page=page,
                prompt_text=prompt_txt,
                ref_images=refs,
                out_png=out_png,
                label=lbl,
            )
            if not ok:
                print(f"  ❌ [Method 1 · Chain] {kid} 生成失敗！")
        if out_png.exists():
            prev_path = out_png
        results.append((item["label"], out_png))

    sheet_title = (
        f"方法 1：Flow Nano Banana 2.1 固定演員 {actor['id']} ({actor.get('name_zh', '')}) 鏈式生圖 (K0 → K6)"
        if actor
        else "方法 1：Flow Nano Banana 2.1 參考圖鏈式生圖 (K0 → K6)"
    )
    build_contact_sheet(
        results,
        out_dir / "contact_sheet_chain.jpg",
        sheet_title,
        cols=4,
    )
    return results


def run_method_grid(page, project_dir: Path, force: bool = False) -> list[tuple[str, Path]]:
    """方法 2：3×3 連續分鏡組圖 → 自動裁切放大成 K0~K6"""
    out_dir = project_dir / "frames_grid"
    out_dir.mkdir(parents=True, exist_ok=True)
    grid_png = out_dir / "storyboard_grid_3x3.png"
    anchor_src = project_dir / "frames" / "s01_cafe_door.png"

    if grid_png.exists() and grid_png.stat().st_size > 50_000 and not force:
        print(f"⚡ [Method 2 · Grid] 略過已存在：{grid_png.name}")
    else:
        ok = generate_one_image_in_flow(
            page=page,
            prompt_text=GRID_PROMPT_3X3,
            ref_images=[anchor_src] if anchor_src.exists() else [],
            out_png=grid_png,
            label="Grid 3x3 連續分鏡表",
            timeout_sec=150,
        )
        if not ok:
            print("  ❌ [Method 2 · Grid] 3x3 分鏡表生成失敗！")
            return []

    cropped = smart_crop_3x3_grid(grid_png, out_dir, num_panels=7)
    results = [(DEFAULT_7_KEYFRAMES[i]["label"], p) for i, p in enumerate(cropped)]
    build_contact_sheet(
        results,
        out_dir / "contact_sheet_grid.jpg",
        "方法 2：Flow Nano Banana 2.1 3×3 分鏡組圖自動裁切 (K0 → K6)",
        cols=4,
    )
    return results


def main():
    parser = argparse.ArgumentParser(description="Google Flow Nano Banana 2.1 連續故事關鍵幀工廠")
    parser.add_argument("--project", default="story_30s_demo", help="專案資料夾")
    parser.add_argument("--mode", choices=["chain", "grid", "both"], default="both")
    parser.add_argument("--actor", help="鎖定固定演員班底代號（例如 f25），自動掛載 actor_library 定裝照鎖臉")
    parser.add_argument("--thinking", choices=["低", "中", "高"], default="中")
    parser.add_argument("--force", action="store_true", help="強制重新生成已存在的圖片")
    parser.add_argument("--project-url", default=flow_core.FLOW_URL)
    args = parser.parse_args()

    actor = None
    if args.actor:
        lib = runner.load_actor_library()
        actor = lib.get(args.actor)
        if not actor:
            raise SystemExit(f"❌ 找不到演員代號：{args.actor}（可用：{', '.join(lib.keys())}）")

    project_dir = Path(args.project)
    if not project_dir.is_absolute():
        project_dir = (BASE_DIR / project_dir).resolve()

    actor_msg = f" | 演員：{actor['id']} ({actor.get('name_zh', '')})" if actor else ""
    print(f"🍌 [Flow Image Factory] 專案：{project_dir.name} | 模式：{args.mode}{actor_msg} | 思考：{args.thinking}")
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

        if args.mode in ("grid", "both"):
            run_method_grid(page, project_dir, force=args.force)
        if args.mode in ("chain", "both"):
            run_method_chain(page, project_dir, force=args.force, actor=actor)

    print("\n✅ [Flow Image Factory] 執行完畢！")


if __name__ == "__main__":
    main()
