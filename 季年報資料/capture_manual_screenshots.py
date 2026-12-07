"""
自動截取《鴻勝資材部季年報智慧分析系統 v1.9.1》6 張實機畫面，
並依 DOM bounding_box 精準繪製紅框與編號標註，供 build_manual_doc.py 嵌入操作手冊。
"""
import csv
import functools
import http.server
import shutil
import socketserver
import threading
import tempfile
from pathlib import Path

import openpyxl
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "3_Cloudflare_D1版" / "public"
OUT_DIR = BASE_DIR / "manual_assets"
SAMPLE_CSV = Path(
    r"C:\Users\C606\.gemini\antigravity\brain\e9b3fde3-f629-4b81-9300-30f075696f67\scratch\sample_202611.csv"
)

SCALE = 1.5
FONT_PATH = r"C:\Windows\Fonts\msjhbd.ttc"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def get_box(page, selector):
    el = page.locator(selector).first
    if el.count() == 0:
        return None
    box = el.bounding_box()
    if not box or box["width"] <= 0 or box["height"] <= 0:
        return None
    return {
        "x": box["x"] * SCALE,
        "y": box["y"] * SCALE,
        "w": box["width"] * SCALE,
        "h": box["height"] * SCALE,
    }


def merge_boxes(b1, b2):
    if not b1:
        return b2
    if not b2:
        return b1
    x1 = min(b1["x"], b2["x"])
    y1 = min(b1["y"], b2["y"])
    x2 = max(b1["x"] + b1["w"], b2["x"] + b2["w"])
    y2 = max(b1["y"] + b1["h"], b2["y"] + b2["h"])
    return {"x": x1, "y": y1, "w": x2 - x1, "h": y2 - y1}


