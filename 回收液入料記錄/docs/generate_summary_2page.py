# -*- coding: utf-8 -*-
"""
產生精準 2 頁 A4《原料槽車未卸完離廠 — 發生原因、處理方式與未來防範報告》
輸出：
- 原料車未卸完離廠_發生原因處理與防範_2頁報告.docx
- 原料車未卸完離廠_發生原因處理與防範_2頁報告.pdf
"""

import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DOCX = os.path.join(OUT_DIR, "原料車未卸完離廠_發生原因處理與防範_2頁報告.docx")

HEX_NAVY = "1B365D"
HEX_BLUE = "036EB8"
HEX_ORANGE = "FD7924"
HEX_RED = "C0392B"
HEX_GREEN = "1E8449"
HEX_PURPLE = "6F42C1"
HEX_BLUE_BG = "EAF3FA"
HEX_RED_BG = "FDEDEC"
HEX_GREEN_BG = "EAFAF1"
HEX_ORANGE_BG = "FEF5E7"
HEX_GRAY_BG = "F4F6F7"
HEX_BORDER = "BDC3C7"

RGB_NAVY = RGBColor(0x1B, 0x36, 0x5D)
RGB_BLUE = RGBColor(0x03, 0x6E, 0xB8)
RGB_RED = RGBColor(0xC0, 0x39, 0x2B)
RGB_GREEN = RGBColor(0x1E, 0x84, 0x49)
RGB_TEXT = RGBColor(0x1F, 0x29, 0x37)
RGB_MUTED = RGBColor(0x5D, 0x6D, 0x7E)
RGB_WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def cm_to_dxa(cm_val):
    return int(round(cm_val * 566.929))


def set_tc_width_dxa(cell, dxa_val):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn("w:tcW")):
        tcPr.remove(old)
    tcW = OxmlElement("w:tcW")
    tcW.set(qn("w:w"), str(dxa_val))
    tcW.set(qn("w:type"), "dxa")
    tcPr.insert(0, tcW)


def fix_table_layout(table, col_widths_cm):
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    dxa_list = [cm_to_dxa(w) for w in col_widths_cm]
    total_dxa = sum(dxa_list)
    tblPr = table._tbl.tblPr
    for tag in ("w:tblW", "w:tblLayout", "w:tblInd"):
        for old in tblPr.findall(qn(tag)):
            tblPr.remove(old)
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(total_dxa))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)
    tblLayout = OxmlElement("w:tblLayout")
    tblLayout.set(qn("w:type"), "fixed")
    tblPr.append(tblLayout)
    tblInd = OxmlElement("w:tblInd")
    tblInd.set(qn("w:w"), "0")
    tblInd.set(qn("w:type"), "dxa")
    tblPr.append(tblInd)

    for old_grid in table._tbl.findall(qn("w:tblGrid")):
        table._tbl.remove(old_grid)
    tblGrid = OxmlElement("w:tblGrid")
    for w_dxa in dxa_list:
        gc = OxmlElement("w:gridCol")
        gc.set(qn("w:w"), str(w_dxa))
        tblGrid.append(gc)
    tblPr.addnext(tblGrid)

    for row in table.rows:
        seen = set()
        for c_idx, cell in enumerate(row.cells):
            if id(cell._tc) in seen:
                continue
            seen.add(id(cell._tc))
            tcPr = cell._tc.get_or_add_tcPr()
            gs = tcPr.find(qn("w:gridSpan"))
            span = int(gs.get(qn("w:val"))) if gs is not None else 1
            set_tc_width_dxa(cell, sum(dxa_list[c_idx : c_idx + span]))


def set_font(run, name="微軟正黑體", size=9.5, bold=False, color=RGB_TEXT):
    run.font.name = name
    run.font.size = Pt(size)
    run.bold = bold
    if color:
        run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for k in ("ascii", "hAnsi", "eastAsia", "cs"):
        rFonts.set(qn(f"w:{k}"), name)


def set_cell_shading(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn("w:shd")):
        tcPr.remove(old)
    tcPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>'))


