"""自動擷取實機畫面並產生「鴻勝地磅過磅記錄系統」圖文操作手冊 (.docx + 獨立離線 .html)"""
import base64
import os
from pathlib import Path

try:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement, parse_xml
    from docx.oxml.ns import nsdecls, qn
    from docx.shared import Cm, Inches, Pt, RGBColor
except ImportError:
    raise SystemExit("請先安裝 python-docx: pip install python-docx")

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    raise SystemExit("請先安裝 playwright: pip install playwright")


BASE_DIR = Path(__file__).resolve().parent
WEB_HTML = BASE_DIR / "1_Web_網頁版" / "地磅過磅系統.html"
ASSETS_DIR = BASE_DIR / "manual_assets"
OUT_DOCX = BASE_DIR / "地磅過磅記錄系統_圖文操作手冊.docx"
OUT_HTML = BASE_DIR / "地磅過磅記錄系統_圖文操作手冊.html"
SAMPLE_T100_XLSX = Path(
    r"C:\Users\C606\.gemini\antigravity\brain\cfbf4c40-3907-4c81-9239-b820e4ef297d\.user_uploaded\media_1796876028231_8cb38d28.xlsx"
)


def launch_browser(p):
    """優先嘗試內建 Chromium，失敗則退回 Edge / Chrome"""
    for attempt in (
        lambda: p.chromium.launch(headless=True),
        lambda: p.chromium.launch(headless=True, channel="msedge"),
        lambda: p.chromium.launch(headless=True, channel="chrome"),
    ):
        try:
            return attempt()
        except Exception:
            continue
    raise RuntimeError("無法啟動 Chromium / Edge / Chrome，請確認已安裝瀏覽器或執行 playwright install chromium")


def capture_screenshots(assets_dir: Path):
    """使用 Playwright 開啟離線版地磅系統並擷取 7 張高畫質實機畫面"""
    assets_dir.mkdir(parents=True, exist_ok=True)
    if not WEB_HTML.exists():
        raise FileNotFoundError(f"找不到主程式: {WEB_HTML}")

    with sync_playwright() as p:
        browser = launch_browser(p)
        context = browser.new_context(viewport={"width": 1360, "height": 900}, device_scale_factor=2)
        page = context.new_page()
        page.goto(WEB_HTML.resolve().as_uri(), wait_until="load")
        page.wait_for_selector("#inplant-tbody tr")
        page.wait_for_timeout(300)

        # 1. 全頁總覽
        page.screenshot(path=str(assets_dir / "01_overview.png"), full_page=True)

        # 2. 匯入 T100 完整排程 Excel
        if SAMPLE_T100_XLSX.exists():
            page.locator("#t100-file-input").set_input_files(str(SAMPLE_T100_XLSX))
            page.wait_for_function("document.querySelector('#t100-load-status')?.textContent.includes('已匯入')")
            page.select_option("#t100-date-filter", "all")
            page.wait_for_timeout(200)
        step1_card = page.locator("#step1-card")
        step1_card.screenshot(path=str(assets_dir / "02_t100_import.png"))

        # 3. 放櫃入料進廠登錄（命中空櫃主檔＋即時預估淨重）
        page.select_option("#in-flow", "進貨")
        page.select_option("#in-mode", "放櫃")
        page.fill("#in-cust", "PPC")
        page.fill("#in-prod", "IPA")
        page.fill("#in-tank", "TIFU1024079")
        page.fill("#in-slip", "014")
        page.fill("#in-truck", "KNB-7559")
        page.fill("#in-head", "7130")
        page.fill("#in-gross", "31250")
        page.locator("#in-gross").dispatch_event("input")
        page.wait_for_timeout(200)
        step1_card.screenshot(path=str(assets_dir / "03_drop_in.png"))

        # 4. 放櫃跨日出廠結案（換車頭 + 空櫃差 ±150kg 警告）
        page.locator("#inplant-tbody [data-co]").first.click()
        page.wait_for_selector("#co-drawer:not(.hidden)")
        page.fill("#co-outtruck", "KNA-5771")
        page.fill("#co-outhead", "7080")
        page.fill("#co-gross", "15750")
        page.locator("#co-gross").dispatch_event("input")
        page.wait_for_timeout(200)
        page.locator("#co-drawer").screenshot(path=str(assets_dir / "04_drop_checkout.png"))

        # 5. 小包材一車多單拆算（棧板扣重快算＋常用包材快選＋排程勾選＋尾差平帳）
        pkg_btn = page.locator("#inplant-tbody tr", has_text="小包材").locator("[data-co]")
        pkg_btn.click()
        page.wait_for_selector("#co-pkg-box:not(.hidden)")
        page.fill("#co-gross", "10300")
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
        page.wait_for_timeout(250)
        page.locator("#co-drawer").screenshot(path=str(assets_dir / "05_pkg_checkout.png"))

        # 6. 主檔管理頁籤
        page.click('[data-tab="tanks"]')
        page.wait_for_selector("#panel-tanks:not(.hidden)")
        page.wait_for_timeout(200)
        page.locator("#panel-tanks").screenshot(path=str(assets_dir / "06_masters.png"))

        # 7. Excel 匯出與 ERP 回填頁籤
        page.click('[data-tab="excel"]')
        page.wait_for_selector("#panel-excel:not(.hidden)")
        page.wait_for_timeout(200)
        page.locator("#panel-excel").screenshot(path=str(assets_dir / "07_excel_erp.png"))

        browser.close()