def annotate_image(img_path: Path, annotations):
    """
    annotations: list of (num, box, label_text, label_pos)
    label_pos: 'below' | 'above' | 'top_left' | 'bottom_right'
    """
    im = Image.open(img_path).convert("RGBA")
    overlay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    try:
        font_num = ImageFont.truetype(FONT_PATH, 20)
        font_lbl = ImageFont.truetype(FONT_PATH, 19)
    except Exception:
        font_num = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    W, H = im.size
    RED = (239, 68, 68, 255)
    RED_FILL = (239, 68, 68, 24)
    DARK_RED = (185, 28, 28, 245)
    WHITE = (255, 255, 255, 255)

    for num, box, label_text, pos in annotations:
        if not box:
            continue
        pad = 6
        x1 = max(4, int(box["x"] - pad))
        y1 = max(4, int(box["y"] - pad))
        x2 = min(W - 4, int(box["x"] + box["w"] + pad))
        y2 = min(H - 4, int(box["y"] + box["h"] + pad))

        # Highlight box
        draw.rounded_rectangle([x1, y1, x2, y2], radius=10, fill=RED_FILL, outline=RED, width=4)

        # Measure label
        tb = draw.textbbox((0, 0), label_text, font=font_lbl)
        tw = tb[2] - tb[0]
        th = tb[3] - tb[1]
        pill_w = tw + 46
        pill_h = max(32, th + 14)

        if pos == "above":
            lx = x1
            ly = y1 - pill_h - 6
            if ly < 6:
                ly = y2 + 6
        elif pos == "below":
            lx = x1
            ly = y2 + 6
            if ly + pill_h > H - 6:
                ly = max(6, y1 - pill_h - 6)
        elif pos == "bottom_right":
            lx = x2 - pill_w
            ly = y2 + 6
            if ly + pill_h > H - 6:
                ly = max(6, y1 - pill_h - 6)
        else:  # top_left inside/near
            lx = x1 + 6
            ly = y1 + 6

        lx = max(6, min(W - pill_w - 6, lx))
        ly = max(6, min(H - pill_h - 6, ly))

        # Pill background + circle badge
        draw.rounded_rectangle([lx, ly, lx + pill_w, ly + pill_h], radius=8, fill=DARK_RED, outline=WHITE, width=2)
        cx = lx + 17
        cy = ly + pill_h // 2
        r = 12
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=WHITE)
        nb = draw.textbbox((0, 0), str(num), font=font_num)
        nw = nb[2] - nb[0]
        nh = nb[3] - nb[1]
        draw.text((cx - nw // 2 - nb[0], cy - nh // 2 - nb[1]), str(num), fill=DARK_RED, font=font_num)
        draw.text((lx + 36, ly + (pill_h - th) // 2 - tb[1]), label_text, fill=WHITE, font=font_lbl)

    out = Image.alpha_composite(im, overlay).convert("RGB")
    out.save(img_path, format="PNG", optimize=True)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port = start_static_server(PUBLIC_DIR)
    url = f"http://127.0.0.1:{port}/index.html"

    tmp_dir = Path(tempfile.mkdtemp(prefix="hs_manual_"))
    upload_xlsx = tmp_dir / "2026.11倉庫-季報用.xlsx"
    if SAMPLE_CSV.exists():
        wb = openpyxl.Workbook()
        ws = wb.active
        with open(SAMPLE_CSV, "r", encoding="utf-8") as f:
            for row in csv.reader(f):
                ws.append([float(c) if c.replace(".", "", 1).isdigit() and not (c.startswith("0") and len(c) > 1 and "." not in c) else c for c in row])
        wb.save(upload_xlsx)

    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(headless=True)
            except Exception:
                browser = p.chromium.launch(channel="msedge", headless=True)

            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=SCALE)
            page = ctx.new_page()
            page.goto(url, wait_until="networkidle")
            page.evaluate("() => document.fonts.ready")
            page.wait_for_timeout(800)

            # 1. 01_quick_start_banner.png (show PWA banner + theme + nav)
            page.evaluate("() => document.getElementById('pwa-install-banner').classList.remove('hidden')")
            page.wait_for_timeout(300)
            b_install = merge_boxes(get_box(page, "#btnPwaInstall"), get_box(page, "#btnPwaLater"))
            b_theme = get_box(page, "#selTheme")
            b_nav = get_box(page, "header nav")
            p1 = OUT_DIR / "01_quick_start_banner.png"
            page.screenshot(path=str(p1))
            annotate_image(p1, [
                (1, b_install, "點「立即安裝」或「稍後」略過", "below"),
                (2, b_theme, "切換 4 套護眼／明亮風格", "above"),
                (3, b_nav, "8 大功能分頁切換列", "below"),
            ])
            page.evaluate("() => document.getElementById('pwa-install-banner').classList.add('hidden')")

            # 2. 02_dashboard_light.png (Light theme + 2025 Q3 dashboard)
            page.evaluate("() => applyTheme('light')")
            page.select_option("#selYear", "2025")
            page.wait_for_timeout(700)
            b_filter = get_box(page, "#tab-dashboard > div:nth-child(1)")
            b_export = get_box(page, "#tab-dashboard > div:nth-child(2)")
            b_kpi = get_box(page, "#tab-dashboard > div:nth-child(3)")
            p2 = OUT_DIR / "02_dashboard_light.png"
            page.screenshot(path=str(p2))
            annotate_image(p2, [
                (1, b_filter, "篩選：口徑 / 維度 / 年份 / 比較基準", "below"),
                (2, b_export, "一鍵匯出可編輯 PPT 或白底省墨列印", "below"),
                (3, b_kpi, "進出貨公噸(MT)、車次與同期增減 KPI", "below"),
            ])

            # 3. 03_upload_preview.png (dark theme + upload 2026.11 CSV)
            page.evaluate("() => applyTheme('dark')")
            page.click('button[data-tab="upload"]')
            page.wait_for_timeout(300)
            if upload_xlsx.exists():
                page.set_input_files("#fileInput", str(upload_xlsx))
                page.wait_for_selector("#previewPanel:not(.hidden)", timeout=15000)
                page.wait_for_timeout(500)
            b_dz = get_box(page, "#dropZone")
            b_status = get_box(page, "#parseStatus")
            b_tbl = get_box(page, "#previewPanel table")
            b_commit = merge_boxes(get_box(page, "#selTargetSource"), get_box(page, 'button[onclick="commitParsedRecords()"]'))
            p3 = OUT_DIR / "03_upload_preview.png"
            page.screenshot(path=str(p3), full_page=False)
            annotate_image(p3, [
                (1, b_dz, "拖曳或點擊選取 Excel / PDF", "top_left"),
                (2, b_status, "自動拆解出貨/進貨/調撥與棧板數", "above"),
                (3, b_commit, "選「BI口徑」後按確認寫入", "above"),
                (4, b_tbl, "核對燈號與數字，不需寫入可點右側刪除", "above"),
            ])

            # 4. 04_warehouse.png
            page.click('button[data-tab="warehouse"]')
            page.wait_for_timeout(700)
            b_wh_kpi = get_box(page, "#tab-warehouse > div:nth-child(1)")
            b_wh_chart = get_box(page, "#tab-warehouse > div:nth-child(2)")
            p4 = OUT_DIR / "04_warehouse.png"
            page.screenshot(path=str(p4))
            annotate_image(p4, [
                (1, b_wh_kpi, "倉庫總棧板數與平均工作日板數", "below"),
                (2, b_wh_chart, "7 大作業項目堆疊圖與趨勢", "top_left"),
            ])

            # 5. 05_ppt_export.png
            page.click('button[data-tab="report"]')
            page.wait_for_timeout(600)
            b_ppt_btns = get_box(page, "#tab-report > div:nth-child(1)")
            b_ppt_card = get_box(page, "#tab-report > div:nth-child(2)")
            p5 = OUT_DIR / "05_ppt_export.png"
            page.screenshot(path=str(p5))
            annotate_image(p5, [
                (1, b_ppt_btns, "一鍵複製文案 / 下載雙頁 PPTX / 匯出 Excel", "below"),
                (2, b_ppt_card, "可下載高解析 PNG 圖卡直接貼簡報", "top_left"),
            ])

            # 6. 06_daily_mgmt.png
            page.click('button[data-tab="management"]')
            page.wait_for_timeout(500)
            b_mgmt_dz = get_box(page, "#mgmtDropZone")
            b_mgmt_list = get_box(page, "#tab-management > div:nth-child(2)")
            p6 = OUT_DIR / "06_daily_mgmt.png"
            page.screenshot(path=str(p6))
            annotate_image(p6, [
                (1, b_mgmt_dz, "拖曳 Word/Excel/PPT/截圖 自動批次匯入", "below"),
                (2, b_mgmt_list, "日常管理紀錄明細（對應季報 P.5）", "top_left"),
            ])

            # 7. 07_pallet_rules_settings.png (settings modal form editor)
            page.evaluate("() => openSettingsModal()")
            page.wait_for_selector("#settingsModal:not(.hidden)", timeout=5000)
            page.wait_for_timeout(350)
            b_s_toggle = merge_boxes(get_box(page, "#chkAutoPallet"), get_box(page, "#selPalletRounding"))
            b_s_btns = merge_boxes(get_box(page, 'button[onclick="addPalletRuleRow()"]'), get_box(page, 'button[onclick="resetPalletConfig()"]'))
            b_s_tbl = get_box(page, "#palletRulesTbody")
            b_s_save = get_box(page, 'button[onclick="saveSettings()"]')
            p7 = OUT_DIR / "07_pallet_rules_settings.png"
            page.screenshot(path=str(p7))
            annotate_image(p7, [
                (1, b_s_toggle, "啟用自動推算棧板 & 進位口徑", "above"),
                (2, b_s_btns, "新增規格 / 恢復預設換算表", "above"),
                (3, b_s_tbl, "框式填寫：規格、實桶/板、空桶/板、單桶重", "below"),
                (4, b_s_save, "修改後點儲存設定", "above"),
            ])
            page.evaluate("() => closeSettingsModal()")

            browser.close()
    finally:
        httpd.shutdown()
        shutil.rmtree(tmp_dir, ignore_errors=True)

    print("Generated screenshots in:", OUT_DIR)
    for f in sorted(OUT_DIR.glob("*.png")):
        print(f" - {f.name}: {f.stat().st_size} bytes")


if __name__ == "__main__":
    main()