def set_cell_margins(cell, top=48, bottom=48, left=85, right=85):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn("w:tcMar")):
        tcPr.remove(old)
    tcMar = OxmlElement("w:tcMar")
    for m, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders(table, color=HEX_BORDER, sz="4"):
    tblPr = table._tbl.tblPr
    for old in tblPr.findall(qn("w:tblBorders")):
        tblPr.remove(old)
    tblPr.append(parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'</w:tblBorders>'
    ))


def set_row_cant_split(row):
    row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))


def write_cell(cell, text, size=9.2, bold=False, color=RGB_TEXT, align=WD_ALIGN_PARAGRAPH.LEFT, bg=None, pad=(48, 48, 85, 85)):
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_margins(cell, *pad)
    if bg:
        set_cell_shading(cell, bg)
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.space_before = Pt(0.5)
    p.paragraph_format.space_after = Pt(0.5)
    p.paragraph_format.line_spacing = 1.12
    set_font(p.add_run(text), size=size, bold=bold, color=color)
    return p


def add_gap(doc, pt=4):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = Pt(pt)
    set_font(p.add_run(""), size=2)


def add_section_bar(doc, title, bg=HEX_BLUE, width_cm=18.4):
    tbl = doc.add_table(rows=1, cols=1)
    c = tbl.cell(0, 0)
    set_cell_shading(c, bg)
    set_cell_margins(c, top=55, bottom=55, left=110, right=110)
    p = c.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.keep_with_next = True
    set_font(p.add_run(title), size=11, bold=True, color=RGB_WHITE)
    fix_table_layout(tbl, [width_cm])
    add_gap(doc, 3)


