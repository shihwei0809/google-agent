"""
通用 AI MV 工廠 — Google Flow (2026 新版 Agent 工作區) 全自動分批生片引擎
=========================================================================
用法：
  python mv_flow_runner.py --project peace_love_mv --start 1 --end 19 --res 360p
  python mv_flow_runner.py --project my_new_mv --only s04 s09 --force --res 720p

特色（已整合所有實戰避坑修正）：
1. 支援任意 MV 專案資料夾 (--project)，自動讀取 <project>/storyboard.json 與 characters 參考圖
2. 自動適配 2026 新版 Google Flow Agent 工作區：先清空輸入框再附加圖片 chip、自動點「一律核准專案中的要求」
3. 每 6 秒自動 hover 媒體格 360p/720p 標籤觸發 <video> 掛載，生成完立即秒抓
4. 透過 Playwright APIRequestContext 帶 Cookie 直拉 MP4，100% 繞過 GCS 302 CORS 限制
5. 支援斷點續傳（已存在 >50KB 的 flow_clips/sXX_flow.mp4 自動略過，加 --force 才重跑）
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402


ACTOR_LIBRARY_DIR = BASE_DIR / "actor_library"


def load_actor_library() -> dict[str, dict]:
    """載入共用固定演員班底庫 actor_library/actors.json，回傳 {id: {..., abs_ref_image: Path}}"""
    lib_path = ACTOR_LIBRARY_DIR / "actors.json"
    if not lib_path.exists():
        return {}
    raw = json.loads(lib_path.read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    for actor in raw.get("actors", []):
        aid = actor["id"]
        entry = dict(actor)
        entry["abs_ref_image"] = (ACTOR_LIBRARY_DIR / actor["ref_image"]).resolve()
        out[aid] = entry
    return out


def merge_characters_cfg(project_dir: Path, data: dict, cli_actors: list[str] | None = None) -> dict[str, dict]:
    """合併 actor_library 與 storyboard.json 的 characters 設定，支援直接指定 f25/m25/f35/m35/f45/m45"""
    lib = load_actor_library()
    merged: dict[str, dict] = {}

    # 1. 先將全部固定班底註冊進去（可用 f25/m25/f35/m35/f45/m45 直接呼叫）
    for aid, actor in lib.items():
        merged[aid] = {
            "ref_image": str(actor["abs_ref_image"]),
            "anchor_en": actor.get("anchor_en", ""),
            "name_zh": actor.get("name_zh", aid),
            "gender": actor.get("gender", ""),
        }

    # 2. 合併 storyboard.json 原本的 characters（保留舊專案 100% 相容）
    for key, cfg in (data.get("characters") or {}).items():
        item = dict(cfg)
        actor_ref = item.get("actor_id")
        if actor_ref and actor_ref in lib:
            item.setdefault("ref_image", str(lib[actor_ref]["abs_ref_image"]))
            item.setdefault("anchor_en", lib[actor_ref].get("anchor_en", ""))
            item.setdefault("name_zh", lib[actor_ref].get("name_zh", actor_ref))
        elif item.get("ref_image"):
            rp = Path(item["ref_image"])
            if not rp.is_absolute():
                item["ref_image"] = str((project_dir / rp).resolve())
        merged[key] = item

    # 3. 若 storyboard.json 頂層有 "actors": ["f35", "m35"] 或 CLI 傳入 --actors f35 m35
    #    自動綁定為 "female" / "male" 捷徑（CLI 優先權最高）
    raw_ids = []
    if data.get("actors"):
        raw_ids.extend(data["actors"])
    if cli_actors:
        for tok in cli_actors:
            raw_ids.extend([x.strip() for x in tok.split(",") if x.strip()])

    for aid in raw_ids:
        if aid in lib:
            actor = lib[aid]
            gender_key = actor.get("gender")
            bound = {
                "actor_id": aid,
                "ref_image": str(actor["abs_ref_image"]),
                "anchor_en": actor.get("anchor_en", ""),
                "name_zh": actor.get("name_zh", aid),
                "gender": gender_key,
            }
            merged[aid] = bound
            if gender_key in ("female", "male"):
                merged[gender_key] = bound
        else:
            print(f"  [警告] actor_library 中找不到演員代號：{aid}")

    return merged


def load_storyboard(project_dir: Path) -> dict:
    sb_path = project_dir / "storyboard.json"
    if not sb_path.exists():
        raise FileNotFoundError(f"找不到分鏡檔：{sb_path}")
    return json.loads(sb_path.read_text(encoding="utf-8"))


def attach_image_new_flow_ui(page, image_path: Path, label: str) -> bool:
    if not image_path.exists():
        print(f"  [警告] 找不到圖片：{image_path}")
        return False

    fname = image_path.name
    print(f"  [附加] 正在附加 {label}：{fname} ...")
    add_btn = page.get_by_role("button", name=re.compile(r"在提示詞輸入框新增素材|Add asset|Add media", re.I)).first
    add_btn.wait_for(state="visible", timeout=8000)
    add_btn.click()
    time.sleep(0.8)

    item_loc = page.get_by_role("option", name=re.compile(re.escape(fname), re.I)).first
    already_exists = False
    try:
        already_exists = item_loc.is_visible(timeout=1200)
    except Exception:
        already_exists = False

    if not already_exists:
        print(f"    ↳ 專案尚無 {fname}，執行上傳媒體...")
        upload_btn = page.get_by_role("button", name=re.compile(r"上傳媒體|Upload media|Upload", re.I)).first
        upload_btn.wait_for(state="visible", timeout=8000)
        uploaded = False
        try:
            with page.expect_file_chooser(timeout=4000) as fc_info:
                upload_btn.click()
            fc_info.value.set_files(str(image_path))
            uploaded = True
        except Exception:
            flow_core.inject_file_hook(page)
            upload_btn.click()
            time.sleep(0.6)
            hooked = page.locator("input.__flow_file_input_hook, input[type='file']")
            if hooked.count() > 0:
                hooked.last.set_input_files(str(image_path))
                uploaded = True

        if not uploaded:
            raise RuntimeError(f"無法觸發「上傳媒體」檔案選擇器（{label}）")

        deadline = time.time() + 20.0
        while time.time() < deadline:
            try:
                if item_loc.is_visible(timeout=600):
                    break
                if not page.get_by_role("button", name=re.compile(r"上傳媒體|Upload media", re.I)).first.is_visible(timeout=300):
                    add_btn.click()
                    time.sleep(0.7)
            except Exception:
                pass
            time.sleep(0.8)

    item_loc.wait_for(state="visible", timeout=10000)
    item_loc.click()
    time.sleep(0.6)

    confirm_btn = page.get_by_role("button", name=re.compile(r"新增至提示詞|Add to prompt", re.I)).first
    try:
        if confirm_btn.is_visible(timeout=1200):
            confirm_btn.click()
            time.sleep(0.8)
    except Exception:
        pass

    try:
        if page.get_by_role("button", name=re.compile(r"上傳媒體|Upload media", re.I)).first.is_visible(timeout=300):
            page.keyboard.press("Escape")
            time.sleep(0.3)
    except Exception:
        pass

    print(f"  [OK] {label} ({fname}) 已成功附加至提示詞！")
    return True


def build_agent_prompt(
    scene: dict,
    mode: str,
    model: str,
    resolution: str,
    duration: int,
    actor_anchors: list[str] | None = None,
    has_last_frame: bool = False,
) -> str:
    model_name = "Omni 1.2 Flash" if model == "omni12" else ("Veo 3.1 Lite" if model == "veo31lite" else "Omni 1.2 Flash")
    if mode == "frames":
        frame_desc = (
            "using the first attached image as the exact start frame and the second attached image as the exact end frame"
            if has_last_frame
            else "using the attached image as the exact start frame"
        )
        prefix = (
            f"Do not ask questions. Immediately generate 1 cinematic 16:9 video ({duration} seconds, {resolution}, {model_name}) "
            f"{frame_desc}. Maintain exact character face, hair, and clothing consistency. "
        )
    elif mode == "ingredients":
        prefix = (
            f"Do not ask questions. Immediately generate 1 cinematic 16:9 video ({duration} seconds, {resolution}, {model_name}) "
            f"using the attached character reference sheet(s) as exact visual identity lock (keep the exact same face, hairstyle, and outfit). "
        )
    else:
        prefix = f"Do not ask questions. Immediately generate 1 cinematic 16:9 video ({duration} seconds, {resolution}, {model_name}). "

    body = scene["flow_prompt_en"]
    anchor_block = ""
    if actor_anchors and mode == "ingredients":
        missing = [a for a in actor_anchors if a and a[:40].lower() not in body.lower()]
        if missing:
            anchor_block = "Character identity lock: " + "; ".join(missing) + ". "
    return prefix + anchor_block + body


def collect_flow_video_urls_with_hover(page, max_cards: int = 4) -> list[str]:
    urls = list(flow_core.collect_video_urls(page))
    try:
        badges = page.locator("span:text-is('360p'), div:text-is('360p'), span:text-is('720p'), div:text-is('720p')")
        cnt = min(badges.count(), max_cards)
        for i in range(cnt):
            try:
                badges.nth(i).hover(force=True, timeout=1500)
                time.sleep(0.55)
                for u in flow_core.collect_video_urls(page):
                    if u not in urls:
                        urls.append(u)
            except Exception:
                continue
    except Exception:
        pass
    return urls


def submit_scene_on_page(
    page,
    project_dir: Path,
    characters_cfg: dict,
    scene: dict,
    model: str,
    resolution: str,
    duration: int,
    no_submit: bool,
):
    sid = scene["id"]
    first_img = project_dir / scene["keyframe"] if scene.get("keyframe") else None
    has_keyframe = first_img is not None and first_img.exists()
    last_img = project_dir / scene["last_keyframe"] if scene.get("last_keyframe") else None
    has_last = last_img is not None and last_img.exists()
    chars = scene.get("chars", [])

    if has_keyframe:
        mode = "frames"
    elif chars:
        mode = "ingredients"
    else:
        mode = "text"

    print(f"\n=== [{sid}] {scene.get('section', '')} ({scene['start']:.1f}s - {scene['end']:.1f}s) | 模式: {mode} ===")
    flow_core.wait_for_authenticated_flow(page)
    flow_core.ensure_in_project(page)
    time.sleep(0.8)

    new_add_btn = page.get_by_role("button", name=re.compile(r"在提示詞輸入框新增素材|Add asset|Add media", re.I)).first
    is_new_ui = False
    try:
        new_add_btn.wait_for(state="visible", timeout=15000)
        is_new_ui = True
    except Exception:
        is_new_ui = False

    if is_new_ui:
        # 確保「Flow 代理」開關已開啟（新專案預設 spark_off 會跑到 Nano Banana 圖片模式）
        try:
            agent_btn = page.locator("button[aria-label='Flow 代理'], button[aria-label='Flow Agent']").first
            if agent_btn.is_visible(timeout=1500) and "spark_off" in (agent_btn.inner_text() or ""):
                agent_btn.click()
                print("  [切換] 已開啟「Flow 代理」模式（避免誤用圖片生成模式）！")
                time.sleep(1.8)
        except Exception:
            pass

        box = page.locator('[contenteditable="true"], textarea:not([name="g-recaptcha-response"])').locator("visible=true").last
        box.wait_for(state="visible", timeout=15000)
        box.click(force=True)
        for _ in range(3):
            page.keyboard.press("Control+A")
            page.keyboard.press("Backspace")
            time.sleep(0.15)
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
        time.sleep(0.3)

        actor_anchors: list[str] = []
        if mode == "frames" and first_img is not None:
            attach_image_new_flow_ui(page, first_img, f"{sid} 鎖定首幀")
            if has_last and last_img is not None:
                attach_image_new_flow_ui(page, last_img, f"{sid} 鎖定尾幀")
        elif mode == "ingredients":
            for c in chars:
                c_cfg = characters_cfg.get(c) or {}
                ref_rel = c_cfg.get("ref_image")
                if ref_rel:
                    rp = Path(ref_rel)
                    if not rp.is_absolute():
                        rp = project_dir / rp
                    if rp.exists():
                        label = f"角色參考({c_cfg.get('name_zh', c)})"
                        attach_image_new_flow_ui(page, rp, label)
                if c_cfg.get("anchor_en"):
                    actor_anchors.append(c_cfg["anchor_en"])

        prompt_text = build_agent_prompt(
            scene, mode, model, resolution, duration, actor_anchors=actor_anchors, has_last_frame=has_last
        )
        box.click(force=True)
        page.keyboard.press("End")
        page.keyboard.insert_text(" " + prompt_text)
        print("[OK] Prompt 已附加至圖片 chip 後方！")
    else:
        flow_core.switch_to_frames_mode(page, model=model, resolution=resolution, duration=duration)
        if mode == "frames" and first_img is not None:
            flow_core.upload_frame(page, r"^開始$|^Start$", first_img, f"{sid} 首幀")
            if has_last and last_img is not None:
                flow_core.upload_frame(page, r"^結束$|^End$", last_img, f"{sid} 尾幀")
        flow_core.fill_prompt(page, scene["flow_prompt_en"])

    known_urls = set(collect_flow_video_urls_with_hover(page, max_cards=14))
    if not no_submit:
        flow_core.trigger_generate(page)
        print(f"  ✅ [{sid}] 已送出生成 ({mode} · {model} · {resolution} · {duration}s)！")
    else:
        print(f"  ✅ [{sid}] 素材與 Prompt 已填入（--no-submit 模式）！")

    out_mp4 = project_dir / scene["flow_clip"]
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    return (page, sid, known_urls, out_mp4)


def download_720p_upscaled_from_card(page, card_more_index: int, out_mp4: Path, timeout_ms: int = 120_000) -> bool:
    """點擊卡片「更多選項 → 下載 → 720p 已提升畫質」，自動等待 Google 雲端免費升頻並攔截下載檔案"""
    try:
        card_more = page.locator("button[aria-label='更多選項']").nth(card_more_index)
        card_more.click(force=True, timeout=5000)
        time.sleep(0.6)

        dl_item = page.locator("[role='menuitem']:has-text('下載'), button:has-text('下載')").first
        dl_item.hover(force=True, timeout=4000)
        time.sleep(0.6)

        hd_item = page.locator("[role='menuitem']:has-text('720p'), button:has-text('720p')").first
        if not hd_item.is_visible(timeout=2500):
            page.keyboard.press("Escape")
            return False

        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        with page.expect_download(timeout=timeout_ms) as dl_info:
            hd_item.click(force=True)
        dl = dl_info.value
        dl.save_as(str(out_mp4))
        return out_mp4.exists() and out_mp4.stat().st_size > 50_000
    except Exception as exc:
        print(f"  [提示] 720p 雲端免費升頻下載略過（將退回原始串流下載）：{exc}")
        try:
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")
        except Exception:
            pass
        return False


def wait_and_download_one(page, sid: str, known_urls: set, out_mp4: Path, timeout_sec: int = 300, prefer_720p_upscale: bool = True) -> bool:
    print(f"  [監聽] 等待 [{sid}] Google Flow 影片生成完成並自動下載（上限 {timeout_sec}s）...")
    deadline = time.time() + timeout_sec
    # 記錄送出前的卡片數量，確保只抓「本鏡新生成」的卡片
    prev_card_count = 0
    try:
        cards = page.locator("div[data-card-id], div[data-generation-id], article, div[role='article']")
        prev_card_count = cards.count()
    except Exception:
        pass

    # 送出後至少等 10 秒，讓 Flow 完成送單再開始輪詢，避免誤抓前一鏡舊卡
    time.sleep(10.0)

    while time.time() < deadline:
        for pat in [r"一律核准專案中的要求|Always approve", r"^核准$|^Approve$"]:
            try:
                abtn = (
                    page.get_by_role("button", name=re.compile(pat, re.I))
                    .or_(page.get_by_role("radio", name=re.compile(pat, re.I)))
                    .last
                )
                if abtn.is_visible(timeout=300):
                    abtn.click()
                    print(f"  [自動核准] 已點擊「{pat}」，開始扣點生成！")
                    time.sleep(1.5)
                    break
            except Exception:
                pass

        # 只 hover 最新第 1 張卡片（index=0），絕不往後掃舊卡
        cur_urls = collect_flow_video_urls_with_hover(page, max_cards=1)
        new_urls = [u for u in cur_urls if u not in known_urls]
        if new_urls:
            if prefer_720p_upscale:
                print(f"  [720p 免費升頻] 偵測到 [{sid}] 生成完成，嘗試抓取 Google 雲端 720p 已提升畫質版...")
                if download_720p_upscaled_from_card(page, card_more_index=2, out_mp4=out_mp4):
                    print(f"  🎬 [{sid}] 已自動下載 720p 雲端升頻版：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
                    return True
            for u in new_urls:
                if flow_core.download_video_from_page(page, u, out_mp4):
                    print(f"  🎬 [{sid}] 已自動下載：{out_mp4.name} ({out_mp4.stat().st_size:,} bytes)")
                    return True
        time.sleep(6.0)
    print(f"  ⏳ [{sid}] 逾時未偵測到 <video> 下載。")
    return False


def extract_last_frame(mp4_path: Path, out_img: Path) -> bool:
    """從前一支 MP4 抽出最後一幀，供 chain_prev 尾幀接龍使用。"""
    ffmpeg_exe = shutil.which("ffmpeg")
    if not ffmpeg_exe:
        local_app = os.environ.get("LOCALAPPDATA", "")
        if local_app:
            for p in (Path(local_app) / "Microsoft" / "WinGet" / "Packages").rglob("ffmpeg.exe"):
                ffmpeg_exe = str(p)
                break
    if not ffmpeg_exe or not mp4_path.exists():
        return False
    out_img.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_exe, "-y", "-sseof", "-0.12", "-i", str(mp4_path),
        "-frames:v", "1", "-q:v", "2", str(out_img),
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return res.returncode == 0 and out_img.exists() and out_img.stat().st_size > 5_000


def main():
    parser = argparse.ArgumentParser(description="通用 AI MV 工廠 — Google Flow 批次生片引擎")
    parser.add_argument("--project", help="MV 專案資料夾（內含 storyboard.json），例如 peace_love_mv")
    parser.add_argument("--start", type=int, default=1)
    parser.add_argument("--end", type=int, default=999)
    parser.add_argument("--only", nargs="+", help="只跑指定鏡號，例如 --only s04 s09 s12")
    parser.add_argument("--model", choices=["omni12", "veo31lite", "auto"], default="omni12")
    parser.add_argument("--res", choices=["360p", "720p"], default="360p")
    parser.add_argument("--upscale-720p", action="store_true", help="360p 生成後立即自動觸發雲端 720p 升頻下載（預設 --res 360p 僅抓 360p 預覽以省時省點數）")
    parser.add_argument("--duration", type=int, default=8)
    parser.add_argument("--timeout", type=int, default=300)
    parser.add_argument("--force", action="store_true", help="強制重跑已存在的 flow_clips/sXX_flow.mp4")
    parser.add_argument("--no-submit", action="store_true")
    parser.add_argument("--no-wait", action="store_true")
    parser.add_argument("--actors", nargs="+", help="指定共用固定演員班底代號（如 --actors f35 m35），自動掛載 actor_library 定裝照與鎖臉描述")
    parser.add_argument("--list-actors", action="store_true", help="列出 actor_library 可用的固定演員班底後結束")
    parser.add_argument("--project-url", default=flow_core.FLOW_URL)
    args = parser.parse_args()

    if args.list_actors:
        lib = load_actor_library()
        print("=== 共用固定演員班底庫 (actor_library) ===")
        for aid, a in lib.items():
            print(f"  [{aid}] {a['name_zh']} ({a['name_en']}) · {a['age']}歲 · {a['height_cm']}cm -> {a['abs_ref_image']}")
        return

    if not args.project:
        parser.error("必須提供 --project <專案資料夾>（或使用 --list-actors 查看固定班底）")

    project_dir = Path(args.project)
    if not project_dir.is_absolute():
        project_dir = (BASE_DIR / project_dir).resolve()

    data = load_storyboard(project_dir)
    scenes = data["scenes"]
    characters_cfg = merge_characters_cfg(project_dir, data, cli_actors=args.actors)

    if args.only:
        only_set = set(args.only)
        selected = [s for s in scenes if s["id"] in only_set]
    else:
        selected = [s for i, s in enumerate(scenes) if args.start <= (i + 1) <= args.end]

    if not args.force:
        selected = [
            s for s in selected
            if not ((project_dir / s["flow_clip"]).exists() and (project_dir / s["flow_clip"]).stat().st_size > 50_000)
        ]

    if not selected:
        print(f"✅ [{project_dir.name}] 所有選定分鏡均已有 Google Flow 影片！")
        return

    saved_proj_url = (data.get("flow_project_url") or "").strip()
    target_url = (
        saved_proj_url
        if (args.project_url == flow_core.FLOW_URL and saved_proj_url.startswith("https://flow.google.com/project/"))
        else args.project_url
    )
    print(f"🚀 [{data.get('title', project_dir.name)}] 準備在 Google Flow 依序生成 {len(selected)} 鏡 ({args.model} · {args.res} · {args.duration}s)")
    flow_core.ensure_chrome_running(target_url)

    done_ids: list[str] = []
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
            page.goto(target_url, wait_until="domcontentloaded")
        elif target_url.startswith("https://flow.google.com/project/") and target_url not in (page.url or ""):
            page.goto(target_url, wait_until="domcontentloaded")

        if target_url.startswith("https://flow.google.com/project/"):
            flow_core.wait_for_authenticated_flow(page)
        else:
            flow_core.wait_for_authenticated_flow(page)
            flow_core.ensure_in_project(page)
        m_proj = re.match(r"(https://flow\.google\.com/project/[0-9a-fA-F-]+)", page.url or "")
        if m_proj and m_proj.group(1) != saved_proj_url:
            data["flow_project_url"] = m_proj.group(1)
            (project_dir / "storyboard.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"  [專案] 已記憶 Flow 專案網址至 storyboard.json：{m_proj.group(1)}")

        scene_idx_map = {s["id"]: i for i, s in enumerate(scenes)}
        for scene in selected:
            if scene.get("chain_prev"):
                idx_in_all = scene_idx_map.get(scene["id"], 0)
                if idx_in_all > 0:
                    prev_sc = scenes[idx_in_all - 1]
                    prev_mp4 = project_dir / prev_sc["flow_clip"]
                    target_kf = project_dir / (scene.get("keyframe") or f"keyframes/{scene['id']}.png")
                    if prev_mp4.exists() and extract_last_frame(prev_mp4, target_kf):
                        scene["keyframe"] = str(target_kf.relative_to(project_dir)).replace("\\", "/")
                        print(f"  🔗 [chain_prev] 已抽取 {prev_sc['id']} 尾幀 -> {scene['keyframe']}")
                    else:
                        print(f"  ⚠️ [chain_prev] 找不到前鏡影片 {prev_mp4.name}，改用預設模式")

            pg, sid, known, out_mp4 = submit_scene_on_page(
                page=page,
                project_dir=project_dir,
                characters_cfg=characters_cfg,
                scene=scene,
                model=args.model,
                resolution=args.res,
                duration=args.duration,
                no_submit=args.no_submit,
            )
            if not args.no_submit and not args.no_wait:
                want_720 = (args.res == "720p") or args.upscale_720p
                if wait_and_download_one(pg, sid, known, out_mp4, timeout_sec=args.timeout, prefer_720p_upscale=want_720):
                    done_ids.append(sid)
            time.sleep(2.0)

    print("\n" + "=" * 64)
    print(f"  🎬 完成下載：{len(done_ids)} / {len(selected)} 鏡 ({', '.join(done_ids)})")
    print(f"  👉 組裝指令：python mv_builder.py --project {project_dir.name}")
    print("=" * 64)


if __name__ == "__main__":
    main()