def _set_cell_shading(cell, fill_hex: str):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def _set_table_borders(table, color="CBD5E1"):
    tbl_pr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:left w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:right w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'</w:tblBorders>'
    )
    tbl_pr.append(borders)


def _add_callout(doc: Document, title: str, lines: list[str], fill_hex="EFF6FF", border_hex="2563EB"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.autofit = True
    cell = tbl.cell(0, 0)
    _set_cell_shading(cell, fill_hex)
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:top w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>'
        f'<w:left w:val="single" w:sz="24" w:space="0" w:color="{border_hex}"/>'
        f'</w:tcBorders>'
    )
    tc_pr.append(tc_borders)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run(title)
    r.bold = True
    r.font.size = Pt(10.5)
    r.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)
    for line in lines:
        lp = cell.add_paragraph()
        lp.paragraph_format.space_before = Pt(1)
        lp.paragraph_format.space_after = Pt(2)
        lr = lp.add_run(f"• {line}")
        lr.font.size = Pt(10)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def _add_figure(doc: Document, img_path: Path, caption: str, width_in: float = 6.4):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(str(img_path), width=Inches(width_in))

    cp = doc.add_paragraph()
    cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cp.paragraph_format.space_after = Pt(8)
    cr = cp.add_run(caption)
    cr.italic = True
    cr.font.size = Pt(9.5)
    cr.font.color.rgb = RGBColor(0x47, 0x55, 0x69)


def _add_heading_1(doc: Document, text: str):
    h = doc.add_heading(text, level=1)
    h.paragraph_format.space_before = Pt(14)
    h.paragraph_format.space_after = Pt(4)
    for run in h.runs:
        run.font.name = "Microsoft JhengHei"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft JhengHei")
        run.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)
        run.font.size = Pt(14)
    return h


