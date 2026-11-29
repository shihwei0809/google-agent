"""
Google Flow 原生「角色 (Characters) + @引用 + Omni 1.2 Flash 360p」全自動批次生片與 MV 組裝器
================================================================================================
用法：
  python -u flow_characters_runner.py --project story_30s_storyboard_studio
  python -u flow_characters_runner.py --project story_30s_storyboard_studio --only s01 --force
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import mv_builder  # noqa: E402
import mv_flow_runner  # noqa: E402


def sanitize_prompt_props(prompt_text: str) -> str:
    """把未註冊成 Flow 資產的 @道具 轉成自然英文名詞，只保留 @RuoQing。"""
    replacements = {
        "@KraftEnvelope": "the sealed kraft-paper envelope",
        "@LetterCard": "the cream handwritten letter card",
        "@CoffeeCup": "the white ceramic coffee cup",
    }
    out = prompt_text
    for k, v in replacements.items():
        out = out.replace(k, v)
    return out


def ensure_character_in_project(page, char_name: str, ref_image: Path) -> bool:
    """在當前 Flow 專案內確認或建立角色（上傳定妝照並命名）。"""
    if not ref_image.exists():
        print(f"  [警告] 找不到角色定妝照：{ref_image}")
        return False

    # 檢查左側或頁面是否已有該角色
    try:
        existing = page.locator(f"text={char_name}").first
        if existing.is_visible(timeout=1000):
            print(f"  [角色] 專案內已存在角色「{char_name}」，略過建立。")
            return True
    except Exception:
        pass

    print(f"  [角色] 正在於專案建立角色「{char_name}」（上傳 {ref_image.name}）...")
    char_tab = page.locator("button:has-text('角色')").first
    char_tab.click()
    time.sleep(2.0)

    up_btn = page.locator("button:has-text('上傳')").first
    up_btn.wait_for(state="visible", timeout=10000)
    with page.expect_file_chooser(timeout=15000) as fc_info:
        up_btn.click()
    fc_info.value.set_files(str(ref_image.resolve()))

    # 等待角色名稱輸入框出現（以及圖像處理完成）
    name_input = page.locator("input[aria-label='角色名稱']").first
    name_input.wait_for(state="visible", timeout=30000)
    time.sleep(3.0)

    # 等待背景處理百分比消失（最多 60 秒）
    for _ in range(30):
        try:
            body_txt = page.evaluate("() => document.body.innerText")
            if not re.search(r"\b\d{1,2}%\b", body_txt):
                break
        except Exception:
            pass
        time.sleep(2.0)

    name_input.click(force=True)
    name_input.fill(char_name)
    time.sleep(0.5)

    done_btn = page.locator("button:has-text('完成')").first
    done_btn.click()
    time.sleep(2.5)

    # 若還在角色頁，點返回回到主專案
    try:
        back_btn = page.locator("button[aria-label='返回']").first
        if back_btn.is_visible(timeout=1500):
            back_btn.click()
            time.sleep(1.5)
    except Exception:
        pass

    print(f"  ✅ [角色] 已建立「{char_name}」！")
    return True


def configure_video_omni360p(page, duration_sec: int = 5) -> None:
    """在設定觸發條件面板切換為：影片 + Omni 1.2 Flash + 16:9 + 360p/低 + x1。"""
    try:
        trig = page.locator("button[aria-label='設定觸發條件']").first
        trig.wait_for(state="visible", timeout=10000)
        trig.click()
        time.sleep(1.0)

        # 1. 切到影片
        vid_btn = page.locator("button[role='radio']:has-text('影片')").first
        if vid_btn.is_visible(timeout=2000):
            vid_btn.click()
            time.sleep(1.0)

        # 2. 選 16:9
        ar_btn = page.locator("button[role='radio']:has-text('16:9')").first
        if ar_btn.is_visible(timeout=1500):
            ar_btn.click()
            time.sleep(0.4)

        # 3. 選 x 1
        x1_btn = page.locator("button[role='radio']:has-text('x 1')").first
        if x1_btn.is_visible(timeout=1500):
            x1_btn.click()
            time.sleep(0.4)

        # 4. 選取模型系列 -> Omni 1.2 Flash
        model_dd = page.locator("button[aria-label='選取模型系列']").first
        if model_dd.is_visible(timeout=2000):
            cur_txt = model_dd.inner_text() or ""
            if "Omni 1.2 Flash" not in cur_txt:
                model_dd.click()
                time.sleep(0.8)
                for pat in ["Omni 1.2 Flash", "Omni 1.2", "Omni"]:
                    opt = page.locator(f"[role='menuitem']:has-text('{pat}'), [role='option']:has-text('{pat}'), button:has-text('{pat}')").first
                    if opt.is_visible(timeout=1200):
                        opt.click()
                        time.sleep(0.8)
                        break

        # 5. 解析度 360p（或 低）與秒數
        for res_pat in ["360p", "低"]:
            rb = page.locator(f"button[role='radio']:has-text('{res_pat}')").first
            if rb.is_visible(timeout=800):
                rb.click()
                time.sleep(0.4)
                break

        for dur_pat in [f"{duration_sec} 秒", f"{duration_sec}s", "5 秒", "5s", "8 秒", "8s"]:
            db = page.locator(f"button[role='radio']:has-text('{dur_pat}')").first
            if db.is_visible(timeout=600):
                db.click()
                time.sleep(0.4)
                break

        page.keyboard.press("Escape")
        time.sleep(0.5)
        print(f"  [設定] 目前模式：{trig.inner_text().strip().replace(chr(10), ' ')}")
    except Exception as exc:
        print(f"  [警告] 設定影片參數時發生例外（將由 Agent 指令保底）：{exc}")
        try:
            page.keyboard.press("Escape")
        except Exception:
            pass


def insert_prompt_with_at_char(page, box, prompt_text: str, char_name: str = "RuoQing") -> None:
    """在輸入框填入 Prompt，遇到 @RuoQing 時嘗試觸發 Flow @ 選單挑選角色 chip。"""
    clean_text = sanitize_prompt_props(prompt_text)
    box.click(force=True)
    page.keyboard.press("End")

    token = f"@{char_name}"
    if token not in clean_text:
        page.keyboard.insert_text(" " + clean_text)
        return

    parts = clean_text.split(token)
    for idx, part in enumerate(parts):
        if part:
            page.keyboard.insert_text((" " if idx == 0 else "") + part)
        if idx < len(parts) - 1:
            page.keyboard.type(token, delay=40)
            time.sleep(1.2)
            picked = False
            for sel in [
                f"[role='option']:has-text('{char_name}')",
                f"[role='menuitem']:has-text('{char_name}')",
                f"[role='listbox'] button:has-text('{char_name}')",
                f"div[role='listbox'] >> text={char_name}",
            ]:
                try:
                    opt = page.locator(sel).first
                    if opt.is_visible(timeout=700):
                        opt.click()
                        picked = True
                        time.sleep(0.4)
                        break
                except Exception:
                    pass
            if not picked:
                # 沒跳出 @ 選單時，保留自然英文稱呼避免殘留未解析符號
                pass


def build_ab_comparison(project_dir: Path, mv_out: Path) -> None:
    """組裝 1080p MV，並與 story_30s_demo 產出左右並排 A/B 對比影片。"""
    print("\n[組裝] 執行 mv_builder.py 合成 1080p MV...")
    subprocess.run(
        [
            sys.executable,
            "-u",
            str(BASE_DIR / "mv_builder.py"),
            "--project",
            project_dir.name,
            "--out",
            mv_out.name,
        ],
        check=True,
    )

    left = BASE_DIR / "story_30s_demo" / "雨停後的信_30秒副歌故事版_MV_1080p.mp4"
    right = project_dir / mv_out.name
    audio = project_dir / "audio" / "chorus_30s.mp3"
    ab_out = project_dir / "AB對比_Agent雙鎖_vs_StoryboardStudio.mp4"

    if left.exists() and right.exists() and audio.exists():
        ff = mv_builder.find_ffmpeg()
        cmd = [
            ff,
            "-y",
            "-i",
            str(left),
            "-i",
            str(right),
            "-i",
            str(audio),
            "-filter_complex",
            "[0:v]scale=960:540,setsar=1[l];[1:v]scale=960:540,setsar=1[r];[l][r]hstack=inputs=2[v]",
            "-map",
            "[v]",
            "-map",
            "2:a",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            str(ab_out),
        ]
        subprocess.run(cmd, check=True)
        print(f"🎬 已產出 A/B 左右並排對比影片：{ab_out}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Google Flow 角色鎖定 (@引用) 全自動生片與 MV 組裝")
    parser.add_argument("--project", default="story_30s_storyboard_studio")
    parser.add_argument("--char-name", default="RuoQing")
    parser.add_argument("--char-ref", default="actor_library/refs/f25_ref.jpg")
    parser.add_argument("--only", nargs="+", help="只跑指定鏡號，例如 --only s01")
    parser.add_argument("--duration", type=int, default=5)
    parser.add_argument("--timeout", type=int, default=300)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--skip-assemble", action="store_true")
    args = parser.parse_args()

    project_dir = (BASE_DIR / args.project).resolve()
    sb_path = project_dir / "storyboard.json"
    data = json.loads(sb_path.read_text(encoding="utf-8"))
    scenes = data["scenes"]

    if args.only:
        only_set = set(args.only)
        selected = [s for s in scenes if s["id"] in only_set]
    else:
        selected = list(scenes)

    if not args.force:
        selected = [
            s
            for s in selected
            if not ((project_dir / s["flow_clip"]).exists() and (project_dir / s["flow_clip"]).stat().st_size > 50_000)
        ]

    mv_out = project_dir / "雨停後的信_30秒_Storyboard_Studio_版_MV_1080p.mp4"

    if selected:
        flow_core.ensure_chrome_running(flow_core.FLOW_URL)
        with sync_playwright() as p:
            browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{flow_core.CDP_PORT}")
            ctx = browser.contexts[0] if browser.contexts else browser.new_context()
            page = next((pg for c in browser.contexts for pg in c.pages if "flow.google.com" in (pg.url or "")), None)
            if page is None:
                page = ctx.pages[0] if ctx.pages else ctx.new_page()
                page.goto(flow_core.FLOW_URL, wait_until="domcontentloaded")

            saved_url = (data.get("flow_project_url") or "").strip()
            if saved_url.startswith("https://flow.google.com/project/"):
                if saved_url not in (page.url or ""):
                    page.goto(saved_url, wait_until="domcontentloaded")
                flow_core.wait_for_authenticated_flow(page)
                print(f"  [專案] 重用已綁定 Flow 專案：{saved_url}")
            else:
                flow_core.wait_for_authenticated_flow(page)
                flow_core.ensure_in_project(page)
            time.sleep(1.5)

            m_proj = re.match(r"(https://flow\.google\.com/project/[0-9a-fA-F-]+)", page.url or "")
            if m_proj and m_proj.group(1) != saved_url:
                data["flow_project_url"] = m_proj.group(1)
                sb_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"  [專案] 已記憶 Flow 專案網址至 storyboard.json：{m_proj.group(1)}")

            char_ref_path = (BASE_DIR / args.char_ref).resolve()
            ensure_character_in_project(page, args.char_name, char_ref_path)
            configure_video_omni360p(page, duration_sec=args.duration)

            for sc in selected:
                sid = sc["id"]
                out_mp4 = project_dir / sc["flow_clip"]
                out_mp4.parent.mkdir(parents=True, exist_ok=True)
                kf_path = project_dir / sc["keyframe"]

                print(f"\n=== [{sid}] {sc.get('section', '')} ===")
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

                if kf_path.exists():
                    mv_flow_runner.attach_image_new_flow_ui(page, kf_path, f"{sid} 首幀")

                prompt_body = f"{sc['flow_prompt_en']} (Omni 1.2 Flash, 360p, {args.duration}s, 16:9, x1)"
                insert_prompt_with_at_char(page, box, prompt_body, char_name=args.char_name)

                known_urls = set(mv_flow_runner.collect_flow_video_urls_with_hover(page, max_cards=10))
                flow_core.trigger_generate(page)
                print(f"  ✅ [{sid}] 已送出生成（Omni 1.2 Flash · 360p · {args.duration}s · x1）")

                ok = mv_flow_runner.wait_and_download_one(
                    page, sid, known_urls, out_mp4, timeout_sec=args.timeout, prefer_720p_upscale=True
                )
                if not ok:
                    print(f"  ⚠️ [{sid}] 本鏡下載失敗或逾時。")
                time.sleep(2.0)

    if not args.skip_assemble:
        build_ab_comparison(project_dir, mv_out)


if __name__ == "__main__":
    main()
