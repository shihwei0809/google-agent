# -*- coding: utf-8 -*-
"""
產生《回收液入料記錄 App (v25.0-D1) 現場簡易操作教學》6 頁 16:9 教學簡報
輸出：c:\GOOGLE ANGET\回收液入料記錄\docs\回收液入料記錄_v25_現場簡易操作教學.pptx
"""

import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PPT = os.path.join(OUT_DIR, "回收液入料記錄_v25_現場簡易操作教學.pptx")

# 企業色盤
C_NAVY = RGBColor(0x1B, 0x36, 0x5D)
C_BLUE = RGBColor(0x03, 0x6E, 0xB8)
C_ORANGE = RGBColor(0xFD, 0x79, 0x24)
C_PURPLE = RGBColor(0x6F, 0x42, 0xC1)
C_GREEN = RGBColor(0x28, 0xA7, 0x45)
C_RED = RGBColor(0xDC, 0x35, 0x45)
C_YELLOW = RGBColor(0xFF, 0xC1, 0x07)
C_BG = RGBColor(0xF4, 0xF7, 0xFA)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_TEXT = RGBColor(0x1F, 0x29, 0x37)
C_MUTED = RGBColor(0x5D, 0x6D, 0x7E)
C_BORDER = RGBColor(0xD0, 0xD7, 0xDE)
C_RED_BG = RGBColor(0xFF, 0xF5, 0xF5)
C_BLUE_BG = RGBColor(0xEA, 0xF3, 0xFA)
C_PURPLE_BG = RGBColor(0xF3, 0xE8, 0xFF)
C_GREEN_BG = RGBColor(0xE8, 0xF5, 0xE9)

FONT_NAME = "微軟正黑體"


def set_bg(slide, color):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, left, top, width, height, fill_color, border_color=None, border_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(width), Inches(height))
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill_color
    if border_color:
        sh.line.color.rgb = border_color
        sh.line.width = Pt(border_pt)
    else:
        sh.line.fill.background()
    if rounded:
        sh.adjustments[0] = 0.08
    return sh


