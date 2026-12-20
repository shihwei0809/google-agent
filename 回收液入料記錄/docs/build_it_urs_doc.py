import os
from datetime import datetime
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DOCX = os.path.join(OUT_DIR, "回收液入料記錄系統_內網化IT需求規格書_URS_SRS_v2.docx")


def set_cell_bg(cell, hex_color):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=80, bottom=80, left=120, right=120):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement('w:tcMar')
    for m, val in [('top', top), ('bottom', bottom), ('left', left), ('right', right)]:
        node = OxmlElement(f'w:{m}')
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders(table, color="CBD5E1"):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:left w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:right w:val="single" w:sz="6" w:space="0" w:color="{color}"/>'
        f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def add_heading_1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    pPr = p._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="12" w:space="4" w:color="1E3A8A"/>'
        f'</w:pBdr>'
    )
    pPr.append(pBdr)
    run = p.add_run(text)
    run.bold = True
    run.font.name = "微軟正黑體"
    run._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    run.font.size = Pt(14)
    run.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)
    return p


def add_heading_2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    run = p.add_run(text)
    run.bold = True
    run.font.name = "微軟正黑體"
    run._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    run.font.size = Pt(11.5)
    run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
    return p


def add_body(doc, text, bold_prefix=None, space_after=4):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.25
    if bold_prefix:
        r0 = p.add_run(bold_prefix)
        r0.bold = True
        r0.font.name = "微軟正黑體"
        r0._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
        r0.font.size = Pt(10)
    r = p.add_run(text)
    r.font.name = "微軟正黑體"
    r._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    r.font.size = Pt(10)
    return p


def add_bullet(doc, text, bold_prefix=None):
    p = doc.add_paragraph(style='List Bullet')
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.2
    if bold_prefix:
        r0 = p.add_run(bold_prefix)
        r0.bold = True
        r0.font.name = "微軟正黑體"
        r0._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
        r0.font.size = Pt(10)
    r = p.add_run(text)
    r.font.name = "微軟正黑體"
    r._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    r.font.size = Pt(10)
    return p


def add_callout(doc, title, lines, bg_hex="EFF6FF", border_hex="2563EB"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    set_cell_bg(cell, bg_hex)
    set_cell_margins(cell, top=100, bottom=100, left=160, right=140)
    tcPr = cell._tc.get_or_add_tcPr()
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:left w:val="single" w:sz="24" w:space="0" w:color="{border_hex}"/>'
        f'<w:top w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(borders)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(4)
    rt = p.add_run(title)
    rt.bold = True
    rt.font.name = "微軟正黑體"
    rt._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    rt.font.size = Pt(10.5)
    rt.font.color.rgb = RGBColor(0x1E, 0x3A, 0x8A)
    for idx, line in enumerate(lines):
        p2 = cell.add_paragraph()
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(2 if idx < len(lines) - 1 else 0)
        p2.paragraph_format.line_spacing = 1.2
        r = p2.add_run(line)
        r.font.name = "微軟正黑體"
        r._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
        r.font.size = Pt(9.5)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(2)


def add_styled_table(doc, headers, rows, col_widths=None, header_bg="1E3A8A"):
    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl)

    # Header row
    hdr_cells = tbl.rows[0].cells
    trPr = tbl.rows[0]._tr.get_or_add_trPr()
    trPr.append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
    for i, h in enumerate(headers):
        set_cell_bg(hdr_cells[i], header_bg)
        set_cell_margins(hdr_cells[i], top=80, bottom=80, left=100, right=100)
        hdr_cells[i].vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = hdr_cells[i].paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        r.bold = True
        r.font.name = "微軟正黑體"
        r._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
        r.font.size = Pt(9.5)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for r_idx, row in enumerate(rows):
        row_cells = tbl.rows[r_idx + 1].cells
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row):
            set_cell_bg(row_cells[c_idx], bg)
            set_cell_margins(row_cells[c_idx], top=65, bottom=65, left=100, right=100)
            row_cells[c_idx].vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = row_cells[c_idx].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            r = p.add_run(str(val))
            r.font.name = "微軟正黑體"
            r._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
            r.font.size = Pt(9)
            if c_idx == 0:
                r.bold = True

    if col_widths:
        for row in tbl.rows:
            for i, w in enumerate(col_widths):
                row.cells[i].width = Inches(w)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(2)
    return tbl


