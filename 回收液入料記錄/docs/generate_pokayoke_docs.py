# -*- coding: utf-8 -*-
"""
產生兩份廠內防呆正式文件（固定欄寬防爆版 + 整合半夜放櫃與守衛零系統操作流程）：
1. 原料車未卸完離廠_8D異常檢討與矯正預防措施報告.docx
2. 原料車進廠卸料與放行防呆檢核表_一頁式表單.docx
"""

import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

OUT_DIR = os.path.dirname(os.path.abspath(__file__))

# 色彩規範
HEX_PRIMARY = "036EB8"      # 企業主藍
HEX_DARK = "1B365D"         # 深海軍藍
HEX_ACCENT = "FD7924"       # 企業橘
HEX_RED = "C0392B"          # 警戒紅
HEX_GREEN = "1E8449"        # 合格綠
HEX_RED_BG = "FDEDEC"       # 淺紅底
HEX_BLUE_BG = "EAF3FA"      # 淺藍底
HEX_GREEN_BG = "EAFAF1"     # 淺綠底
HEX_ORANGE_BG = "FEF5E7"    # 淺橘底
HEX_GRAY_BG = "F4F6F7"      # 淺灰底
HEX_BORDER = "BDC3C7"       # 表格框線

RGB_PRIMARY = RGBColor(0x03, 0x6E, 0xB8)
RGB_DARK = RGBColor(0x1B, 0x36, 0x5D)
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
    """強制鎖定表格總寬度、fixed layout 與精確 tblGrid，杜絕任何爆版或左偏"""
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

    # 重建 tblGrid
    for old_grid in table._tbl.findall(qn("w:tblGrid")):
        table._tbl.remove(old_grid)
    tblGrid = OxmlElement("w:tblGrid")
    for w_dxa in dxa_list:
        gc = OxmlElement("w:gridCol")
        gc.set(qn("w:w"), str(w_dxa))
        tblGrid.append(gc)
    tblPr.addnext(tblGrid)

    # 為每個未合併列套用精確 tcW
    for row in table.rows:
        seen = set()
        for c_idx, cell in enumerate(row.cells):
            if id(cell._tc) in seen:
                continue
            seen.add(id(cell._tc))
            # 計算跨欄寬度
            tcPr = cell._tc.get_or_add_tcPr()
            gs = tcPr.find(qn("w:gridSpan"))
            span = int(gs.get(qn("w:val"))) if gs is not None else 1
            w_sum = sum(dxa_list[c_idx : c_idx + span])
            set_tc_width_dxa(cell, w_sum)


def set_font(run, name="微軟正黑體", size=10, bold=False, color=RGB_TEXT):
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
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)
    rFonts.set(qn("w:eastAsia"), name)
    rFonts.set(qn("w:cs"), name)


def set_cell_shading(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn("w:shd")):
        tcPr.remove(old)
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    tcPr.append(shd)


def set_cell_margins(cell, top=50, bottom=50, left=80, right=80):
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
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def set_cell_borders(cell, color=HEX_RED, sz="12"):
    tcPr = cell._tc.get_or_add_tcPr()
    for old in tcPr.findall(qn("w:tcBorders")):
        tcPr.remove(old)
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(borders)


