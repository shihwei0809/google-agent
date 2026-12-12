"""100% 零人工介入全自動補丁管線：
透過本機 Chrome CDP (Port 9222) 開啟 Colab T4 BreezyVoice，自動上傳 f25_ref_clean.wav + 補丁 jobs JSON，
下載後自動覆蓋 voice_f25_breezy/<name>.mp3（依 JSON jobs 清單）並重組最終 1080p 成片。

用法：python auto_colab_patch_and_build.py [jobs.json]（預設 weighbridge_v114_patch_jobs.json）
"""

from __future__ import annotations

import json
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
BLENDER_DIR = BASE_DIR.parent
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))

import auto_upload_flow as f  # noqa: E402

WORK_DIR = BASE_DIR / "_colab_patch_work"
DL_DIR = WORK_DIR / "dl"
F25_DIR = BASE_DIR / "voice_f25_breezy"
REF_WAV = BASE_DIR / "f25_ref_clean.wav"
JOBS_JSON = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else BASE_DIR / "weighbridge_v114_patch_jobs.json"
EXPECTED = [f"{j['name']}.mp3" for j in json.loads(JOBS_JSON.read_text(encoding="utf-8"))["jobs"]] if JOBS_JSON.exists() else []

COLAB_URL = "https://colab.research.google.com/github/shihwei0809/google-agent/blob/main/.agents/skills/sop-cinema-video/templates/colab_t4_voice_clone.ipynb"


def click_shadow_text(pg, regex_str: str) -> str | None:
    return pg.evaluate(
        """(pat) => {
            const re = new RegExp(pat, 'i');
            const cands = [];
            const walk = (root) => {
                root.querySelectorAll('button, mwc-button, md-text-button, md-filled-button, paper-button, [role="button"], .goog-menuitem').forEach(el => {
                    const txt = (el.innerText || el.textContent || '').trim();
                    const rect = el.getBoundingClientRect();
                    if (rect.width > 0 && rect.height > 0 && re.test(txt) && txt.length < 30) {
                        cands.push({el, txt});
                    }
                });
                root.querySelectorAll('*').forEach(el => { if (el.shadowRoot) walk(el.shadowRoot); });
            };
            walk(document);
            if (cands.length > 0) {
                cands[cands.length - 1].el.click();
                return cands[cands.length - 1].txt;
            }
            return null;
        }""",
        regex_str,
    )


def trigger_run_all(pg) -> None:
    print("[Colab] 點擊 #runtime-menu-button -> 全部執行 ...", flush=True)
    try:
        pg.locator("#runtime-menu-button").click(timeout=10000)
        time.sleep(1.0)
        clicked = click_shadow_text(pg, r"^全部執行$|^Run all$")
        if clicked:
            print(f"[Colab] 已點選選單：{clicked}", flush=True)
        else:
            pg.keyboard.press("Escape")
            time.sleep(0.3)
            pg.keyboard.press("Control+F9")
    except Exception:
        pg.keyboard.press("Control+F9")

    for _ in range(10):
        time.sleep(1.2)
        hit = click_shadow_text(pg, r"仍要執行|Run anyway|^連線$|^Connect$")
        if hit:
            print(f"[Colab] 自動點擊彈窗確認：{hit}", flush=True)


def find_downloaded_zip(start_ts: float) -> Path | None:
    for d in (DL_DIR, Path.home() / "Downloads"):
        if not d.exists():
            continue
        if list(d.glob("*cloned_audio_ready*.crdownload")):
            continue
        cands = sorted(d.glob("*cloned_audio_ready*.zip"), key=lambda x: x.stat().st_mtime, reverse=True)
        for c in cands:
            if c.stat().st_mtime >= start_ts and c.stat().st_size > 20_000:
                return c
    return None