def build_doc():
    doc = Document()

    # Page margins
    for section in doc.sections:
        section.top_margin = Inches(0.75)
        section.bottom_margin = Inches(0.75)
        section.left_margin = Inches(0.7)
        section.right_margin = Inches(0.7)
        # Footer
        footer = section.footer
        fp = footer.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        fr = fp.add_run("回收液入料記錄系統 — 公司內網化 IT 需求規格書 (URS / SRS)  |  資材課提案")
        fr.font.name = "微軟正黑體"
        fr._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
        fr.font.size = Pt(8.5)
        fr.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    # Normal style font
    style = doc.styles['Normal']
    style.font.name = "微軟正黑體"
    style._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    style.font.size = Pt(10)

    # Title Banner
    title_tbl = doc.add_table(rows=1, cols=1)
    title_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = title_tbl.cell(0, 0)
    set_cell_bg(c, "0F172A")
    set_cell_margins(c, top=180, bottom=180, left=200, right=200)
    p1 = c.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p1.paragraph_format.space_after = Pt(4)
    r1 = p1.add_run("回收液入料記錄系統 — 公司內網化 IT 需求規格書 (URS / SRS)")
    r1.bold = True
    r1.font.name = "微軟正黑體"
    r1._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    r1.font.size = Pt(16)
    r1.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    p2 = c.add_paragraph()
    p2.paragraph_format.space_after = Pt(0)
    r2 = p2.add_run("用途：榮育槽車未卸料即離廠 CAR 矯正預防措施、WI 正式納入與資訊部內網建置評估")
    r2.font.name = "微軟正黑體"
    r2._element.rPr.rFonts.set(qn('w:eastAsia'), "微軟正黑體")
    r2.font.size = Pt(10)
    r2.font.color.rgb = RGBColor(0x93, 0xC5, 0xFD)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)

    # Metadata table
    today_str = datetime.now().strftime("%Y-%m-%d")
    add_styled_table(
        doc,
        ["欄位", "內容說明", "欄位", "內容說明"],
        [
            ["需求單位", "資材課", "文件版本", "v1.0（對應現場 Prototype v25.0）"],
            ["提出日期", today_str, "需求等級", "高（配合 CAR 矯正措施與 WI 修訂）"],
            ["關聯事件", "榮育槽車未卸料直接出大門異常 (CAR)", "預期目標", "移轉至公司內網正式環境並串接 T100"],
            ["現有參考原型", "https://recycle-portal.pages.dev", "建議執行方案", "方案 A（沿用前端＋內網 API）或方案 B（重寫）"],
        ],
        col_widths=[1.2, 2.3, 1.2, 2.3],
        header_bg="334155",
    )

    # Section 1
    add_heading_1(doc, "1. 專案背景與建置目的")
    add_body(
        doc,
        "先前發生榮育槽車進廠後未執行卸料即直接駛離大門之異常事件，目前須開立矯正預防措施 (CAR) 並同步修訂現場作業指導書 (WI)。"
        "為杜絕人為疏忽並提供可稽核之數位佐證，資材課已自行開發「回收液入料記錄系統」行動端網頁原型 (Prototype v25.0) 並完成現場流程驗證。"
    )
    add_body(
        doc,
        "由於原型目前架設於外部雲端試用環境，無法直接寫入公司正式 WI 亦不符合企業資安與資料落地規範，故提請資訊部協助將本系統「公司內網化」，"
        "並串接公司內部 T100 排程、員工主檔與內部資料庫/儲存空間，作為正式受控系統納入 WI 執行。"
    )

    # Section 2
    add_heading_1(doc, "2. 建議資訊部導入方案（雙軌選項）")
    add_body(doc, "為縮短開發週期並降低需求落差，需求單位已備妥完整前端原始碼、資料表結構與操作手冊，建議資訊部依內部人力與規範擇一執行：")
    add_styled_table(
        doc,
        ["方案", "作法說明", "預估工期", "優缺點與適用情境"],
        [
            [
                "方案 A\n沿用前端＋內網 API\n（推薦最快）",
                "直接沿用需求單位已驗證之單頁式 PWA 前端 (index.html)，由 IT 在公司內網建立後端 API（.NET / Node.js / Python 皆可），對接公司 DB、NAS 照片目錄與 T100 View。",
                "約 1–2 週",
                "優點：UI 與現場操作完全一致、開發最快，可迅速配合 CAR 結案。\n缺點：前端為原生 HTML/JS，需由 IT 接手微調 API 路徑與 AD/權限驗證。"
            ],
            [
                "方案 B\nIT 依規格標準重寫",
                "IT 依本規格書第 3–7 章之流程、欄位與防呆邏輯，採用公司既有框架（如 IIS/.NET、Java 或低代碼平台）重新建置行動版網頁。",
                "約 1–2 個月",
                "優點：完全符合 IT 既定開發框架與長期維運標準。\n缺點：排程較長，CAR 期間須以短期措施過渡。"
            ],
        ],
        col_widths=[1.4, 2.5, 0.9, 2.2],
    )

    # Section 3
    add_heading_1(doc, "3. 業務流程、狀態機與防呆規則")
    add_heading_2(doc, "3.1 四階段作業狀態機")
    add_styled_table(
        doc,
        ["階段", "系統狀態 (status)", "觸發動作與必填防呆", "防呆機制說明"],
        [
            [
                "Step 1\n取樣建檔",
                "sampled",
                "從 T100 回收液進料排程點選車次（自動帶入單號、品名、槽號、車號、數量），掃描送樣人員工號帶出姓名，選拍品管送樣照。",
                "1. 嚴格過濾僅顯示「回收液進料」，排除非回收液與出貨單。\n2. 同車多單 (EBR-P1R / NBAC-P1R / CPN-P1R) 彈窗勾選自動合併並加總數量。\n3. 單號重複於伺服器端回傳 HTTP 409 強制阻擋。"
            ],
            [
                "Step 2\n卸料前登錄",
                "pending",
                "於「待卸車輛看板」點選該車，拍攝並上傳【卸前儲槽液位照】與【槽車車輛照】，記錄卸前時間 (before_time)。",
                "1. 未完成卸畢前持續停留於「待卸車輛看板」。\n2. 跨夜未卸車（日期 < 今日）自動「紅底置頂」警示，交接班一目了然。"
            ],
            [
                "Step 3\n確認卸畢",
                "completed",
                "卸料完成後拍攝並上傳【卸後儲槽液位照】，記錄卸後時間 (after_time) 並自動計算卸料耗時 (duration，分鐘)。",
                "1. 強制需上傳卸後液位照始得結案。\n2. 結案後自待卸看板移除，轉入歷史查詢庫永久留存。"
            ],
            [
                "Step 4\n放行卡控\n（Phase 2 建議）",
                "唯讀查詢\n(大門/地磅)",
                "警衛或過磅人員輸入車號查詢當日狀態。",
                "• 綠燈【✅ 已卸畢可放行】：當日紀錄皆為 completed。\n• 紅燈【⛔ 未完成卸料禁止放行】：仍有 sampled / pending 紀錄，徹底封堵未卸料出大門漏洞。"
            ],
        ],
        col_widths=[1.0, 1.1, 2.3, 2.6],
    )

    add_heading_2(doc, "3.2 例外與防重複規則")
    add_bullet(doc, "單號 (doc_no) 重疊時由後端直接阻擋（回傳 409 Conflict 與既有紀錄時間），避免同張單據重複建檔。", "單號防重：")
    add_bullet(doc, "允許同一車號於同日進廠執行第二趟（前端提示確認，歷史查詢頁清楚標示），不鎖死車號唯一鍵。", "同日多趟：")
    add_bullet(doc, "管理員具備「強制結案」與「作廢刪除」權限（原原型使用管理密碼鎖，內網化後建議改接公司 AD 群組或指定工號白名單，並記錄異動人與異動時間 Audit Log）。", "管理維護：")

    # Section 4
    add_heading_1(doc, "4. 資料庫結構規格 (recycle_records)")
    add_body(doc, "以下為現行系統完整資料表欄位，IT 可直接轉建於公司既有 SQL Server / MySQL / PostgreSQL：")
    add_styled_table(
        doc,
        ["欄位名稱", "建議型別", "必填", "說明"],
        [
            ["id", "VARCHAR(64) PK", "Y", "唯一紀錄識別碼（時間戳/UUID）"],
            ["date", "DATE / VARCHAR(10)", "Y", "作業日期（YYYY-MM-DD，台灣時區 UTC+8）"],
            ["license_plate", "VARCHAR(32)", "Y", "槽車車號／櫃號"],
            ["status", "VARCHAR(16)", "Y", "狀態：sampled / pending / completed"],
            ["doc_no", "VARCHAR(255)", "N", "T100 進料單號（同車合併時以逗號分隔）"],
            ["flow_type", "VARCHAR(16)", "N", "動向（預設固定：進料）"],
            ["grade", "VARCHAR(32)", "N", "等級（預設固定：回收液）"],
            ["product_name", "VARCHAR(128)", "N", "品名／料號（如 EBR-P1R、NBAC-P1R、CPN-P1R）"],
            ["tank_no", "VARCHAR(64)", "N", "入料儲槽編號"],
            ["quantity", "VARCHAR(64)", "N", "預定／合併入料數量"],
            ["dept", "VARCHAR(32)", "N", "申請部門（預設：資材課）"],
            ["requester", "VARCHAR(64)", "N", "送樣人員工號／姓名"],
            ["sample_photo_url", "VARCHAR(500)", "N", "品管送樣照片路徑"],
            ["sample_time", "DATETIME / VARCHAR", "N", "取樣建檔時間（UTC+8）"],
            ["sample_note", "NVARCHAR(500)", "N", "取樣備註"],
            ["t_before_url", "VARCHAR(500)", "N", "卸前儲槽液位照片路徑"],
            ["v_photo_url", "VARCHAR(500)", "N", "進廠槽車／車牌照片路徑"],
            ["t_after_url", "VARCHAR(500)", "N", "卸後儲槽液位照片路徑"],
            ["before_time", "DATETIME / VARCHAR", "N", "卸料前登錄時間（UTC+8）"],
            ["after_time", "DATETIME / VARCHAR", "N", "卸料完成時間（UTC+8）"],
            ["duration", "INT", "N", "卸料總耗時（分鐘，after_time - before_time）"],
            ["created_at / updated_at", "DATETIME", "Y", "建立與最後更新時間（建議加建 status 與 date 索引）"],
        ],
        col_widths=[1.7, 1.4, 0.5, 3.4],
    )

    # Section 5
    add_heading_1(doc, "5. API 介面規格總覽（供方案 A 直接對接）")
    add_styled_table(
        doc,
        ["Method / Path", "Action / 參數", "功能說明"],
        [
            ["GET /api/records", "（無參數）", "取得待卸車輛清單 (status = 'pending')，依建立時間正序"],
            ["GET /api/records", "?action=sampled", "取得已取樣待入料清單 (status = 'sampled')"],
            ["GET /api/records", "?action=query", "歷史查詢（回傳最新 500 筆，建議內網改支援日期區間與車號篩選＋Excel 匯出）"],
            ["POST /api/records", "action: sample_record", "取樣建檔（含單號重複 409 檢核，並同步拋轉 QC 取樣資料）"],
            ["POST /api/records", "action: update_sample_photo", "補拍／更新品管室送樣照片"],
            ["POST /api/records", "action: before_feed", "入料前登錄（由 sampled 升為 pending 或新建，寫入卸前液位與車輛照）"],
            ["POST /api/records", "action: after_feed", "確認卸畢（更新為 completed、寫入卸後液位照並自動計算耗時）"],
            ["POST /api/records", "action: complete_feed", "離線補傳專用（UPSERT 一次性寫入完整卸前＋卸後紀錄）"],
            ["POST /api/records", "action: delete_record", "管理員刪除／作廢紀錄（內網建議改為軟刪除 deleted_flag 保留稽核軌跡）"],
            ["POST /api/upload", "Base64 / Multipart", "上傳壓縮後照片至內網儲存空間（NAS / 檔案伺服器），回傳內部讀取 URL"],
            ["GET /api/photos/{key}", "檔名 Key", "安全代理讀取照片（驗證內網存取，避免直接暴露檔案系統路徑）"],
        ],
        col_widths=[1.7, 1.7, 3.6],
    )

    # Section 6
    add_heading_1(doc, "6. 公司內部系統串接需求（取代原外連服務）")
    add_styled_table(
        doc,
        ["串接項目", "原原型作法（需移除）", "公司內網正式作法（請 IT 協助對接）"],
        [
            ["T100 回收液進料排程", "透過外部網頁中繼抓取排程", "由內網後端直接查詢 T100 資料庫 View 或內部 API，篩選「回收液進料」當日／近期排程。"],
            ["員工主檔（工號查姓名）", "透過外部 QC 員工快取查詢", "直連公司 HR／ERP 員工主檔，輸入或掃描工號自動帶出送樣人員姓名。"],
            ["QC 品管取樣同步", "呼叫外部 qc-samples API", "確認是否同步拋轉至內部 QC 系統（若 QC 系統亦將內網化，預留內部 API 介面）。"],
            ["試算表雙寫備份", "呼叫 Google Apps Script (GAS)", "內網化後完全移除外連 GAS；改由內網 DB 每日定時備份，並提供網頁一鍵匯出 Excel。"],
            ["照片檔案儲存", "Cloudflare R2 物件儲存", "改存公司內部檔案伺服器／NAS 指定目錄（建議依 YYYY/MM 分資料夾），保留至少 3 年。"],
        ],
        col_widths=[1.5, 2.0, 3.5],
    )

    # Section 7
    add_heading_1(doc, "7. 非功能性需求與資安規範")
    add_bullet(doc, "現場人員使用手機／平板透過廠區 Wi-Fi 連線，瀏覽器調用相機與掃碼功能強制要求 HTTPS，請 IT 配置公司內部 SSL 憑證與固定內網網域（例如 https://recycle.company.local）。", "強制 HTTPS 與廠區 Wi-Fi：")
    add_bullet(doc, "所有日期判斷（跨夜警示）、卸前／卸後時間戳一律採用台灣時間 (Asia/Taipei, UTC+8)，並以後端伺服器時間為主，防止手機本機時間誤差影響稽核證據力。", "時區與時間戳公信力：")
    add_bullet(doc, "廠區卸料區偶有訊號死角，前端須保留「照片自動壓縮（建議長邊 1280px、每張 < 300KB）」與「離線暫存佇列 (IndexedDB)，恢復連線自動補傳」機制。", "弱網容錯與照片壓縮：")
    add_bullet(doc, "提供依日期區間、車號、單號查詢與「一鍵匯出 Excel 稽核報表（含照片連結與耗時統計）」，以利品保 CAR 追蹤與客戶／ISO 稽核抽查。", "稽核報表匯出：")

    # Section 8
    add_heading_1(doc, "8. 隨文交付資訊部之附件清單")
    add_styled_table(
        doc,
        ["#", "交付檔案名稱", "用途說明"],
        [
            ["1", "回收液入料記錄_操作手冊.docx / .pdf", "完整畫面截圖與現場操作步驟說明"],
            ["2", "回收液入料記錄_v25_現場簡易操作教學.pptx", "現場教育訓練簡報（3 分鐘快速看懂流程）"],
            ["3", "3_Cloudflare_D1版/public/index.html", "已驗證之行動端 PWA 前端原始碼（方案 A 可直接使用）"],
            ["4", "3_Cloudflare_D1版/functions/api/records.js & upload.js", "後端完整商業邏輯、防重檢核與 API 實作參考"],
            ["5", "3_Cloudflare_D1版/schema.sql", "資料庫建表 SQL 範本"],
            ["6", "2_PWA_App版/main.py", "本機 Python FastAPI + SQLite 參考實作（供內網自架參考）"],
        ],
        col_widths=[0.4, 3.1, 3.5],
    )

    # Appendix A
    doc.add_page_break()
    add_heading_1(doc, "附錄 A：WI（工作指導書）建議修訂條文範本（可直接貼用）")
    add_callout(
        doc,
        "💡 WI 撰寫避坑提醒",
        [
            "• 切勿於 WI 內文寫死外部私人網址（如 *.pages.dev），統一寫「公司受控之『回收液入料記錄系統』」。",
            "• 務必同時納入「系統異常時之公務手機拍照補登機制」與「未結案不得放行」之放行確認點，避免稽核員質疑斷線或維護時怎麼辦，同時不增加多餘紙本表單。"
        ],
        bg_hex="FEF3C7",
        border_hex="D97706"
    )
    add_body(doc, "【建議插入於 WI 之「回收液槽車進廠入料與放行作業」章節】", bold_prefix="▶ ")
    add_body(doc, "X.1 取樣建檔：回收液槽車進廠後，作業人員須開啟「回收液入料記錄系統」，自 T100 進料排程選取對應車次單號（同車多單須一併勾選合併），掃描送樣人員工號並完成取樣建檔；單號重複時系統將自動阻擋。", space_after=5)
    add_body(doc, "X.2 卸料前雙重拍照確認：經品管通知允收並準備接管入料前，作業人員須於系統「待卸車輛看板」點選該車次，依序拍攝並上傳「卸前儲槽液位照」與「槽車車輛照」，確認系統時間戳記錄完成後方可開啟閥門卸料。", space_after=5)
    add_body(doc, "X.3 卸料完成結案與放行卡控：槽車卸料完畢並關閉管線閥門後，作業人員須拍攝並上傳「卸後儲槽液位照」，確認儲槽液位上升變化合理且系統狀態轉為「已結案 (Completed)」後，始得於放行單簽核並通知司機離廠；未完成系統結案之車輛一律禁止放行出廠。", space_after=5)
    add_body(doc, "X.4 跨夜未卸車輛交接控管：凡進廠當日未完成卸料之槽車，系統將自動於看板以「紅底置頂」警示，交接班人員須逐一清點確認現場車輛與管線狀態，嚴禁遺漏。", space_after=5)
    add_body(doc, "X.5 系統異常備援機制：若遇廠區網路中斷，現場人員仍可透過系統離線暫存功能完成拍照，待恢復連線後自動補傳；若遇系統維護無法開啟，則由現場人員以公務手機拍攝卸前／卸後儲槽液位與車牌照片回傳部門工作群組留存時間戳，並於系統恢復後完成補登。", space_after=8)

    # Appendix B
    add_heading_1(doc, "附錄 B：CAR（矯正與預防措施單）對策撰寫範本（可直接貼用）")
    add_callout(
        doc,
        "💡 CAR 結案策略（解決 IT 排程與結案時限落差）",
        [
            "• 將對策拆分為「立即圍堵／短期對策（已完成並附佐證）」與「長期系統永久對策（已開立 IT 需求單並附單號與預計上線日）」。",
            "• 如此即可在不違反資安規範的前提下，如期提交 CAR 並通過品保審查。"
        ],
        bg_hex="ECFDF5",
        border_hex="059669"
    )
    add_styled_table(
        doc,
        ["階段", "矯正／預防措施內容（可直接複製填入 CAR 表單）", "佐證資料 / 交付物"],
        [
            [
                "1. 立即圍堵\n（已完成）",
                "針對榮育槽車未卸料出廠事件，立即向全體資材課現場作業人員及承攬司機進行案例宣導，重申交接班清點及卸前／卸後儲槽液位比對確認，未確認液位上升不得通知放行。",
                "• 案例宣導／教育訓練簽到表"
            ],
            [
                "2. 短期矯正\n（已執行中）",
                "修訂相關 WI，明訂回收液槽車進廠須透過數位系統執行「取樣建檔 → 卸前拍儲槽液位與車輛照 → 卸後拍儲槽液位照結案」三段式拍照防呆，並以跨夜未卸車紅底置頂看板控管交接，目前以試運行版驗證流程可行性，100% 留存液位前後對照照片與時間戳。",
                "• 修訂後 WI 草案\n• 現場系統試運行照片與紀錄匯出表"
            ],
            [
                "3. 長期預防\n（IT 建置中）",
                "已正式向資訊部提報《回收液入料記錄系統－公司內網化需求規格書》（IT 需求單號：待填入），將本系統移轉至公司內網受控環境並串接 T100 進料排程；同步規劃 Phase 2 大門／地磅唯讀放行查詢畫面（以系統紅綠燈卡控取代繁瑣紙本），達成「系統未結案即無法放行出大門」之閉環防呆。",
                "• 本需求規格書 (URS/SRS)\n• IT 需求單號與預計上線時程表"
            ],
        ],
        col_widths=[1.1, 4.1, 1.8],
    )

    doc.save(OUT_DOCX)
    print(f"SUCCESS: {OUT_DOCX}")


if __name__ == "__main__":
    build_doc()