def set_row_cant_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def set_row_header(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def write_cell(cell, text, size=9.5, bold=False, color=RGB_TEXT, align=WD_ALIGN_PARAGRAPH.LEFT, bg=None, pad=(50, 50, 80, 80)):
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_margins(cell, *pad)
    if bg:
        set_cell_shading(cell, bg)
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.space_before = Pt(0.5)
    p.paragraph_format.space_after = Pt(0.5)
    p.paragraph_format.line_spacing = 1.12
    run = p.add_run(text)
    set_font(run, size=size, bold=bold, color=color)
    return p


def add_section_banner(doc, title, width_cm=17.6, bg=HEX_PRIMARY):
    tbl = doc.add_table(rows=1, cols=1)
    cell = tbl.cell(0, 0)
    set_cell_shading(cell, bg)
    set_cell_margins(cell, top=65, bottom=65, left=120, right=120)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.keep_with_next = True
    set_font(p.add_run(title), size=11, bold=True, color=RGB_WHITE)
    fix_table_layout(tbl, [width_cm])
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(3)
    sp.paragraph_format.line_spacing = Pt(3)


def add_body_p(doc, text, size=9.5, bold=False, color=RGB_TEXT, space_after=3, indent=0):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.22
    if indent:
        p.paragraph_format.left_indent = Cm(indent)
    set_font(p.add_run(text), size=size, bold=bold, color=color)
    return p


def build_8d_report():
    doc = Document()
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(1.5)
        sec.bottom_margin = Cm(1.5)
        sec.left_margin = Cm(1.7)
        sec.right_margin = Cm(1.7)

    W = 17.6

    # 頂部標題區
    t_head = doc.add_table(rows=2, cols=1)
    c0, c1 = t_head.cell(0, 0), t_head.cell(1, 0)
    set_cell_shading(c0, HEX_DARK)
    set_cell_margins(c0, top=110, bottom=90, left=150, right=150)
    p0 = c0.paragraphs[0]
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_after = Pt(2)
    set_font(p0.add_run("8D 異常檢討與矯正預防措施報告"), size=16, bold=True, color=RGB_WHITE)
    p0b = c0.add_paragraph()
    p0b.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0b.paragraph_format.space_after = Pt(0)
    set_font(p0b.add_run("事件主題：原料槽車跨夜未卸完即離廠，且地磅與守衛皆未攔截之重大缺失檢討"), size=10.5, color=RGBColor(0xD6, 0xEA, 0xF8))

    set_cell_shading(c1, HEX_ACCENT)
    set_cell_margins(c1, top=18, bottom=18, left=150, right=150)
    c1.paragraphs[0].paragraph_format.space_after = Pt(0)
    fix_table_layout(t_head, [W])

    add_body_p(doc, "", space_after=2)

    # 基本資料表
    meta = doc.add_table(rows=3, cols=4)
    set_table_borders(meta)
    meta_rows = [
        ("報告編號", "CAR-2026-1203-01（可自行編碼）", "發生日期", "2026 年 12 月 02–03 日"),
        ("責任單位", "製程現場 / 地磅室 / 守衛室", "事件等級", "■ 重大缺失（廠內料帳與放行管制失效）"),
        ("涉事車號／品名", "車號：＿＿＿＿＿  品名：＿＿＿＿＿", "提報人／日期", "＿＿＿＿＿＿ ／ 2026/12/03"),
    ]
    for r_idx, row_vals in enumerate(meta_rows):
        set_row_cant_split(meta.rows[r_idx])
        for c_idx, val in enumerate(row_vals):
            is_label = c_idx in (0, 2)
            write_cell(
                meta.rows[r_idx].cells[c_idx],
                val,
                size=9.5,
                bold=is_label or (r_idx == 1 and c_idx == 3),
                color=RGB_RED if (r_idx == 1 and c_idx == 3) else (RGB_DARK if is_label else RGB_TEXT),
                bg=HEX_BLUE_BG if is_label else None,
            )
    fix_table_layout(meta, [3.2, 5.6, 3.2, 5.6])

    add_body_p(doc, "", space_after=3)

    # D1
    add_section_banner(doc, "D1. 跨部門改善小組（Team Formation）")
    t_d1 = doc.add_table(rows=5, cols=4)
    set_table_borders(t_d1)
    set_row_header(t_d1.rows[0])
    for i, h in enumerate(["角色", "部門", "姓名（請填入）", "職責分工"]):
        write_cell(t_d1.rows[0].cells[i], h, size=9.5, bold=True, color=RGB_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG)
    d1_data = [
        ("組長（主辦）", "製造／製程部", "＿＿＿＿＿＿", "統籌異常調查、現場卸料 SOP 修訂、氣壓鎖／鑰匙管制與現場藍聯簽發"),
        ("成員", "資材／地磅室", "＿＿＿＿＿＿", "建立淨重誤差與空重 (TARE) 紅線攔截機制、地磅綠聯簽發與半夜放櫃補登"),
        ("成員", "總務／守衛室", "＿＿＿＿＿＿", "落實守衛零系統操作「藍綠雙聯收票制」（少一聯嚴禁開柵欄）與放櫃單據箱"),
        ("成員（數位支援）", "數位轉型／資訊", "＿＿＿＿＿＿", "視需求擴充「回收液入料記錄」系統支援現場／地磅雙軌並行驗算"),
    ]
    for r_i, r_vals in enumerate(d1_data, start=1):
        set_row_cant_split(t_d1.rows[r_i])
        for c_i, val in enumerate(r_vals):
            write_cell(t_d1.rows[r_i].cells[c_i], val, size=9.2, align=WD_ALIGN_PARAGRAPH.CENTER if c_i < 3 else WD_ALIGN_PARAGRAPH.LEFT)
    fix_table_layout(t_d1, [3.2, 3.2, 3.2, 8.0])

    add_body_p(doc, "", space_after=3)

    # D2
    add_section_banner(doc, "D2. 問題描述（Problem Description — 5W2H）")
    t_d2 = doc.add_table(rows=6, cols=2)
    set_table_borders(t_d2)
    d2_rows = [
        ("What（發生何事）", "一台原料槽車未確認是否已完全卸料，即由司機駛離卸料區並順利通過地磅與大門守衛出廠。"),
        ("When（發生時間）", "前一日晚間進廠（含跨夜／半夜放櫃情境），隔日早班交接後未確認卸畢即放行離廠。"),
        ("Where（發生地點）", "廠內原料卸料區 → 廠區地磅室 → 大門守衛室（連續三道防線皆未攔截）。"),
        ("Who（涉及人員）", "夜班／早班現場操作員、地磅室過磅人員、大門守衛人員、原料槽車司機。"),
        ("How Much（影響評估）", "1. 原料實收數量短少（未卸完原料被載回，造成帳料嚴重差異與財務損失）；\n2. 槽車未確認殘液與關閥狀態即移動，衍生廠區行車與化學品洩漏工安風險；\n3. 暴露跨班交接、半夜放櫃並行作業、地磅比對與大門放行防線同步失靈。"),
        ("異常經過摘要", "昨晚進廠之原料車跨夜停放，今早接班人員未實地確認儲槽液位增量及槽車是否卸空即口頭放行；車輛行經地磅時，地磅人員未察覺淨重嚴重短少或出廠空重過高；隨後行經大門時，守衛亦未核出異常即開啟柵欄放行。"),
    ]
    for r_i, (k, v) in enumerate(d2_rows):
        set_row_cant_split(t_d2.rows[r_i])
        write_cell(t_d2.rows[r_i].cells[0], k, size=9.2, bold=True, color=RGB_DARK, bg=HEX_BLUE_BG)
        write_cell(t_d2.rows[r_i].cells[1], v, size=9.2)
    fix_table_layout(t_d2, [3.4, 14.2])

    add_body_p(doc, "", space_after=3)

    # D3
    add_section_banner(doc, "D3. 緊急圍堵措施（Interim Containment Actions — 24 小時內執行）", bg=HEX_RED)
    for item in [
        "1. 【立即追回與盤點】第一時間聯繫供應商與司機確認車上殘餘原料去向，安排折返補卸或依實測重量辦理扣款，並核對接收儲槽實際液位與帳面庫存。",
        "2. 【即刻啟用物理鎖定】一般進廠車接管前收繳「車鑰匙」上鎖保管；「半夜放櫃（車頭已離場）」尾車則由夜班直接於尾車前端加鎖「氣壓煞車接頭鎖（Gladhand Lock）」並掛紅牌。",
        "3. 【即刻啟用防呆檢核表與藍綠雙章／雙聯】列印附件《原料槽車進廠卸料與出廠放行防呆檢核表》，現場與地磅各自獨立查核並蓋章／發聯，守衛只認「現場＋地磅」兩要件齊全才開柵欄。",
        "4. 【清查近 30 日跨夜／放櫃紀錄】資材單位立即回溯近 30 天所有跨夜車與半夜放櫃之出廠空重與送貨單重比對，確認無其他潛在短少。",
    ]:
        add_body_p(doc, item, size=9.3, space_after=2.5, indent=0.2)

    add_body_p(doc, "", space_after=2)

    # D4
    add_section_banner(doc, "D4. 根本原因分析（Root Cause Analysis — 四層防線失效矩陣）")
    t_d4 = doc.add_table(rows=5, cols=4)
    set_table_borders(t_d4)
    set_row_header(t_d4.rows[0])
    for i, h in enumerate(["失效關卡", "表面現象", "直接原因", "根本原因（制度／防呆缺失）"]):
        write_cell(t_d4.rows[0].cells[i], h, size=9.3, bold=True, color=RGB_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG)
    d4_data = [
        ("第一道\n現場卸料與交班", "早班未確認卸完就讓司機移車", "跨班交接未明確標示未卸完，早班憑印象以為夜班已卸畢", "1. 缺乏跨夜／放櫃紅牌強制警示；\n2. 未強制要求以「儲槽液位增量＋槽車歸零」量化確認與第二人雙簽。"),
        ("第二道\n車輛物理管制", "司機未獲正式放行即能將車開走／拉走", "司機保有車鑰匙；半夜放櫃尾車無物理鎖定，隔日車頭可直接勾走", "未區分一般車（收鑰匙）與半夜放櫃（鎖氣壓煞車接頭 Gladhand Lock），完全依賴口頭通知。"),
        ("第三道\n地磅出廠過磅", "未卸完車輛過磅竟未被攔下", "地磅未比對淨重差異或標準空重；半夜放櫃早上與現場並行作業易漏核", "1. 未設定「淨重短少 > 200 kg」與「出廠空重 > 標準空重 + 300 kg」雙紅線；\n2. 缺乏半夜放櫃「空重 (TARE) 比對」機制。"),
        ("第四道\n守衛大門放行", "守衛核對時未發現異常即開柵欄", "守衛不會操作系統亦難以人工判斷複雜單據數字，憑經驗開門", "放行規則過於複雜，未設計成守衛「零系統操作、只認藍綠雙聯／雙章」之防呆收票機制。"),
    ]
    for r_i, r_vals in enumerate(d4_data, start=1):
        set_row_cant_split(t_d4.rows[r_i])
        for c_i, val in enumerate(r_vals):
            write_cell(
                t_d4.rows[r_i].cells[c_i],
                val,
                size=9.0,
                bold=(c_i == 0),
                color=RGB_RED if c_i == 0 else RGB_TEXT,
                align=WD_ALIGN_PARAGRAPH.CENTER if c_i == 0 else WD_ALIGN_PARAGRAPH.LEFT,
                bg=HEX_RED_BG if c_i == 0 else None,
            )
    fix_table_layout(t_d4, [2.6, 4.2, 5.2, 5.6])

    add_body_p(doc, "", space_after=3)

    # D5
    add_section_banner(doc, "D5. 永久性矯正與防呆措施（支援一般車與半夜放櫃並行作業）")
    t_d5 = doc.add_table(rows=6, cols=5)
    set_table_borders(t_d5)
    set_row_header(t_d5.rows[0])
    for i, h in enumerate(["防呆層級", "具體矯正與防呆措施", "權責單位", "預計完成日", "防呆類型"]):
        write_cell(t_d5.rows[0].cells[i], h, size=9.0, bold=True, color=RGB_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG)
    d5_data = [
        ("1. 物理鎖定\n（現場／夜班）", "一般車接管前收繳「車鑰匙」上鎖；「半夜放櫃」尾車停妥後即加鎖「氣壓煞車接頭鎖 (Gladhand Lock)」＋掛紅牌。唯有現場量化確認卸畢並雙簽，始得開鎖放行。", "製造／製程部", "即日起實施\n（採購氣壓鎖）", "物理防呆\n（沒解鎖拉不動）"),
        ("2. 雙軌並行\n（不卡產線）", "半夜放櫃紙本送貨單由守衛直接投入警衛室「放櫃單據箱」（守衛免操作系統）。隔早地磅取單補登、現場照常開卸，兩邊並行互不等待，各自核發專屬放行憑證。", "製程／地磅／守衛", "即日起實施", "並行防呆\n（互不卡關）"),
        ("3. 雙重重量紅線\n（地磅）", "① 一般車：實收淨重與送貨單短少 > 200 kg（或 > 1%）即攔停；\n② 半夜放櫃無進廠毛重者：比對「出廠實測重 vs. (車頭重 + 尾車/槽櫃標準空重 TARE)」，多出 > 300 kg 即判定疑似未卸完攔停，扣留不發地磅綠章／綠聯。", "資材／地磅室", "即日起實施", "數值硬攔截\n（空重＋淨重）"),
        ("4. 零思考放行\n（大門守衛）", "守衛完全免操作系統、免算重量，只執行唯一鐵律：出廠必須同時收回「現場卸畢藍章／藍聯」＋「地磅合格綠章／綠聯」兩要件，少一項一律不開柵欄。", "總務／守衛室", "即日起實施", "視覺收票防呆\n（零操作門檻）"),
        ("5. 數位連動\n（PWA 雲端）", "於現有「回收液入料記錄 (Cloudflare D1)」保留現場入料前後拍照與液位紀錄，並可視需求擴充地磅空重 (TARE) 資料庫自動驗算告警。", "數位轉型／製程", "中長期優化", "系統輔助稽核"),
    ]
    for r_i, r_vals in enumerate(d5_data, start=1):
        set_row_cant_split(t_d5.rows[r_i])
        for c_i, val in enumerate(r_vals):
            write_cell(
                t_d5.rows[r_i].cells[c_i],
                val,
                size=8.8,
                bold=(c_i == 0),
                align=WD_ALIGN_PARAGRAPH.CENTER if c_i != 1 else WD_ALIGN_PARAGRAPH.LEFT,
                bg=HEX_BLUE_BG if c_i == 0 else None,
            )
    fix_table_layout(t_d5, [2.4, 6.8, 2.6, 2.6, 3.2])

    add_body_p(doc, "", space_after=3)

    # D6 & D7
    add_section_banner(doc, "D6. 成效驗證指標（Verification）與 D7. 水平展開防再發（Prevention）")
    t_d67 = doc.add_table(rows=4, cols=2)
    set_table_borders(t_d67)
    d67_rows = [
        ("D6 成效驗證方式\n（連續稽核 30 天）", "1. 連續 30 天 100% 稽核守衛室收單箱之《防呆檢核表》：確認現場雙簽、地磅紅框手算（或 TARE 空重比對）與藍／綠章完整率達 100%；\n2. 主管每週實施 1 次「無預警測試」（缺藍章或缺綠章），驗證大門守衛實際攔截率 100%；\n3. 連續 3 個月原料車未卸完離廠件數 = 0 件。"),
        ("D7 SOP 與表單標準化", "修訂《原料槽車進廠卸料作業標準書 (SOP)》、《地磅過磅管理辦法》與《守衛大門放行規定》，納入半夜放櫃氣壓鎖、TARE 空重比對與藍綠雙章收票規定。"),
        ("D7 水平展開範圍", "同步展開至全廠所有液體槽車、ISO Tank 放櫃（含 IPA、CPN、NMP、PMA、回收液與廢液車）及各廠區。"),
        ("D7 教育訓練與宣導", "於 2026/12/07 前完成三班現場人員、地磅人員及外包守衛之案例宣導與新表單演練（可同步上架至廠內 edu-video-pwa 平台留存紀錄）。"),
    ]
    for r_i, (k, v) in enumerate(d67_rows):
        set_row_cant_split(t_d67.rows[r_i])
        write_cell(t_d67.rows[r_i].cells[0], k, size=9.0, bold=True, color=RGB_DARK, bg=HEX_BLUE_BG)
        write_cell(t_d67.rows[r_i].cells[1], v, size=9.0)
    fix_table_layout(t_d67, [3.6, 14.0])

    add_body_p(doc, "", space_after=3)

    # D8 簽核
    add_section_banner(doc, "D8. 結案審查與主管簽核（Closure & Approval）")
    t_d8 = doc.add_table(rows=2, cols=4)
    set_table_borders(t_d8)
    for i, h in enumerate(["承辦／提報人", "製程主管審核", "資材／總務會簽", "廠長／最高主管核准"]):
        write_cell(t_d8.rows[0].cells[i], h, size=9.3, bold=True, color=RGB_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG)
        write_cell(t_d8.rows[1].cells[i], "\n\n日期：2026 /    /    ", size=8.8, color=RGB_MUTED, align=WD_ALIGN_PARAGRAPH.CENTER)
    set_row_cant_split(t_d8.rows[1])
    fix_table_layout(t_d8, [4.4, 4.4, 4.4, 4.4])

    out_path = os.path.join(OUT_DIR, "原料車未卸完離廠_8D異常檢討與矯正預防措施報告.docx")
    doc.save(out_path)
    return out_path


def build_one_page_checklist():
    """產生嚴格對齊、固定欄寬、精準 1 頁 A4 的《原料槽車進廠卸料與出廠放行防呆檢核表》"""
    doc = Document()
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(0.7)
        sec.bottom_margin = Cm(0.7)
        sec.left_margin = Cm(1.0)
        sec.right_margin = Cm(1.0)

    W = 19.0  # 21.0 - 1.0 - 1.0

    def add_tiny_gap(pt=2.5):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = Pt(pt)
        set_font(p.add_run(""), size=2)

    # 標題橫幅（固定 19.0 cm）
    t_title = doc.add_table(rows=1, cols=2)
    c_l, c_r = t_title.cell(0, 0), t_title.cell(0, 1)
    set_cell_shading(c_l, HEX_DARK)
    set_cell_shading(c_r, HEX_RED)
    set_cell_margins(c_l, top=42, bottom=42, left=100, right=80)
    set_cell_margins(c_r, top=42, bottom=42, left=60, right=60)
    p_l = c_l.paragraphs[0]
    p_l.paragraph_format.space_after = Pt(1)
    set_font(p_l.add_run("原料槽車／放櫃進廠卸料與出廠放行防呆檢核表"), size=12.2, bold=True, color=RGB_WHITE)
    p_l2 = c_l.add_paragraph()
    p_l2.paragraph_format.space_after = Pt(0)
    set_font(p_l2.add_run("【一車一單｜支援一般車＆半夜放櫃並行】現場藍章 ＋ 地磅綠章 齊全始准大門放行"), size=8.0, color=RGBColor(0xD6, 0xEA, 0xF8))

    p_r = c_r.paragraphs[0]
    p_r.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_r.paragraph_format.space_after = Pt(1)
    set_font(p_r.add_run("缺一章禁止開門"), size=10.0, bold=True, color=RGB_WHITE)
    p_r2 = c_r.paragraphs[0]
    p_r2 = c_r.add_paragraph()
    p_r2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_r2.paragraph_format.space_after = Pt(0)
    set_font(p_r2.add_run("表單編號：FM-UL-001 (Rev.2)"), size=7.5, color=RGB_WHITE)
    fix_table_layout(t_title, [14.0, 5.0])

    add_tiny_gap(3)

    # 基本資料表（固定 19.0 cm）
    t_info = doc.add_table(rows=3, cols=4)
    set_table_borders(t_info)
    info_rows = [
        ("進廠日期／時間", "2026 /    /      (   :   )", "車牌／櫃號", "＿＿＿＿＿＿＿（尾車／槽櫃號）"),
        ("原料品名／批號", "＿＿＿＿＿＿ ／ ＿＿＿＿＿", "送貨單標示淨重", "＿＿＿＿＿＿＿ kg"),
        ("★ 進廠型態", "□ 一般當日車　□ 跨夜／半夜放櫃（尾車須上氣壓鎖＋掛紅牌）", "指定接收儲槽", "槽號：＿＿＿＿（開單人：＿＿＿）"),
    ]
    for r_i, vals in enumerate(info_rows):
        set_row_cant_split(t_info.rows[r_i])
        for c_i, val in enumerate(vals):
            is_lbl = c_i in (0, 2)
            is_hi = (r_i == 2 and c_i in (0, 1))
            write_cell(
                t_info.rows[r_i].cells[c_i],
                val,
                size=8.2,
                bold=is_lbl or is_hi,
                color=RGB_RED if is_hi else (RGB_DARK if is_lbl else RGB_TEXT),
                bg=HEX_RED_BG if is_hi else (HEX_BLUE_BG if is_lbl else None),
                pad=(26, 26, 65, 65),
            )
    fix_table_layout(t_info, [2.8, 7.2, 2.9, 6.1])

    def add_gate_bar(title, bg=HEX_PRIMARY):
        add_tiny_gap(3)
        t = doc.add_table(rows=1, cols=1)
        c = t.cell(0, 0)
        set_cell_shading(c, bg)
        set_cell_margins(c, top=28, bottom=28, left=90, right=90)
        p = c.paragraphs[0]
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        set_font(p.add_run(title), size=9.1, bold=True, color=RGB_WHITE)
        fix_table_layout(t, [W])

    # 關卡一：現場卸料（獨立並行，不必等地磅先建檔）
    add_gate_bar("【關卡一】現場卸料與物理鎖定確認（製程現場填寫；可與地磅並行作業，未雙簽禁開鎖！）", bg=HEX_PRIMARY)
    t_g1 = doc.add_table(rows=6, cols=3)
    set_table_borders(t_g1)
    for i, h in enumerate(["查核項目", "查核內容與量化紀錄（請逐項勾選並填寫數據）", "執行／確認簽章"]):
        write_cell(t_g1.rows[0].cells[i], h, size=8.3, bold=True, color=RGB_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_GRAY_BG, pad=(24, 24, 50, 50))
    g1_rows = [
        ("1. 物理防呆鎖定\n（依車種擇一）", "□ 一般車：接管前收繳司機「車鑰匙」上鎖保管\n□ 半夜放櫃：尾車前端已上「氣壓煞車接頭鎖」＋掛「未卸畢紅牌」", "上鎖／解鎖人：\n＿＿＿（  :  ）"),
        ("2. 跨班交接狀態\n（無跨班免填）", "□ 本車跨夜／跨班停放（交班時狀態：□ 尚未開卸  □ 卸料中約＿＿%  □ 停泵待確認）\n※ 接班人員必須實測下列第 3、4 項確認卸空，嚴禁憑口頭印象放行！", "交／接班簽名：\n＿＿＿／＿＿＿"),
        ("3. 儲槽液位量化\n（比對增量）", "卸前液位：＿＿＿＿（% / mm）　卸後液位：＿＿＿＿（% / mm）\n實際液位增量換算約：＿＿＿＿ 公噸（□ 與送貨單重相符  □ 異常停放）", "□ 照片已上傳\n（入料前＋後）"),
        ("4. 槽車卸空目視\n（歸零確認）", "□ 槽車液位計／壓力錶歸零確認　□ 底部閥門／殘液排放確認已卸空\n□ 卸料軟管已拆離、盲板／閥蓋復歸、接地線已拆除、四周無洩漏", "檢查時間：\n   :   "),
        ("5. 現場放行雙簽\n（蓋藍色卸畢章）", "本人已實地確認該車原料「已完全卸畢」，解除鑰匙／氣壓鎖，准移往地磅過空重。", "操作員：＿＿＿＿\n覆核人：＿＿＿＿"),
    ]
    for r_i, vals in enumerate(g1_rows, start=1):
        set_row_cant_split(t_g1.rows[r_i])
        for c_i, val in enumerate(vals):
            write_cell(t_g1.rows[r_i].cells[c_i], val, size=8.1, bold=(c_i == 0), color=RGB_DARK if c_i == 0 else RGB_TEXT, pad=(24, 24, 60, 60))
    fix_table_layout(t_g1, [3.1, 12.1, 3.8])

    # 關卡二：地磅重量硬比對（支援一般車淨重比對 ＋ 半夜放櫃空重 TARE 比對）
    add_gate_bar("【關卡二】地磅出廠過磅與雙紅線比對（地磅室填寫；一般車看淨重、半夜放櫃看空重 TARE！）", bg=HEX_RED)
    t_g2 = doc.add_table(rows=4, cols=4)
    set_table_borders(t_g2)
    g2_rows = [
        ("① 進廠毛重 (A)", "＿＿＿＿＿ kg（□ 半夜放櫃無毛重免填）", "② 出廠空重 (B)", "＿＿＿＿＿ kg"),
        ("③ 實收淨重 (A−B)", "＿＿＿＿＿ kg（一般車必填）", "④ 送貨單淨重 (C)", "＿＿＿＿＿ kg（依送貨單）"),
    ]
    for r_i, vals in enumerate(g2_rows):
        set_row_cant_split(t_g2.rows[r_i])
        for c_i, val in enumerate(vals):
            is_lbl = c_i in (0, 2)
            write_cell(t_g2.rows[r_i].cells[c_i], val, size=8.2, bold=is_lbl, color=RGB_DARK if is_lbl else RGB_TEXT, bg=HEX_GRAY_BG if is_lbl else None, pad=(26, 26, 60, 60))

    c_alert = t_g2.rows[2].cells[0].merge(t_g2.rows[2].cells[3])
    set_row_cant_split(t_g2.rows[2])
    set_cell_borders(c_alert, color=HEX_RED, sz="12")
    write_cell(
        c_alert,
        "★【強制手算紅框】一般車淨重差 (③−④) = ＿＿＿＿ kg ｜ 放櫃空重比對：車頭＋尾車標準空重(TARE) = ＿＿＿＿ kg（本次多出 ＿＿＿ kg）\n"
        "※ 紅線門檻：淨重短少 > 200 kg（或 > 1%）或 出廠實測重高於標準空重 > 300 kg → 判定「疑似未卸完」，禁止蓋綠章並通報製程主管！",
        size=8.0,
        bold=True,
        color=RGB_RED,
        bg=HEX_RED_BG,
        pad=(30, 30, 65, 65),
    )

    c_j1 = t_g2.rows[3].cells[0].merge(t_g2.rows[3].cells[2])
    c_j2 = t_g2.rows[3].cells[3]
    set_row_cant_split(t_g2.rows[3])
    write_cell(
        c_j1,
        "地磅判定： □ 合格（淨重／空重皆在公差內 → 蓋「綠色合格章」准往大門）\n"
        "　　　　　 □ 異常攔截（超標 → 蓋「紅色禁出章」並通報製程主管：＿＿＿＿＿）",
        size=8.1,
        bold=True,
        bg=HEX_GREEN_BG,
        pad=(26, 26, 60, 60),
    )
    write_cell(c_j2, "地磅員簽名／綠章：\n＿＿＿＿＿（  :  ）", size=8.1, align=WD_ALIGN_PARAGRAPH.CENTER, pad=(26, 26, 40, 40))
    fix_table_layout(t_g2, [3.3, 6.2, 3.3, 6.2])

    # 關卡三：守衛大門放行（守衛零系統操作、只認藍綠雙章收票！）
    add_gate_bar("【關卡三】大門守衛放行核收（守衛免操作系統、免算重量：只認「藍章＋綠章」收單開門！）", bg=HEX_DARK)
    t_g3 = doc.add_table(rows=3, cols=3)
    set_table_borders(t_g3)
    for r_i in range(3):
        set_row_cant_split(t_g3.rows[r_i])

    write_cell(
        t_g3.rows[0].cells[0],
        "守衛放行鐵律（兩項全齊才可開柵欄，缺一項一律攔停，嚴禁採信司機口頭說詞）：\n"
        "  □ 1. 關卡一已有「現場雙簽／藍色卸畢章」　　□ 2. 關卡二已有「地磅紅框數字＋綠色合格章」\n"
        "  □ 3. 本單車號／櫃號與實車相符（回收本單直接投入警衛室收單箱，供每日稽核）",
        size=8.1,
        pad=(26, 26, 60, 60),
    )
    write_cell(t_g3.rows[0].cells[1], "大門判定：\n□ 雙章齊全放行\n□ 缺章攔停通報", size=8.1, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, bg=HEX_ORANGE_BG, pad=(26, 26, 30, 30))
    write_cell(t_g3.rows[0].cells[2], "實際出廠時間：\n\n   :   ", size=8.1, align=WD_ALIGN_PARAGRAPH.CENTER, pad=(26, 26, 30, 30))

    c_note = t_g3.rows[1].cells[0].merge(t_g3.rows[1].cells[2])
    write_cell(
        c_note,
        "★ 異常處理：若發現缺現場藍章、缺地磅綠章、或蓋有「紅色禁出章」，守衛嚴禁開啟柵欄，並立即通知中控室／地磅室處理。",
        size=8.0,
        bold=True,
        color=RGB_RED,
        bg=HEX_RED_BG,
        pad=(24, 24, 60, 60),
    )

    c_s1 = t_g3.rows[2].cells[0]
    c_s2 = t_g3.rows[2].cells[1].merge(t_g3.rows[2].cells[2])
    write_cell(c_s1, "異常攔停備註：＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿", size=8.0, color=RGB_MUTED, pad=(26, 26, 60, 60))
    write_cell(c_s2, "當班守衛簽名：＿＿＿＿＿＿＿", size=8.2, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, pad=(26, 26, 40, 40))
    fix_table_layout(t_g3, [12.4, 3.4, 3.2])

    out_path = os.path.join(OUT_DIR, "原料車進廠卸料與放行防呆檢核表_一頁式表單_v2.docx")
    doc.save(out_path)
    # 若原檔未被 Word 鎖定，同步更新原檔
    orig_path = os.path.join(OUT_DIR, "原料車進廠卸料與放行防呆檢核表_一頁式表單.docx")
    try:
        doc.save(orig_path)
    except PermissionError:
        pass
    return out_path


if __name__ == "__main__":
    p1 = build_8d_report()
    p2 = build_one_page_checklist()
    print("GENERATED:", p1)
    print("GENERATED:", p2)
