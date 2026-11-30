# -*- coding: utf-8 -*-
import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from PIL import Image

BASE_DIR = r"d:\GOOGLE ANGET\教育訓練教材\呼吸閥教育訓練"
IMG_DIR = os.path.join(BASE_DIR, "images")
TEMPLATE_PATH = r"d:\GOOGLE ANGET\教育訓練教材\C10200-EDU-01 教育訓練作業管理辦法4.0版_鴻勝公司模板.pptx"
OUT_PPTX = os.path.join(BASE_DIR, "儲槽呼吸閥_PVRV_教育訓練簡報_鴻勝公司版.pptx")

# Corporate color palette (鴻勝深藍＋專業工程色系)
C_NAVY = RGBColor(0x0F, 0x34, 0x60)
C_BLUE = RGBColor(0x1D, 0x5B, 0x99)
C_LIGHT_BG = RGBColor(0xF3, 0xF6, 0xFA)
C_BORDER = RGBColor(0xD0, 0xDC, 0xE8)
C_TEXT = RGBColor(0x1E, 0x29, 0x3B)
C_MUTED = RGBColor(0x47, 0x55, 0x69)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_RED = RGBColor(0xC0, 0x39, 0x2B)
C_DARK_RED = RGBColor(0x99, 0x1B, 0x1B)
C_ORANGE = RGBColor(0xD9, 0x77, 0x06)
C_AMBER = RGBColor(0xB4, 0x53, 0x09)
C_GREEN = RGBColor(0x15, 0x80, 0x3D)
C_TEAL = RGBColor(0x0E, 0x74, 0x90)
C_GRAY = RGBColor(0x64, 0x74, 0x8B)
C_SOFT_RED = RGBColor(0xFE, 0xF2, 0xF2)
C_SOFT_BLUE = RGBColor(0xEF, 0xF6, 0xFF)
C_SOFT_GREEN = RGBColor(0xF0, 0xFD, 0xF4)
C_SOFT_AMBER = RGBColor(0xFF, 0xFB, 0xEB)

FONT_MAIN = "微軟正黑體"


def clear_all_slides(prs):
    xml_slides = prs.slides._sldIdLst
    for sldId in list(xml_slides):
        rId = sldId.rId
        prs.part.drop_rel(rId)
        xml_slides.remove(sldId)


def add_header_and_footer(slide, title_text, page_num, subtitle_tag=None):
    # Title box matching company template (0.58, 0.16, 8.8, 0.80) - stays left of logo at x=9.77
    tb = slide.shapes.add_textbox(Inches(0.58), Inches(0.16), Inches(8.8), Inches(0.78))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = title_text
    p.font.name = FONT_MAIN
    p.font.size = Pt(24)
    p.font.bold = True
    p.font.color.rgb = C_NAVY

    if subtitle_tag:
        p2 = tf.add_paragraph()
        p2.text = subtitle_tag
        p2.font.name = FONT_MAIN
        p2.font.size = Pt(11)
        p2.font.color.rgb = C_MUTED

    # Page number matching company template
    fb = slide.shapes.add_textbox(Inches(5.90), Inches(7.12), Inches(1.5), Inches(0.28))
    ftf = fb.text_frame
    fp = ftf.paragraphs[0]
    fp.alignment = PP_ALIGN.CENTER
    fp.text = f"- {page_num} -"
    fp.font.name = FONT_MAIN
    fp.font.size = Pt(11)
    fp.font.color.rgb = C_MUTED


def add_card(slide, left, top, width, height, accent_color=C_BLUE, bg_color=C_WHITE, border_color=C_BORDER):
    rect = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    rect.adjustments[0] = 0.04
    rect.fill.solid()
    rect.fill.fore_color.rgb = bg_color
    rect.line.color.rgb = border_color
    rect.line.width = Pt(1.0)
    if accent_color:
        bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(0.08))
        bar.fill.solid()
        bar.fill.fore_color.rgb = accent_color
        bar.line.fill.background()
    return rect


