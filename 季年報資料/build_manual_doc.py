"""
一鍵產生《鴻勝資材部季年報智慧分析系統_操作手冊.docx》與 .pdf (v1.10.2)
"""
import re
from pathlib import Path
from docx import Document
from docx.shared import Pt, RGBColor, Inches, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

BASE_DIR = Path(__file__).resolve().parent
ASSETS_DIR = BASE_DIR / "manual_assets"
DOCX_PATH = BASE_DIR / "鴻勝資材部季年報智慧分析系統_操作手冊.docx"
PDF_PATH = BASE_DIR / "鴻勝資材部季年報智慧分析系統_操作手冊.pdf"

NAVY = RGBColor(0x1B, 0x36, 0x68)
DARK = RGBColor(0x1E, 0x29, 0x3B)
MUTED = RGBColor(0x47, 0x55, 0x69)
ACCENT = RGBColor(0x02, 0x84, 0xC7)


def assert_clean_text(doc):
    bad_chars = set()
    pattern = re.compile(r"[^\u0000-\u024F\u2000-\u206F\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]")
    for p in doc.paragraphs:
        for ch in pattern.findall(p.text):
            bad_chars.add(f"{ch} (U+{ord(ch):04X})")
    for t in doc.tables:
        for row in t.rows:
            for cell in row.cells:
                for ch in pattern.findall(cell.text):
                    bad_chars.add(f"{ch} (U+{ord(ch):04X})")
    if bad_chars:
        raise ValueError(f"偵測到未清除的特殊符號：{sorted(bad_chars)}")


def set_run_font(run, size=10.5, bold=False, color=DARK, name="Microsoft JhengHei"):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run.font.size = Pt(size)
    run.bold = bold
    if color:
        run.font.color.rgb = color


def set_cell_shading(cell, hex_color):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=90, bottom=90, left=130, right=130):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for m, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def add_heading_1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    pPr = p._p.get_or_add_pPr()
    pBdr = parse_xml(f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="10" w:space="4" w:color="1B3668"/></w:pBdr>')
    pPr.append(pBdr)
    r = p.add_run(text)
    set_run_font(r, size=14, bold=True, color=NAVY)
    return p


def add_heading_2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size=11.5, bold=True, color=ACCENT)
    return p


def add_body(doc, text, bold_prefix=None, space_after=4):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.25
    if bold_prefix:
        rp = p.add_run(bold_prefix)
        set_run_font(rp, size=10.5, bold=True, color=DARK)
    r = p.add_run(text)
    set_run_font(r, size=10.5, bold=False, color=DARK)
    return p


def add_bullet(doc, bold_prefix, text):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.2
    if bold_prefix:
        rp = p.add_run(bold_prefix)
        set_run_font(rp, size=10.5, bold=True, color=DARK)
    r = p.add_run(text)
    set_run_font(r, size=10.5, bold=False, color=DARK)
    return p


def add_callout(doc, title_text, body_text, fill="EFF6FF", border_hex="2563EB"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    set_cell_shading(cell, fill)
    set_cell_margins(cell, top=110, bottom=110, left=160, right=140)
    tcPr = cell._tc.get_or_add_tcPr()
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:top w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/>'
        f'<w:left w:val="single" w:sz="24" w:space="0" w:color="{border_hex}"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(borders)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2)
    rt = p.add_run(title_text + "\n")
    set_run_font(rt, size=10.5, bold=True, color=NAVY)
    rb = p.add_run(body_text)
    set_run_font(rb, size=10, bold=False, color=DARK)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def add_styled_table(doc, headers, rows, col_widths=None):
    tbl = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.style = "Table Grid"

    hdr_cells = tbl.rows[0].cells
    for i, h in enumerate(headers):
        c = hdr_cells[i]
        set_cell_shading(c, "1B3668")
        set_cell_margins(c, top=100, bottom=100, left=110, right=110)
        c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = c.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(h)
        set_run_font(r, size=10, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))

    for r_idx, row in enumerate(rows):
        cells = tbl.rows[r_idx + 1].cells
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row):
            c = cells[c_idx]
            set_cell_shading(c, bg)
            set_cell_margins(c, top=80, bottom=80, left=110, right=110)
            c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = c.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            r = p.add_run(str(val))
            set_run_font(r, size=9.5, bold=(c_idx == 0), color=DARK)

    if col_widths:
        for row in tbl.rows:
            for i, w in enumerate(col_widths):
                row.cells[i].width = Inches(w)

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(4)
    return tbl


