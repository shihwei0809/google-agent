# -*- coding: utf-8 -*-
import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

BASE_DIR = r"d:\GOOGLE ANGET\教育訓練教材\呼吸閥教育訓練"
IMG_DIR = os.path.join(BASE_DIR, "images")
OUT_DOCX = os.path.join(BASE_DIR, "儲槽呼吸閥_PVRV_教育訓練講義與測驗卷.docx")

FONT_NAME = "微軟正黑體"
NAVY = RGBColor(0x0F, 0x34, 0x60)
BLUE = RGBColor(0x1D, 0x5B, 0x99)
DARK = RGBColor(0x1E, 0x29, 0x3B)
MUTED = RGBColor(0x47, 0x55, 0x69)
RED = RGBColor(0xB9, 0x1C, 0x1C)
GREEN = RGBColor(0x15, 0x80, 0x3D)


def set_cell_shading(cell, fill_hex):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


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


def format_run(run, size=11, bold=False, color=DARK):
    run.font.name = FONT_NAME
    run._element.rPr.rFonts.set(qn('w:eastAsia'), FONT_NAME)
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = color


def add_heading_styled(doc, text, level=1):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14 if level == 1 else 10)
    p.paragraph_format.space_after = Pt(6)
    run = p.add_run(text)
    format_run(run, size=15 if level == 1 else 12.5, bold=True, color=NAVY if level == 1 else BLUE)
    if level == 1:
        pBdr = parse_xml(f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="10" w:space="3" w:color="1D5B99"/></w:pBdr>')
        p._p.get_or_add_pPr().append(pBdr)
    return p


def add_body(doc, text, bold_prefix=None, space_after=5):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.25
    if bold_prefix:
        r0 = p.add_run(bold_prefix)
        format_run(r0, 10.5, True, NAVY)
    r1 = p.add_run(text)
    format_run(r1, 10.5, False, DARK)
    return p


def add_styled_table(doc, headers, rows, col_widths=None):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(table)

    # Header row
    hdr_cells = table.rows[0].cells
    for i, h in enumerate(headers):
        set_cell_shading(hdr_cells[i], "0F3460")
        hdr_cells[i].vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = hdr_cells[i].paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h)
        format_run(r, 10, True, RGBColor(0xFF, 0xFF, 0xFF))

    # Data rows
    for r_idx, r_data in enumerate(rows):
        row_cells = table.rows[r_idx + 1].cells
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(r_data):
            set_cell_shading(row_cells[c_idx], bg)
            row_cells[c_idx].vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = row_cells[c_idx].paragraphs[0]
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(3)
            r = p.add_run(val)
            format_run(r, 9.5, bold=(c_idx == 0), color=NAVY if c_idx == 0 else DARK)

    if col_widths:
        for row in table.rows:
            for i, w in enumerate(col_widths):
                row.cells[i].width = Inches(w)
    return table


