"""產出《CAR 單 26P-C10510-01 廢液槽車未卸料放行矯正與預防措施回覆報告》Word (.docx) 與 PDF (.pdf)"""
import os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

OUT_DIR = r"C:\GOOGLE ANGET\回收液入料記錄\docs"
DOCX_PATH = os.path.join(OUT_DIR, "CAR回覆單_26P-C10510-01_廢液槽車未卸料放行改善報告.docx")
PDF_PATH = os.path.join(OUT_DIR, "CAR回覆單_26P-C10510-01_廢液槽車未卸料放行改善報告.pdf")

NAVY = RGBColor(0x0F, 0x2B, 0x5B)
BLUE = RGBColor(0x1D, 0x4E, 0xD8)
RED = RGBColor(0xB9, 0x1C, 0x1C)
GREEN = RGBColor(0x15, 0x80, 0x3D)
DARK = RGBColor(0x1F, 0x29, 0x37)
MUTED = RGBColor(0x4B, 0x55, 0x63)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def set_cell_bg(cell, hex_color):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=55, bottom=55, left=100, right=100):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for m, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def prevent_row_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def set_table_borders(table, color="CBD5E1"):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:left w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:bottom w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:right w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{color}"/>'
        f"</w:tblBorders>"
    )
    tblPr.append(borders)


def style_run(run, size=10, bold=False, color=DARK, font_name="微軟正黑體"):
    run.font.name = font_name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = color


def add_section_bar(doc, text, bg="0F2B5B", page_break=False):
    if page_break:
        doc.add_page_break()
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t.cell(0, 0)
    set_cell_bg(c, bg)
    set_cell_margins(c, top=36, bottom=36, left=110, right=110)
    p = c.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.keep_with_next = True
    style_run(p.add_run(text), size=10, bold=True, color=WHITE)


def add_para(doc, lead, body, lead_color=NAVY, size=8.7):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.2)
    p.paragraph_format.space_before = Pt(0.5)
    p.paragraph_format.space_after = Pt(1.2)
    p.paragraph_format.line_spacing = 1.08
    if lead:
        style_run(p.add_run(lead), size=size, bold=True, color=lead_color)
    style_run(p.add_run(body), size=size, bold=False, color=DARK)
    return p