def add_figure(doc, filename, caption_text, width_inches=6.35):
    img_path = ASSETS_DIR / filename
    if not img_path.exists():
        return
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(4)
    p_img.paragraph_format.space_after = Pt(2)
    p_img.paragraph_format.keep_with_next = True
    run_img = p_img.add_run()
    run_img.add_picture(str(img_path), width=Inches(width_inches))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_after = Pt(8)
    rc = p_cap.add_run(caption_text)
    set_run_font(rc, size=9, bold=True, color=MUTED)


def build_manual():
    doc = Document()

    for section in doc.sections:
        section.top_margin = Cm(1.8)
        section.bottom_margin = Cm(1.8)
        section.left_margin = Cm(1.9)
        section.right_margin = Cm(1.9)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Microsoft JhengHei"
    normal_style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft JhengHei")

    # ==================== 封面 / 標題區 ====================
    tp = doc.add_paragraph()
    tp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    tp.paragraph_format.space_after = Pt(4)
    rt = tp.add_run("鴻勝資材部｜季年報智慧分析系統\n同仁操作教學手冊")
    set_run_font(rt, size=20, bold=True, color=NAVY)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub.paragraph_format.space_after = Pt(10)
    rs = sub.add_run("版本：v1.10.2 ｜ 線上正式網址：https://hs-material-quarterly-report.pages.dev\n適用對象：資材部進出貨、倉庫作業及季年報彙整人員")
    set_run_font(rs, size=10, bold=False, color=MUTED)

    add_callout(
        doc,
        "【系統簡介】這套系統能幫你做什麼？",
        "不用再用 Excel 手動篩選、複製貼上或自己算 YoY / QoQ 成長率。\n"
        "只要把 ERP 匯出的 Excel（進貨、出貨、倉庫季報、棧板表）或 PDF 拖曳進去，"
        "系統會自動算出每月公噸數 (MT) 與車次，產生圖表、異常預警，並一鍵匯出可編輯的 PowerPoint (.pptx) 簡報。",
        fill="F0FDF4",
        border_hex="16A34A",
    )

    # ==================== 一、30 秒快速開始 ====================
    add_heading_1(doc, "一、30 秒快速開始（開啟、安裝與切換風格）")
    add_bullet(doc, "1. 打開網頁：", "使用 Chrome 或 Edge 開啟 https://hs-material-quarterly-report.pages.dev（免裝軟體、電腦與手機皆可用，右上角顯示「雲端已同步」代表連線正常）。")
    add_bullet(doc, "2. 看到更新提示怎麼辦：", "若畫面上方出現綠色橫幅「系統已發布新版本！點擊此處立即更新」，直接點一下就會自動升級到最新版。")
    add_bullet(doc, "3. 安裝為桌面 App（選用）：", "若上方出現藍色安裝條，點「立即安裝」即可在桌面建立捷徑獨立視窗開啟；暫時不想安裝可點「稍後」，同一次瀏覽不會再重複跳出。")
    add_bullet(doc, "4. 切換護眼 / 明亮風格：", "覺得深色背景太暗或反光時，點右上角風格選單即可即時切換 4 種配色：「深海戰情」、「商務明亮」、「護眼森綠」、「暖灰護眼」，切換後會自動記住偏好。")
    add_bullet(doc, "5. 記憶上次查看畫面：", "系統會自動記住你上次切換的分頁、年份、季度與資料口徑，按 F5 重新整理不會跳回舊年份。")
    add_figure(doc, "01_quick_start_banner.png", "圖 1：系統頂部導覽列 — (1) 安裝/稍後按鈕、(2) 4 套風格切換、(3) 8 大功能分頁")
    add_figure(doc, "02_dashboard_light.png", "圖 2：商務明亮風格與首頁分析畫面 — 篩選條件、PPT/省墨列印按鈕與 KPI 卡片")

    # ==================== 二、每月 / 每季標準作業流程 ====================
    add_heading_1(doc, "二、每月／每季標準作業流程（4 步驟看圖表產 PPT）")

    add_heading_2(doc, "Step 1：拖曳上傳 Excel 或 PDF 檔案")
    add_body(doc, "點選上方第 3 個分頁「上傳解析 (PDF / Excel)」，把檔案直接拖曳到虛線框內（可一次選多個檔案）。")
    add_styled_table(
        doc,
        ["檔案類型", "常見檔名 / 格式特徵", "系統自動處理方式"],
        [
            ["進貨明細表", "04.日報表-進貨一覽表、08.進貨(無小計)", "自動彙總每月進貨 MT、車次、Top 供應商與品名"],
            ["出貨明細表", "07.月報表-月出貨明細日報表-ALL、舊版 .xls", "自動排除「總和」列，彙總每月出貨 MT 與車次"],
            ["通用型多區塊季報", "例：2026.11倉庫-季報用.xlsx（前幾欄空白、雙層表頭、同頁含出貨/進貨/調撥）", "自動忽略空白欄與合併表頭，從單號擷取日期、向下填補省略的供應商，並自動拆出「出貨 / 進貨 / 調撥 / 倉庫棧板」四筆彙總"],
            ["倉庫棧板表", "橫向 1月～12月 統計表（含 7 大作業項目）", "自動辨識各年度棧板數與平均工作日板數"],
            ["BI 匯出 PDF / 掃描檔", "文字型 PDF 或掃描圖檔 PDF", "文字型免費秒解析；掃描型自動呼叫 Gemini Vision OCR 辨識"],
        ],
        col_widths=[1.4, 2.3, 3.0],
    )

    add_heading_2(doc, "Step 2：核對「解析預覽表」與燈號")
    add_body(doc, "解析完成後，下方會列出預覽表。先確認月份、分類（進貨 / 出貨 / 調撥 / 倉庫棧板）與 MT 數字是否正確：")
    add_styled_table(
        doc,
        ["狀態燈號", "代表意義", "寫入時會做什麼"],
        [
            ["[綠燈] 全新", "資料庫裡還沒有這個月份與分類", "直接新增寫入資料庫"],
            ["[橘燈] 覆蓋變更", "資料庫已有同月份資料，但這次解析的數字不同（會顯示 舊值 -> 新值）", "預設會用新數字更新資料庫（寫入前會跳視窗再次確認）"],
            ["[黃燈] 重複(相同)", "與資料庫現有數字完全一樣", "預設自動略過，不會重複累加"],
        ],
        col_widths=[1.3, 2.8, 2.6],
    )
    add_callout(
        doc,
        "【小提醒】不需要寫入「調撥」怎麼辦？",
        "通用季報若同時包含「出貨 / 進貨 / 調撥」，預覽表會拆出各列方便核對。若季報不需要保存調撥紀錄，點擊該列最右側的垃圾桶刪除鈕移除即可，不會寫入資料庫。",
        fill="FFFBEB",
        border_hex="D97706",
    )

    add_heading_2(doc, "Step 3：選擇口徑並點擊「確認寫入資料庫」")
    add_bullet(doc, "目標口徑（預設：BI 原始明細口徑）：", "日常每月/每季從 ERP 上傳請維持預設「BI 原始明細口徑」；若是主管確認定案的年度基準才選「官方季報確認口徑」。")
    add_bullet(doc, "寫入策略（預設：覆蓋變更、略過相同）：", "維持預設即可，系統會自動避開重複、只更新有變動的月份。")
    add_bullet(doc, "確認寫入：", "點擊綠色「確認寫入資料庫」按鈕，看到右下角提示寫入完成即同步到雲端；系統會自動把年份與季度跳轉到剛寫入的資料月份（例如寫入 2026-11 會自動切到 2026 Q4）。")
    add_figure(doc, "03_upload_preview.png", "圖 3：上傳「2026.11倉庫-季報用」後自動拆解為進貨、出貨、調撥與倉庫棧板四筆預覽")

    add_heading_2(doc, "Step 4：檢視報表與一鍵產出 PPT")
    add_bullet(doc, "1. 看趨勢與明細：", "切到「原料進出貨分析」或「倉庫棧板報表」，用上方 5 個下拉選單切換「資料口徑 / 月報、季報、半年報、年報 / 年份 / 期別 / 比較基準（YoY 去年同期、QoQ 上季、MoM 上月）」。")
    add_bullet(doc, "2. 下載簡報或列印：", "在首頁可直接點「匯出首頁原貌可編輯 PPT (.pptx)」或「列印省墨版 (白底)」；若要同時產出「進出口摘要 + 倉庫棧板」雙頁簡報與圖卡，請切至「雙 PPT 簡報 & 匯出」分頁一鍵下載。")
    add_figure(doc, "04_warehouse.png", "圖 5：倉庫棧板報表分頁 — 7 大作業項目統計與月度趨勢")
    add_figure(doc, "05_ppt_export.png", "圖 6：雙 PPT 簡報 & 匯出分頁 — 一鍵複製文案、下載可編輯 PPTX 與高解析圖卡")

    # ==================== 三、如何自行修改棧板換算規格表 ====================
    add_heading_1(doc, "三、如何自行修改「棧板換算規格表」（免寫程式）")
    add_body(doc, "上傳含容器規格或數量的明細表時，系統會自動依換算表推算「倉庫棧板數」。若現場包裝規格或每板裝載數有變動，可直接用表單修改：")
    add_bullet(doc, "1. 開啟設定視窗：", "點系統右上角「設定 / AI OCR」。")
    add_bullet(doc, "2. 選擇進位方式與修改數字：", "確認勾選「明細上傳時自動推算倉庫棧板數」，進位方式建議維持「同單號+規格合併進位」。下方表單可直接一格一格修改「實桶/板」、「空桶/板」、「單桶重(KG)」（填 0 代表不上板，如散裝/SAMPLE）。")
    add_bullet(doc, "3. 新增或還原：", "有新容器可點綠色「新增規格」多加一列，不需用的可點右側垃圾桶刪除；改錯了隨時點「恢復預設換算表」即可還原。")
    add_bullet(doc, "4. 儲存生效：", "改完記得點擊右下角「儲存設定」，下次上傳檔案就會立刻套用新規則。")
    add_figure(doc, "07_pallet_rules_settings.png", "圖 4：系統設定視窗 — 表單框式修改棧板換算規格表")

    # ==================== 四、8 大分頁功能速查表 ====================
    add_heading_1(doc, "四、8 大分頁功能速查表")
    add_styled_table(
        doc,
        ["分頁名稱", "主要用途", "什麼時候點進去"],
        [
            ["原料進出貨分析", "看進貨/出貨 MT、車次、單車載重、YoY/MoM/QoQ 與 Top 5 客戶/品名", "開會前查詢數字、確認本季增減幅度"],
            ["倉庫棧板報表", "看 7 大倉庫作業項目板數與平均工作日棧板數", "統計倉庫作業量與產能比較"],
            ["上傳解析 (PDF / Excel)", "拖曳上傳 ERP Excel / 通用季報 / PDF 並寫入資料庫", "每月結帳或每季彙整新資料時"],
            ["雙 PPT 簡報 & 匯出", "複製簡報文案、下載可編輯 .pptx、PNG 圖卡與彙總 Excel", "要製作季報 / 年報簡報時"],
            ["異常預警", "自動抓出波動超過門檻（預設 ±15%，可拉動調整）的月份", "檢查有沒有異常暴增或漏上傳的月份"],
            ["日常管理 (P.5)", "記錄/匯入日常管理與異常改善事項（對應簡報 P.5）", "整理季報第 5 頁管理摘要時"],
            ["重要工作進度 (P.6~8)", "追蹤專案進度與預計完成日（對應簡報 P.6~8）", "更新重要工作完成狀態時"],
            ["資料管理後台", "檢視、手動微調或刪除資料庫中的單月數據", "發現某月數字需人工修正或刪除錯傳資料時"],
        ],
        col_widths=[1.8, 2.7, 2.2],
    )

    # ==================== 五、懶人匯入技巧 ====================
    add_heading_1(doc, "五、懶人技巧：P.5 日常管理與 P.6~8 進度批次匯入")
    add_body(
        doc,
        "在「日常管理 (P.5)」與「重要工作進度 (P.6~8)」分頁中，除了手動一筆一筆輸入，還可以直接把現有的 Word (.docx)、Excel、PowerPoint (.pptx)、PDF 或螢幕截圖拖曳進上傳框，系統會自動擷取條列內容讓你預覽匯入；也能點擊「下載標準 Excel 範本」照格式填好後一次匯入。",
    )
    add_figure(doc, "06_daily_mgmt.png", "圖 7：日常管理 (P.5) 拖曳 Word/Excel/PPT/截圖 自動批次匯入")

    # ==================== 六、常見問題 FAQ ====================
    add_heading_1(doc, "六、同仁常見問題排錯 (FAQ)")
    add_styled_table(
        doc,
        ["常見問題", "解決方式"],
        [
            ["上傳並寫入後，首頁數字沒變？", "檢查首頁左上角「資料口徑」是否選在「官方季報基準」；新上傳的 BI 報表請選「整合口徑」或「BI 原始明細口徑」，並確認年份與期別（如 2026 年 Q4）有選對。"],
            ["同一個月份不小心上傳兩次會重複累加嗎？", "不會。系統以「年月 + 分類 + 口徑」作為唯一鍵值，且寫入策略預設「略過相同、覆蓋變更」，不用擔心重複灌水。"],
            ["掃描型 PDF 上傳顯示需要 API Key？", "若使用的是純本機離線版且未設後端金鑰，請點右上角「設定 / AI OCR」填入 Gemini API Key；使用 Cloudflare D1 雲端正式版則由後端自動處理。"],
            ["深色畫面在辦公室反光看不清楚怎麼辦？", "點右上角風格切換選單，切換為「商務明亮」或「暖灰護眼」即可。"],
            ["直接按 Ctrl+P 列印整頁黑黑的浪費墨水？", "請點擊畫面上的「列印省墨版 (白底)」按鈕，系統會自動轉成白底黑字橫式排版再列印。"],
            ["現場網路突然斷線還能寫入資料嗎？", "可以。系統支援離線暫存佇列，斷網時會先存在瀏覽器本機，等網路恢復後會自動靜默補傳至雲端資料庫。"],
        ],
        col_widths=[2.4, 4.3],
    )

    # ==================== 附錄：管理員環境備忘 ====================
    add_heading_1(doc, "附錄：三軌啟動與管理員部署備忘")
    add_bullet(doc, "1. Cloudflare D1 雲端正式版（同仁日常使用）：", "網址 https://hs-material-quarterly-report.pages.dev ；更新程式後雙擊 3_Cloudflare_D1版\\一鍵自動部署上雲端.bat 即可完成 D1 與 Pages 部署。")
    add_bullet(doc, "2. PWA 本機區網版（無外網備援）：", "雙擊 2_PWA_App版\\啟動PWA本機測試.bat，自動安裝套件並顯示區網 IP 供同辦公室連線。")
    add_bullet(doc, "3. 純網頁版（單機離線）：", "直接雙擊 1_Web_網頁版\\index.html 即可離線解析 Excel 與產出簡報。")

    assert_clean_text(doc)
    doc.save(DOCX_PATH)
    print(f"[完成] 已產出 Word 操作手冊（已通過無特殊符號檢查）：{DOCX_PATH}")

    try:
        import win32com.client
        word = win32com.client.Dispatch("Word.Application")
        word.Visible = False
        d = word.Documents.Open(str(DOCX_PATH))
        d.SaveAs(str(PDF_PATH), FileFormat=17)
        d.Close()
        word.Quit()
        print(f"[完成] 已產出 PDF 操作手冊：{PDF_PATH}")
    except Exception as e:
        print(f"[提示] Word 自動轉 PDF 略過（可用 Word 開啟另存 PDF）：{e}")


if __name__ == "__main__":
    build_manual()
