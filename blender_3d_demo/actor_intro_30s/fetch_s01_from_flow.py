"""
從 Google Flow 專案頁面抓取已生成的 s01 (f25 林若晴) 影片，避免重複扣點。
用法：
  python actor_intro_30s/fetch_s01_from_flow.py
  python actor_intro_30s/fetch_s01_from_flow.py --card-index 1
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

PROJECT_DIR = Path(__file__).resolve().parent
BASE_DIR = PROJECT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

import auto_upload_flow as flow_core  # noqa: E402
import mv_builder  # noqa: E402

FLOW_PROJECT_URL = "https://flow.google.com/project/52feb772-f8f7-4f41-9f14-9fb51a6f91be"


def main() -> None:
    parser = argparse.ArgumentParser(description="從 Google Flow 抓取已生成的 s01 影片")
    parser.add_argument("--card-index", type=int, default=0, help="要抓取的卡片索引 (0=最上方)")
    args = parser.parse_args()

    out_mp4 = PROJECT_DIR / "flow_clips" / "s01_flow.mp4"
    check_jpg = PROJECT_DIR / "_verify" / "s01_check.jpg"
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    check_jpg.parent.mkdir(parents=True, exist_ok=True)

    flow_core.ensure_chrome_running(FLOW_PROJECT_URL)
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{flow_core.CDP_PORT}")
        ctx = browser.contexts[0] if browser.contexts else browser.new_context()
        page = next((pg for c in browser.contexts for pg in c.pages if "flow.google.com" in (pg.url or "")), None)
        if page is None:
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.goto(FLOW_PROJECT_URL, wait_until="domcontentloaded")
        elif FLOW_PROJECT_URL not in (page.url or ""):
            page.goto(FLOW_PROJECT_URL, wait_until="domcontentloaded")

        flow_core.wait_for_authenticated_flow(page)
        time.sleep(2.5)

        # 捲動到最上方
        page.evaluate("window.scrollTo(0, 0)")
        time.sleep(1.0)

        badges = page.locator("span:text-is('360p'), div:text-is('360p'), span:text-is('720p'), div:text-is('720p')")
        cnt = badges.count()
        print(f"[Flow] 頁面上共偵測到 {cnt} 個影片解析度標籤。")
        if cnt == 0:
            raise RuntimeError("頁面上找不到任何 360p/720p 影片標籤！")

        idx = min(args.card_index, cnt - 1)
        print(f"[Flow] 正在 hover 第 {idx} 張卡片的標籤以掛載 <video>...")
        badges.nth(idx).scroll_into_view_if_needed()
        time.sleep(0.5)
        badges.nth(idx).hover(force=True, timeout=3000)
        time.sleep(1.2)

        urls = flow_core.collect_video_urls(page)
        print(f"[Flow] 收集到 {len(urls)} 個 <video> URL。")
        if not urls:
            raise RuntimeError("hover 後仍未偵測到 <video> URL！")

        # 選擇最新掛載的 URL（通常 urls[0] 對應最上方卡片）
        target_url = urls[0]
        print(f"[Flow] 嘗試下載：{target_url[:80]}...")
        ok = flow_core.download_video_from_page(page, target_url, out_mp4)
        if not ok:
            raise RuntimeError(f"下載失敗：{target_url}")
        print(f"✅ 已下載至 {out_mp4} ({out_mp4.stat().st_size:,} bytes)")

    ff = mv_builder.find_ffmpeg()
    fp = mv_builder.find_ffprobe(ff)
    probe_out = subprocess.check_output(
        [
            fp,
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,width,height",
            "-of",
            "default=noprint_wrappers=0",
            str(out_mp4),
        ],
        text=True,
    )
    print(f"[ffprobe]\n{probe_out.strip()}")

    subprocess.run(
        [ff, "-y", "-ss", "2.5", "-i", str(out_mp4), "-vframes", "1", "-q:v", "2", str(check_jpg)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print(f"✅ 已擷取檢查影格：{check_jpg}")


if __name__ == "__main__":
    main()
