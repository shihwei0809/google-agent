# -*- coding: utf-8 -*-
"""
自動擷取《回收液入料記錄 App v26.0-D1》真實畫面並加上圖形紅框標註：
1. 產生圖解式操作手冊：回收液入料記錄_v26_圖解操作手冊.pptx & .pdf
2. 產生乾淨純人聲講解影片（無背景音／無節奏音效）：回收液入料記錄_v26_操作講解影片.mp4
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.async_api import async_playwright
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

APP_URL = "https://recycle-portal.pages.dev"
DOCS_DIR = Path(__file__).resolve().parent
ASSETS_DIR = DOCS_DIR / "v26_visual_assets"
OUT_PPTX = DOCS_DIR / "回收液入料記錄_v26_圖解操作手冊.pptx"
OUT_PDF = DOCS_DIR / "回收液入料記錄_v26_圖解操作手冊.pdf"
OUT_MP4 = DOCS_DIR / "回收液入料記錄_v26_操作講解影片.mp4"

FONT_REG = r"C:\Windows\Fonts\msjh.ttc"
FONT_BOLD = r"C:\Windows\Fonts\msjhbd.ttc"

# 示範假資料（僅攔截前端 API，絕不寫入正式雲端 D1）
DEMO_SAMPLED = [
    {
        "id": "demo_overnight_01",
        "date": "2026-12-04",
        "license_plate": "HAB-5991 (櫃:TKC07)",
        "status": "sampled",
        "samplePhotoUrl": "",
        "sample_time": "2026/12/04 23:40:00",
        "sample_note": "🌙 半夜放櫃",
        "doc_no": "ESPM411-20261204009",
        "flow_type": "進料",
        "grade": "回收液",
        "product_name": "EBR-P1R",
        "tank_no": "TKC07",
        "quantity": "8000 KG",
        "dept": "資材課",
        "requester": "王小明",
    }
]
DEMO_PENDING = [
    {
        "id": "demo_pending_01",
        "date": "2026-12-05",
        "license_plate": "KEQ-3510 (櫃:38)",
        "before_time": "2026/12/05 09:15:00",
        "samplePhotoUrl": "/api/photos/demo_sample.jpg",
        "sample_time": "2026/12/05 08:30:00",
        "sample_note": "☀️ 日間一般車",
        "doc_no": "ESPM411-20261205003",
        "flow_type": "進料",
        "grade": "回收液",
        "product_name": "CPN-P1R",
        "tank_no": "TK643",
        "quantity": "8000 KG",
        "dept": "資材課",
        "requester": "李大華",
        "tBeforeUrl": "/api/photos/demo_before.jpg",
        "vPhotoUrl": "/api/photos/demo_vehicle.jpg",
    }
]
DEMO_COMPLETED = [
    {
        "id": "demo_done_01",
        "date": "2026-12-04",
        "license_plate": "AAG-678 (櫃:6108)",
        "status": "completed",
        "samplePhotoUrl": "/api/photos/demo_s.jpg",
        "sample_time": "2026/12/04 14:00:00",
        "sample_note": "☀️ 日間一般車",
        "doc_no": "ESPM411-20261204001, ESPM411-20261204002",
        "flow_type": "進料",
        "grade": "回收液",
        "product_name": "EBR-P1R",
        "tank_no": "TKC08",
        "quantity": "16000 KG",
        "dept": "資材課",
        "requester": "陳志豪",
        "tBeforeUrl": "/api/photos/demo_b.jpg",
        "vPhotoUrl": "/api/photos/demo_v.jpg",
        "tAfterUrl": "/api/photos/demo_a.jpg",
        "before_time": "2026/12/04 14:25:00",
        "after_time": "2026/12/04 15:10:00",
        "duration": 45,
    }
]


def load_font(size: int, bold: bool = True):
    path = FONT_BOLD if bold and Path(FONT_BOLD).exists() else FONT_REG
    return ImageFont.truetype(path, size)


async def capture_real_screens() -> dict:
    """使用 Playwright 開啟線上版，攔截寫入並擷取 7 張真實操作畫面＋元素座標"""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    demo_sampled_state = list(DEMO_SAMPLED)
    demo_pending_state = list(DEMO_PENDING)
    meta = {}

    async with async_playwright() as p:
        browser = None
        for ch in ("msedge", "chrome", None):
            try:
                kw = {"headless": True}
                if ch:
                    kw["channel"] = ch
                browser = await p.chromium.launch(**kw)
                break
            except Exception:
                continue
        if browser is None:
            raise RuntimeError("無法啟動瀏覽器（msedge / chrome / chromium）")
        context = await browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1.5)
        page = await context.new_page()

        # 攔截 /api/records 與 GAS，避免寫入正式資料庫
        async def handle_records(route):
            req = route.request
            url = req.url
            if req.method == "GET":
                if "action=sampled" in url:
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({"records": demo_sampled_state}))
                elif "action=query" in url:
                    all_recs = demo_sampled_state + demo_pending_state + DEMO_COMPLETED
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({"records": all_recs}))
                else:
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({"records": demo_pending_state}))
                return
            if req.method == "POST":
                body = {}
                try:
                    body = req.post_data_json or {}
                except Exception:
                    pass
                if body.get("action") == "sample_record":
                    demo_sampled_state.append({
                        "id": body.get("id", "demo_new"),
                        "date": body.get("date", "2026-12-05"),
                        "license_plate": body.get("license_plate", "KEQ-3660 (櫃:2601)"),
                        "status": "sampled",
                        "samplePhotoUrl": "",
                        "sample_time": body.get("client_sample_time", "2026/12/05 11:55:00"),
                        "sample_note": body.get("sample_note", ""),
                        "doc_no": body.get("doc_no", ""),
                        "flow_type": "進料",
                        "grade": "回收液",
                        "product_name": body.get("product_name", ""),
                        "tank_no": body.get("tank_no", ""),
                        "quantity": body.get("quantity", ""),
                        "dept": body.get("dept", "資材課"),
                        "requester": body.get("requester", "王小明"),
                    })
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({"success": True}))
                return
            await route.continue_()

        await page.route("**/api/records*", handle_records)
        await page.route("**/script.google.com/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"records":[]}'))
        # 攔截 dialog（alert）避免卡住
        page.on("dialog", lambda d: asyncio.create_task(d.accept()))

        await page.goto(APP_URL, wait_until="networkidle", timeout=30000)
        await page.wait_for_timeout(1800)

        # 點擊「🔍 顯示全部」確保有回收液排程可選
        await page.click("#btnFilterAll")
        await page.wait_for_timeout(500)

        # 如果雲端剛好沒有多單候選，注入兩筆同車 EBR-P1R 作為示範補齊
        multi_val = await page.evaluate("""() => {
            const sel = document.getElementById('t100Select');
            if (!sel) return '';
            const opts = Array.from(sel.options).filter(o => o.value);
            if (opts.length === 0) return '';
            // 尋找出現 >=2 次同品名+車號的選項
            const p1r = opts.find(o => o.text.includes('EBR-P1R') || o.text.includes('NBAC-P1R') || o.text.includes('CPN-P1R'));
            return p1r ? p1r.value : opts[0].value;
        }""")

        # 截圖 1：Tab 1 挑選 T100 回收液排程
        meta["01"] = {
            "filter_bar": await page.locator("#btnFilterToday").bounding_box(),
            "all_btn": await page.locator("#btnFilterAll").bounding_box(),
            "select_box": await page.locator("#t100Select").bounding_box(),
            "stats_box": await page.locator("#t100StatsBadge").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_01_schedule.png"))

        # 選取排程，檢查是否跳出同車多單合併視窗
        if multi_val:
            await page.evaluate("(val) => { const sel = document.getElementById('t100Select'); sel.value = val; onT100SelectChange(val); }", multi_val)
            await page.wait_for_timeout(500)

        modal_visible = await page.locator("#truckMergeModal").is_visible()
        if not modal_visible:
            # 確保教育訓練一定要示範到同車多單合併視窗：用真實 t100Orders 資料觸發 openTruckMergeModal
            await page.evaluate("""() => {
                const today = getLocalTodayStr();
                const cands = [
                    { doc_no: 'ESPM411-20261205001', date: today, flowType: '進料', grade: '回收液', productName: 'EBR-P1R', tankNo: 'TKC08', container: 'AAG-678 (櫃:6108)', quantity: '8000 KG' },
                    { doc_no: 'ESPM411-20261205002', date: today, flowType: '進料', grade: '回收液', productName: 'EBR-P1R', tankNo: 'TKC08', container: 'AAG-678 (櫃:6108)', quantity: '8000 KG' }
                ];
                onSampleBarcodeInput(cands[0].doc_no, '進料');
                document.getElementById('sampleProductName').value = 'EBR-P1R';
                document.getElementById('sampleTankNo').value = 'TKC08';
                document.getElementById('licensePlate').value = 'AAG-678 (櫃:6108)';
                openTruckMergeModal(cands[0], cands);
            }""")
            await page.wait_for_timeout(400)

        # 截圖 2：同車多單號合併視窗
        meta["02"] = {
            "modal_list": await page.locator("#truckMergeList").bounding_box(),
            "confirm_btn": await page.locator("#truckMergeModal button:has-text('確認合併帶入')").bounding_box(),
            "only_today_btn": await page.locator("#truckMergeModal button:has-text('僅勾選當日')").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_02_merge_modal.png"))

        # 點擊確認合併帶入
        await page.click("#truckMergeModal button:has-text('確認合併帶入')")
        await page.wait_for_timeout(400)

        # 填入送樣人員並點選快捷備註
        await page.fill("#sampleEmpIdInput", "E1023")
        await page.fill("#sampleRequester", "王小明")
        await page.click("button.quick-note-btn:has-text('半夜放櫃')")
        await page.wait_for_timeout(300)

        # 截圖 3：自動帶入＋固定進料/回收液＋送樣人員＋儲存按鈕
        meta["03"] = {
            "barcode_box": await page.locator("#sampleBarcode").bounding_box(),
            "fixed_flow": await page.locator("#sampleFlowType").bounding_box(),
            "fixed_grade": await page.locator("#sampleGrade").bounding_box(),
            "requester_box": await page.locator("#sampleRequester").bounding_box(),
            "submit_btn": await page.locator("#quickSampleSubmitBtn").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_03_filled_form.png"))

        # 送出建檔 → 自動跳至「📋 待洩車輛」
        await page.click("#quickSampleSubmitBtn")
        await page.wait_for_timeout(900)

        # 截圖 4：待洩車輛統一看板（跨夜紅底車 + 新建卡片 + 三顆獨立按鈕）
        first_card = page.locator("#sampledListInSampleTab > div").first
        meta["04"] = {
            "summary_bar": await page.locator("#activeSummaryBar").bounding_box(),
            "qc_btn": await first_card.locator("button:has-text('上傳品管照')").bounding_box(),
            "before_btn": await first_card.locator("button:has-text('拍儲槽液位')").bounding_box(),
            "after_btn": await first_card.locator("button:has-text('確認卸畢')").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_04_active_board.png"))

        # 截圖 5：點擊「📥 拍儲槽液位＋車輛照」
        await first_card.locator("button:has-text('拍儲槽液位')").click()
        await page.wait_for_timeout(400)
        meta["05"] = {
            "tank_before": await page.locator("#tankLevelBefore").bounding_box(),
            "vehicle_photo": await page.locator("#vehiclePhoto").bounding_box(),
            "before_submit": await page.locator("#beforeSubmitBtn").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_05_before_photos.png"))

        # 返回列表並點擊「✅ 確認卸畢（拍後液位）」
        await page.click("#beforeFormContainer button:has-text('返回待洩車輛列表')")
        await page.wait_for_timeout(350)
        await page.locator("#sampledListInSampleTab > div").first.locator("button:has-text('確認卸畢')").click()
        await page.wait_for_timeout(400)
        meta["06"] = {
            "tank_after": await page.locator("#tankLevelAfter").bounding_box(),
            "after_submit": await page.locator("#afterSubmitBtn").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_06_after_photo.png"))

        # 切換到「🔍 查詢歷史」並解鎖
        await page.click(".tab[data-tab='query']")
        await page.wait_for_timeout(350)
        await page.fill("#queryPasswordInput", "7588555")
        await page.click("#queryLockContainer button:has-text('解鎖進入')")
        await page.wait_for_timeout(700)
        meta["07"] = {
            "chips": await page.locator(".filter-chip-group").bounding_box(),
            "search": await page.locator("#searchInput").bounding_box(),
        }
        await page.screenshot(path=str(ASSETS_DIR / "raw_07_history.png"))

        await browser.close()
    return meta


def measure_callout_badge_width(draw: ImageDraw.ImageDraw, label: str) -> int:
    f_lbl = load_font(18, True)
    tb = draw.textbbox((0, 0), label, font=f_lbl)
    tw = tb[2] - tb[0]
    r = 16
    return r * 2 + 6 + tw + 18


def draw_callout_badge(draw: ImageDraw.ImageDraw, x: int, y: int, num: str, label: str, color="#dc2626"):
    """繪製醒目圓形編號＋標籤膠囊"""
    f_num = load_font(20, True)
    f_lbl = load_font(18, True)
    r = 16
    draw.ellipse((x, y, x + r * 2, y + r * 2), fill=color, outline="#ffffff", width=3)
    nb = draw.textbbox((0, 0), num, font=f_num)
    draw.text((x + r - (nb[2] - nb[0]) // 2, y + r - (nb[3] - nb[1]) // 2 - 2), num, font=f_num, fill="#ffffff")

    tb = draw.textbbox((0, 0), label, font=f_lbl)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    px, py = x + r * 2 + 6, y + 1
    draw.rounded_rectangle((px, py, px + tw + 18, py + th + 12), radius=8, fill=color, outline="#ffffff", width=2)
    draw.text((px + 9, py + 4), label, font=f_lbl, fill="#ffffff")


def highlight_box(draw: ImageDraw.ImageDraw, box: dict | None, scale: float, color="#dc2626", width=5, pad=6):
    if not box:
        return None
    x1 = int(box["x"] * scale) - pad
    y1 = int(box["y"] * scale) - pad
    x2 = int((box["x"] + box["width"]) * scale) + pad
    y2 = int((box["y"] + box["height"]) * scale) + pad
    draw.rounded_rectangle((x1, y1, x2, y2), radius=10, outline=color, width=width)
    return (x1, y1, x2, y2)


def annotate_all(meta: dict) -> list[Path]:
    """在真實截圖上畫出精準紅框與編號（統一置於框線上方，兩階段繪製避免框線壓字）"""
    scale = 1.5  # matches device_scale_factor=1.5
    specs = [
        ("raw_01_schedule.png", "ann_01.png", "01", [
            ("all_btn", "#ea580c", "1", "切換日期／顯示全部", "left"),
            ("select_box", "#dc2626", "2", "點此選「回收液進料」排程", "right"),
            ("stats_box", "#0284c7", "3", "已自動排除非回收液！", "left"),
        ]),
        ("raw_02_merge_modal.png", "ann_02.png", "02", [
            ("modal_list", "#0284c7", "1", "預設勾選當日同車連續單號", "left"),
            ("confirm_btn", "#dc2626", "2", "點此合併單號並自動加總數量", "right"),
        ]),
        ("raw_03_filled_form.png", "ann_03.png", "03", [
            ("barcode_box", "#0284c7", "1", "已帶入合併單號", "left"),
            ("fixed_grade", "#7c3aed", "2", "固定進料／回收液免選", "left"),
            ("requester_box", "#ea580c", "3", "掃工號帶出姓名", "left"),
            ("submit_btn", "#dc2626", "4", "儲存 → 自動跳「待洩車輛」", "left"),
        ]),
        ("raw_04_active_board.png", "ann_04.png", "04", [
            ("summary_bar", "#dc2626", "1", "跨夜未卸紅底置頂提醒", "left"),
            ("qc_btn", "#7c3aed", "2", "送樣拍品管照", "left"),
            ("before_btn", "#0284c7", "3", "開卸前拍液位＋車照", "left"),
            ("after_btn", "#16a34a", "4", "卸空才按此結案", "left"),
        ]),
        ("raw_05_before_photos.png", "ann_05.png", "05", [
            ("tank_before", "#0284c7", "1", "拍入料前儲槽液位", "right"),
            ("vehicle_photo", "#0284c7", "2", "拍槽車車牌外觀照", "right"),
            ("before_submit", "#dc2626", "3", "儲存 → 進入「卸料中」", "left"),
        ]),
        ("raw_06_after_photo.png", "ann_06.png", "06", [
            ("tank_after", "#16a34a", "1", "實測卸空後拍後液位", "right"),
            ("after_submit", "#dc2626", "2", "按下結案 → 計算歷時歸檔", "left"),
        ]),
        ("raw_07_history.png", "ann_07.png", "07", [
            ("chips", "#0284c7", "1", "依狀態快速篩選", "left"),
            ("search", "#dc2626", "2", "搜尋車號／單號／品名", "right"),
        ]),
    ]

    annotated_paths = []
    for raw_name, out_name, mkey, callouts in specs:
        img = Image.open(ASSETS_DIR / raw_name).convert("RGBA")
        draw = ImageDraw.Draw(img)
        w, h = img.size

        # 第一輪：先畫所有外框
        drawn_rects = []
        for box_key, color, num, label, align in callouts:
            box = meta.get(mkey, {}).get(box_key)
            rect = highlight_box(draw, box, scale, color=color, width=5)
            drawn_rects.append((rect, color, num, label, align))

        # 第二輪：再畫所有編號標籤（統一置於框線上方，不會被框線切到）
        for rect, color, num, label, align in drawn_rects:
            if rect:
                x1, y1, x2, y2 = rect
                bw = measure_callout_badge_width(draw, label)
                if align == "right":
                    lx = max(12, min(x2 - bw, w - bw - 12))
                else:
                    lx = max(12, min(x1, w - bw - 12))
                ly = max(8, y1 - 38)
                draw_callout_badge(draw, lx, ly, num, label, color=color)

        out_path = ASSETS_DIR / out_name
        img.convert("RGB").save(out_path, quality=95)
        annotated_paths.append(out_path)
    return annotated_paths


def build_video_frames(ann_paths: list[Path]) -> list[tuple[Path, str, str]]:
    """製作 8 張 1280x720 影片影格（首頁總覽 + 7 張真實圖解操作）"""
    scenes_data = [
        (
            "00｜回收液入料記錄 v26.0-D1 快速教學",
            None,
            "3 步驟防呆：選回收液排程 → 自動跳待洩車輛 → 三段獨立拍照結案",
            "大家好，這是回收液入料記錄 App 最新版的操作講解。整個流程分成取樣建檔、待洩車輛拍照，以及卸畢結案三個步驟。",
        ),
        (
            "步驟 1｜點選「T100 回收液排程」",
            ann_paths[0],
            "只會抓「回收液進料」排程，自動排除 IPA 與出貨單，絕對不會選錯！",
            "第一步，打開取樣建檔頁面。綠色區塊只會抓回收液進料排程，非回收液和出貨單都已自動排除。點選今日或顯示全部，從下拉選單選取車次。",
        ),
        (
            "步驟 2｜同車多單號自動合併",
            ann_paths[1],
            "EBR-P1R / NBAC-P1R / CPN-P1R 同車多單會自動跳窗合併並加總數量",
            "如果同一台車有兩張以上的單號，系統會自動跳出合併視窗，並預設勾選當日未建檔的單號，確認後按確認合併帶入，數量就會自動加總。",
        ),
        (
            "步驟 3｜確認欄位、掃工號並儲存",
            ann_paths[2],
            "動向固定「進料」、等級固定「回收液」，掃工號後按下儲存自動跳頁！",
            "回到表單後，單號、品名、槽號與車號都已自動填好，動向固定為進料、等級固定為回收液。掃描或輸入工號帶出姓名後，按儲存就會自動跳轉。",
        ),
        (
            "步驟 4｜自動跳至「待洩車輛」看板",
            ann_paths[3],
            "跨夜未卸車自動紅底置頂；品管照、洩料前、確認卸畢三顆按鈕各自獨立",
            "儲存後畫面會自動跳到待洩車輛看板。跨夜還沒卸完的車會以紅底置頂提醒。每張卡片有三顆獨立按鈕，各自拍照互不卡關。",
        ),
        (
            "步驟 5｜點藍色按鈕「拍儲槽液位＋車輛照」",
            ann_paths[4],
            "準備開卸時拍攝前液位與車輛外觀，儲存後狀態立即轉為「卸料中」",
            "準備開始卸料時，點藍色按鈕拍攝入料前儲槽液位照片與車輛照片，免重打車號，儲存後車輛就會進入卸料中狀態。",
        ),
        (
            "步驟 6｜點綠色按鈕「確認卸畢（拍後液位）」",
            ann_paths[5],
            "務必實測儲槽增量相符且槽車歸零卸空後，再拍後液位照結案！",
            "最後，現場實測確認儲槽液位增加且槽車已經卸空後，點綠色按鈕拍入料後液位照並完成記錄，系統會自動計算歷時並歸檔。",
        ),
        (
            "步驟 7｜查詢歷史與現場防呆提醒",
            ann_paths[6],
            "輸入授權密碼可查閱 4 張照片；記得跨夜紅底車實測前絕不放行！",
            "需要追查時可切換到查詢歷史，輸入密碼就能依車號或單號搜尋四張照片。交接班請務必先確認待洩車輛中的紅底車，謝謝觀看。",
        ),
    ]

    result = []
    for idx, (title, img_path, sub, narration) in enumerate(scenes_data, 1):
        canvas = Image.new("RGB", (1280, 720), "#0f172a")
        draw = ImageDraw.Draw(canvas)

        # 頂部標題列
        draw.rectangle((0, 0, 1280, 68), fill="#1b365d")
        draw.rectangle((0, 68, 1280, 73), fill="#f97316")
        draw.text((28, 16), title, font=load_font(28, True), fill="#ffffff")
        draw.text((1040, 22), f"步驟 {idx} / {len(scenes_data)}", font=load_font(20, True), fill="#fde68a")

        if img_path is None:
            # 封面總覽流程圖
            cards = [
                ("1", "取樣建檔", "選回收液排程\n同車多單自動合併", "#0284c7"),
                ("2", "待洩看板", "存完自動跳轉\n跨夜車紅底置頂", "#6f42c1"),
                ("3", "三段拍照", "品管照／前液位\n各自獨立不卡關", "#f59e0b"),
                ("4", "卸畢結案", "實測卸空拍後照\n計算歷時並歸檔", "#16a34a"),
            ]
            for ci, (cnum, ctitle, cdesc, ccol) in enumerate(cards):
                cx = 56 + ci * 300
                cy = 180
                draw.rounded_rectangle((cx, cy, cx + 266, cy + 310), radius=16, fill="#ffffff")
                draw.rounded_rectangle((cx, cy, cx + 266, cy + 80), radius=16, fill=ccol)
                draw.text((cx + 22, cy + 20), f"{cnum}. {ctitle}", font=load_font(24, True), fill="#ffffff")
                draw.text((cx + 24, cy + 125), cdesc, font=load_font(21, False), fill="#1e293b")
                if ci < 3:
                    draw.text((cx + 271, cy + 130), "→", font=load_font(28, True), fill="#f97316")
            draw.rounded_rectangle((260, 535, 1020, 595), radius=12, fill="#1e3a5f", outline="#38bdf8", width=2)
            draw.text((310, 550), "線上正式網址：https://recycle-portal.pages.dev", font=load_font(22, True), fill="#e0f2fe")
        else:
            # 中間置入真實截圖（保持比例縮放置中）
            shot = Image.open(img_path).convert("RGB")
            max_w, max_h = 1220, 540
            ratio = min(max_w / shot.width, max_h / shot.height)
            nw, nh = int(shot.width * ratio), int(shot.height * ratio)
            shot_r = shot.resize((nw, nh), Image.Resampling.LANCZOS)
            sx = (1280 - nw) // 2
            sy = 84 + (548 - nh) // 2
            draw.rounded_rectangle((sx - 4, sy - 4, sx + nw + 4, sy + nh + 4), radius=10, fill="#ffffff")
            canvas.paste(shot_r, (sx, sy))

        # 底部字幕條
        draw.rectangle((0, 646, 1280, 720), fill="#1e293b")
        draw.text((32, 668), sub, font=load_font(22, True), fill="#f8fafc")

        frame_path = ASSETS_DIR / f"frame_{idx:02d}.png"
        canvas.save(frame_path, quality=95)
        result.append((frame_path, title, narration))
    return result


def build_visual_pptx(ann_paths: list[Path]):
    """建立圖形化 8 頁 PPTX 操作手冊，並轉存 PDF"""
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    C_NAVY = RGBColor(0x1B, 0x36, 0x5D)
    C_BLUE = RGBColor(0x02, 0x84, 0xC7)
    C_ORANGE = RGBColor(0xF9, 0x73, 0x16)
    C_GREEN = RGBColor(0x16, 0xA3, 0x4A)
    C_RED = RGBColor(0xDC, 0x26, 0x26)
    C_BG = RGBColor(0xF1, 0xF5, 0xF9)
    C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
    C_TEXT = RGBColor(0x1E, 0x29, 0x3B)

    def add_rect(sl, l, t, w, h, fill, border=None, pt=1.2, rounded=True):
        sh = sl.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE, Inches(l), Inches(t), Inches(w), Inches(h))
        sh.fill.solid()
        sh.fill.fore_color.rgb = fill
        if border:
            sh.line.color.rgb = border
            sh.line.width = Pt(pt)
        else:
            sh.line.fill.background()
        if rounded:
            sh.adjustments[0] = 0.06
        return sh

    def add_txt(sl, l, t, w, h, txt, sz=15, bold=False, col=C_TEXT, align=PP_ALIGN.LEFT):
        tb = sl.shapes.add_textbox(Inches(l), Inches(t), Inches(w), Inches(h))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.alignment = align
        r = p.add_run()
        r.text = txt
        r.font.name = "微軟正黑體"
        r.font.size = Pt(sz)
        r.font.bold = bold
        r.font.color.rgb = col
        return tb

    # Slide 1: 圖解封面總覽
    s1 = prs.slides.add_slide(blank)
    s1.background.fill.solid()
    s1.background.fill.fore_color.rgb = C_NAVY
    add_rect(s1, 0, 0, 13.333, 0.12, C_ORANGE, rounded=False)
    add_txt(s1, 0.7, 0.6, 12.0, 0.9, "回收液入料記錄 App (v26.0-D1) 圖解操作手冊", sz=34, bold=True, col=C_WHITE)
    add_txt(s1, 0.7, 1.45, 12.0, 0.5, "看圖就會用：紅框指引怎麼選 ➔ 選完變什麼 ➔ 自動跳哪裡 ➔ 下一步做什麼", sz=18, col=RGBColor(0xBA, 0xE6, 0xFD))

    roadmap = [
        ("STEP 1", "🧪 選排程＆合併", "只抓回收液進料\n同車多單自動加總", C_BLUE),
        ("STEP 2", "💾 建檔自動跳頁", "固定進料／回收液\n存完秒跳待洩看板", RGBColor(0x6F, 0x42, 0xC1)),
        ("STEP 3", "📥 三段獨立拍照", "品管照／前液位照\n各自獨立不卡關", C_ORANGE),
        ("STEP 4", "✅ 實測卸空結案", "拍後液位計算歷時\n跨夜紅底車絕不漏", C_GREEN),
    ]
    for i, (st, tt, dd, cc) in enumerate(roadmap):
        x = 0.65 + i * 3.1
        add_rect(s1, x, 2.35, 2.8, 3.2, C_WHITE)
        add_rect(s1, x, 2.35, 2.8, 0.85, cc, rounded=False)
        add_txt(s1, x + 0.15, 2.43, 2.5, 0.3, st, sz=12, bold=True, col=C_WHITE)
        add_txt(s1, x + 0.15, 2.72, 2.5, 0.4, tt, sz=17, bold=True, col=C_WHITE)
        add_txt(s1, x + 0.18, 3.55, 2.44, 1.6, dd, sz=16, bold=True, col=C_TEXT, align=PP_ALIGN.CENTER)
        if i < 3:
            add_txt(s1, x + 2.81, 3.7, 0.3, 0.5, "➔", sz=22, bold=True, col=C_ORANGE, align=PP_ALIGN.CENTER)

    add_rect(s1, 0.65, 6.05, 12.0, 0.72, RGBColor(0x1E, 0x3A, 0x5F), border=C_BLUE, pt=1.5)
    add_txt(s1, 0.85, 6.20, 11.6, 0.45, "📱 線上入口：https://recycle-portal.pages.dev （建議加到手機主畫面，儲槽區斷網也能拍）", sz=16, bold=True, col=C_WHITE, align=PP_ALIGN.CENTER)

    # Slides 2..8: 真實截圖＋右側「看圖 3 重點」卡片
    slides_cfg = [
        ("一、怎麼選排程？（不會選錯非回收液）", ann_paths[0], [
            ("① 怎麼選", "點綠色區塊下拉選單；若今日無車次可點「🔍 顯示全部」。", C_BLUE),
            ("② 系統防呆", "已自動排除 IPA、電子級與出貨單，裡面「全都是回收液進料」。", C_ORANGE),
            ("③ 下一步", "選完車次後，若有同車多單會自動跳合併視窗；單筆則直接填好表單。", C_GREEN),
        ]),
        ("二、同車多單號怎麼合併？", ann_paths[1], [
            ("① 自動跳窗", "選到 EBR-P1R / NBAC-P1R / CPN-P1R 且同車多單時自動彈出。", C_BLUE),
            ("② 怎麼勾選", "系統已預設勾好「當日未建檔」的連續單號，也可點上方按鈕全選。", C_ORANGE),
            ("③ 選完變化", "按「✅ 確認合併帶入」後，單號會用逗號串接、數量自動加總！", C_GREEN),
        ]),
        ("三、確認欄位、掃工號並儲存", ann_paths[2], [
            ("① 自動填妥", "單號、品名、槽號、車牌與數量全自動帶入，免手動打字。", C_BLUE),
            ("② 固定防呆", "「動向」鎖定進料、「等級」鎖定回收液；掃工號即帶出送樣人姓名。", RGBColor(0x6F, 0x42, 0xC1)),
            ("③ 自動跳哪裡", "按「💾 儲存」後，畫面會立刻自動跳到「📋 待洩車輛」看板！", C_RED),
        ]),
        ("四、跳到「📋 待洩車輛」之後做什麼？", ann_paths[3], [
            ("① 看紅底置頂", "前一天還沒卸完的車會變「紅底＋跨夜未卸」，早晚班第一眼先確認。", C_RED),
            ("② 三按鈕獨立", "🟣 上傳品管照、🔵 拍儲槽液位＋車輛照、🟢 確認卸畢（拍後液位）。", C_BLUE),
            ("③ 下一步", "送樣先按紫鈕；準備開卸按藍鈕；確認卸空按綠鈕。", C_GREEN),
        ]),
        ("五、準備開卸：拍「儲槽液位＋車輛照」", ann_paths[4], [
            ("① 免重打車號", "點藍鈕進來已自動帶好車號，只要依序拍「前液位」和「車輛照」。", C_BLUE),
            ("② 存完變怎樣", "按儲存後狀態從待洩變成「⏳ 卸料中」，並留存前液位照片。", C_ORANGE),
            ("③ 下一步", "等槽車開始卸料，卸空實測完成後再回來按綠色按鈕。", C_GREEN),
        ]),
        ("六、卸料完成：拍「後液位」結案", ann_paths[5], [
            ("① 放行前必測", "務必確認「儲槽液位增量相符」且「槽車歸零卸空」才能按結案！", C_RED),
            ("② 拍後液位照", "點「選擇檔案／相機」拍完後液位計，按「✅ 完成入料記錄」。", C_GREEN),
            ("③ 結案結果", "車輛自動移出待洩清單、算出卸料歷時，並歸檔至查詢歷史。", C_BLUE),
        ]),
        ("七、查詢歷史 ＆ 現場三大防呆鐵律", ann_paths[6], [
            ("① 查 4 張照片", "切到「🔍 查詢歷史」輸入密碼，可搜車號／單號查看 4 張完整照片。", C_BLUE),
            ("② 鐵律：鑰匙鎖", "沒按「✅ 確認卸畢」前絕不還車鑰匙／不解尾車氣壓煞車鎖！", C_RED),
            ("③ 鐵律：夜班建檔", "半夜放櫃取樣完立刻建檔並點「🌙 半夜放櫃」，早班交接零漏接。", C_ORANGE),
        ]),
    ]

    for idx_s, (stitle, img_p, cards) in enumerate(slides_cfg, 2):
        sl = prs.slides.add_slide(blank)
        sl.background.fill.solid()
        sl.background.fill.fore_color.rgb = C_BG
        add_rect(sl, 0, 0, 13.333, 0.88, C_NAVY, rounded=False)
        add_rect(sl, 0, 0.88, 13.333, 0.05, C_ORANGE, rounded=False)
        add_txt(sl, 0.45, 0.16, 11.0, 0.55, stitle, sz=22, bold=True, col=C_WHITE)
        add_txt(sl, 11.7, 0.24, 1.2, 0.4, f"{idx_s} / 8", sz=14, bold=True, col=RGBColor(0xFD, 0xE6, 0x8A), align=PP_ALIGN.RIGHT)

        # 左側大圖（真實截圖＋紅框標註）
        add_rect(sl, 0.35, 1.08, 8.75, 5.95, C_WHITE, border=RGBColor(0xCB, 0xD5, 0xE1), pt=1.2)
        im = Image.open(img_p)
        box_w, box_h = 8.55, 5.75
        ratio = min(box_w / im.width, box_h / im.height)
        pw, ph = im.width * ratio, im.height * ratio
        px = 0.35 + (8.75 - pw) / 2
        py = 1.08 + (5.95 - ph) / 2
        sl.shapes.add_picture(str(img_p), Inches(px), Inches(py), width=Inches(pw), height=Inches(ph))

        # 右側 3 張圖解重點卡
        for ci, (ct, cd, cc) in enumerate(cards):
            cy = 1.08 + ci * 2.02
            add_rect(sl, 9.28, cy, 3.72, 1.88, C_WHITE, border=cc, pt=1.8)
            add_rect(sl, 9.28, cy, 3.72, 0.46, cc, rounded=False)
            add_txt(sl, 9.42, cy + 0.08, 3.45, 0.32, ct, sz=15, bold=True, col=C_WHITE)
            add_txt(sl, 9.42, cy + 0.58, 3.45, 1.2, cd, sz=14, col=C_TEXT)

        add_txt(sl, 0.4, 7.12, 12.5, 0.3, "回收液入料記錄 App (v26.0-D1) ｜ https://recycle-portal.pages.dev", sz=10.5, col=RGBColor(0x64, 0x74, 0x8B))

    prs.save(OUT_PPTX)
    print("GENERATED_VISUAL_PPTX:", OUT_PPTX)

    # PowerPoint COM 匯出 PDF
    ps_cmd = (
        f'$pp = New-Object -ComObject PowerPoint.Application; '
        f'$pres = $pp.Presentations.Open("{OUT_PPTX}", $true, $false, $false); '
        f'$pres.SaveAs("{OUT_PDF}", 32); $pres.Close(); $pp.Quit()'
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], check=True)
    print("GENERATED_VISUAL_PDF:", OUT_PDF)


async def synthesize_voice(text: str, mp3_path: Path):
    """使用 Edge-TTS 台灣國語清晰人聲（無背景音／無音效）"""
    import edge_tts
    comm = edge_tts.Communicate(text, voice="zh-TW-HsiaoChenNeural", rate="+5%")
    await comm.save(str(mp3_path))


async def build_explainer_video(frames_info: list[tuple[Path, str, str]], voice_dir: Path | None = None):
    clips = []
    scripts = []
    for idx, (frame_path, title, narration) in enumerate(frames_info, 1):
        mp3_path = (voice_dir / f"voice_{idx:02d}.mp3") if voice_dir else (ASSETS_DIR / f"voice_{idx:02d}.mp3")
        clip_path = ASSETS_DIR / f"clip_{idx:02d}.mp4"
        if not voice_dir:
            await synthesize_voice(narration, mp3_path)
        elif not mp3_path.exists():
            raise FileNotFoundError(f"找不到指定語音檔：{mp3_path}")
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(mp3_path)],
            capture_output=True, text=True, check=True
        )
        dur = float(probe.stdout.strip()) + 0.65
        subprocess.run([
            "ffmpeg", "-y", "-loop", "1", "-framerate", "30",
            "-i", str(frame_path), "-i", str(mp3_path),
            "-t", f"{dur:.3f}",
            "-vf", "format=yuv420p",
            "-af", f"adelay=150|150,apad=whole_dur={dur:.3f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart", str(clip_path)
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        clips.append(clip_path)
        scripts.append(f"{title}\n{narration}")

    concat_txt = ASSETS_DIR / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{c.as_posix()}'" for c in clips), encoding="utf-8")
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", str(concat_txt), "-c", "copy", "-movflags", "+faststart", str(OUT_MP4)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    (ASSETS_DIR / "旁白稿.txt").write_text("\n\n".join(scripts), encoding="utf-8")
    print("GENERATED_VIDEO:", OUT_MP4)


async def main():
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--remux-only", action="store_true", help="略過截圖與 PPTX，直接用既有影格與語音重混影片")
    parser.add_argument("--voice-dir", type=str, default="", help="外部語音資料夾（含 voice_01.mp3 .. voice_08.mp3）")
    args = parser.parse_args()

    vdir = Path(args.voice_dir).resolve() if args.voice_dir else None
    if args.remux_only:
        ann_paths = [ASSETS_DIR / f"ann_{i:02d}.png" for i in range(1, 8)]
        frames_info = build_video_frames(ann_paths)
        await build_explainer_video(frames_info, voice_dir=vdir)
        print("REMUX_DONE!")
        return

    print("[1/4] 正在擷取線上系統真實畫面...")
    meta = await capture_real_screens()
    print("[2/4] 正在繪製紅框與編號標註...")
    ann_paths = annotate_all(meta)
    print("[3/4] 正在產生圖解 PPTX 與 PDF...")
    build_visual_pptx(ann_paths)
    print("[4/4] 正在合成純人聲講解影片（無背景音樂）...")
    frames_info = build_video_frames(ann_paths)
    await build_explainer_video(frames_info, voice_dir=vdir)
    print("ALL_DONE!")


if __name__ == "__main__":
    asyncio.run(main())