def add_text(slide, left, top, width, height, text, size=16, bold=False, color=C_TEXT, align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.name = FONT_NAME
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    return tb


def add_bullets(slide, left, top, width, height, items, size=15, color=C_TEXT, space_after=8):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    for idx, (title, desc) in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = 1.25
        r1 = p.add_run()
        r1.text = title
        r1.font.name = FONT_NAME
        r1.font.size = Pt(size)
        r1.font.bold = True
        r1.font.color.rgb = C_NAVY
        if desc:
            r2 = p.add_run()
            r2.text = desc
            r2.font.name = FONT_NAME
            r2.font.size = Pt(size - 0.5)
            r2.font.bold = False
            r2.font.color.rgb = color
    return tb


def add_header(slide, title, subtitle, page_num):
    set_bg(slide, C_BG)
    # 頂部藍條 + 橘細線
    add_rect(slide, 0, 0, 13.333, 1.05, C_NAVY)
    add_rect(slide, 0, 1.05, 13.333, 0.06, C_ORANGE)
    add_text(slide, 0.55, 0.16, 10.8, 0.5, title, size=24, bold=True, color=C_WHITE)
    add_text(slide, 0.55, 0.65, 10.8, 0.35, subtitle, size=12.5, color=RGBColor(0xD6, 0xEA, 0xF8))
    add_text(slide, 11.8, 0.30, 1.1, 0.45, f"{page_num} / 6", size=14, bold=True, color=RGBColor(0xFD, 0xD8, 0xB5), align=PP_ALIGN.RIGHT)
    # 頁尾
    add_text(slide, 0.55, 7.12, 9.5, 0.3, "入料記錄 App (v25.0-D1) ｜ 線上入口：https://recycle-portal.pages.dev", size=10.5, color=C_MUTED)


def build_ppt():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # ========== Slide 1: 封面 ==========
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, C_NAVY)
    add_rect(s1, 0, 0, 0.35, 7.5, C_ORANGE)
    add_rect(s1, 0.35, 5.85, 12.983, 0.06, C_BLUE)

    # 徽章
    badge = add_rect(s1, 0.9, 1.25, 4.3, 0.48, C_BLUE, rounded=True)
    add_text(s1, 0.9, 1.28, 4.3, 0.42, "現場防呆升級 ｜ 版本 v25.0-D1", size=14, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_text(s1, 0.9, 2.0, 11.5, 1.2, "回收液入料記錄 App\n現場簡易操作教學", size=40, bold=True, color=C_WHITE)
    add_text(s1, 0.9, 3.85, 11.5, 0.9, "T100 回收液排程直選（自動排除非回收液） ➔ 同車多單合併 ➔ 待洩車輛三段獨立拍照", size=19, color=RGBColor(0xD6, 0xEA, 0xF8))

    # 網址框
    add_rect(s1, 0.9, 4.95, 7.8, 0.65, RGBColor(0x25, 0x46, 0x73), border_color=C_ORANGE, border_pt=1.5, rounded=True)
    add_text(s1, 1.1, 5.05, 7.4, 0.45, "📱 手機／電腦線上網址：https://recycle-portal.pages.dev", size=16, bold=True, color=RGBColor(0xFF, 0xE8, 0xCC))

    add_text(s1, 0.9, 6.25, 11.5, 0.6, "適用對象：製程三班現場操作員、取樣人員、現場主管 ｜ 編製日期：2026 年 12 月", size=14, color=RGBColor(0xA9, 0xBC, 0xD0))

    # ========== Slide 2: 一次看懂 4 步驟流程 ==========
    s2 = prs.slides.add_slide(blank)
    add_header(s2, "一、30 秒看懂新版作業流程（為什麼改版？）", "杜絕「跨夜未卸完誤放行」，從取樣那一刻就把車輛納入全廠待洩看板！", 2)

    steps = [
        ("STEP 1", "🧪 取樣建檔", C_BLUE, "T100 排程直選・免重打",
         "• 下拉直接選「回收液進料」排程\n• 同車多單自動跳合併＋加總數量\n• 掃工號帶出姓名，按儲存跳待洩看板"),
        ("STEP 2", "🧪 上傳品管照", C_PURPLE, "到品管室隨時補拍",
         "• 現場取樣當下免拍品管照\n• 走到品管室送樣時，在「待洩車輛」直接點紫色按鈕一鍵拍照上傳"),
        ("STEP 3", "📥 拍儲槽液位＋車輛照", C_BLUE, "準備開卸・免重打車號",
         "• 在「待洩車輛」點藍色按鈕\n• 只需拍「入料前儲槽液位照」與「車輛照」\n• 存完自動進入 ⏳ 卸料中"),
        ("STEP 4", "✅ 確認卸畢（拍後液位）", C_GREEN, "實測卸空才結案",
         "• 確認儲槽液位增量＋槽車歸零卸空\n• 點綠色按鈕拍「入料後液位照」\n• 系統自動計算歷時並結案"),
    ]

    x_start = 0.55
    card_w = 2.85
    gap = 0.28
    for idx, (tag, title, col, sub, body) in enumerate(steps):
        x = x_start + idx * (card_w + gap)
        add_rect(s2, x, 1.55, card_w, 4.15, C_WHITE, border_color=C_BORDER, border_pt=1.2, rounded=True)
        add_rect(s2, x, 1.55, card_w, 0.95, col, rounded=False)
        add_text(s2, x + 0.12, 1.62, card_w - 0.24, 0.3, tag, size=11, bold=True, color=RGBColor(0xE8, 0xF4, 0xFD))
        add_text(s2, x + 0.10, 1.92, card_w - 0.20, 0.45, title, size=15, bold=True, color=C_WHITE)

        add_rect(s2, x + 0.16, 2.65, card_w - 0.32, 0.36, C_BG, rounded=True)
        add_text(s2, x + 0.16, 2.67, card_w - 0.32, 0.32, sub, size=12, bold=True, color=col, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s2, x + 0.16, 3.15, card_w - 0.32, 2.4, body, size=13.5, color=C_TEXT)

        if idx < 3:
            add_text(s2, x + card_w + 0.01, 3.25, 0.26, 0.5, "➔", size=20, bold=True, color=C_ORANGE, align=PP_ALIGN.CENTER)

    # 底部重點框
    add_rect(s2, 0.55, 5.95, 12.23, 0.95, C_RED_BG, border_color=C_RED, border_pt=1.5, rounded=True)
    add_text(s2, 0.8, 6.08, 11.8, 0.72,
             "★ 防呆核心：STEP 2（品管照）、STEP 3（洩料前照）、STEP 4（確認卸畢）三顆按鈕「各自獨立」！\n"
             "   無論現場先去送樣、還是先開卸，都不會互相卡關；只要還沒做 STEP 4，車輛就永遠高掛在「📋 待洩車輛」提醒全體人員！",
             size=13.5, bold=True, color=C_RED)

    # ========== Slide 3: 步驟一 取樣建檔 ==========
    s3 = prs.slides.add_slide(blank)
    add_header(s3, "二、步驟一：🧪 取樣建檔（QC 同款排程直選 × 防呆過濾）", "僅抓取「回收液進料」T100 排程，動向固定進料、等級固定回收液，杜絕人員選錯！", 3)

    # 左側操作說明
    add_rect(s3, 0.55, 1.45, 6.2, 5.35, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s3, 0.85, 1.65, 5.6, 0.45, "操作步驟（選排程 → 掃工號 → 儲存）", size=18, bold=True, color=C_BLUE)
    add_bullets(s3, 0.85, 2.25, 5.6, 4.3, [
        ("1. 挑選 T100 回收液排程：", "綠色區塊已自動排除非回收液與出貨單，支援「今日／昨日／待取樣／顯示全部」篩選，選取後自動帶入單號、品名、槽號、車牌與數量。"),
        ("2. 同車多單自動合併：", "EBR-P1R、NBAC-P1R、CPN-P1R 同車有多筆單號時會自動彈出合併視窗，預設勾選當日未建檔單號並自動加總數量。"),
        ("3. 固定防呆欄位：", "「動向」固定為進料、「等級」固定為回收液，現場人員免選也不會誤選。"),
        ("4. 掃工號帶出送樣人員：", "輸入或掃描工號即自動帶出姓名；選填備註（可點 🌙 半夜放櫃）後按「💾 儲存」自動跳至待洩看板。"),
    ], size=13.5, space_after=11)

    # 右側手機示意畫面
    add_rect(s3, 7.25, 1.45, 5.5, 5.35, C_WHITE, border_color=C_NAVY, border_pt=2.0, rounded=True)
    add_rect(s3, 7.25, 1.45, 5.5, 0.55, C_BLUE)
    add_text(s3, 7.4, 1.54, 5.2, 0.38, "入料記錄 App  v25.0-D1", size=14, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER)
    # Tabs 模擬
    add_rect(s3, 7.25, 2.00, 1.83, 0.42, C_BLUE_BG)
    add_text(s3, 7.25, 2.04, 1.83, 0.34, "🧪 取樣建檔", size=11.5, bold=True, color=C_BLUE, align=PP_ALIGN.CENTER)
    add_text(s3, 9.08, 2.04, 1.83, 0.34, "📋 待洩車輛 (7)", size=11.5, color=C_MUTED, align=PP_ALIGN.CENTER)
    add_text(s3, 10.91, 2.04, 1.83, 0.34, "🔍 查詢歷史", size=11.5, color=C_MUTED, align=PP_ALIGN.CENTER)
    add_rect(s3, 7.25, 2.40, 1.83, 0.04, C_BLUE)

    # T100 綠色排程框模擬
    add_rect(s3, 7.50, 2.55, 5.0, 0.85, C_GREEN_BG, border_color=C_GREEN, rounded=True)
    add_text(s3, 7.62, 2.60, 4.76, 0.28, "🚛 T100 回收液排程（僅顯示回收液進料）", size=11, bold=True, color=C_GREEN)
    add_rect(s3, 7.62, 2.92, 4.76, 0.38, C_WHITE, border_color=C_GREEN, rounded=True)
    add_text(s3, 7.72, 2.97, 4.56, 0.28, "⏳[待取樣] ESPM411-... | EBR-P1R [槽:TKC08]", size=10.5, color=C_TEXT)

    # 表單欄位模擬（2x3 精簡格）
    fields_sim = [
        ("出通/入庫單號", "ESPM411-20261205001"),
        ("動向 / 等級（固定）", "進料 ｜ 回收液"),
        ("品名 / 槽號", "EBR-P1R ｜ TKC08"),
        ("車牌/櫃號 / 數量", "AAG-678 ｜ 16000 KG"),
    ]
    for idx_f, (fl, fv) in enumerate(fields_sim):
        row = idx_f // 2
        col_i = idx_f % 2
        fx = 7.50 + col_i * 2.55
        fy = 3.55 + row * 0.82
        add_text(s3, fx, fy, 2.45, 0.25, fl, size=10.5, bold=True, color=C_TEXT)
        add_rect(s3, fx, fy + 0.27, 2.45, 0.38, C_BG, border_color=C_BORDER, rounded=True)
        add_text(s3, fx + 0.08, fy + 0.32, 2.30, 0.28, fv, size=10.5, color=C_TEXT)

    add_text(s3, 7.50, 5.20, 5.0, 0.25, "送樣人員（工號自動帶出） / 備註", size=10.5, bold=True, color=C_TEXT)
    add_rect(s3, 7.50, 5.47, 5.0, 0.38, C_BG, border_color=C_BORDER, rounded=True)
    add_text(s3, 7.60, 5.52, 4.8, 0.28, "工號帶出姓名 ｜ 🌙 半夜放櫃", size=10.5, color=C_MUTED)

    add_rect(s3, 7.50, 6.02, 5.0, 0.52, C_BLUE, rounded=True)
    add_text(s3, 7.50, 6.06, 5.0, 0.44, "💾 儲存並進入「📋 待洩車輛」", size=13, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    # ========== Slide 4: 步驟二 待洩車輛看板與三顆獨立按鈕 ==========
    s4 = prs.slides.add_slide(blank)
    add_header(s4, "三、步驟二：📋 待洩車輛統一看板（三顆獨立按鈕）", "所有未結案車輛集中於同一頁，跨夜未卸車自動紅底置頂提醒！", 4)

    # 頂部狀態橫幅模擬
    add_rect(s4, 0.55, 1.35, 12.23, 0.72, RGBColor(0xFF, 0xF3, 0xCD), border_color=C_RED, border_pt=1.5, rounded=True)
    add_text(s4, 0.75, 1.42, 11.8, 0.60,
             "🚨 目前在廠未結案共 7 台（🧪 待洩未開卸 2 台 ｜ ⏳ 卸料中 5 台 ｜ 📸 待傳品管照 3 台）\n"
             "⚠️ 其中 2 台為「跨夜未卸完」車輛，請優先實測確認！",
             size=12.5, bold=True, color=RGBColor(0x72, 0x1C, 0x24))

    # 模擬卡片
    add_rect(s4, 0.55, 2.25, 12.23, 2.15, C_RED_BG, border_color=C_RED, border_pt=1.5, rounded=True)
    add_rect(s4, 0.55, 2.25, 0.14, 2.15, C_RED)
    add_text(s4, 0.85, 2.38, 3.2, 0.4, "HAB-5991/TKC07", size=17, bold=True, color=C_TEXT)
    add_rect(s4, 3.65, 2.42, 1.45, 0.30, C_RED, rounded=True)
    add_text(s4, 3.65, 2.43, 1.45, 0.28, "⚠️ 跨夜未卸", size=10.5, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    # 右上角三個狀態標籤
    add_rect(s4, 7.6, 2.42, 1.35, 0.30, C_YELLOW, rounded=True)
    add_text(s4, 7.6, 2.43, 1.35, 0.28, "⏳ 卸料中", size=10.5, bold=True, color=C_TEXT, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
    add_rect(s4, 9.05, 2.42, 1.65, 0.30, C_GREEN_BG, rounded=True)
    add_text(s4, 9.05, 2.43, 1.65, 0.28, "✅ 品管照已傳", size=10.5, bold=True, color=C_GREEN, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
    add_rect(s4, 10.8, 2.42, 1.75, 0.30, C_BLUE_BG, rounded=True)
    add_text(s4, 10.8, 2.43, 1.75, 0.28, "✅ 洩料前已拍", size=10.5, bold=True, color=C_BLUE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_text(s4, 0.85, 2.82, 11.5, 0.32, "洩料前時間：2026-12-02 22:15:00　　📸 品管照　📸 前液位　📸 車輛照　｜　備註：🌙 半夜放櫃", size=12, color=C_MUTED)

    # 三顆獨立按鈕
    add_rect(s4, 0.85, 3.30, 3.65, 0.52, C_PURPLE, rounded=True)
    add_text(s4, 0.85, 3.34, 3.65, 0.44, "🧪 上傳品管照", size=14, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_rect(s4, 4.72, 3.30, 3.85, 0.52, C_BLUE, rounded=True)
    add_text(s4, 4.72, 3.34, 3.85, 0.44, "📥 拍儲槽液位＋車輛照", size=14, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_rect(s4, 8.78, 3.30, 3.75, 0.52, C_GREEN, rounded=True)
    add_text(s4, 8.78, 3.34, 3.75, 0.44, "✅ 確認卸畢（拍後液位）", size=14, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    # 下方三個對應說明卡片
    desc_cols = [
        ("① 紫鈕：上傳品管照", C_PURPLE, C_PURPLE_BG,
         "• 走到品管室送樣時按下\n• 直接開啟手機相機拍照\n• 拍完秒傳雲端，右上角亮起「✅ 品管照已傳」"),
        ("② 藍鈕：拍儲槽液位＋車輛照", C_BLUE, C_BLUE_BG,
         "• 準備開始卸料時按下\n• 免重打車號，直接拍「前液位照」與「車輛照」\n• 存完自動切換為「⏳ 卸料中」"),
        ("③ 綠鈕：確認卸畢（拍後液位）", C_GREEN, C_GREEN_BG,
         "• 實測確認已完全卸空後按下\n• 拍攝「入料後儲槽液位照」\n• 結案移出待洩清單並自動計算歷時"),
    ]
    for i, (t, col, bg, d) in enumerate(desc_cols):
        x = 0.55 + i * 4.18
        add_rect(s4, x, 4.65, 3.88, 2.2, C_WHITE, border_color=col, border_pt=1.5, rounded=True)
        add_rect(s4, x, 4.65, 3.88, 0.46, bg)
        add_text(s4, x + 0.14, 4.71, 3.6, 0.36, t, size=14, bold=True, color=col)
        add_text(s4, x + 0.14, 5.20, 3.6, 1.55, d, size=13, color=C_TEXT)

    # ========== Slide 5: 步驟三 洩料前拍照 & 確認卸畢 ==========
    s5 = prs.slides.add_slide(blank)
    add_header(s5, "四、步驟三：拍洩料前照 ＆ 確認卸畢結案", "兩階段拍照皆會自動帶入車號，手機自動壓縮省流量、上傳不卡頓！", 5)

    # 左欄：拍洩料前照
    add_rect(s5, 0.55, 1.45, 5.9, 5.4, C_WHITE, border_color=C_BLUE, border_pt=1.5, rounded=True)
    add_rect(s5, 0.55, 1.45, 5.9, 0.60, C_BLUE)
    add_text(s5, 0.75, 1.55, 5.5, 0.42, "📥 點擊「拍儲槽液位＋車輛照」後", size=17, bold=True, color=C_WHITE)
    add_bullets(s5, 0.80, 2.25, 5.4, 4.3, [
        ("1. 自動帶入車號：", "畫面上方顯示「📥 洩料前拍照：車號」，完全不需重複打字。"),
        ("2. 拍攝兩張必填照片：", "\n   • 📸 入料前 - 儲槽液位照片\n   • 📸 入料前 - 車輛照片"),
        ("3. 儲存即刻轉為「卸料中」：", "照片自動壓縮存至 Cloudflare R2，卡片右上角會亮起「✅ 洩料前已拍」並可點擊查看照片。"),
        ("4. 若需返回：", "點上方「← 返回待洩車輛列表」即可回到清單。"),
    ], size=14, space_after=12)

    # 右欄：確認卸畢
    add_rect(s5, 6.88, 1.45, 5.9, 5.4, C_WHITE, border_color=C_GREEN, border_pt=1.5, rounded=True)
    add_rect(s5, 6.88, 1.45, 5.9, 0.60, C_GREEN)
    add_text(s5, 7.08, 1.55, 5.5, 0.42, "✅ 點擊「確認卸畢（拍後液位）」後", size=17, bold=True, color=C_WHITE)
    add_bullets(s5, 7.13, 2.25, 5.4, 4.3, [
        ("1. 現場實測雙確認：", "務必先確認「儲槽液位增量相符」且「槽車液位／壓力歸零已卸空」，嚴禁憑印象結案！"),
        ("2. 拍攝後液位照：", "拍攝「📸 入料後 - 儲槽液位照片」後點「✅ 完成入料記錄」。"),
        ("3. 自動移出待洩清單：", "系統自動計算卸料歷時，並將完整紀錄與 4 張照片歸檔至「🔍 查詢歷史」。"),
        ("4. 誤建／特殊異常處理：", "若打錯車號，管理員可點下方「🗑️ 作廢刪除」或「⚡ 強制結案（免拍照）」輸入管理密碼快速清理。"),
    ], size=14, space_after=12)

    # ========== Slide 6: 現場防呆守則 & 常見 Q&A ==========
    s6 = prs.slides.add_slide(blank)
    add_header(s6, "五、現場防呆三大鐵律 ＆ 手機使用小提醒", "養成 15 秒拍照習慣，徹底避免原料車未卸完離廠之重大缺失！", 6)

    # 左半：三大鐵律
    add_rect(s6, 0.55, 1.45, 6.1, 5.4, C_RED_BG, border_color=C_RED, border_pt=1.5, rounded=True)
    add_rect(s6, 0.55, 1.45, 6.1, 0.58, C_RED)
    add_text(s6, 0.78, 1.54, 5.6, 0.4, "🛡️ 現場人員三大防呆鐵律", size=17, bold=True, color=C_WHITE)
    add_bullets(s6, 0.80, 2.22, 5.6, 4.4, [
        ("鐵律 1【跨班交接先看紅底車】：", "\n早晚班交接第一件事，打開「📋 待洩車輛」確認所有「⚠️ 跨夜未卸」紅底車輛，實測液位前絕不放車！"),
        ("鐵律 2【沒按結案不歸還鑰匙／不解氣壓鎖】：", "\n一般車收車鑰匙、半夜放櫃鎖尾車氣壓煞車鎖，唯有拍完後液位照確認卸畢才開鎖放行。"),
        ("鐵律 3【半夜放櫃必建檔】：", "\n夜班取樣完成立刻建檔並點「🌙 半夜放櫃」，隔日早班與地磅室才能同步掌握在場車況。"),
    ], size=14.2, space_after=14)

    # 右半：手機 Q&A
    add_rect(s6, 6.95, 1.45, 5.83, 5.4, C_WHITE, border_color=C_NAVY, border_pt=1.5, rounded=True)
    add_rect(s6, 6.95, 1.45, 5.83, 0.58, C_NAVY)
    add_text(s6, 7.18, 1.54, 5.4, 0.4, "💡 手機操作常見問題 Q&A", size=17, bold=True, color=C_WHITE)
    add_bullets(s6, 7.20, 2.22, 5.35, 4.4, [
        ("Q1：手機畫面還是舊版怎麼辦？", "\n點擊頂部綠色「🎉 立即更新」橫幅，或直接點藍色標題列上的版本號（v25.0-D1）即可強制清除快取更新至最新版！"),
        ("Q2：為何排程裡找不到 IPA 或出貨車次？", "\n系統已自動排除所有非回收液與出貨排程，只保留「回收液進料」車次，避免人員誤選。"),
        ("Q3：同一台車有多張單號怎麼辦？", "\n選取 EBR-P1R / NBAC-P1R / CPN-P1R 時會自動跳出合併視窗，勾選後自動串接單號並加總數量。"),
        ("Q4：儲槽區沒有訊號能拍照嗎？", "\n可以！系統內建離線暫存，照片會先安全存於手機，恢復連線後自動補傳至雲端。"),
    ], size=13.0, space_after=10)

    prs.save(OUT_PPT)
    print("GENERATED_PPT:", OUT_PPT)


if __name__ == "__main__":
    build_ppt()