def main() -> None:
    if not REF_WAV.exists() or not JOBS_JSON.exists():
        raise FileNotFoundError(f"找不到 {REF_WAV} 或 {JOBS_JSON}")

    DL_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    F25_DIR.mkdir(parents=True, exist_ok=True)
    start_ts = time.time()

    f.ensure_chrome_running(COLAB_URL)

    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp(f"http://127.0.0.1:{f.CDP_PORT}")
        ctx = b.contexts[0]
        pg = next((x for x in ctx.pages if "colab.research.google.com" in (x.url or "")), None)
        if pg is None:
            pg = ctx.new_page()
            pg.goto(COLAB_URL, wait_until="domcontentloaded")
        elif "colab_t4_voice_clone" not in (pg.url or ""):
            pg.goto(COLAB_URL, wait_until="domcontentloaded")
        else:
            pg.reload(wait_until="domcontentloaded")

        pg.bring_to_front()
        cdp = ctx.new_cdp_session(pg)
        cdp.send("Page.setDownloadBehavior", {"behavior": "allow", "downloadPath": str(DL_DIR.resolve())})

        print("[Colab] 等待 #runtime-menu-button 載入完成...", flush=True)
        pg.locator("#runtime-menu-button").wait_for(state="visible", timeout=45000)
        time.sleep(3.0)

        trigger_run_all(pg)

        uploaded_done = False
        zip_path: Path | None = None
        deadline = time.time() + 1200
        last_log = 0.0
        dl_holder: list[Path] = []

        def _on_download(dl):
            dst = DL_DIR / dl.suggested_filename
            print(f"[Download] 攔截下載：{dl.suggested_filename} -> {dst}", flush=True)
            try:
                dl.save_as(str(dst))
                dl_holder.append(dst)
            except Exception as e:  # CDP setDownloadBehavior 已同時寫入 DL_DIR，暫存檔被搬走時 save_as 會 ENOENT，交由 find_downloaded_zip 接手
                print(f"[Download] save_as 略過（{e.__class__.__name__}），改由 DL_DIR 掃描接手", flush=True)

        pg.on("download", _on_download)

        while time.time() < deadline:
            try:
                body_txt = pg.locator("body").inner_text(timeout=1500)
                if "無法指派後端" in body_txt or "沒有任何包含 GPU 的後端可使用" in body_txt or "Cannot connect to GPU backend" in body_txt:
                    pg.screenshot(path=str(WORK_DIR / "colab_no_gpu.png"))
                    raise RuntimeError("Colab 目前回報沒有 GPU 後端可使用（免費 T4 GPU 配額冷卻中）。")
                for fr in pg.frames[1:]:
                    ft = fr.locator("body").inner_text(timeout=300)
                    if "Traceback (most recent call last)" in ft and ("RuntimeError" in ft or "ModuleNotFoundError" in ft or "BadZipFile" in ft or "TypeError" in ft):
                        pg.screenshot(path=str(WORK_DIR / "colab_cell_error.png"))
                        raise RuntimeError(f"Colab Cell 執行報錯：\n{ft[-800:]}")
            except RuntimeError:
                raise
            except Exception:
                pass

            if not uploaded_done:
                for fr in pg.frames:
                    try:
                        finp = fr.locator('input[type="file"]')
                        if finp.count() > 0:
                            print(f"[Upload] 偵測到 Cell 3 上傳元件，自動送入 f25_ref_clean.wav + {JOBS_JSON.name} ...", flush=True)
                            finp.first.set_input_files([str(REF_WAV), str(JOBS_JSON)])
                            uploaded_done = True
                            print("[Upload] 上傳完成！", flush=True)
                            break
                    except Exception:
                        pass

            hit = click_shadow_text(pg, r"仍要執行|Run anyway|^允許$|^Allow$")
            if hit:
                print(f"[Colab] 自動點擊彈窗：{hit}", flush=True)

            if dl_holder and dl_holder[-1].exists() and dl_holder[-1].stat().st_size > 20_000:
                zip_path = dl_holder[-1]
                break
            cand_zip = find_downloaded_zip(start_ts)
            if cand_zip:
                zip_path = cand_zip
                break

            if time.time() - last_log >= 25:
                last_log = time.time()
                st = f"已自動上傳 {len(EXPECTED)} 句補丁，T4 正在跑 BreezyVoice + Whisper 挑音..." if uploaded_done else "T4 正在初始化環境，等待 Cell 3 上傳框..."
                print(f"[Progress] {int(time.time() - start_ts)}s | {st}", flush=True)

            time.sleep(2.5)

        if not zip_path:
            pg.screenshot(path=str(WORK_DIR / "colab_timeout_status.png"))
            raise TimeoutError("等待 cloned_audio_ready.zip 逾時")

    print(f"\n[Success] 已下載補丁音檔包：{zip_path} ({zip_path.stat().st_size / 1024:.1f} KB)", flush=True)
    updated = []
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.namelist():
            name = Path(member).name
            if name in EXPECTED:
                target = F25_DIR / name
                target.write_bytes(zf.read(member))
                updated.append(name)
                print(f"  -> 覆蓋補丁音檔：{target.name}", flush=True)

    missing = sorted(set(EXPECTED) - set(updated))
    if missing:
        raise RuntimeError(f"補丁 ZIP 內缺少 {missing}，僅找到：{updated}")

    print("\n[VideoBuild] 重新合成 F25 完整補丁正式版 ...", flush=True)
    subprocess.run([sys.executable, str(BASE_DIR / "build_final_video.py")], check=True)


if __name__ == "__main__":
    main()