def build():
    doc = Document()

    # Page margins
    for sec in doc.sections:
        sec.top_margin = Inches(0.8)
        sec.bottom_margin = Inches(0.8)
        sec.left_margin = Inches(0.85)
        sec.right_margin = Inches(0.85)

    # Set default Normal style font
    normal = doc.styles['Normal']
    normal.font.name = FONT_NAME
    normal._element.rPr.rFonts.set(qn('w:eastAsia'), FONT_NAME)

    # =========================================================================
    # 封面／標題區
    # =========================================================================
    p_co = doc.add_paragraph()
    p_co.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_co = p_co.add_run("鴻勝化學科技股份有限公司")
    format_run(r_co, 16, True, BLUE)

    p_ti = doc.add_paragraph()
    p_ti.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_ti.paragraph_format.space_before = Pt(6)
    p_ti.paragraph_format.space_after = Pt(6)
    r_ti = p_ti.add_run("儲槽呼吸閥（BV / PVRV）教育訓練講義與測驗卷")
    format_run(r_ti, 20, True, NAVY)

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_after = Pt(12)
    r_sub = p_sub.add_run("課程編號：HS-EDU-PVRV-01　｜　參考規格：第三溶劑精餾及增設槽區（JOB NO. 17036E）\n適用對象：儲槽區操作員、工務保養人員、環安衛（ESH）及製程人員")
    format_run(r_sub, 10, False, MUTED)

    # =========================================================================
    # 一、為什麼儲槽必須安裝呼吸閥？
    # =========================================================================
    add_heading_styled(doc, "一、為什麼常壓儲槽必須安裝呼吸閥（BV）？", 1)
    add_body(doc, "常壓化學品儲槽（API-650）槽壁較薄，正壓耐受有限，負壓耐受更為脆弱（廠內設計正壓 800 mmH2Og，但負壓極限僅 -70 mmH2Og）。呼吸閥（Breathing Valve，簡稱 BV）就像儲槽的雙向安全肺部：")
    add_body(doc, "進料液位上升、日照升溫氣化或氮封異常時，正壓閥盤自動頂開洩壓，防止鼓槽變形或破裂。", "1. 正壓呼出（Pressure Relief）：")
    add_body(doc, "泵浦出料或夜間／驟雨降溫產生真空時，負壓閥盤自動抬起吸氣平衡，防止被大氣壓抽扁。", "2. 負壓吸入（Vacuum Relief）：")
    add_body(doc, "廠內溶劑儲槽（如 CPN）採密閉接管排放（Closed Vent / Pipe-Away），將呼出蒸氣導入尾氣系統，降低 VOCs 逸散。", "3. 密閉接管排放（Closed Vent）：")

    # Insert 2 side-by-side working principle images in a borderless 1x2 table
    img_tbl = doc.add_table(rows=2, cols=2)
    img_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c0, c1 = img_tbl.rows[0].cells
    c0.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    c0.paragraphs[0].add_run().add_picture(os.path.join(IMG_DIR, "pvrv_pressure_out.jpg"), width=Inches(3.15))
    c1.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    c1.paragraphs[0].add_run().add_picture(os.path.join(IMG_DIR, "pvrv_vacuum_in.jpg"), width=Inches(3.15))
    cap0, cap1 = img_tbl.rows[1].cells
    cap0.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(cap0.paragraphs[0].add_run("圖 1-1：正壓呼出示意（進料／升溫洩壓）"), 9, True, BLUE)
    cap1.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(cap1.paragraphs[0].add_run("圖 1-2：負壓吸入示意（出料／降溫吸氣）"), 9, True, BLUE)

    # =========================================================================
    # 二、廠內呼吸閥（BV）實際規格解讀
    # =========================================================================
    add_heading_styled(doc, "二、廠內呼吸閥（BV）實際規格解讀（BV-684 / BV-685）", 1)
    add_styled_table(
        doc,
        ["規格項目", "廠內實際規格", "現場作業與保養重點"],
        [
            ["設備編號 / 槽體", "BV-684（TK-684）、BV-685（TK-685）", "API-650 常壓儲槽（P&ID-684 / 685）"],
            ["口徑與連接法蘭", "2\"（ANSI 150# RF）", "2 吋突面法蘭連接"],
            ["排放型式", "Closed Vent（Pipe-Away：Yes）", "密閉接管排至尾氣系統，須防管路積液產生背壓"],
            ["閥盤與配重型式", "DIAPHRAGM 膜片式＋316L 配重片", "TEFLON 膜片氣密；嚴禁擅自增減 316L 配重片"],
            ["主要材質", "本體/閥盤/閥座/導桿：316L S.S.\n外罩：316 S.S.｜膜片：TEFLON", "耐電子級溶劑腐蝕，維持藥液品質與氣密性"],
            ["介質與操作溫度", "CPN 蒸氣（Vapor），35 ℃", "留意溶劑凝結或殘留造成膜片沾黏"],
            ["正壓（Design / Set）", "800 / 800 mmH2Og（64.8 NM³/hr）", "達 API-650 設計上限時開啟洩壓"],
            ["負壓（Design / Set）", "-70 / -50 mmH2Og（43.8 NM³/hr）", "於 -70 極限前提前於 -50 開啟吸氣保護"],
            ["阻火器壓降限制", "Allowable dP < 25 mmH2O", "定期清潔阻火網／防蟲網，嚴防堵塞"],
        ],
        col_widths=[1.6, 2.3, 2.8],
    )

    p_spec = doc.add_paragraph()
    p_spec.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_spec.paragraph_format.space_before = Pt(8)
    p_spec.add_run().add_picture(os.path.join(IMG_DIR, "spec_bv_684.png"), width=Inches(5.3))
    p_sc = doc.add_paragraph()
    p_sc.alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(p_sc.add_run("圖 2-1：鴻勝化學採購規格書節錄（BV-684 / BV-685）"), 9, True, MUTED)

    # =========================================================================
    # 三、廠內儲槽壓力保護階梯與四閥辨識
    # =========================================================================
    add_heading_styled(doc, "三、廠內儲槽四道壓力保護階梯與閥門辨識", 1)
    add_heading_styled(doc, "3.1 儲槽壓力保護階梯（單位：mmH2O）", 2)
    add_styled_table(
        doc,
        ["壓力基準（mmH2O）", "保護防線 / 設備", "功能與現場意義"],
        [
            ["+1,100 mmH2O", "ERV 緊急排放閥", "火災或失控反應等極端超壓之最後一道大量洩壓防線"],
            ["+800 mmH2Og", "BV 呼吸閥（正壓側）", "儲槽異常超壓保護，採密閉接管排放（316L＋TEFLON 膜片）"],
            ["+500 mmH2O", "PV 氮封排氣閥", "日常微正壓升高時優先排氣調節（現場實際設定值）"],
            ["≥ +40 mmH2O", "作業前／正常微正壓基準", "進／出料作業前必確認 ≥ 40 mmH2O，確保氮封保護有效"],
            ["0 mmH2O", "大氣壓基準線", "低於 0 即進入負壓區，開始承受外部大氣壓縮風險"],
            ["-50 mmH2Og", "BV 呼吸閥（負壓側）", "出料或降溫產生真空時提前開啟吸入，防止槽體抽扁"],
            ["-70 mmH2Og", "API-650 負壓設計極限", "儲槽結構底線！嚴禁因閥盤或阻火網卡死而觸及"],
        ],
        col_widths=[1.5, 2.0, 3.2],
    )

    add_heading_styled(doc, "3.2 廠內四種壓力閥門快速對照", 2)
    add_styled_table(
        doc,
        ["項目", "PV 氮封排氣閥", "BV 呼吸閥", "ERV 緊急排放閥", "PSV 安全洩壓閥"],
        [
            ["範例編號", "PV-680-2 / 681-2", "BV-684 / 685", "槽頂緊急洩壓蓋/閥", "PSV-690 / 693"],
            ["安裝位置", "儲槽氮封尾氣管", "API-650 儲槽頂部", "API-650 儲槽頂部", "液相管線（-15℃ 冰水）"],
            ["構造型式", "先導式膜片調節\n316L BA / Class VI", "重力配重＋TEFLON\n膜片／密閉接管", "大口徑重力配重／鉸鏈", "傳統彈簧式\nASME Sec VIII / UV"],
            ["設定壓力", "+500 mmH2O", "+800 / -50 mmH2Og", "+1,100 mmH2O", "5 kg/cm²g\n（≈50,000 mmH2O）"],
            ["核心職責", "日常穩壓排氣", "正壓防鼓槽、負壓防抽扁", "火災極端大量洩壓", "管線熱膨脹保護（禁混用）"],
        ],
        col_widths=[0.95, 1.45, 1.5, 1.35, 1.45],
    )

    # =========================================================================
    # 四、呼吸閥檢查與保養標準（依 C50110-INV-01-01 2.1版）
    # =========================================================================
    add_heading_styled(doc, "四、呼吸閥定期檢查與保養標準（依 C50110-INV-01-01 2.1 版）", 1)
    add_body(doc, "呼吸閥應於「每半年實施檢查乙次」，依附件 6.2《呼吸閥檢查表》（C50110-INV-01-01(01)）逐項執行（正常打「V」，不正常打「X」並於備註欄說明）。", "5.2.1 檢查週期：")
    add_body(doc, "配重片取出後需「照順序排列」，將每片配重片以「乾布擦拭」，再「依順序裝回」（嚴禁遺漏或擅自增減重量）。", "5.2.2 配重片保養：")
    add_body(doc, "保養復原時，螺絲部份務必「上潤滑油後鎖回」，防止銹蝕咬死。", "5.2.3 螺絲潤滑：")
    add_body(doc, "依附件 6.1《儲槽及週邊設備檢查表》，儲槽氮封壓力錶作業範圍「40～700 mmH2O」為正常作動（作業前必確認 ≥ 40 mmH2O），並同步注意密閉排氣管（Pipe-Away）防積液與 TEFLON 膜片氣密。", "作業前確認與防呆：")

    add_heading_styled(doc, "附件 6.2《呼吸閥檢查表》9 項檢點清單", 2)
    add_styled_table(
        doc,
        ["項次", "檢查項目（C50110-INV-01-01(01)）", "檢點重點分類"],
        [
            ["1", "呼吸閥外表是否完整？", "呼吸閥本體"],
            ["2", "呼吸閥外表是否無油漆剝落及無銹蝕？", "呼吸閥本體"],
            ["3", "呼吸閥配重片是否無氧化？", "配重片組件"],
            ["4", "呼吸閥配重片是否能正常輕易的分開？", "配重片組件"],
            ["5", "呼吸閥呼氣及吸氣過濾網是否清潔？", "過濾與氣道"],
            ["6", "呼吸閥是否能正常作動？", "機構作動"],
            ["7", "消焰口（阻火器）外表是否完整？", "消焰口（阻火器）"],
            ["8", "消焰口外表是否無油漆剝落及無銹蝕？", "消焰口（阻火器）"],
            ["9", "消焰口呼氣及吸氣孔是否清潔無阻塞？", "消焰口（阻火器）"],
        ],
        col_widths=[0.7, 4.3, 1.7],
    )

    p_m = doc.add_paragraph()
    p_m.paragraph_format.space_before = Pt(8)
    p_m.alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(p_m.add_run("💡 記憶口訣：「 40 以上才作業，500 － 800 － 1100 往上排，負 50 提前防抽扁！」"), 11.5, True, RED)

    # =========================================================================
    # 附錄一：學員版隨堂測驗卷（獨立新頁，可直接列印）
    # =========================================================================
    doc.add_page_break()
    p_q_title = doc.add_paragraph()
    p_q_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(p_q_title.add_run("鴻勝化學《儲槽呼吸閥（BV / PVRV）教育訓練》隨堂測驗卷（學員版）"), 15, True, NAVY)

    # Student info bar
    add_styled_table(
        doc,
        ["部門", "姓名", "工號", "測驗日期", "成績（每題 20 分）"],
        [["", "", "", "2026 /     /     ", "          分"]],
        col_widths=[1.3, 1.3, 1.2, 1.5, 1.4],
    )
    doc.add_paragraph()

    qs = [
        ("1.（單選）", "進行儲槽進／出料作業前，現場人員應確認槽頂壓力正常落於多少以上，以確保氮封微正壓保護有效？\n"
                     "    (A) 0 mmH2O　　(B) 10 mmH2O　　(C) 40 mmH2O　　(D) 800 mmH2O　　　　答案：（　　）"),
        ("2.（單選）", "廠內 API-650 儲槽（如 TK-684）負壓設計極限為 -70 mmH2Og，請問 BV-684 呼吸閥的負壓設定開啟壓力為多少？\n"
                     "    (A) -50 mmH2Og　　(B) -70 mmH2Og　　(C) -100 mmH2Og　　(D) -200 mmH2Og　　答案：（　　）"),
        ("3.（單選）", "當儲槽內部壓力由正常值一路異常上升時，廠內三道正壓閥門的正確動作順序為何？\n"
                     "    (A) BV(800) → PV(500) → ERV(1100)　　　(B) PV(500) → BV(800) → ERV(1100)\n"
                     "    (C) ERV(1100) → BV(800) → PV(500)　　　(D) PSV(5 kg/cm²g) → BV(800) → PV(500)　答案：（　　）"),
        ("4.（單選）", "廠內 BV-684 / BV-685 呼吸閥採用何種閥盤型式與密封膜片材質？\n"
                     "    (A) 橡膠 O-ring 彈簧式　　　　　　　　　(B) 鑄鐵硬密封式\n"
                     "    (C) 膜片式（DIAPHRAGM）／TEFLON　　　　(D) 液封水柱式　　　　　　　　　　答案：（　　）"),
        ("5.（是非）", "BV-684 為密閉接管排放型（Closed Vent / Pipe-Away: Yes），因此巡檢時須留意出口排氣管是否積液，以免產生背壓影響正常開啟壓力。\n"
                     "    （請填 ⭕ 或 ❌）　　　　　　　　　　　　　　　　　　　　　　　　　　　答案：（　　）"),
    ]
    for prefix, body in qs:
        add_body(doc, body, bold_prefix=prefix, space_after=14)

    # =========================================================================
    # 附錄二：講師版標準答案與解析（獨立新頁）
    # =========================================================================
    doc.add_page_break()
    p_a_title = doc.add_paragraph()
    p_a_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_run(p_a_title.add_run("附錄二：隨堂測驗標準答案與解析（講師專用）"), 15, True, GREEN)

    add_styled_table(
        doc,
        ["題號", "標準答案", "重點解析"],
        [
            ["第 1 題", "(C) 40 mmH2O", "作業前確認槽頂壓力維持在 +40 mmH2O 以上，確保氮封微正壓保護有效。"],
            ["第 2 題", "(A) -50 mmH2Og", "在觸及 -70 mmH2Og 槽體負壓設計極限前，提前於 -50 mmH2Og 開啟吸氣防止抽扁。"],
            ["第 3 題", "(B) PV(500) → BV(800) → ERV(1100)", "三道正壓防線每階間隔 300 mmH2O，依序負責日常調壓、異常洩壓與緊急洩壓。"],
            ["第 4 題", "(C) 膜片式／TEFLON", "搭配全 316L S.S. 本體與配重片，兼顧耐溶劑腐蝕與高氣密性。"],
            ["第 5 題", "⭕ 正確", "密閉接管低點若累積冷凝液會形成液封背壓，導致呼吸閥無法於設定壓力準時開啟。"],
        ],
        col_widths=[0.9, 2.2, 3.6],
    )

    doc.save(OUT_DOCX)
    print("DOCX_SAVED:", OUT_DOCX)


if __name__ == "__main__":
    build()