def add_picture_fit(slide, img_path, left, top, max_w, max_h):
    with Image.open(img_path) as im:
        iw, ih = im.size
    ratio = min(max_w / iw, max_h / ih)
    w = iw * ratio
    h = ih * ratio
    x = left + (max_w - w) / 2
    y = top + (max_h - h) / 2
    return slide.shapes.add_picture(img_path, Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def style_cell(cell, text, font_size=12, bold=False, color=C_TEXT, bg_color=None, align=PP_ALIGN.LEFT):
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Inches(0.10)
    cell.margin_right = Inches(0.10)
    cell.margin_top = Inches(0.06)
    cell.margin_bottom = Inches(0.06)
    if bg_color:
        cell.fill.solid()
        cell.fill.fore_color.rgb = bg_color
    tf = cell.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    p.text = text
    p.font.name = FONT_MAIN
    p.font.size = Pt(font_size)
    p.font.bold = bold
    p.font.color.rgb = color


def build():
    prs = Presentation(TEMPLATE_PATH)
    clear_all_slides(prs)

    layout_cover = prs.slide_layouts[0]  # 標題投影片
    layout_blank = prs.slide_layouts[6]  # 空白 (inherits slide master logo + divider)

    # =========================================================================
    # SLIDE 1: 封面頁 (鴻勝公司標準版型)
    # =========================================================================
    s1 = prs.slides.add_slide(layout_cover)
    # Use title placeholder if present
    if s1.placeholders:
        for ph in s1.placeholders:
            if ph.placeholder_format.idx == 0:
                tf = ph.text_frame
                tf.clear()
                p1 = tf.paragraphs[0]
                p1.text = "鴻勝化學"
                p1.font.name = FONT_MAIN
                p1.font.size = Pt(36)
                p1.font.bold = True
                p1.font.color.rgb = C_NAVY
                p2 = tf.add_paragraph()
                p2.text = "儲槽呼吸閥（BV / PVRV）教育訓練"
                p2.font.name = FONT_MAIN
                p2.font.size = Pt(38)
                p2.font.bold = True
                p2.font.color.rgb = C_BLUE
                p2.space_before = Pt(12)
                p3 = tf.add_paragraph()
                p3.text = "基礎作動原理・廠內規格解讀・壓力保護階梯・巡檢防呆實務"
                p3.font.name = FONT_MAIN
                p3.font.size = Pt(18)
                p3.font.color.rgb = C_MUTED
                p3.space_before = Pt(14)
            else:
                ph.text = ""

    # Bottom-right info box matching company cover template
    info_box = s1.shapes.add_textbox(Inches(7.60), Inches(5.65), Inches(5.30), Inches(1.45))
    itf = info_box.text_frame
    itf.word_wrap = True
    lines = [
        "適用單位：儲槽區操作 / 工務保養 / 環安衛（ESH）",
        "宣導主題：常壓儲槽呼吸閥（BV）安全與規格實務",
        "參考依據：第三溶劑精餾及增設槽區（JOB NO. 17036E）",
        "編製日期：2026 年 11 月",
    ]
    for idx, line in enumerate(lines):
        p = itf.paragraphs[0] if idx == 0 else itf.add_paragraph()
        p.text = line
        p.font.name = FONT_MAIN
        p.font.size = Pt(13)
        p.font.color.rgb = C_TEXT
        p.space_after = Pt(4)

    # =========================================================================
    # SLIDE 2: 課程目標與為何儲槽需要呼吸閥
    # =========================================================================
    s2 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s2, "一、為什麼儲槽必須安裝呼吸閥（BV）？", 2, "API-650 常壓儲槽安全保護核心觀念")

    # 3 KPI Cards on top
    kpis = [
        ("正壓防鼓槽", "+800 mmH2Og", "進料液位上升或日照升溫時自動洩壓，防止薄壁儲槽超壓鼓脹破裂", C_ORANGE),
        ("負壓防抽扁", "-50 mmH2Og", "出料或降溫冷凝產生真空時提前吸氣，防止觸及 -70 極限被大氣壓抽扁", C_BLUE),
        ("密閉接管排放", "Closed Vent", "廠內溶劑槽（如 CPN）採 Pipe-Away 接管排至尾氣系統，減少 VOCs 逸散", C_GREEN),
    ]
    for i, (head, val, desc, col) in enumerate(kpis):
        x = 0.58 + i * 4.15
        add_card(s2, x, 1.32, 3.92, 2.25, accent_color=col, bg_color=C_WHITE)
        tb = s2.shapes.add_textbox(Inches(x + 0.18), Inches(1.48), Inches(3.56), Inches(1.98))
        tf = tb.text_frame
        tf.word_wrap = True
        p1 = tf.paragraphs[0]
        p1.text = head
        p1.font.name = FONT_MAIN
        p1.font.size = Pt(15)
        p1.font.bold = True
        p1.font.color.rgb = C_MUTED
        p2 = tf.add_paragraph()
        p2.text = val
        p2.font.name = FONT_MAIN
        p2.font.size = Pt(28)
        p2.font.bold = True
        p2.font.color.rgb = col
        p2.space_before = Pt(4)
        p3 = tf.add_paragraph()
        p3.text = desc
        p3.font.name = FONT_MAIN
        p3.font.size = Pt(13)
        p3.font.color.rgb = C_TEXT
        p3.space_before = Pt(8)

    # Bottom learning objectives box
    add_card(s2, 0.58, 3.85, 12.22, 2.95, accent_color=None, bg_color=C_LIGHT_BG)
    # Left accent bar
    lbar = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.58), Inches(3.85), Inches(0.10), Inches(2.95))
    lbar.fill.solid()
    lbar.fill.fore_color.rgb = C_NAVY
    lbar.line.fill.background()

    tb = s2.shapes.add_textbox(Inches(0.88), Inches(4.02), Inches(11.7), Inches(2.65))
    tf = tb.text_frame
    tf.word_wrap = True
    p0 = tf.paragraphs[0]
    p0.text = "🎯 本次教育訓練四大核心目標"
    p0.font.name = FONT_MAIN
    p0.font.size = Pt(18)
    p0.font.bold = True
    p0.font.color.rgb = C_NAVY
    p0.space_after = Pt(10)

    goals = [
        "1. 理解呼吸閥雙向作動物理原理（正壓呼出 vs. 負壓吸入），明白為何「負壓抽扁」比正壓更危險。",
        "2. 讀懂鴻勝廠內實際採購規格（BV-684 / 685：2\" 150# RF、316L S.S.、TEFLON 膜片、配重片、密閉接管）。",
        "3. 熟記廠內儲槽壓力保護階梯（正常 ≥40 → PV 500 → BV +800 / -50 → ERV 1,100 mmH2O）與四閥辨識。",
        "4. 落實作業前槽頂壓力確認（≥ 40 mmH2O）與日常巡檢、阻火網壓降、排氣管積液防呆作業。",
    ]
    for g in goals:
        pg = tf.add_paragraph()
        pg.text = g
        pg.font.name = FONT_MAIN
        pg.font.size = Pt(15)
        pg.font.color.rgb = C_TEXT
        pg.space_after = Pt(8)

    # =========================================================================
    # SLIDE 3: 呼吸閥雙向作動原理圖解
    # =========================================================================
    s3 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s3, "二、呼吸閥雙向作動原理（通用物理觀念）", 3, "進料／升溫時「正壓呼出」・出料／降溫時「負壓吸入」")

    # Left card: Positive pressure
    add_card(s3, 0.58, 1.30, 5.95, 5.58, accent_color=C_ORANGE, bg_color=C_WHITE)
    add_picture_fit(s3, os.path.join(IMG_DIR, "pvrv_pressure_out.jpg"), 0.78, 1.52, 5.55, 3.05)
    tb = s3.shapes.add_textbox(Inches(0.80), Inches(4.68), Inches(5.50), Inches(2.05))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "🔺 正壓呼出（Pressure Relief）"
    p.font.name = FONT_MAIN
    p.font.size = Pt(17)
    p.font.bold = True
    p.font.color.rgb = C_ORANGE
    for line in [
        "• 發生時機：槽車／管線進料、日照升溫氣化、氮封異常。",
        "• 動作方式：槽內壓力超過配重設定值（+800 mmH2Og）時，正壓閥盤頂開排氣。",
        "• 保護目的：迅速釋放超壓氣體至尾氣管，防止儲槽鼓脹變形。",
    ]:
        pl = tf.add_paragraph()
        pl.text = line
        pl.font.name = FONT_MAIN
        pl.font.size = Pt(13)
        pl.font.color.rgb = C_TEXT
        pl.space_before = Pt(5)

    # Right card: Vacuum relief
    add_card(s3, 6.85, 1.30, 5.95, 5.58, accent_color=C_BLUE, bg_color=C_WHITE)
    add_picture_fit(s3, os.path.join(IMG_DIR, "pvrv_vacuum_in.jpg"), 7.05, 1.52, 5.55, 3.05)
    tb = s3.shapes.add_textbox(Inches(7.07), Inches(4.68), Inches(5.50), Inches(2.05))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "🔻 負壓吸入（Vacuum Relief）"
    p.font.name = FONT_MAIN
    p.font.size = Pt(17)
    p.font.bold = True
    p.font.color.rgb = C_BLUE
    for line in [
        "• 發生時機：泵浦抽料液位下降、夜間或驟雨降溫導致槽內氣體冷凝。",
        "• 動作方式：槽內真空度達設定值（-50 mmH2Og）時，負壓閥盤抬起吸入平衡。",
        "• 保護目的：在觸及 -70 mmH2Og 設計極限前平衡壓力，防止儲槽被抽扁。",
    ]:
        pl = tf.add_paragraph()
        pl.text = line
        pl.font.name = FONT_MAIN
        pl.font.size = Pt(13)
        pl.font.color.rgb = C_TEXT
        pl.space_before = Pt(5)

    # =========================================================================
    # SLIDE 4: 廠內呼吸閥 BV 實際規格書解讀
    # =========================================================================
    s4 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s4, "三、廠內呼吸閥（BV）實際規格解讀", 4, "第三溶劑精餾及增設槽區卸料站設計（JOB NO. 17036E｜BV-684 / BV-685）")

    # Left: Actual spec image
    add_card(s4, 0.58, 1.30, 5.85, 5.60, accent_color=C_NAVY, bg_color=C_WHITE)
    add_picture_fit(s4, os.path.join(IMG_DIR, "spec_bv_684.png"), 0.70, 1.48, 5.60, 5.05)
    cap = s4.shapes.add_textbox(Inches(0.70), Inches(6.55), Inches(5.60), Inches(0.30))
    cp = cap.text_frame.paragraphs[0]
    cp.alignment = PP_ALIGN.CENTER
    cp.text = "▲ 廠內採購規格書（BV-684 / BV-685，TK-684 / TK-685 API-650）"
    cp.font.name = FONT_MAIN
    cp.font.size = Pt(11)
    cp.font.color.rgb = C_MUTED

    # Right: Key spec table
    rows, cols = 9, 2
    tbl_shape = s4.shapes.add_table(rows, cols, Inches(6.65), Inches(1.30), Inches(6.15), Inches(5.60))
    tbl = tbl_shape.table
    tbl.columns[0].width = Inches(1.88)
    tbl.columns[1].width = Inches(4.27)

    spec_data = [
        ("規格項目", "廠內實際規格（BV-684 / BV-685）"),
        ("口徑與連接", "2\"（ANSI 150# RF 突面法蘭）"),
        ("排放方式", "密閉接管排放（Closed Vent / Pipe-Away：Yes）"),
        ("閥盤型式", "膜片式（DIAPHRAGM）＋ 316L S.S. 配重片"),
        ("接觸介質材質", "本體/閥盤/閥座/導桿：316L S.S.｜膜片：TEFLON"),
        ("適用介質與溫度", "CPN 蒸氣（Vapor），操作溫度 35 ℃"),
        ("正壓設定 / 洩放量", "Design / Set：+800 mmH2Og（64.8 NM³/hr）"),
        ("負壓設定 / 吸入量", "Design -70 / Set -50 mmH2Og（43.8 NM³/hr）"),
        ("阻火器壓降限制", "Allowable dP < 25 mmH2O（嚴防堵塞！）"),
    ]
    for r, (k, v) in enumerate(spec_data):
        if r == 0:
            style_cell(tbl.cell(r, 0), k, 13, True, C_WHITE, C_NAVY, PP_ALIGN.CENTER)
            style_cell(tbl.cell(r, 1), v, 13, True, C_WHITE, C_NAVY, PP_ALIGN.CENTER)
        else:
            bg = C_LIGHT_BG if r % 2 == 1 else C_WHITE
            is_hi = r in (2, 3, 6, 7)
            style_cell(tbl.cell(r, 0), k, 12, True, C_NAVY, bg)
            style_cell(tbl.cell(r, 1), v, 12, is_hi, C_RED if r == 7 else C_TEXT, bg)

    # =========================================================================
    # SLIDE 5: 廠內儲槽壓力保護階梯
    # =========================================================================
    s5 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s5, "四、廠內儲槽四道壓力保護階梯（單位：mmH2O）", 5, "由低壓到高壓每階間隔 300 mmH2O，分工明確不打架")

    ladder = [
        ("+1,100 mmH2O", "ERV 緊急排放閥", "火災或失控反應等極端超壓之最後大量洩壓防線", C_DARK_RED, C_SOFT_RED),
        ("+800 mmH2Og", "BV 呼吸閥（正壓側）", "異常超壓保護，採密閉接管排放（316L＋TEFLON 膜片）", C_ORANGE, C_SOFT_AMBER),
        ("+500 mmH2O", "PV 氮封排氣閥", "日常微正壓升高時優先排氣調節（現場修正設定值）", C_AMBER, C_SOFT_AMBER),
        ("≥ +40 mmH2O", "作業前／正常微正壓基準", "進／出料作業前必確認 ≥ 40 mmH2O，確保氮封保護有效", C_GREEN, C_SOFT_GREEN),
        ("0 mmH2O", "大氣壓基準線", "低於 0 即進入負壓區，儲槽開始承受外部大氣壓縮風險", C_GRAY, C_LIGHT_BG),
        ("-50 mmH2Og", "BV 呼吸閥（負壓側）", "出料或降溫產生真空時提前開啟吸入，防止槽體抽扁", C_BLUE, C_SOFT_BLUE),
        ("-70 mmH2Og", "API-650 負壓設計極限", "儲槽結構耐受底線！絕不可因阻火網或閥盤卡死而觸及", C_RED, C_SOFT_RED),
    ]

    for idx, (pval, name, desc, badge_col, row_bg) in enumerate(ladder):
        y = 1.32 + idx * 0.79
        # Pressure badge on left
        badge = s5.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.58), Inches(y), Inches(2.25), Inches(0.66))
        badge.adjustments[0] = 0.15
        badge.fill.solid()
        badge.fill.fore_color.rgb = badge_col
        badge.line.fill.background()
        btf = badge.text_frame
        btf.vertical_anchor = MSO_ANCHOR.MIDDLE
        bp = btf.paragraphs[0]
        bp.alignment = PP_ALIGN.CENTER
        bp.text = pval
        bp.font.name = FONT_MAIN
        bp.font.size = Pt(15)
        bp.font.bold = True
        bp.font.color.rgb = C_WHITE

        # Description bar on right
        bar = s5.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(2.98), Inches(y), Inches(9.82), Inches(0.66))
        bar.adjustments[0] = 0.08
        bar.fill.solid()
        bar.fill.fore_color.rgb = row_bg
        bar.line.color.rgb = badge_col
        bar.line.width = Pt(1.0)
        dtf = bar.text_frame
        dtf.word_wrap = True
        dtf.vertical_anchor = MSO_ANCHOR.MIDDLE
        dtf.margin_left = Inches(0.18)
        dp = dtf.paragraphs[0]
        r1 = dp.add_run()
        r1.text = f"{name}　｜　"
        r1.font.name = FONT_MAIN
        r1.font.size = Pt(14)
        r1.font.bold = True
        r1.font.color.rgb = badge_col
        r2 = dp.add_run()
        r2.text = desc
        r2.font.name = FONT_MAIN
        r2.font.size = Pt(13)
        r2.font.color.rgb = C_TEXT

    # =========================================================================
    # SLIDE 6: 廠內四種壓力閥門快速辨識
    # =========================================================================
    s6 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s6, "五、廠內四種壓力閥門辨識（避免 P&ID 與巡檢混淆）", 6, "PV / BV / ERV 屬儲槽微壓系統・PSV 屬管線高壓安全閥")

    tbl_s6 = s6.shapes.add_table(6, 5, Inches(0.58), Inches(1.32), Inches(12.22), Inches(4.55)).table
    col_w = [1.62, 2.65, 2.65, 2.55, 2.75]
    for i, w in enumerate(col_w):
        tbl_s6.columns[i].width = Inches(w)

    headers = ["比較項目", "PV 氮封排氣閥", "BV 呼吸閥", "ERV 緊急排放閥", "PSV 安全洩壓閥"]
    for c, h in enumerate(headers):
        bg = C_NAVY if c == 0 else (C_BLUE if c == 2 else C_NAVY)
        style_cell(tbl_s6.cell(0, c), h, 13, True, C_WHITE, bg, PP_ALIGN.CENTER)

    matrix = [
        ("廠內範例編號", "PV-680-2、PV-681-2", "BV-684、BV-685", "儲槽頂部緊急洩壓蓋/閥", "PSV-690、PSV-693"),
        ("安裝位置", "儲槽頂部氮封尾氣管", "API-650 常壓儲槽頂部", "API-650 常壓儲槽頂部", "液相管線（-15℃ Brine 冰水管）"),
        ("構造型式", "先導式（Pilot）膜片調節\n316L BA / PTFE / Class VI", "重力配重＋TEFLON 膜片\n316L S.S. / 密閉接管", "大口徑重力配重／鉸鏈\n緊急大量洩壓構造", "傳統彈簧式（ASME Sec VIII\n具 UV 鋼印）"),
        ("設定壓力", "+500 mmH2O", "+800 / -50 mmH2Og", "+1,100 mmH2O", "5 kg/cm²g\n（≈ 50,000 mmH2O）"),
        ("核心職責", "日常微壓穩壓排氣\n節省氮氣消耗", "儲槽正壓防鼓槽\n負壓提前防抽扁", "火災／失控反應時\n最後一道大量洩壓", "管線液體熱膨脹保護\n嚴禁與 BV 混用！"),
    ]
    for r, row_vals in enumerate(matrix, start=1):
        bg = C_LIGHT_BG if r % 2 == 1 else C_WHITE
        for c, val in enumerate(row_vals):
            cell_bg = C_SOFT_BLUE if c == 2 else bg
            bold = (c == 0) or (r == 4)
            col = C_NAVY if c == 0 else (C_RED if (c == 4 and r in (4, 5)) else C_TEXT)
            style_cell(tbl_s6.cell(r, c), val, 12, bold, col, cell_bg, PP_ALIGN.CENTER if r in (1, 4) and c > 0 else PP_ALIGN.LEFT)

    # Bottom warning banner
    warn = s6.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.58), Inches(6.05), Inches(12.22), Inches(0.82))
    warn.adjustments[0] = 0.12
    warn.fill.solid()
    warn.fill.fore_color.rgb = C_SOFT_RED
    warn.line.color.rgb = C_RED
    warn.line.width = Pt(1.2)
    wtf = warn.text_frame
    wtf.word_wrap = True
    wtf.vertical_anchor = MSO_ANCHOR.MIDDLE
    wtf.margin_left = Inches(0.20)
    wp = wtf.paragraphs[0]
    wp.text = "⚠️ 現場防呆提醒：PSV（5 kg/cm²g）與 BV（800 mmH2Og ≈ 0.08 kg/cm²g）耐壓等級相差超過 60 倍！巡檢與請購維修時務必核對 Tag 編號，絕不可混淆。"
    wp.font.name = FONT_MAIN
    wp.font.size = Pt(13)
    wp.font.bold = True
    wp.font.color.rgb = C_DARK_RED

    # =========================================================================
    # SLIDE 7: 呼吸閥定期檢查與保養標準（依 C50110-INV-01-01 2.1版 附件6.2）
    # =========================================================================
    s7 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s7, "六、呼吸閥檢查與保養（C50110-INV-01-01）", 7, "2.1 版｜每半年實施乙次，依附件 6.2《呼吸閥檢查表》9 項逐一檢點")

    # Left: 5.2 保養三鐵律 + 附件 6.1 壓力基準
    add_card(s7, 0.58, 1.32, 4.75, 5.55, accent_color=C_NAVY, bg_color=C_WHITE)
    tb7l = s7.shapes.add_textbox(Inches(0.76), Inches(1.50), Inches(4.40), Inches(5.25))
    tf7l = tb7l.text_frame
    tf7l.word_wrap = True
    p70 = tf7l.paragraphs[0]
    p70.text = "📋 5.2 呼吸閥檢查及保養規範"
    p70.font.name = FONT_MAIN
    p70.font.size = Pt(16)
    p70.font.bold = True
    p70.font.color.rgb = C_NAVY
    p70.space_after = Pt(10)

    rules52 = [
        ("5.2.1 檢查週期", "每半年實施檢查乙次，依附件 6.2《呼吸閥檢查表》執行（正常打 V，異常打 X 並註記備註）。", C_BLUE),
        ("5.2.2 配重片清潔", "配重片取出後「需照順序排列」，將每片配重片以「乾布擦拭」，再「依順序裝回」。", C_ORANGE),
        ("5.2.3 螺絲潤滑", "拆裝復原時，螺絲部份務必「上潤滑油後鎖回」，防止銹蝕咬死。", C_TEAL),
        ("附件 6.1 壓力基準", "儲槽氮封壓力錶正常作動範圍為 40～700 mmH2O（作業前必確認 ≥ 40 mmH2O）。", C_GREEN),
    ]
    for rtitle, rdesc, rcol in rules52:
        pr1 = tf7l.add_paragraph()
        pr1.text = f"▸ {rtitle}"
        pr1.font.name = FONT_MAIN
        pr1.font.size = Pt(14)
        pr1.font.bold = True
        pr1.font.color.rgb = rcol
        pr1.space_before = Pt(8)
        pr2 = tf7l.add_paragraph()
        pr2.text = rdesc
        pr2.font.name = FONT_MAIN
        pr2.font.size = Pt(12.5)
        pr2.font.color.rgb = C_TEXT
        pr2.space_before = Pt(2)

    # Right: 附件 6.2 完整 9 項檢點表
    tbl7 = s7.shapes.add_table(10, 2, Inches(5.55), Inches(1.32), Inches(7.25), Inches(5.55)).table
    tbl7.columns[0].width = Inches(0.85)
    tbl7.columns[1].width = Inches(6.40)
    style_cell(tbl7.cell(0, 0), "項次", 12, True, C_WHITE, C_NAVY, PP_ALIGN.CENTER)
    style_cell(tbl7.cell(0, 1), "附件 6.2《呼吸閥檢查表》檢點項目（C50110-INV-01-01(01)）", 12, True, C_WHITE, C_NAVY, PP_ALIGN.LEFT)

    items62 = [
        ("1", "呼吸閥外表是否完整？"),
        ("2", "呼吸閥外表是否無油漆剝落及無銹蝕？"),
        ("3", "呼吸閥配重片是否無氧化？"),
        ("4", "呼吸閥配重片是否能正常輕易的分開？"),
        ("5", "呼吸閥呼氣及吸氣過濾網是否清潔？"),
        ("6", "呼吸閥是否能正常作動？"),
        ("7", "消焰口（阻火器）外表是否完整？"),
        ("8", "消焰口外表是否無油漆剝落及無銹蝕？"),
        ("9", "消焰口呼氣及吸氣孔是否清潔無阻塞？"),
    ]
    for r, (num, item_txt) in enumerate(items62, start=1):
        bg = C_SOFT_BLUE if r >= 7 else (C_LIGHT_BG if r % 2 == 1 else C_WHITE)
        style_cell(tbl7.cell(r, 0), num, 12, True, C_BLUE if r >= 7 else C_NAVY, bg, PP_ALIGN.CENTER)
        style_cell(tbl7.cell(r, 1), item_txt, 12.5, r in (3, 4, 6, 9), C_TEXT, bg, PP_ALIGN.LEFT)

    # =========================================================================
    # SLIDE 8: 現場異常快速判斷與處置 SOP
    # =========================================================================
    s8 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s8, "七、現場異常快速判斷與緊急處置 SOP", 8, "發現壓力偏離、異味或異音時，第一時間正確應變")

    scenarios = [
        (
            "情境 A：壓力偏低／趨近負壓",
            "槽頂壓力 < +40 mmH2O\n或指針往負值偏轉",
            [
                "1. 立即暫停出料泵浦，防止負壓擴大。",
                "2. 確認氮封供氣管線壓力與調壓閥是否正常補氣。",
                "3. 檢查 BV 負壓側是否被異物、塑膠袋或積垢阻塞。",
                "4. 壓力未恢復至 ≥ 40 mmH2O 前，禁止恢復抽料！",
            ],
            C_BLUE,
            C_SOFT_BLUE,
        ),
        (
            "情境 B：壓力偏高持續攀升",
            "槽頂壓力 > +500 mmH2O\n且持續往 +800 上升",
            [
                "1. 立即暫停進料作業，並通知中控室與主管。",
                "2. 確認 PV 氮封排氣閥（500）是否正常開啟排氣。",
                "3. 檢查密閉排氣管（Pipe-Away）是否積液或閥門誤關。",
                "4. 警戒 ERV（1,100）動向，異常排除後再行復工。",
            ],
            C_RED,
            C_SOFT_RED,
        ),
        (
            "情境 C：異味、漏氣或顫振聲",
            "正常壓力下聞到溶劑味\n或聽到閥盤拍打聲",
            [
                "1. 勿直接靠近無防護吸入，注意上風處與配戴防護具。",
                "2. 研判可能為 TEFLON 膜片破損、起皺或結晶黏著。",
                "3. 檢查氮氣用量是否異常暴增（代表氣密失效）。",
                "4. 開立工務報修單，安排安全隔離後拆檢更換膜片。",
            ],
            C_ORANGE,
            C_SOFT_AMBER,
        ),
    ]

    for i, (stitle, cond, steps, col, soft_bg) in enumerate(scenarios):
        x = 0.58 + i * 4.15
        add_card(s8, x, 1.32, 3.92, 5.55, accent_color=col, bg_color=C_WHITE)

        # Top condition pill
        pill = s8.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x + 0.18), Inches(1.55), Inches(3.56), Inches(1.18))
        pill.adjustments[0] = 0.1
        pill.fill.solid()
        pill.fill.fore_color.rgb = soft_bg
        pill.line.color.rgb = col
        ptf = pill.text_frame
        ptf.word_wrap = True
        ptf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p1 = ptf.paragraphs[0]
        p1.alignment = PP_ALIGN.CENTER
        p1.text = stitle
        p1.font.name = FONT_MAIN
        p1.font.size = Pt(15)
        p1.font.bold = True
        p1.font.color.rgb = col
        p2 = ptf.add_paragraph()
        p2.alignment = PP_ALIGN.CENTER
        p2.text = cond
        p2.font.name = FONT_MAIN
        p2.font.size = Pt(13)
        p2.font.color.rgb = C_TEXT
        p2.space_before = Pt(6)

        # Steps list
        tb = s8.shapes.add_textbox(Inches(x + 0.20), Inches(2.90), Inches(3.52), Inches(3.80))
        tf = tb.text_frame
        tf.word_wrap = True
        ph = tf.paragraphs[0]
        ph.text = "標準應變處置步驟："
        ph.font.name = FONT_MAIN
        ph.font.size = Pt(14)
        ph.font.bold = True
        ph.font.color.rgb = C_NAVY
        ph.space_after = Pt(8)
        for st in steps:
            ps = tf.add_paragraph()
            ps.text = st
            ps.font.name = FONT_MAIN
            ps.font.size = Pt(13)
            ps.font.color.rgb = C_TEXT
            ps.space_after = Pt(10)

    # =========================================================================
    # SLIDE 9: 課後隨堂測驗（題目頁）
    # =========================================================================
    s9 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s9, "八、課後隨堂測驗（學員互動搶答）", 9, "共 5 題，檢核廠內規格與作業防呆記憶")

    add_card(s9, 0.58, 1.32, 12.22, 5.55, accent_color=C_NAVY, bg_color=C_WHITE)
    tb = s9.shapes.add_textbox(Inches(0.85), Inches(1.52), Inches(11.7), Inches(5.20))
    tf = tb.text_frame
    tf.word_wrap = True

    questions = [
        "1.（單選）進行儲槽進／出料作業前，應確認槽頂壓力正常落於多少以上？\n     (A) 0 mmH2O　　(B) 10 mmH2O　　(C) 40 mmH2O　　(D) 800 mmH2O",
        "2.（單選）廠內 API-650 儲槽設計負壓為 -70 mmH2Og，BV-684 負壓設定開啟壓力為多少？\n     (A) -50 mmH2Og　　(B) -70 mmH2Og　　(C) -100 mmH2Og　　(D) -200 mmH2Og",
        "3.（單選）當槽內壓力一路異常上升時，廠內三道正壓閥門的正確動作順序為何？\n     (A) BV(800) → PV(500) → ERV(1100)　　(B) PV(500) → BV(800) → ERV(1100)\n     (C) ERV(1100) → BV(800) → PV(500)　　(D) PSV → BV(800) → PV(500)",
        "4.（單選）廠內 BV-684 / BV-685 呼吸閥採用何種閥盤型式與密封膜片材質？\n     (A) 橡膠 O-ring 彈簧式　　(B) 鑄鐵硬密封　　(C) 膜片式（DIAPHRAGM）／TEFLON　　(D) 液封式",
        "5.（是非）BV-684 為密閉接管排放型（Pipe-Away: Yes），巡檢須留意出口管積液以免產生背壓影響開啟壓力。",
    ]
    for i, q in enumerate(questions):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = q
        p.font.name = FONT_MAIN
        p.font.size = Pt(14)
        p.font.color.rgb = C_TEXT
        p.space_after = Pt(14)

    # =========================================================================
    # SLIDE 10: 課後隨堂測驗（標準答案與記憶口訣）
    # =========================================================================
    s10 = prs.slides.add_slide(layout_blank)
    add_header_and_footer(s10, "九、隨堂測驗標準答案與現場口訣", 10, "講師解析與重點總結")

    add_card(s10, 0.58, 1.32, 12.22, 4.15, accent_color=C_GREEN, bg_color=C_WHITE)
    tb = s10.shapes.add_textbox(Inches(0.85), Inches(1.52), Inches(11.7), Inches(3.85))
    tf = tb.text_frame
    tf.word_wrap = True
    answers = [
        ("1. 答案：(C) 40 mmH2O", "作業前確認槽頂壓力維持於 +40 mmH2O 以上，確保氮封微正壓保護有效。"),
        ("2. 答案：(A) -50 mmH2Og", "在觸及 -70 mmH2Og 槽體負壓設計極限前，提前於 -50 mmH2Og 開啟吸氣防抽扁。"),
        ("3. 答案：(B) PV(500) → BV(800) → ERV(1100)", "每階間隔 300 mmH2O，依序提供日常調壓、異常洩壓與緊急洩壓保護。"),
        ("4. 答案：(C) 膜片式／TEFLON", "搭配全 316L S.S. 本體與配重片，兼顧耐溶劑腐蝕與高氣密性。"),
        ("5. 答案：⭕ 正確", "密閉接管若累積冷凝液會形成液封背壓，導致呼吸閥無法準時開啟。"),
    ]
    for i, (ans, exp) in enumerate(answers):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        r1 = p.add_run()
        r1.text = f"{ans}　｜　"
        r1.font.name = FONT_MAIN
        r1.font.size = Pt(15)
        r1.font.bold = True
        r1.font.color.rgb = C_GREEN
        r2 = p.add_run()
        r2.text = exp
        r2.font.name = FONT_MAIN
        r2.font.size = Pt(14)
        r2.font.color.rgb = C_TEXT
        p.space_after = Pt(14)

    # Bottom golden mantra banner
    mantra = s10.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.58), Inches(5.72), Inches(12.22), Inches(1.12))
    mantra.adjustments[0] = 0.15
    mantra.fill.solid()
    mantra.fill.fore_color.rgb = C_NAVY
    mantra.line.fill.background()
    mtf = mantra.text_frame
    mtf.word_wrap = True
    mtf.vertical_anchor = MSO_ANCHOR.MIDDLE
    mp1 = mtf.paragraphs[0]
    mp1.alignment = PP_ALIGN.CENTER
    mp1.text = "💡 鴻勝儲槽呼吸閥記憶口訣"
    mp1.font.name = FONT_MAIN
    mp1.font.size = Pt(14)
    mp1.font.bold = True
    mp1.font.color.rgb = RGBColor(0x93, 0xC5, 0xFD)
    mp2 = mtf.add_paragraph()
    mp2.alignment = PP_ALIGN.CENTER
    mp2.text = "「 40 以上才作業，500 － 800 － 1100 往上排，負 50 提前防抽扁！」"
    mp2.font.name = FONT_MAIN
    mp2.font.size = Pt(22)
    mp2.font.bold = True
    mp2.font.color.rgb = C_WHITE
    mp2.space_before = Pt(4)

    prs.save(OUT_PPTX)
    print("PPTX_SAVED:", OUT_PPTX)


if __name__ == "__main__":
    build()
