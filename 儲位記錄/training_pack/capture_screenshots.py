"""
使用本機 Microsoft Edge (Headless CDP) 直接擷取線上正式站 v1.0.42 真實系統畫面（純唯讀，不寫入任何庫存）
"""
from __future__ import annotations

import base64
import json
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

import websocket

OUT_DIR = Path(__file__).resolve().parent / "screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)
URL = "https://storage-rack-pwa.pages.dev"
EDGE_EXE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
CDP_PORT = 9237


class CDPClient:
    def __init__(self, ws_url: str) -> None:
        self.ws = websocket.create_connection(ws_url, timeout=20)
        self.seq = 0

    def call(self, method: str, params: dict | None = None) -> dict:
        self.seq += 1
        cid = self.seq
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP error in {method}: {msg['error']}")
                return msg.get("result", {})

    def eval_js(self, expr: str):
        res = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        return res.get("result", {}).get("value")

    def screenshot(self, out_path: Path) -> None:
        res = self.call("Page.captureScreenshot", {"format": "png", "fromSurface": True})
        out_path.write_bytes(base64.b64decode(res["data"]))
        print(f"OK {out_path.name} ({out_path.stat().st_size // 1024} KB)")

    def close(self) -> None:
        try:
            self.ws.close()
        except Exception:
            pass


def wait_for_loaded(cdp: CDPClient, timeout: float = 20.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        txt = cdp.eval_js("(document.getElementById('whSummaryText') || {}).textContent || ''") or ""
        if "總儲位" in txt and "載入中" not in txt:
            time.sleep(0.8)
            return
        time.sleep(0.4)


def main() -> None:
    profile_dir = tempfile.mkdtemp(prefix="edge_cdp_shot_")
    proc = subprocess.Popen(
        [
            EDGE_EXE,
            "--headless=new",
            f"--remote-debugging-port={CDP_PORT}",
            f"--user-data-dir={profile_dir}",
            "--window-size=1600,900",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--lang=zh-TW",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    cdp = None
    try:
        ws_url = None
        for _ in range(40):
            try:
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json", timeout=2).read().decode())
                page = next((t for t in tabs if t.get("type") == "page" and t.get("webSocketDebuggerUrl")), None)
                if page:
                    ws_url = page["webSocketDebuggerUrl"]
                    break
            except Exception:
                time.sleep(0.3)
        if not ws_url:
            raise RuntimeError("無法連線至 Edge Headless CDP")

        cdp = CDPClient(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": 1600, "height": 900, "deviceScaleFactor": 1.2, "mobile": False
        })

        # 1. 登入畫面
        cdp.call("Page.navigate", {"url": URL})
        time.sleep(3.0)
        cdp.screenshot(OUT_DIR / "01_login.png")

        # 注入唯讀管理員階段（僅本機臨時 profile localStorage，絕不修改線上資料）
        demo_user = json.dumps({"username": "admin", "display_name": "現場管理員", "role": "admin"}, ensure_ascii=False)
        cdp.eval_js(f"localStorage.setItem('pwa_user', {json.dumps(demo_user)}); localStorage.setItem('pwa_wh_id', 'lunwei');")
        cdp.call("Page.reload", {"ignoreCache": True})
        time.sleep(2.5)
        wait_for_loaded(cdp)
        cdp.eval_js("const b = document.querySelector('.wh-btn[data-wh=\"lunwei\"]'); if (b && !b.classList.contains('active')) b.click();")
        time.sleep(1.5)
        wait_for_loaded(cdp)

        # 2. 分頁 1：崙尾全幅儲位總覽（右側抽屜收起）
        cdp.screenshot(OUT_DIR / "02_entry_grid_lunwei.png")

        # 3. 點選有貨儲位 → 右側自動滑出進出／修改抽屜
        cdp.eval_js("const c = document.querySelector('#locGrid .loc-chip.occupied') || document.querySelector('#locGrid .loc-chip'); if (c) c.click();")
        time.sleep(0.7)
        cdp.screenshot(OUT_DIR / "03_entry_drawer_open.png")
        cdp.eval_js("if (typeof closeEntryDrawer === 'function') closeEntryDrawer(true);")
        time.sleep(0.4)

        # 4. 分頁 2：全景儲位圖（崙尾單層整版折段免滑動）
        cdp.eval_js("document.querySelector('.nav-btn[data-tab=\"rackmap\"]').click();")
        time.sleep(1.2)
        cdp.screenshot(OUT_DIR / "04_rackmap_lunwei.png")

        # 5. 切至鴻勝倉庫 → 全景儲位圖（A/B 前後排自動換行 + 搜尋高亮）
        cdp.eval_js("localStorage.setItem('pwa_wh_id', 'hongsheng');")
        cdp.call("Page.reload", {"ignoreCache": True})
        for _ in range(30):
            ready = cdp.eval_js("Boolean(state.whData && state.whData.warehouse && state.whData.warehouse.id === 'hongsheng' && Array.isArray(state.whData.zones) && state.whData.zones.includes('A區儲位'))")
            if ready:
                break
            time.sleep(0.5)
        time.sleep(0.8)
        cdp.eval_js("""
          document.querySelector('.nav-btn[data-tab="rackmap"]').click();
          const inp = document.getElementById('rackMapSearchInput');
          if (inp) { inp.value = 'IPAIF'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        """)
        time.sleep(0.9)
        cdp.screenshot(OUT_DIR / "05_rackmap_hongsheng.png")
        cdp.eval_js("const inp = document.getElementById('rackMapSearchInput'); if (inp) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }")

        # 6. 分頁 3：總表即時統計看板（鴻勝倉庫）
        cdp.eval_js("document.querySelector('.nav-btn[data-tab=\"board\"]').click();")
        time.sleep(1.0)
        cdp.screenshot(OUT_DIR / "06_board_dashboard.png")

        # 7. 管理員彈窗：調整各區存放數與計數規則（切回崙尾顯示 1~6 層快速套用＋各區設定）
        cdp.eval_js("localStorage.setItem('pwa_wh_id', 'lunwei');")
        cdp.call("Page.reload", {"ignoreCache": True})
        for _ in range(30):
            ready = cdp.eval_js("Boolean(state.whData && state.whData.warehouse && state.whData.warehouse.id === 'lunwei')")
            if ready:
                break
            time.sleep(0.5)
        time.sleep(0.6)
        cdp.eval_js("document.querySelector('.nav-btn[data-tab=\"board\"]').click(); if (typeof openZoneRulesModal === 'function') openZoneRulesModal();")
        time.sleep(0.8)
        cdp.screenshot(OUT_DIR / "07_zone_rules_modal.png")
        cdp.eval_js("document.getElementById('zoneRulesModal').style.display='none';")
        time.sleep(0.3)

        # 8. 分頁 4：統計報表與久置預警
        cdp.eval_js("document.querySelector('.nav-btn[data-tab=\"stats\"]').click();")
        time.sleep(1.5)
        cdp.screenshot(OUT_DIR / "08_stats_report.png")

        # 9. 分頁 5：查詢／設定（倉庫改名與新增三廠）
        cdp.eval_js("document.querySelector('.nav-btn[data-tab=\"lookup\"]').click();")
        time.sleep(1.2)
        cdp.eval_js("const el = document.getElementById('whMgmtCard'); if (el) el.scrollIntoView({ behavior: 'instant', block: 'center' });")
        time.sleep(0.6)
        cdp.screenshot(OUT_DIR / "09_settings_warehouses.png")
    finally:
        if cdp:
            cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