def build_report():
    doc = Document()
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(0.95)
        sec.bottom_margin = Cm(0.95)
        sec.left_margin = Cm(1.3)
        sec.right_margin = Cm(1.3)

    W = 18.4

    # ===== 頂部標題 =====
    t_head = doc.add_table(rows=2, cols=1)
    c0, c1 = t_head.cell(0, 0), t_head.cell(1, 0)
    set_cell_shading(c0, HEX_NAVY)
    set_cell_margins(c0, top=95, bottom=80, left=140, right=140)
    p0 = c0.paragraphs[0]
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_after = Pt(2)
    set_font(p0.add_run("原料槽車未卸完即離廠 — 異常檢討與防範對策報告"), size=15.5, bold=True, color=RGB_WHITE)
    p0b = c0.add_paragraph()
    p0b.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0b.paragraph_format.space_after = Pt(0)
    set_font(p0b.add_run("【管理摘要版】一、發生原因　｜　二、如何處理　｜　三、未來防範措施"), size=10, color=RGBColor(0xD6, 0xEA, 0xF8))

    set_cell_shading(c1, HEX_ORANGE)
    set_cell_margins(c1, top=16, bottom=16, left=140, right=140)
    c1.paragraphs[0].paragraph_format.space_after = Pt(0)
    fix_table_layout(t_head, [W])

    add_gap(doc, 5)

    # 基本資料列
    t_meta = doc.add_table(rows=2, cols=4)
    set_table_borders(t_meta)
    meta_rows = [
        ("發生日期", "2026 年 12 月 02–03 日（跨夜）", "涉事車號／品名", "車號：＿＿＿＿＿ ／ 品名：＿＿＿＿＿"),
        ("涉及單位", "製程現場 ／ 地磅室 ／ 守衛室", "提報人／日期", "＿＿＿＿＿＿ ／ 2026 / 12 / 03"),
    ]
    for r_i, vals in enumerate(meta_rows):
        set_row_cant_split(t_meta.rows[r_i])
        for c_i, val in enumerate(vals):
            is_lbl = c_i in (0, 2)
            write_cell(t_meta.rows[r_i].cells[c_i], val, size=9.2, bold=is_lbl, color=RGB_NAVY if is_lbl else RGB_TEXT, bg=HEX_BLUE_BG if is_lbl else None, pad=(42, 42, 75, 75))
    fix_table_layout(t_meta, [2.6, 6.6, 3.0, 6.2])

    add_gap(doc, 6)

    # ===== 一、發生原因 =====
    add_section_bar(doc, "一、發生原因（事件經過與四道防線同時失效分析）", bg=HEX_RED)

    p_sum = doc.add_paragraph()
    p_sum.paragraph_format.space_before = Pt(0)
    p_sum.paragraph_format.space_after = Pt(5)
    p_sum.paragraph_format.line_spacing = 1.22
    set_font(p_sum.add_run("【事件經過】"), size=9.5, bold=True, color=RGB_RED)
    set_font(p_sum.add_run("一台原料車於前日晚間進廠停放（跨夜留置），隔日早班現場人員未實地確認是否已完全卸料即讓司機將車拉離；車輛行經地磅過空重時，地磅人員未察覺重量異常；最後行經大門時，守衛核對亦未攔截即放行離廠。經盤點，係因以下四道內控防線同步失靈所致："), size=9.3, color=RGB_TEXT)

    t_cause = doc.add_table(rows=5, cols=3)
    set_table_borders(t_cause)
    for i, h in enumerate(["失效關卡", "現場缺失現象", "根本原因（制度與防呆漏洞）"]):
        write_cell(t_cause.rows[0].cells[i], h, size=9.2, bold=True, color=RGB_NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG, pad=(42, 42, 70, 70))
    causes = [
        ("1. 現場卸料與\n跨班交接", "早班未確認卸完即口頭放行司機移車", "跨夜／半夜放櫃車輛缺乏醒目紅牌與系統置頂警示。"),
        ("2. 空／滿槽\n狀態識別缺失", "司機與現場人員無法一眼辨識該車是否已卸空", "槽車／放櫃尾車未全面落實「滿槽（未卸—禁止拉走）⇄ 空槽（已卸畢—准予拉走）」雙面掛牌標示，導致隔日司機誤以為已卸完直接拉走。"),
        ("3. 地磅室\n出廠過磅", "未卸完車輛過空重竟未被攔下", "① 未強制比對「實收淨重 vs. 送貨單重」；\n② 半夜放櫃無進廠毛重時，未套用「車頭重＋尾車/槽櫃標準空重 (TARE)」抓異常超重。"),
        ("4. 守衛室\n大門放行", "守衛核對時未發現異常即開啟柵欄", "放行查核缺乏「零思考、一眼可辨」之視覺化鐵律，易流於形式。"),
    ]
    for r_i, vals in enumerate(causes, start=1):
        set_row_cant_split(t_cause.rows[r_i])
        for c_i, val in enumerate(vals):
            write_cell(
                t_cause.rows[r_i].cells[c_i],
                val,
                size=9.0,
                bold=(c_i == 0),
                color=RGB_RED if c_i == 0 else RGB_TEXT,
                align=WD_ALIGN_PARAGRAPH.CENTER if c_i == 0 else WD_ALIGN_PARAGRAPH.LEFT,
                bg=HEX_RED_BG if c_i == 0 else None,
                pad=(42, 42, 70, 70),
            )
    fix_table_layout(t_cause, [2.7, 5.2, 10.5])

    add_gap(doc, 7)

    # ===== 二、如何處理 =====
    add_section_bar(doc, "二、如何處理（當下緊急應變與立即圍堵措施）", bg=HEX_ORANGE)

    t_act = doc.add_table(rows=3, cols=3)
    set_table_borders(t_act)
    for i, h in enumerate(["處理階段", "具體處置作為", "權責單位／時效"]):
        write_cell(t_act.rows[0].cells[i], h, size=9.2, bold=True, color=RGB_NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG, pad=(40, 40, 70, 70))
    actions = [
        ("1. 回溯清查\n近 30 日紀錄", "資材與地磅室立即回溯近 30 天所有「跨夜進廠車」及「半夜放櫃」之過磅空重與送貨單淨重，確認無其他潛在未卸完或短少案件。", "資材／地磅室\n（24 小時內）"),
        ("2. 系統緊急升級\n上雲啟用", "已完成「入料記錄 App (v24.1-D1)」升級上線（recycle-portal.pages.dev），立即啟用取樣建檔與「跨夜未卸」紅底置頂提醒。", "製程／數位轉型\n（已完成上線）"),
    ]
    for r_i, vals in enumerate(actions, start=1):
        set_row_cant_split(t_act.rows[r_i])
        for c_i, val in enumerate(vals):
            write_cell(
                t_act.rows[r_i].cells[c_i],
                val,
                size=9.0,
                bold=(c_i == 0),
                color=RGB_NAVY if c_i == 0 else RGB_TEXT,
                align=WD_ALIGN_PARAGRAPH.CENTER if c_i in (0, 2) else WD_ALIGN_PARAGRAPH.LEFT,
                bg=HEX_ORANGE_BG if c_i == 0 else None,
                pad=(40, 40, 70, 70),
            )
    fix_table_layout(t_act, [2.8, 12.2, 3.4])

    # 強制換頁，確保第 2 頁專注呈現「三、未來防範」與「簽核」
    doc.add_page_break()

    # ===== 三、未來防範 =====
    add_section_bar(doc, "三、未來防範對策（空滿槽標示 × 數位系統 × 重量紅線 × 守衛收票）", bg=HEX_GREEN)

    p_intro = doc.add_paragraph()
    p_intro.paragraph_format.space_before = Pt(0)
    p_intro.paragraph_format.space_after = Pt(5)
    p_intro.paragraph_format.line_spacing = 1.22
    set_font(p_intro.add_run("【核心原則】"), size=9.5, bold=True, color=RGB_GREEN)
    set_font(p_intro.add_run("防呆絕不能只靠「要求人員下次多注意」，必須同時建立「空／滿槽可視化標示（一眼分辨）＋ 系統置頂（漏不掉）＋ 數字紅線（騙不過）＋ 視覺收票（不會看錯）」四層互鎖防線，且完全相容「半夜放櫃」與「早班並行作業」："), size=9.3, color=RGB_TEXT)

    t_prev = doc.add_table(rows=5, cols=4)
    set_table_borders(t_prev)
    for i, h in enumerate(["防範防線", "永久性防呆機制", "解決之關鍵痛點", "落地狀態"]):
        write_cell(t_prev.rows[0].cells[i], h, size=9.2, bold=True, color=RGB_NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG, pad=(42, 42, 70, 70))
    prev_rows = [
        ("防線 1\n空／滿槽標示\n（一眼辨識）",
         "• 全面配發雙面高辨識度掛牌／磁鐵牌：\n  【紅面】「滿槽（未卸畢—禁止移車／拉走）」\n  【綠面】「空槽（已卸畢—准予過磅出廠）」\n• 槽車／半夜放櫃停妥即預設掛紅面；唯有現場實測確認卸空並由操作員＋第二人雙簽後，始由現場親自翻轉為綠面並蓋「藍色卸畢章」。",
         "不需複雜機械上鎖即可立即落地；司機與三班人員遠距一眼辨識空滿槽，杜絕誤拉未卸完槽櫃。",
         "即日起製作\n並全面掛牌"),
        ("防線 2\n數位系統防呆\n（漏不掉）",
         "升級廠內《入料記錄 App (v24.1-D1)》線上系統：\n1. 「取樣建檔」：人員取樣時 5 秒輸入日期＋車號（可點「半夜放櫃」快捷鈕），免拍照立即建檔並跳轉。\n2. 「待洩車輛」統一看板：跨夜未卸車自動「紅底置頂＋跨夜未卸」警示。\n3. 三顆獨立拍照鈕：「上傳品管照」、「拍儲槽液位＋車輛照」、「確認卸畢（拍後液位）」互不卡關。",
         "解決跨班交接斷層與半夜放櫃資訊遺漏；早班一開手機就看到所有未卸畢車輛，且品管送樣照可到品管室隨時補拍。",
         "【已部署上線】\nrecycle-portal\n.pages.dev"),
        ("防線 3\n地磅重量紅線\n（騙不過）",
         "現場與地磅採雙軌並行、互不卡關，出廠過空磅強制執行雙紅線比對：\n• 一般車：實收淨重較送貨單短少 > 200 kg（或 > 1%）即攔停。\n• 半夜放櫃（無進廠毛重）：改比對「出廠實測重 vs. (車頭重＋尾車/槽櫃標準空重 TARE)」，超重 > 300 kg 立刻判定疑似未卸完攔停。\n• 合格蓋「綠色合格章」；超標蓋紅章禁止出廠並通報製程主管。",
         "車沒卸完重量必超標；即使半夜放櫃沒有進廠毛重，靠標準空重 (TARE) 一樣 100% 抓出殘液。",
         "紙本紅框即起實施；建置 TARE 空重清冊"),
        ("防線 4\n守衛藍綠雙章\n（零操作門檻）",
         "考量守衛不操作系統且輪班頻繁，將大門放行簡化為唯一死規定：\n• 半夜放櫃進廠：守衛免操作系統，僅收紙本送貨單投入警衛室單據箱（隔早地磅取回補登）。\n• 車輛出廠：守衛只認防呆檢核表上「現場藍章＋地磅綠章」兩章齊全始開柵欄並收單存查，缺一章一律攔停。",
         "拿掉守衛計算與系統操作壓力，連新進保全也絕不會看錯放行。",
         "即日起實施"),
    ]
    for r_i, vals in enumerate(prev_rows, start=1):
        set_row_cant_split(t_prev.rows[r_i])
        for c_i, val in enumerate(vals):
            write_cell(
                t_prev.rows[r_i].cells[c_i],
                val,
                size=8.6,
                bold=(c_i == 0),
                color=RGB_GREEN if (c_i == 0 or (r_i == 2 and c_i == 3)) else RGB_TEXT,
                align=WD_ALIGN_PARAGRAPH.CENTER if c_i in (0, 3) else WD_ALIGN_PARAGRAPH.LEFT,
                bg=HEX_GREEN_BG if c_i == 0 else None,
                pad=(30, 30, 60, 60),
            )
    fix_table_layout(t_prev, [2.4, 8.9, 4.5, 2.6])

    add_gap(doc, 5)

    # 橫向展開與稽核計畫
    add_section_bar(doc, "四、教育訓練、水平展開與 30 天成效稽核計畫", bg=HEX_BLUE, width_cm=W)
    t_kpi = doc.add_table(rows=3, cols=2)
    set_table_borders(t_kpi)
    kpi_rows = [
        ("教育訓練與宣導", "已完成 6 頁《入料記錄 App (v24.1) 現場簡易操作教學》簡報與一頁式檢核表；預計一週內完成三班現場人員、地磅室及外包守衛案例宣導與實機演練。"),
        ("全廠水平展開", "同步適用於全廠所有液體原料槽車、ISO Tank 半夜放櫃及回收液／廢液清運車輛，統一納管避免同類事件於他線重演。"),
        ("30 天稽核指標", "① 連續 30 天 100% 抽查警衛室回收之檢核表（藍章、綠章與紅框計算完整率 100%）；② 主管每週 1 次無預警抽測守衛缺章攔截率 100%；③ 連續 3 個月未卸完離廠件數 = 0 件。"),
    ]
    for r_i, (k, v) in enumerate(kpi_rows):
        set_row_cant_split(t_kpi.rows[r_i])
        write_cell(t_kpi.rows[r_i].cells[0], k, size=8.8, bold=True, color=RGB_NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_BLUE_BG, pad=(30, 30, 60, 60))
        write_cell(t_kpi.rows[r_i].cells[1], v, size=8.8, pad=(30, 30, 70, 70))
    fix_table_layout(t_kpi, [3.2, 15.2])

    add_gap(doc, 6)

    # 簽核欄
    t_sign = doc.add_table(rows=2, cols=4)
    set_table_borders(t_sign)
    for i, h in enumerate(["提報人", "製程主管審核", "資材／總務會簽", "廠長／最高主管核准"]):
        write_cell(t_sign.rows[0].cells[i], h, size=9.0, bold=True, color=RGB_NAVY, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG, pad=(28, 28, 45, 45))
        write_cell(t_sign.rows[1].cells[i], "\n日期：2026 /    /    ", size=8.5, color=RGB_MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, pad=(28, 28, 45, 45))
    set_row_cant_split(t_sign.rows[1])
    fix_table_layout(t_sign, [4.6, 4.6, 4.6, 4.6])

    v2_path = os.path.join(OUT_DIR, "原料車未卸完離廠_發生原因處理與防範_2頁報告_v2.docx")
    doc.save(v2_path)
    try:
        doc.save(OUT_DOCX)
    except PermissionError:
        pass
    print("GENERATED_DOCX:", v2_path)


if __name__ == "__main__":
    build_report()