def build():
    doc = Document()
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(1.0)
        sec.bottom_margin = Cm(1.0)
        sec.left_margin = Cm(1.4)
        sec.right_margin = Cm(1.4)

    normal = doc.styles["Normal"]
    normal.font.name = "微軟正黑體"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "微軟正黑體")

    # 抬頭
    p_co = doc.add_paragraph()
    p_co.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_co.paragraph_format.space_before = Pt(0)
    p_co.paragraph_format.space_after = Pt(1)
    style_run(p_co.add_run("鴻勝化學科技股份有限公司"), size=14, bold=True, color=NAVY)

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(4)
    style_run(p_sub.add_run("改正行動通知單（CAR）改善回覆報告"), size=11.5, bold=True, color=BLUE)

    # CAR 基本資料表
    info = [
        ("CAR 單號", "26P-C10510-01", "開單日期", "2026/12/29（建議回覆：5 個工作天）"),
        ("主旨", "廢液槽車運輸管理與異常事件改善檢討會議", "通知單分類別", "ISO 14001 ／ 矯正措施通知單"),
        ("查報日期", "2026/12/03", "查報單位／人員", "C10510 環安部環一課 ／ C0613 黃靖方"),
        ("回覆日期", "2026/12/30", "涉案車號／物料", "車頭 KEW-9391、尾車 HAC-3293 ／ NBAC"),
    ]
    t_info = doc.add_table(rows=len(info), cols=4)
    t_info.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t_info)
    widths = [Cm(2.8), Cm(6.4), Cm(3.0), Cm(5.8)]
    for r_idx, row_vals in enumerate(info):
        row = t_info.rows[r_idx]
        prevent_row_split(row)
        for c_idx, val in enumerate(row_vals):
            cell = row.cells[c_idx]
            cell.width = widths[c_idx]
            set_cell_margins(cell, top=32, bottom=32, left=75, right=75)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            if c_idx in (0, 2):
                set_cell_bg(cell, "E2E8F0")
                style_run(p.add_run(val), size=9.2, bold=True, color=NAVY)
            else:
                set_cell_bg(cell, "FFFFFF")
                style_run(p.add_run(val), size=9.2, bold=(r_idx == 0 and c_idx == 1), color=DARK)

    # 一、不符合事項與事故時間序
    add_section_bar(doc, "一、不符合事項與事故時間序還原")
    add_para(
        doc,
        "查報不符合事項：",
        "於 2026/12/02 08:25 發現，清運車號 KEW-9391 之車輛，對於 2026/12/01 放櫃尾車 HAC-3293，將未完成 NBAC 卸料作業，亦將其放行，請查明原因回覆之。",
        lead_color=RED,
    )

    timeline = [
        ("2026/12/01", "18:53", "榮育 NBAC 槽車（尾車 HAC-3293）進廠完成跨夜放櫃。"),
        ("2026/12/02", "07:30", "現場人員完成取樣並送至品管室進行檢驗。"),
        ("2026/12/02", "08:25–08:30", "【異常發生點】現場人員目視透明液位管誤判為無液位，通知清運車頭（KEW-9391）將未卸料尾車拉離出廠。"),
        ("2026/12/02", "20:58", "接獲榮育通知尾車 HAC-3293 仍為滿車未卸料狀態。"),
        ("2026/12/02", "21:30", "緊急聯繫榮育調派車頭折返回廠處理。"),
        ("2026/12/02", "23:40", "榮育槽車返抵彰濱一廠並重新完成放櫃。"),
        ("2026/12/03", "08:20–09:50", "【補卸結案】開始執行 NBAC 補卸作業，09:50 卸料完畢並經地磅複秤確認空車重無誤結案。"),
    ]
    t_tl = doc.add_table(rows=len(timeline) + 1, cols=3)
    t_tl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t_tl)
    tl_w = [Cm(2.6), Cm(2.4), Cm(13.0)]
    for i, h in enumerate(["日期", "時間", "事件經過說明"]):
        cell = t_tl.rows[0].cells[i]
        cell.width = tl_w[i]
        set_cell_bg(cell, "1E3A8A")
        set_cell_margins(cell, top=45, bottom=45, left=80, right=80)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i < 2 else WD_ALIGN_PARAGRAPH.LEFT
        style_run(p.add_run(h), size=9.2, bold=True, color=WHITE)
    for r_idx, (d, tm, desc) in enumerate(timeline, start=1):
        row = t_tl.rows[r_idx]
        prevent_row_split(row)
        is_err = r_idx == 3
        is_ok = r_idx == 7
        bg = "FEE2E2" if is_err else ("DCFCE7" if is_ok else ("F8FAFC" if r_idx % 2 == 1 else "FFFFFF"))
        for c_idx, val in enumerate([d, tm, desc]):
            cell = row.cells[c_idx]
            cell.width = tl_w[c_idx]
            set_cell_bg(cell, bg)
            set_cell_margins(cell, top=28, bottom=28, left=75, right=75)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if c_idx < 2 else WD_ALIGN_PARAGRAPH.LEFT
            col = RED if is_err else (GREEN if is_ok else DARK)
            style_run(p.add_run(val), size=8.6, bold=(is_err or (is_ok and c_idx == 2)), color=col)

    # 二、矯正措施
    add_section_bar(doc, "二、矯正措施（預定完成日期：2026/12/30；實際補卸已於 2026/12/03 完成）")
    add_para(doc, "1. 緊急召回與補卸結案：", "於 2026/12/02 20:58 接獲承攬商榮育通知後，21:30 立即啟動召回機制，23:40 返廠重新放櫃，並於 2026/12/03 08:20–09:50 完成 NBAC 補卸及地磅空車複秤核對結案。")
    add_para(doc, "2. 擴大清查歷史過磅紀錄：", "全面清查近 30 日內所有跨夜放櫃槽車進出廠過磅紀錄，確認無其他未卸完離廠或重量短少異常。")
    add_para(doc, "3. 跨單位案例宣導：", "於早會向三班現場人員、地磅人員及大門守衛宣導本起異常案例，重申跨夜放櫃車輛放行前須落實雙重確認。")

    # 三、鑑別與根本原因分析
    add_section_bar(doc, "三、原因鑑別與根本原因分析")
    add_para(
        doc,
        "原因鑑別勾選：",
        "■ 人員　　□ 機械設備　　□ 原物料　　■ 方法　　□ 環境　　■ 量測",
        lead_color=NAVY,
        size=9.8,
    )
    add_para(doc, "1. 【人員／量測誤判】：", "NBAC 屬無色透明液體，滿管狀態極易目視誤判為無液位；加以跨夜放櫃缺乏醒目交接警示，致早班人員誤看液位管而通知司機（KEW-9391）將未卸料尾車（HAC-3293）拉離。", lead_color=RED)
    add_para(doc, "2. 【方法缺失—空／滿槽無標示】：", "放櫃尾車未懸掛高辨識「滿槽／空槽」雙面物理掛牌，司機與現場人員無法一目了然確認是否已完成卸料。", lead_color=RED)
    add_para(doc, "3. 【量測缺失—地磅未即時試算】：", "廠內雖已建立車輛空車皮重資料，但人員於出廠過磅當下未強制執行實測重與標準空車皮重比對試算，致滿車超重仍未即時攔截。", lead_color=RED)
    add_para(doc, "4. 【方法缺失—大門把關依據不足】：", "大門守衛放行流程缺乏「地磅重量核對合格」之明確檢核憑證，致未發現重量異常即予以放行。", lead_color=RED)

    # 四、預防措施（換頁讓五大對策表＋風險評估＋簽核欄在同一頁完美呈現）
    add_section_bar(doc, "四、預防措施（預定完成日期：2027/01/15；五大永久防呆對策）", page_break=True)

    measures = [
        ("1. 排程與早會交班強化", "每日 07:00 上班人員將送樣後車號登載於現場白板排程，「非當日排程／跨夜放櫃」車輛以紅字特別標註，並於早會宣導確認。", "立即實施"),
        ("2. 空／滿槽雙面物理掛牌", "全面配發高辨識雙面掛牌：【紅面】滿槽未卸—禁止拉走；【綠面】空槽已卸畢—准予出廠。進廠放櫃預設掛紅面，確認卸空結案後由現場人員親自翻轉綠面，不再單靠目視液位管判定。", "推動落實"),
        ("3. 數位系統防呆導入\n（回收液入料記錄 App）", "啟用《回收液入料記錄 App》（recycle-portal.pages.dev），07:30 取樣 5 秒建檔並標註「半夜放櫃」，自動列入「待洩車輛」看板且跨夜紅底置頂警示；強制留存「品管照 → 卸前儲槽液位與車輛照 → 卸畢後液位照」三段影像存證。", "已上線運作"),
        ("4. 地磅強制即時重量試算", "落實出廠過磅當下立即試算比對：一般車輛核對淨重短少 > 200 kg、跨夜放櫃車輛核對實測重超出標準空車皮重 > 300 kg，超標即刻攔停、禁止開立出廠單並通報主管，納入每日抽核。", "強化落實"),
        ("5. 大門守衛放行憑證把關", "短期要求出廠槽車須檢附地磅「重量核對合格」之出廠過磅單，無單或異常一律攔停通報；後續持續與總務／守衛單位研議精進大門放行核對機制。", "持續精進"),
    ]
    t_m = doc.add_table(rows=len(measures) + 1, cols=3)
    t_m.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t_m)
    m_w = [Cm(3.8), Cm(11.8), Cm(2.4)]
    for i, h in enumerate(["永久防呆對策", "具體執行做法與標準", "狀態"]):
        cell = t_m.rows[0].cells[i]
        cell.width = m_w[i]
        set_cell_bg(cell, "15803D")
        set_cell_margins(cell, top=50, bottom=50, left=80, right=80)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i != 1 else WD_ALIGN_PARAGRAPH.LEFT
        style_run(p.add_run(h), size=9.5, bold=True, color=WHITE)
    for r_idx, (mt, md, ms) in enumerate(measures, start=1):
        row = t_m.rows[r_idx]
        prevent_row_split(row)
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate([mt, md, ms]):
            cell = row.cells[c_idx]
            cell.width = m_w[c_idx]
            set_cell_bg(cell, bg)
            set_cell_margins(cell, top=32, bottom=32, left=75, right=75)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if c_idx == 2 else WD_ALIGN_PARAGRAPH.LEFT
            col = GREEN if (c_idx == 2 and "上線" in val) else (NAVY if c_idx == 0 else DARK)
            style_run(p.add_run(val), size=9.2, bold=(c_idx in (0, 2)), color=col)

    sp3 = doc.add_paragraph()
    sp3.paragraph_format.space_after = Pt(4)

    # 五、風險評估與危害分析
    add_section_bar(doc, "五、風險評估、危害分析與成效追蹤指標")
    add_para(doc, "風險評估：", "● 要　　○ 不要（本案屬 ISO 14001 化學品／廢液槽車管理，具環境與運輸安全風險）")
    add_para(
        doc,
        "危害分析：",
        "未卸料滿槽化學品（NBAC）尾車誤放行上路，將增加道路運輸洩漏、環境污染風險及廠內廢液／物料帳務異常；經導入空滿槽雙面物理掛牌、數位入料系統三段拍照存證及地磅空車皮重即時攔截後，已有效阻斷再發並將風險降至可接受等級。",
    )
    add_para(
        doc,
        "30 天成效追蹤 KPI：",
        "① 跨夜放櫃 App 建檔與空／滿槽掛牌率達 100%；② 地磅出廠即時重量試算比對落實率達 100%；③ 完成近 30 日跨夜過磅紀錄清查無短少；④ 一週內完成三班／地磅／守衛宣導；⑤ 連續 3 個月未卸完離廠異常件數 = 0 件。",
        lead_color=GREEN,
    )

    sp4 = doc.add_paragraph()
    sp4.paragraph_format.space_after = Pt(6)

    # 附件與簽核欄
    add_para(
        doc,
        "隨附佐證資料：",
        "①《原料車未卸完離廠 8D 異常檢討與矯正預防措施報告》　②《原料車進廠卸料與放行防呆檢核表（一頁式表單 v2）》　③《回收液入料記錄 App (v26) 圖解操作手冊》",
        lead_color=MUTED,
        size=9.0,
    )

    sp5 = doc.add_paragraph()
    sp5.paragraph_format.space_after = Pt(6)

    t_sign = doc.add_table(rows=2, cols=3)
    t_sign.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t_sign)
    for i, h in enumerate(["改善承辦人員", "部門主管覆核", "環安部查驗確認"]):
        c = t_sign.rows[0].cells[i]
        c.width = Cm(6.0)
        set_cell_bg(c, "E2E8F0")
        set_cell_margins(c, top=50, bottom=50, left=80, right=80)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        style_run(p.add_run(h), size=9.5, bold=True, color=NAVY)
        c2 = t_sign.rows[1].cells[i]
        c2.width = Cm(6.0)
        set_cell_margins(c2, top=220, bottom=80, left=80, right=80)
        p2 = c2.paragraphs[0]
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        style_run(p2.add_run("簽名／日期：＿＿＿＿＿＿"), size=9.0, color=MUTED)
    prevent_row_split(t_sign.rows[1])

    doc.save(DOCX_PATH)
    print(f"[OK] DOCX: {DOCX_PATH}")

    try:
        import win32com.client
        word = win32com.client.Dispatch("Word.Application")
        word.Visible = False
        d = word.Documents.Open(DOCX_PATH)
        d.SaveAs(PDF_PATH, FileFormat=17)
        d.Close()
        word.Quit()
        print(f"[OK] PDF: {PDF_PATH}")
    except Exception as e:
        print(f"[WARN] PDF export skipped: {e}")


if __name__ == "__main__":
    build()
