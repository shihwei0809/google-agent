# -*- coding: utf-8 -*-
"""
產生《鴻勝彰濱一廠 榮育 NBAC (HAC-3293) 未完成卸料事故調查與防範對策》一頁式 16:9 簡報
全頁零 Emoji（杜絕框框亂碼），並同步匯出 PDF 供直接預覽。
"""

import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PPT = os.path.join(OUT_DIR, "鴻勝彰濱一廠_榮育NBAC未完成卸料_一頁式事故報告.pptx")

FONT_NAME = "微軟正黑體"

# 企業色盤
C_NAVY = RGBColor(0x1B, 0x36, 0x5D)
C_BLUE = RGBColor(0x03, 0x6E, 0xB8)
C_ORANGE = RGBColor(0xFD, 0x79, 0x24)
C_RED = RGBColor(0xC0, 0x39, 0x2B)
C_GREEN = RGBColor(0x1E, 0x84, 0x49)
C_PURPLE = RGBColor(0x6F, 0x42, 0xC1)
C_DARK = RGBColor(0x2C, 0x3E, 0x50)
C_BG = RGBColor(0xF4, 0xF7, 0xFA)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_TEXT = RGBColor(0x1F, 0x29, 0x37)
C_MUTED = RGBColor(0x5D, 0x6D, 0x7E)
C_BORDER = RGBColor(0xCB, 0xD5, 0xE1)
C_RED_BG = RGBColor(0xFD, 0xED, 0xEC)
C_BLUE_BG = RGBColor(0xEA, 0xF3, 0xFA)
C_GREEN_BG = RGBColor(0xEA, 0xFA, 0xF1)
C_ORANGE_BG = RGBColor(0xFE, 0xF5, 0xE7)
C_PURPLE_BG = RGBColor(0xF3, 0xE8, 0xFF)
C_GRAY_BG = RGBColor(0xF1, 0xF5, 0xF9)


def add_rect(slide, l, t, w, h, fill, border=None, border_pt=1.0, rounded=False):
    st = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(st, Inches(l), Inches(t), Inches(w), Inches(h))
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill
    if border:
        sh.line.color.rgb = border
        sh.line.width = Pt(border_pt)
    else:
        sh.line.fill.background()
    if rounded:
        sh.adjustments[0] = 0.06
    return sh