def _add_table(doc: Document, headers: list[str], rows: list[list[str]]):
    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    _set_table_borders(tbl)
    hdr_cells = tbl.rows[0].cells
    for idx, text in enumerate(headers):
        _set_cell_shading(hdr_cells[idx], "DBEAFE")
        p = hdr_cells[idx].paragraphs[0]
        r = p.add_run(text)
        r.bold = True
        r.font.size = Pt(10)
        r.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)
    for r_idx, row in enumerate(rows):
        cells = tbl.rows[r_idx + 1].cells
        for c_idx, val in enumerate(row):
            if r_idx % 2 == 1:
                _set_cell_shading(cells[c_idx], "F8FAFC")
            p = cells[c_idx].paragraphs[0]
            run = p.add_run(val)
            run.font.size = Pt(9.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def build_docx(assets_dir: Path, out_docx: Path):
    doc = Document()
    for s in doc.sections:
        s.page_width = Cm(21.0)
        s.page_height = Cm(29.7)
        s.top_margin = Cm(1.8)
        s.bottom_margin = Cm(1.8)
        s.left_margin = Cm(1.8)
        s.right_margin = Cm(1.8)

    normal = doc.styles["Normal"]
    normal.font.name = "Microsoft JhengHei"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft JhengHei")
    normal.font.size = Pt(10.5)

    # 封面標題區
    title = doc.add_heading("鴻勝地磅過磅記錄系統 — 現場圖文操作手冊", level=0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for run in title.runs:
        run.font.name = "Microsoft JhengHei"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft JhengHei")
        run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        run.font.size = Pt(20)

    sub = doc.add_paragraph("版本：v1.1.3（純本機離線・完全獨立不連 QC）｜ 適用對象：地磅室現場人員、倉管、生管")
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub.runs[0].font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    _add_callout(
        doc,
        "🚀 免安裝啟動與自動備份設定（無需安裝 Python 或任何程式）",
        [
            "在檔案總管開啟資料夾 `1_Web_網頁版\\`，直接滑鼠雙擊「地磅過磅系統.html」，使用 Edge 或 Chrome 開啟即可作業。",
            "點擊右上角「📂 綁定自動備份資料夾」（可選硬碟或 Google Drive 同步資料夾），每次存檔自動寫出最新檔 (`weighbridge_latest.json`)、每日快照 (`weighbridge_YYYY-MM-DD.json`) 與當月 Excel (`鴻勝地磅當月報表_YYYYMM.xlsx`)。",
            "隔天重開瀏覽器時，若頂部出現橘色提醒條「🔄 恢復自動備份」，點一下即可接回；未綁定且有異動時可隨時按「⬇️ 一鍵下載備份 (JSON+Excel)」。",
        ],
    )

    # 一、畫面總覽與四種作業模式
    _add_heading_1(doc, "一、畫面總覽與作業模式速查")
    doc.add_paragraph(
        "頂部提供 3 格可點擊快捷 KPI 卡（在廠待結 ↗、已結案總筆數 ↗、尚未打勾已入 ERP ↗），點一下可直接捲動／篩選到對應區域。"
        "下方採由上而下全寬橫向流程：上為「步驟 1：進廠過磅登錄」（支援匯入 T100 排程與常用客戶快選）；"
        "中為「步驟 2：在廠待結清單」；下為「已結案過磅紀錄」。"
    )
    _add_figure(doc, assets_dir / "01_overview.png", "圖 1：鴻勝地磅系統主畫面總覽（頂部 3 格快捷卡、上：步驟 1 全寬登錄、中：步驟 2 在廠待結、下：已結案紀錄）", 6.5)

    _add_table(
        doc,
        ["作業模式", "適用情境", "進廠時輸入", "出廠結案時輸入", "系統自動計算 / 防呆"],
        [
            ["一般車（不放櫃）", "當日進出之槽車、油罐車", "進廠總重", "出廠總重、扣重", "|進廠重 - 出廠重| - 扣重 = 淨重"],
            ["放櫃入料（進貨甩櫃）", "ISO Tank / 油罐進廠放櫃入料，跨日換車頭拉空櫃出廠", "滿車總重 + 當次進廠車頭重", "出廠車號 + 當次車頭重 + 空車總重", "自動算滿櫃/空櫃重，差主檔 ±150kg 跳警告"],
            ["放櫃充填（出貨甩櫃）", "空櫃進廠放櫃充填，跨日換車頭拉滿櫃出廠", "空車總重 + 當次進廠車頭重", "出廠車號 + 當次車頭重 + 滿車總重", "同列結案，自動記住或核對空櫃重主檔"],
            ["小包材（一車多單）", "桶裝/袋裝一次裝滿整車過磅，需拆回各張單號重量", "整車進廠總重", "整車出廠總重 + 各單號/算式", "一鍵「餘數歸入最後一單」或「依比例分攤尾差」"],
        ],
    )

    # 二、匯入 T100 完整排程
    _add_heading_1(doc, "二、每日開場：匯入 T100 完整排程 Excel（獨立不連 QC）")
    doc.add_paragraph(
        "本系統完全獨立運作，不連線線上 QC 系統，確保小包材、雜收發與廠內調撥單據一筆不漏。"
        "每天早上或排程更新時，只需將 T100 匯出的 `全部進出貨排程報表.xlsx` 直接匯入即可："
    )
    for step in [
        "1. 點擊左側「📂 匯入排程 Excel」，選擇 T100 匯出的 `.xlsx` 檔案（本機離線解析，免網路）。",
        "2. 系統自動讀取「全部進出貨排程報表(全部)」、「雜收發」、「調撥」三大分頁，並自動補齊空白日期、抓取備註內的槽號／櫃號、自動判斷作業模式。",
        "3. 預設篩選「昨・今・明」三天與「隱藏樣品列（儲位=樣品 或 ≤5kg）」，也可依「槽車／放櫃」、「小包材」、「雜收發／調撥」分類或關鍵字快速搜尋。",
        "4. 下拉點選該筆排程，系統會自動帶入進出貨別、客戶、品名、槽號／櫃號、車號與磅單後 3 碼（所有欄位仍可隨時手動修改）。",
    ]:
        doc.add_paragraph(step)
    _add_figure(doc, assets_dir / "02_t100_import.png", "圖 2：匯入 T100 8 頁完整排程後，可依日期、分類、關鍵字篩選並一鍵帶入欄位", 4.3)

    # 三、一般車流程
    _add_heading_1(doc, "三、一般槽車／油罐車（不放櫃・當日進出）")
    for step in [
        "1. 【進廠時】作業模式選「一般車（不放櫃・當日進出）」，填入客戶、品名、車號與進廠總重，按「➕ 進廠存檔」。",
        "2. 【出廠時】在右側「在廠待結清單」找到該車號，點選「🚚 出廠結案」，輸入出廠總重（若有棧板/扣重可填扣重），確認淨重無誤後按「✅ 確認結案」。",
    ]:
        doc.add_paragraph(step)

    # 四、放櫃入料 / 放櫃充填流程
    _add_heading_1(doc, "四、放櫃入料與放櫃充填（ISO Tank / 油罐甩櫃・跨日結案）")
    doc.add_paragraph(
        "實務上只有「空櫃／空槽重」是固定可建檔的，車頭因油量不同每次進廠重量皆有差異，因此本系統只建「空櫃主檔」、車頭重一律採當次實秤輸入。"
    )
    doc.add_paragraph("▶ 步驟 A：進廠登錄（放櫃入料／充填）").runs[0].bold = True
    for step in [
        "1. 選擇進出貨別（「進貨」= 放櫃入料；「出貨」= 放櫃充填），作業模式選「放櫃（ISO Tank / 油罐槽車甩櫃）」。",
        "2. 輸入「槽號 / 完整櫃號」（例如 `TIFU1024079` 或油罐 `MQ-22`），若已建於空櫃主檔，系統會立即亮綠燈提示基準空櫃重。",
        "3. 輸入「進廠車號」、「進廠車頭重（實秤 kg）」與「進廠總重」，下方即時預覽滿櫃重／空櫃重與預估淨重；按「➕ 進廠存檔」加入在廠待結清單。",
    ]:
        doc.add_paragraph(step)
    _add_figure(doc, assets_dir / "03_drop_in.png", "圖 3：放櫃入料進廠登錄畫面（自動命中空櫃主檔並顯示滿櫃重與預估淨重）", 4.3)

    doc.add_paragraph("▶ 步驟 B：跨日出廠結案（即使換車頭也直接在同列結案）").runs[0].bold = True
    for step in [
        "1. 數日後空櫃（或滿櫃）準備出廠時，在「🟡 在廠待結清單」找到原本那一列，直接點「🚚 出廠結案」（不用重新建單）。",
        "2. 填入實際來拉櫃的「出廠車號」、「出廠車頭重（實秤 kg）」與「出廠總重」；若進廠時忘記量車頭重，也可在此欄位補填／修正。",
        "3. 防呆警告：若實秤空櫃重與空櫃主檔落差超過 ±150 kg，畫面會跳出橘黃色警告，提醒現場確認是否有殘液未卸乾淨或數字誤植。",
        "4. 若為新櫃號，可勾選「記住 / 更新此櫃號的空櫃重到空櫃重主檔」，按「✅ 確認結案」即完成。",
    ]:
        doc.add_paragraph(step)
    _add_figure(doc, assets_dir / "04_drop_checkout.png", "圖 4：放櫃跨日出廠結案抽屜（支援換車頭與空櫃重落差 ±150kg 自動警告）", 5.5)

    # 五、小包材一車多單拆算
    _add_heading_1(doc, "五、小包材（一車多單拆算與尾差平帳）")
    doc.add_paragraph(
        "小包材常一次裝滿多張出貨單整車過磅，無法逐單上磅。使用本模式可確保「各單加總 = 整車實秤淨重」："
    )
    for step in [
        "1. 【進廠】作業模式選「小包材（一車多單拆算）」，客戶可填主客戶或點快選（如「興」），輸入整車進廠總重後存檔。",
        "2. 【出廠與棧板扣重快算】點「🚚 出廠結案」，輸入整車「出廠總重」；扣重可使用新增的「棧板扣重快算」（選棧板規格＋輸入板數，點「⚡ 套用至扣重」或「➕ 累加扣重」），快速算出整車實秤淨重。",
        "3. 【帶入多張單號與整板整合預估】可點擊「📋 從排程勾選包材單」一次勾選多張 T100 包材出貨單，自動帶入單號、品名、數量與算式（如 `209*8`）；亦可直接點擊「常用成品包材快選」標籤（如 `NSE-115A`、`CPN 桶裝`、`ACTIF`）一鍵帶入單重與皮重。若該品名於主檔已設定「綁定棧板＋每板裝載數」，下方會自動顯示「🪵 整板整合預估（板數、棧板重與含桶＋棧板整車預估貨重）」並支援「⚡ 一鍵帶入預估棧板扣重」。",
        "4. 【一鍵平帳】系統會即時顯示整車實秤與各單加總的尾差，點選「⚡ 餘數歸入最後一單」或「📊 依比例分攤尾差」即可完美平帳；匯出 Excel 時會自動展開為每張子單號一列。",
    ]:
        doc.add_paragraph(step)
    _add_figure(doc, assets_dir / "05_pkg_checkout.png", "圖 5：小包材結案拆算（含棧板扣重快算、常用包材快選、排程勾選與一鍵平帳）", 5.5)

    # 六、主檔管理
    _add_heading_1(doc, "六、主檔管理（客戶／空櫃／產品包材與棧板重量主檔）")
    doc.add_paragraph(
        "切換至上方「📋 主檔管理（客戶／空櫃／包材棧板）」頁籤，可設定常用客戶一鍵快選、ISO Tank／油罐基準空重，"
        "以及新增／編輯「產品包材與棧板重量主檔」（預載 NSE-115A、NSE-1106、CPN 桶裝、ACTIF 等成品單重與桶重），供小包材結案時一鍵快算。"
    )
    _add_figure(doc, assets_dir / "06_masters.png", "圖 6：常用客戶、空櫃重與產品包材・棧板重量主檔管理畫面", 6.4)

    # 七、Excel 匯出與 ERP 回填
    _add_heading_1(doc, "七、月報／雙月報匯出、ERP 未確認表自動回填與多檔合併")
    doc.add_paragraph(
        "已結案清單與 Excel 匯出支援「近 30 天／本月／上個月／近 60 天／自訂起迄日／全部紀錄」篩選。"
        "點擊右上角「📥 匯出新版 Excel (.xlsx)」可一次匯出 5 個工作表（第 1 頁自動依「進出貨 × 客戶 × 品名」產出『期間彙總統計』與總計列，其餘為明細、放櫃追蹤、空櫃主檔、常用客戶主檔）；"
        "點擊「🖨️ 列印報表」則自動排版為 A4 橫式報表。"
    )
    doc.add_paragraph(
        "若要產出雙月報、季報或年報，可於「📊 Excel 匯出與 ERP 回填」頁籤點擊「📚 多選 JSON 合併匯出 Excel」，一次選取多個月份的 JSON 備份檔自動去重合併統計。"
        "另可上傳 ERP「02.進貨未確認清單」`.xlsx`，系統會自動比對「櫃號（含後 7 碼）」與「磅單／小包材單號」，將已結案淨重寫入「淨重」欄並自動下載新檔。"
    )
    _add_figure(doc, assets_dir / "07_excel_erp.png", "圖 7：ERP 未確認進貨表自動回填、JSON 備份還原與多月份合併報表頁籤", 6.4)

    # 八、常見問題 FAQ
    _add_heading_1(doc, "八、常見問題排解 (FAQ)")
    _add_table(
        doc,
        ["常見狀況", "處理方式"],
        [
            ["重新整理或關機再開，資料還在嗎？", "在！資料預設儲存在瀏覽器本機空間（localStorage）。強烈建議同時使用右上角「📂 綁定本機存檔」寫入硬碟 JSON 檔，雙重保險。"],
            ["放櫃進廠時，司機急著走忘記量車頭重怎麼辦？", "進廠時「進廠車頭重」可先留空存檔；等空櫃／滿櫃出廠結案時，直接在結案抽屜補填「進廠車頭重」即可重新計算。"],
            ["排程裡沒有臨時來的散客或車號怎麼辦？", "所有欄位皆支援自由打字，不匯入排程也能直接手動輸入客戶、品名、車號與重量。"],
            ["如何把紀錄轉移到另一台電腦？", "到「Excel 匯出與 ERP 回填」頁籤點「⬇️ 匯出 JSON 備份」，將 `.json` 檔拿到新電腦點「⬆️ 匯入 JSON 還原」即可完整接續。"],
        ],
    )

    doc.save(str(out_docx))
    print(f"已產生 Word 圖文手冊: {out_docx}")


def _img_b64(img_path: Path) -> str:
    return base64.b64encode(img_path.read_bytes()).decode("ascii")


def build_html_manual(assets_dir: Path, out_html: Path):
    figs = {f"fig{i}": _img_b64(assets_dir / name) for i, name in enumerate([
        "01_overview.png",
        "02_t100_import.png",
        "03_drop_in.png",
        "04_drop_checkout.png",
        "05_pkg_checkout.png",
        "06_masters.png",
        "07_excel_erp.png",
    ], 1)}

    html = f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>鴻勝地磅過磅記錄系統 — 現場圖文操作手冊 (v1.1.3)</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0; padding: 0;
      font-family: "Microsoft JhengHei", "Segoe UI", system-ui, sans-serif;
      background: #f1f5f9; color: #0f172a; line-height: 1.65;
    }}
    .topbar {{
      position: sticky; top: 0; z-index: 10;
      background: #1e3a8a; color: #fff;
      padding: 10px 20px; display: flex; justify-content: space-between; align-items: center;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.2);
    }}
    .btn {{
      background: #fff; color: #1e3a8a; border: none; border-radius: 6px;
      padding: 6px 14px; font-weight: 700; cursor: pointer; font-family: inherit;
    }}
    .page {{
      max-width: 960px; margin: 20px auto; background: #fff;
      padding: 34px 40px; border-radius: 12px; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
    }}
    h1 {{ margin: 0 0 6px; font-size: 24px; color: #0f172a; text-align: center; }}
    .subtitle {{ text-align: center; color: #475569; font-size: 13px; margin-bottom: 18px; }}
    h2 {{
      margin: 26px 0 10px; font-size: 18px; color: #1d4ed8;
      border-bottom: 2px solid #dbeafe; padding-bottom: 4px;
      page-break-after: avoid;
    }}
    h3 {{ margin: 14px 0 6px; font-size: 15px; color: #0f172a; }}
    p, li {{ font-size: 14px; }}
    .callout {{
      background: #eff6ff; border-left: 5px solid #2563eb;
      padding: 12px 16px; border-radius: 6px; margin: 14px 0;
    }}
    .callout strong {{ color: #1e3a8a; display: block; margin-bottom: 4px; }}
    figure {{
      margin: 14px 0 20px; text-align: center;
      page-break-inside: avoid;
    }}
    figure img {{
      max-width: 100%; border: 1px solid #cbd5e1; border-radius: 8px;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
    }}
    figcaption {{ font-size: 12.5px; color: #475569; margin-top: 6px; font-style: italic; }}
    table {{ width: 100%; border-collapse: collapse; margin: 12px 0 18px; font-size: 13px; }}
    th, td {{ border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }}
    th {{ background: #dbeafe; color: #1e3a8a; font-weight: 700; }}
    tr:nth-child(even) td {{ background: #f8fafc; }}
    code {{ background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-family: Consolas, monospace; font-size: 13px; }}
    @media print {{
      @page {{ size: A4 portrait; margin: 12mm; }}
      body {{ background: #fff; }}
      .topbar {{ display: none; }}
      .page {{ margin: 0; padding: 0; box-shadow: none; max-width: none; }}
    }}
  </style>
</head>
<body>
  <div class="topbar">
    <div><strong>⚖️ 鴻勝地磅過磅記錄系統 — 現場圖文操作手冊 (v1.1.3)</strong></div>
    <button class="btn" onclick="window.print()">🖨️ 列印 / 另存 PDF</button>
  </div>
  <div class="page">
    <h1>鴻勝地磅過磅記錄系統 — 現場圖文操作手冊</h1>
    <div class="subtitle">版本：v1.1.3（純本機離線・完全獨立不連 QC）｜ 適用對象：地磅室現場人員、倉管、生管</div>

    <div class="callout">
      <strong>🚀 免安裝啟動與自動備份設定（無需安裝 Python 或任何程式）</strong>
      <ul>
        <li>開啟資料夾 <code>1_Web_網頁版\\</code>，直接雙擊 <code>地磅過磅系統.html</code>（Edge / Chrome 皆可）。</li>
        <li>點擊右上角 <strong>「📂 綁定自動備份資料夾」</strong>（可選硬碟或 Google Drive 同步資料夾），每次存檔自動寫出最新檔 (<code>weighbridge_latest.json</code>)、每日快照 (<code>weighbridge_YYYY-MM-DD.json</code>) 與當月 Excel (<code>鴻勝地磅當月報表_YYYYMM.xlsx</code>)。</li>
        <li>隔天重開若頂部出現「🔄 恢復自動備份」，點一下即可接回；未綁定且有異動時頂部會亮橘色提醒，支援「⬇️ 一鍵下載備份 (JSON+Excel)」。</li>
      </ul>
    </div>

    <h2>一、畫面總覽與作業模式速查</h2>
    <p>頂部 3 格 KPI 卡（在廠待結 ↗、已結案總筆數 ↗、尚未打勾已入 ERP ↗）皆可點擊快速跳轉／篩選；主畫面採由上而下全寬橫向流程：上為「步驟 1：進廠過磅登錄」，中為「步驟 2：在廠待結清單」，下為「已結案過磅紀錄」。</p>
    <figure>
      <img src="data:image/png;base64,{figs['fig1']}" alt="主畫面總覽" />
      <figcaption>圖 1：鴻勝地磅系統主畫面總覽（頂部 3 格快捷卡、上：步驟 1 全寬登錄、中：步驟 2 在廠待結、下：已結案紀錄）</figcaption>
    </figure>
    <table>
      <thead>
        <tr><th>作業模式</th><th>適用情境</th><th>進廠時輸入</th><th>出廠結案時輸入</th><th>系統計算 / 防呆</th></tr>
      </thead>
      <tbody>
        <tr><td>一般車（不放櫃）</td><td>當日進出之槽車、油罐車</td><td>進廠總重</td><td>出廠總重、扣重</td><td>|進廠重 - 出廠重| - 扣重 = 淨重</td></tr>
        <tr><td>放櫃入料（進貨甩櫃）</td><td>ISO Tank / 油罐進廠放櫃入料，跨日換車頭拉空櫃出廠</td><td>滿車總重 + 當次進廠車頭重</td><td>出廠車號 + 當次車頭重 + 空車總重</td><td>自動算滿櫃/空櫃重，差主檔 ±150kg 跳警告</td></tr>
        <tr><td>放櫃充填（出貨甩櫃）</td><td>空櫃進廠放櫃充填，跨日換車頭拉滿櫃出廠</td><td>空車總重 + 當次進廠車頭重</td><td>出廠車號 + 當次車頭重 + 滿車總重</td><td>同列結案，自動記住或核對空櫃重主檔</td></tr>
        <tr><td>小包材（一車多單）</td><td>桶裝/袋裝一次裝滿整車過磅，需拆回各張單號重量</td><td>整車進廠總重</td><td>整車出廠總重 + 各單號/算式</td><td>一鍵「餘數歸入最後一單」或「依比例分攤尾差」</td></tr>
      </tbody>
    </table>

    <h2>二、每日開場：匯入 T100 完整排程 Excel（完全獨立・不連 QC）</h2>
    <ol>
      <li>點擊左側 <strong>「📂 匯入排程 Excel」</strong>，選取 T100 匯出的 <code>全部進出貨排程報表.xlsx</code>（純本機解析，不連 QC）。</li>
      <li>系統自動讀取「全部進出貨排程報表(全部)」、「雜收發」、「調撥」三大分頁，自動向下補齊空白日期、從備註抓取槽號／櫃號並判斷模式。</li>
      <li>預設顯示「昨・今・明」並勾選「隱藏樣品列」，可用分類（槽車／放櫃、小包材、雜收發／調撥）或關鍵字搜尋後一鍵帶入欄位。</li>
    </ol>
    <figure>
      <img src="data:image/png;base64,{figs['fig2']}" alt="T100 排程匯入" style="max-width:520px;" />
      <figcaption>圖 2：匯入 T100 完整排程後，可依日期、分類、關鍵字篩選並一鍵帶入欄位</figcaption>
    </figure>

    <h2>三、一般槽車／油罐車（不放櫃・當日進出）</h2>
    <ol>
      <li><strong>進廠時</strong>：模式選「一般車（不放櫃・當日進出）」，填入客戶、品名、車號與進廠總重，按「➕ 進廠存檔」。</li>
      <li><strong>出廠時</strong>：在右側「在廠待結清單」點選該列「🚚 出廠結案」，填出廠總重與扣重後按「✅ 確認結案」。</li>
    </ol>

    <h2>四、放櫃入料與放櫃充填（ISO Tank / 油罐甩櫃・跨日結案）</h2>
    <p>因車頭每次油量不同，系統只建「空櫃／空槽重主檔」，車頭重一律採當次實秤輸入。</p>
    <h3>步驟 A：進廠登錄</h3>
    <ol>
      <li>選「進貨（放櫃入料）」或「出貨（放櫃充填）」，模式選「放櫃」。</li>
      <li>輸入櫃號／槽號（如 <code>TIFU1024079</code> 或 <code>MQ-22</code>），命中主檔即顯示基準空櫃重。</li>
      <li>輸入「進廠車號」、「進廠車頭重」與「進廠總重」後按「➕ 進廠存檔」。</li>
    </ol>
    <figure>
      <img src="data:image/png;base64,{figs['fig3']}" alt="放櫃進廠登錄" style="max-width:520px;" />
      <figcaption>圖 3：放櫃入料進廠登錄畫面（自動命中空櫃主檔並顯示滿櫃重與預估淨重）</figcaption>
    </figure>
    <h3>步驟 B：跨日換車頭出廠結案</h3>
    <ol>
      <li>數日後出廠時，在「🟡 在廠待結清單」找到原櫃列點「🚚 出廠結案」。</li>
      <li>填入實際拉櫃的「出廠車號」、「出廠車頭重」與「出廠總重」（進廠若漏秤車頭重可在此補填）。</li>
      <li>若實秤空櫃重與主檔差超過 <strong>±150 kg</strong>，畫面會自動跳出警告提醒檢查殘液或數字誤植。</li>
    </ol>
    <figure>
      <img src="data:image/png;base64,{figs['fig4']}" alt="放櫃出廠結案" style="max-width:680px;" />
      <figcaption>圖 4：放櫃跨日出廠結案抽屜（支援換車頭與空櫃重落差 ±150kg 自動警告）</figcaption>
    </figure>

    <h2>五、小包材（一車多單拆算與尾差平帳）</h2>
    <ol>
      <li>進廠先磅整車總重並存檔；出廠點「🚚 出廠結案」輸入整車出廠總重，可用「棧板扣重快算」（選棧板＋板數 → <code>⚡ 套用至扣重</code> / <code>➕ 累加扣重</code>）算出實秤總淨重。</li>
      <li>點「📋 從排程勾選包材單」一次勾選多張 T100 包材出貨單，或點擊「常用成品包材快選」標籤一鍵帶入單重與空桶重算式（如 <code>209*8</code>）。</li>
      <li>點選「⚡ 餘數歸入最後一單」或「📊 依比例分攤尾差」一鍵平帳；匯出 Excel 時自動展開為每張子單號一列。</li>
    </ol>
    <figure>
      <img src="data:image/png;base64,{figs['fig5']}" alt="小包材拆單結案" style="max-width:680px;" />
      <figcaption>圖 5：小包材結案拆算（含棧板扣重快算、常用包材快選、排程勾選與一鍵平帳）</figcaption>
    </figure>

    <h2>六、主檔管理（客戶／空櫃／產品包材與棧板重量主檔）</h2>
    <p>於「📋 主檔管理（客戶／空櫃／包材棧板）」頁籤可設定常用客戶一鍵快選、ISO／油罐基準空重，以及「📦 產品包材與棧板重量主檔」（預載常用成品單重與桶重）。</p>
    <figure>
      <img src="data:image/png;base64,{figs['fig6']}" alt="主檔管理" />
      <figcaption>圖 6：常用客戶、空櫃重與產品包材・棧板重量主檔管理畫面</figcaption>
    </figure>

    <h2>七、月報／雙月報匯出、ERP 未確認表自動回填與多檔合併</h2>
    <p>已結案清單與 Excel 匯出支援「近 30 天／本月／上個月／近 60 天／自訂起迄日／全部紀錄」篩選。點擊右上角「📥 匯出新版 Excel (.xlsx)」可匯出 5 個分頁（第 1 頁為自動依進出貨 × 客戶 × 品名加總的「期間彙總統計」）。於「📊 Excel 匯出與 ERP 回填」頁籤可上傳 ERP 未確認表自動回填淨重，也支援「📚 多選 JSON 合併匯出 Excel」一次合併多月份檔案產出雙月報／季報。</p>
    <figure>
      <img src="data:image/png;base64,{figs['fig7']}" alt="ERP 回填與備份" />
      <figcaption>圖 7：ERP 未確認進貨表自動回填、JSON 備份還原與多月份合併報表頁籤</figcaption>
    </figure>

    <h2>八、常見問題排解 (FAQ)</h2>
    <table>
      <thead><tr><th style="width:36%;">常見狀況</th><th>處理方式</th></tr></thead>
      <tbody>
        <tr><td>關機或重開瀏覽器資料還在嗎？</td><td>在，資料預設存在本機 localStorage；建議搭配右上角「📂 綁定本機存檔」寫入實體 JSON 檔雙重保險。</td></tr>
        <tr><td>放櫃進廠時司機忘記量車頭重怎麼辦？</td><td>進廠車頭重可先留空存檔，出廠結案時直接在抽屜內補填「進廠車頭重」即可重新計算。</td></tr>
        <tr><td>排程裡沒有臨時車或散客怎麼辦？</td><td>所有欄位皆可自由打字，不匯入排程也能直接手動登打。</td></tr>
        <tr><td>換電腦怎麼轉移歷史資料？</td><td>於「Excel 匯出與 ERP 回填」頁籤點「⬇️ 匯出 JSON 備份」，到新電腦點「⬆️ 匯入 JSON 還原」即可。</td></tr>
      </tbody>
    </table>
  </div>
</body>
</html>
"""
    out_html.write_text(html, encoding="utf-8")
    print(f"已產生 HTML 圖文手冊: {out_html}")


def main():
    capture_screenshots(ASSETS_DIR)
    build_docx(ASSETS_DIR, OUT_DOCX)
    build_html_manual(ASSETS_DIR, OUT_HTML)


if __name__ == "__main__":
    main()
