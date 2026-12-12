"""高密度連拍《鴻勝地磅過磅記錄系統》連續 UI 操作狀態圖（1920x1080 16:9 教學片素材）"""

from __future__ import annotations

import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
OUT_DIR = BASE_DIR / "ui_burst"
WEB_HTML = Path(r"C:\GOOGLE ANGET\地磅過磅記錄\1_Web_網頁版\地磅過磅系統.html")
SAMPLE_T100_XLSX = Path(
    r"C:\Users\C606\.gemini\antigravity\brain\cfbf4c40-3907-4c81-9239-b820e4ef297d\.user_uploaded\media_1796876028231_8cb38d28.xlsx"
)


def launch_browser(p):
    for attempt in (
        lambda: p.chromium.launch(headless=True),
        lambda: p.chromium.launch(headless=True, channel="msedge"),
        lambda: p.chromium.launch(headless=True, channel="chrome"),
    ):
        try:
            return attempt()
        except Exception:
            continue
    raise RuntimeError("無法啟動 Chromium / Edge / Chrome")


def main() -> None:
    if not WEB_HTML.exists():
        raise FileNotFoundError(f"找不到主程式：{WEB_HTML}")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    captured: list[Path] = []

    def snap(page, name: str, locator=None) -> None:
        out = OUT_DIR / name
        if locator is not None:
            locator.screenshot(path=str(out))
        else:
            page.screenshot(path=str(out), full_page=False)
        captured.append(out)
        print(f"  [OK] {name} ({out.stat().st_size:,} bytes)", flush=True)

    with sync_playwright() as p:
        browser = launch_browser(p)
        context = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = context.new_page()
        page.goto(WEB_HTML.resolve().as_uri(), wait_until="load")
        page.wait_for_selector("#inplant-tbody tr")
        page.wait_for_timeout(350)

        # S02: 總覽首頁 + 頂部 3 格 KPI
        snap(page, "s02_01_overview_top.png")
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(150)
        snap(page, "s02_02_kpi_header.png")

        # S03 & S04: T100 排程匯入與篩選切換
        snap(page, "s03_01_t100_before.png", page.locator("#step1-card"))
        if SAMPLE_T100_XLSX.exists():
            page.locator("#t100-file-input").set_input_files(str(SAMPLE_T100_XLSX))
            page.wait_for_function("document.querySelector('#t100-load-status')?.textContent.includes('已匯入')")
            page.wait_for_timeout(200)
            snap(page, "s03_02_t100_loaded_3days.png", page.locator("#step1-card"))
            page.select_option("#t100-date-filter", "all")
            page.wait_for_timeout(200)
            snap(page, "s04_01_t100_filter_all.png", page.locator("#step1-card"))
        else:
            print("  [SKIP] SAMPLE_T100_XLSX 不存在，改拍無檔案狀態")

        # S05: 一般車（不放櫃）
        page.select_option("#in-flow", "出貨")
        page.select_option("#in-mode", "一般車")
        page.wait_for_timeout(150)
        snap(page, "s05_01_mode_general.png", page.locator("#step1-card"))
        page.fill("#in-cust", "台塑")
        page.fill("#in-prod", "IPA")
        page.fill("#in-truck", "361-X2")
        page.fill("#in-gross", "12450")
        page.locator("#in-gross").dispatch_event("input")
        page.wait_for_timeout(150)
        snap(page, "s05_02_general_filled.png", page.locator("#step1-card"))

        # S07: 放櫃入料進廠（空櫃主檔自動帶出 + 預估淨重 + 存檔進在廠待結）
        page.select_option("#in-flow", "進貨")
        page.select_option("#in-mode", "放櫃")
        page.fill("#in-cust", "PPC")
        page.fill("#in-prod", "IPA")
        page.fill("#in-tank", "TIFU1024079")
        page.locator("#in-tank").dispatch_event("input")
        page.fill("#in-slip", "014")
        page.fill("#in-truck", "KNB-7559")
        page.fill("#in-head", "7130")
        page.wait_for_timeout(150)
        snap(page, "s07_01_drop_tank_hint.png", page.locator("#step1-card"))
        page.fill("#in-gross", "31250")
        page.locator("#in-gross").dispatch_event("input")
        page.wait_for_timeout(150)
        snap(page, "s07_02_drop_filled.png", page.locator("#step1-card"))
        page.click("#in-save-btn")
        page.wait_for_timeout(250)
        snap(page, "s07_03_saved_inplant_and_warn.png")

        # S08: 跨日換車頭出廠結案 + 空櫃差 ±150kg 警告 + 已結案
        page.locator("#inplant-tbody [data-co]").first.click()
        page.wait_for_selector("#co-drawer:not(.hidden)")
        page.wait_for_timeout(150)
        snap(page, "s08_01_co_drawer_open.png", page.locator("#co-drawer"))
        page.fill("#co-outtruck", "KNA-5771")
        page.fill("#co-outhead", "7080")
        page.fill("#co-gross", "15750")
        page.locator("#co-gross").dispatch_event("input")
        page.wait_for_timeout(200)
        snap(page, "s08_02_co_new_head_warn.png", page.locator("#co-drawer"))
        page.click("#co-cancel-btn")
        page.wait_for_timeout(150)

        # S10 & S11: 小包材結案抽屜 + 棧板扣重快算 + 常用成品包材快選 + 209*8 算式 + 尾差平帳
        pkg_btn = page.locator("#inplant-tbody tr", has_text="小包材").locator("[data-co]")
        pkg_btn.click()
        page.wait_for_selector("#co-pkg-box:not(.hidden)")
        page.fill("#co-gross", "10300")
        page.locator("#co-gross").dispatch_event("input")
        page.wait_for_timeout(150)
        snap(page, "s10_01_pkg_drawer_open.png", page.locator("#co-drawer"))
        # 展示棧板扣重快算 (選棧板 + 板數 -> 套用至扣重) 與 常用成品包材快選
        if page.locator("#pkg-pallet-select option").count() > 0:
            page.fill("#pkg-pallet-qty", "6")
            page.locator("#pkg-pallet-qty").dispatch_event("input")
            page.click("#pkg-pallet-apply-btn")
        else:
            page.fill("#co-deduct", "1140")
            page.locator("#co-gross").dispatch_event("input")
        page.click("#pkg-pick-toggle-btn")
        if SAMPLE_T100_XLSX.exists():
            page.fill("#pkg-pick-kw", "NSE")
            page.locator("#pkg-pick-kw").dispatch_event("input")
        page.wait_for_timeout(200)
        snap(page, "s10_02_pkg_pick_drawer.png", page.locator("#co-drawer"))
        page.evaluate(
            """() => {
              pkgRows = [
                { orderNo: 'ESXM109-20261209001', prod: 'NSE-115A', qty: '8', expr: '209*8', weight: 1672 },
                { orderNo: 'ESXM109-20261209003', prod: 'NSE-115A', qty: '4', expr: '209*4', weight: 836 }
              ];
              renderPkgRows();
              updateCoPreview();
            }"""
        )
        page.wait_for_timeout(200)
        snap(page, "s11_01_pkg_expr_balanced.png", page.locator("#co-drawer"))
        page.click("#co-cancel-btn")
        page.wait_for_timeout(150)

        # S12: 主檔管理頁籤（含空櫃主檔＋新增的產品包材與棧板重量主檔）
        page.click('[data-tab="tanks"]')
        page.wait_for_selector("#panel-tanks:not(.hidden)")
        page.wait_for_timeout(200)
        snap(page, "s12_01_masters_tanks.png", page.locator("#panel-tanks"))
        pkg_master = page.locator("#pkg-master-section")
        if pkg_master.count():
            pkg_master.scroll_into_view_if_needed()
            page.wait_for_timeout(150)
            snap(page, "s12_02_pkg_pallet_masters.png", pkg_master)

        # S12b (v1.1.3+): 成品綁定棧板＋每板裝載數 → 即時預覽整板總重
        pm_card = page.locator("#pkg-master-section")
        pm_card.scroll_into_view_if_needed()
        page.fill("#pm-name", "NSE-115A")
        page.select_option("#pm-kind", "產品包材")
        page.fill("#pm-weight", "209")
        page.fill("#pm-tare", "10")
        page.fill("#pm-note", "PENE6 淨209+桶10")
        page.locator("#pm-weight").dispatch_event("input")
        page.select_option("#pm-pallet-name", "塑膠棧板")
        page.fill("#pm-per-pallet", "4")
        page.locator("#pm-per-pallet").dispatch_event("input")
        page.wait_for_timeout(200)
        snap(page, "s12b_01_pm_bind_preview.png", pm_card)
        page.click("#pm-save-btn")
        page.wait_for_timeout(250)
        snap(page, "s12b_02_pm_bind_saved.png", pm_card)

        # S12c (v1.1.3+): 小包材結案抽屜 → 🪵 整板整合預估 → ⚡ 一鍵帶入預估棧板扣重
        page.click('[data-tab="ops"]')
        page.wait_for_selector("#panel-ops:not(.hidden)")
        page.wait_for_timeout(150)
        page.locator("#inplant-tbody tr", has_text="小包材").locator("[data-co]").click()
        page.wait_for_selector("#co-pkg-box:not(.hidden)")
        page.fill("#co-gross", "10300")
        page.locator("#co-gross").dispatch_event("input")
        page.evaluate(
            """() => {
              pkgRows = [
                { orderNo: 'ESXM109-20261209001', prod: 'NSE-115A', qty: '8', expr: '209*8', weight: 1672 },
                { orderNo: 'ESXM109-20261209003', prod: 'NSE-115A', qty: '4', expr: '209*4', weight: 836 }
              ];
              renderPkgRows();
              updateCoPreview();
            }"""
        )
        page.wait_for_selector("#pkg-combo-est:not(.hidden)")
        page.locator("#pkg-combo-est").scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        snap(page, "s12c_01_combo_est.png", page.locator("#co-drawer"))
        page.click("#pkg-apply-combo-deduct-btn")
        page.wait_for_timeout(200)
        snap(page, "s12c_02_combo_applied.png", page.locator("#co-drawer"))
        page.click("#co-cancel-btn")
        page.wait_for_timeout(150)

        # S14: Excel 匯出與 ERP 回填頁籤
        page.click('[data-tab="excel"]')
        page.wait_for_selector("#panel-excel:not(.hidden)")
        page.wait_for_timeout(200)
        snap(page, "s14_01_excel_export_tab.png", page.locator("#panel-excel"))

        # S13, S15, S16: 回到現場過磅頁籤，拍已結案區間篩選 & 頂部橘色未備份提醒條
        page.click('[data-tab="ops"]')
        page.wait_for_selector("#panel-ops:not(.hidden)")
        page.wait_for_timeout(150)
        done_card = page.locator("#done-tbody").locator("xpath=ancestor::div[contains(@class,'card')][1]")
        if done_card.count():
            done_card.scroll_into_view_if_needed()
            page.wait_for_timeout(150)
            snap(page, "s13_01_done_date_filter.png", done_card)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(150)
        snap(page, "s15_01_backup_warn_top.png")
        banner = page.locator("#backup-warn-banner")
        if banner.is_visible():
            snap(page, "s16_01_backup_banner_zoom.png", banner)

        browser.close()

    print(f"\nDONE: 共擷取 {len(captured)} 張連續 UI 畫面至 {OUT_DIR}")


if __name__ == "__main__":
    main()