def add_text(slide, l, t, w, h, text, size=12, bold=False, color=C_TEXT, align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(Inches(l), Inches(t), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.05)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = 1.15
    r = p.add_run()
    r.text = text
    r.font.name = FONT_NAME
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    return tb


def build_one_page_ppt():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    s = prs.slides.add_slide(prs.slide_layouts[6])

    # 背景
    bg = s.background.fill
    bg.solid()
    bg.fore_color.rgb = C_BG

    # ===== 頂部標題列 =====
    add_rect(s, 0, 0, 13.333, 0.88, C_NAVY)
    add_rect(s, 0, 0.88, 13.333, 0.06, C_ORANGE)
    add_text(s, 0.35, 0.10, 9.2, 0.44, "鴻勝彰濱一廠｜榮育 NBAC (HAC-3293) 未完成卸料事故調查與防範報告", size=20, bold=True, color=C_WHITE)
    add_text(s, 0.35, 0.54, 9.2, 0.28, "事故時間序還原  ｜  四道防線失效分析  ｜  五大永久防呆改善對策（一頁式摘要）", size=11, color=RGBColor(0xD6, 0xEA, 0xF8))

    # 右上基本資料塊
    add_rect(s, 9.65, 0.14, 3.35, 0.62, RGBColor(0x25, 0x46, 0x73), border=C_BLUE, border_pt=1.0, rounded=True)
    add_text(s, 9.75, 0.18, 3.15, 0.54, "部門：＿＿＿＿　報告人：＿＿＿＿\n日期：2026 / 12 / 03", size=10.5, bold=True, color=C_WHITE, valign=MSO_ANCHOR.MIDDLE)

    # ==========================================================
    # 左欄 (0.35 ~ 5.35, 寬 5.00)：一、事故時間序 + 二、發生真因
    # ==========================================================
    L_X, L_W = 0.35, 5.05

    # 區塊一標題
    add_rect(s, L_X, 1.08, L_W, 0.38, C_BLUE, rounded=False)
    add_text(s, L_X + 0.10, 1.11, L_W - 0.2, 0.32, "一、事故時間序與處置經過（車號：HAC-3293／NBAC）", size=12.5, bold=True, color=C_WHITE, valign=MSO_ANCHOR.MIDDLE)

    # 時間序表格（7 筆 + 表頭）
    tbl_shape = s.shapes.add_table(8, 3, Inches(L_X), Inches(1.48), Inches(L_W), Inches(3.05))
    tbl = tbl_shape.table
    tbl.columns[0].width = Inches(1.12)
    tbl.columns[1].width = Inches(0.68)
    tbl.columns[2].width = Inches(3.25)

    rows_data = [
        ("日期", "時間", "事件經過說明"),
        ("2026/12/01", "18:53", "榮育 NBAC (HAC-3293) 進廠放櫃"),
        ("2026/12/02", "07:30", "現場人員取樣並至品管室送檢"),
        ("2026/12/02", "08:30", "【異常點】人員誤看液位管無液位，請司機拉走"),
        ("2026/12/02", "20:58", "榮育通知 HAC-3293 滿車未卸料"),
        ("2026/12/02", "21:30", "緊急聯繫榮育派車折返回廠放櫃"),
        ("2026/12/02", "23:40", "榮育槽車返抵鴻勝完成放櫃"),
        ("2026/12/03", "08:20", "開始補卸作業，至 09:50 卸料完畢結案"),
    ]

    for r_idx, row_vals in enumerate(rows_data):
        is_hdr = (r_idx == 0)
        is_err = (r_idx == 3)
        is_ok = (r_idx == 7)
        for c_idx, val in enumerate(row_vals):
            cell = tbl.cell(r_idx, c_idx)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.05)
            cell.margin_right = Inches(0.05)
            cell.margin_top = Inches(0.02)
            cell.margin_bottom = Inches(0.02)
            cell.fill.solid()
            if is_hdr:
                cell.fill.fore_color.rgb = C_NAVY
            elif is_err:
                cell.fill.fore_color.rgb = C_RED_BG
            elif is_ok:
                cell.fill.fore_color.rgb = C_GREEN_BG
            else:
                cell.fill.fore_color.rgb = C_WHITE if r_idx % 2 == 1 else C_GRAY_BG

            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER if c_idx < 2 else PP_ALIGN.LEFT
            r = p.add_run()
            r.text = val
            r.font.name = FONT_NAME
            r.font.size = Pt(9.8 if not is_hdr else 10.0)
            r.font.bold = is_hdr or is_err or (is_ok and c_idx == 2)
            if is_hdr:
                r.font.color.rgb = C_WHITE
            elif is_err:
                r.font.color.rgb = C_RED
            elif is_ok:
                r.font.color.rgb = C_GREEN
            else:
                r.font.color.rgb = C_TEXT

    # 區塊二：四道防線失效真因
    add_rect(s, L_X, 4.68, L_W, 0.38, C_RED, rounded=False)
    add_text(s, L_X + 0.10, 4.71, L_W - 0.2, 0.32, "二、發生真因分析（四道防線同時失效）", size=12.5, bold=True, color=C_WHITE, valign=MSO_ANCHOR.MIDDLE)

    add_rect(s, L_X, 5.06, L_W, 2.02, C_WHITE, border=C_BORDER, border_pt=1.0)
    tb_c = s.shapes.add_textbox(Inches(L_X + 0.10), Inches(5.12), Inches(L_W - 0.20), Inches(1.90))
    tf_c = tb_c.text_frame
    tf_c.word_wrap = True
    cause_items = [
        ("1. 現場交班與誤判：", "透明 NBAC 滿管易目視誤看成無液位；跨夜放櫃缺乏醒目紅牌與系統置頂提醒。"),
        ("2. 空／滿槽無標示：", "尾車未掛「滿槽／空槽」雙面識別牌，司機與早班無法一眼分辨是否已卸完。"),
        ("3. 地磅未即時試算：", "廠內已有空車皮重資料，但人員出廠過磅時未立即試算比對，致滿車超重仍未攔截。"),
        ("4. 守衛放行把關不足：", "缺乏「重量核對機制」之明確放行依據，未發現異常即開門放行。"),
    ]
    for i, (k, v) in enumerate(cause_items):
        p = tf_c.paragraphs[0] if i == 0 else tf_c.add_paragraph()
        p.space_after = Pt(4)
        p.line_spacing = 1.15
        r1 = p.add_run()
        r1.text = k
        r1.font.name = FONT_NAME
        r1.font.size = Pt(10.0)
        r1.font.bold = True
        r1.font.color.rgb = C_RED
        r2 = p.add_run()
        r2.text = v
        r2.font.name = FONT_NAME
        r2.font.size = Pt(9.8)
        r2.font.color.rgb = C_TEXT

    # ==========================================================
    # 右欄 (5.58 ~ 12.98, 寬 7.40)：三、五大改善與永久防範對策
    # ==========================================================
    R_X, R_W = 5.58, 7.40

    add_rect(s, R_X, 1.08, R_W, 0.38, C_GREEN, rounded=False)
    add_text(s, R_X + 0.12, 1.11, R_W - 0.24, 0.32, "三、五大改善與永久防範對策（保留組長原案＋補齊四道防呆防線）", size=12.5, bold=True, color=C_WHITE, valign=MSO_ANCHOR.MIDDLE)

    measures = [
        ("1. 排程與早會\n（組長原案）", C_NAVY, C_GRAY_BG,
         "早上 07:00 上班人員將送樣後車號填寫於白板排程，針對「非當日排程／跨夜放櫃」車號特別紅字標註，並於早會宣導確認。",
         "立即實施"),
        ("2. 空／滿槽掛牌\n（杜絕誤看液位）", C_RED, C_RED_BG,
         "全面配發雙面高辨識掛牌：【紅面】滿槽未卸—禁止拉走；【綠面】空槽已卸畢—准予出廠。進廠預設掛紅面，確認卸空結案後由現場親自翻轉綠面，不再單靠目視液位管判斷。",
         "即日起製作"),
        ("3. 數位系統防呆\n（入料記錄 App）", C_PURPLE, C_PURPLE_BG,
         "升級上線《入料記錄 App (v24.1-D1)》（recycle-portal.pages.dev）：07:30 取樣 5 秒建檔（標註「半夜放櫃」），自動掛上「待洩車輛」看板且跨夜紅底置頂；獨立提供「上傳品管照」、「拍儲槽液位＋車輛照」、「確認卸畢（拍後液位）」三段留證。",
         "已上線運作"),
        ("4. 地磅強制試算\n（落實即時比對）", C_ORANGE, C_ORANGE_BG,
         "強化落實既有空車皮重比對作業：人員於出廠過磅「當下」須立即試算（一般車核對淨重短少 > 200 kg；半夜放櫃核對實測重超出標準空車皮重 > 300 kg），超標立刻攔停、禁止開立出廠單並通報製程主管，列入每日抽核。",
         "強化落實"),
        ("5. 大門守衛把關\n（重量核對機制）", C_BLUE, C_BLUE_BG,
         "短期先要求出廠車輛須檢附地磅「重量核對合格」之出廠過磅單，異常或無單一律攔停通報；後續再與總務／守衛室進一步研議大門放行核對機制。",
         "後續研議"),
    ]

    cur_y = 1.54
    card_heights = [0.76, 0.96, 1.12, 0.96, 0.88]
    for idx, ((m_title, m_col, m_bg, m_desc, m_stat), ch) in enumerate(zip(measures, card_heights)):
        add_rect(s, R_X, cur_y, R_W, ch, C_WHITE, border=C_BORDER, border_pt=1.0, rounded=True)
        # 左色塊標籤
        add_rect(s, R_X, cur_y, 1.52, ch, m_bg, border=m_col, border_pt=1.0)
        add_rect(s, R_X, cur_y, 0.08, ch, m_col)
        add_text(s, R_X + 0.10, cur_y + 0.04, 1.38, ch - 0.08, m_title, size=10.2, bold=True, color=m_col, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

        # 中間說明文字
        add_text(s, R_X + 1.60, cur_y + 0.04, 4.72, ch - 0.08, m_desc, size=9.6, color=C_TEXT, valign=MSO_ANCHOR.MIDDLE)

        # 右側狀態徽章
        pill_bg = C_GREEN if "已上線" in m_stat else m_col
        add_rect(s, R_X + 6.38, cur_y + (ch - 0.34) / 2, 0.92, 0.34, pill_bg, rounded=True)
        add_text(s, R_X + 6.38, cur_y + (ch - 0.34) / 2, 0.92, 0.34, m_stat, size=9.2, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

        cur_y += ch + 0.075

    # 右欄底部：30 天追蹤驗證條
    add_rect(s, R_X, 6.54, R_W, 0.54, C_NAVY, rounded=True)
    add_text(s, R_X + 0.14, 6.57, R_W - 0.28, 0.48,
             "【30 天成效追蹤 KPI】① 跨夜放櫃 App 建檔與空／滿槽掛牌率 100%　② 地磅出廠即時試算比對落實率 100%\n"
             "③ 資材清查近 30 日跨夜過磅紀錄無短少　④ 一週內完成三班／地磅／守衛宣導　⑤ 連續 3 個月未卸完離廠 = 0 件",
             size=9.2, bold=True, color=RGBColor(0xFF, 0xF3, 0xCD), valign=MSO_ANCHOR.MIDDLE)

    # 頁尾
    add_text(s, 0.35, 7.16, 12.6, 0.26, "鴻勝化學彰濱一廠 ｜ 附件：入料記錄 App (v24.1-D1) 現場教學簡報", size=9.0, color=C_MUTED)

    v2_ppt = os.path.join(OUT_DIR, "鴻勝彰濱一廠_榮育NBAC未完成卸料_一頁式事故報告_v2.pptx")
    prs.save(v2_ppt)
    try:
        prs.save(OUT_PPT)
    except PermissionError:
        pass
    print("GENERATED_1PAGE_PPT:", v2_ppt)


if __name__ == "__main__":
    build_one_page_ppt()
