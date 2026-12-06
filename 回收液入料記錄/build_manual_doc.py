# -*- coding: utf-8 -*-
"""
自動生成《回收液入料記錄 App (v25.0-D1) 現場操作手冊》Word (.docx) 與 PDF (.pdf)
供現場人員教育訓練與紙本／線上查閱使用
"""

import os
import subprocess
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DOCX = os.path.join(BASE_DIR, "回收液入料記錄_操作手冊.docx")
OUT_PDF = os.path.join(BASE_DIR, "回收液入料記錄_操作手冊.pdf")


def set_run_font(run, size_pt=11, bold=False, color_rgb=(31, 41, 55), font_name="微軟正黑體"):
    run.font.name = font_name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.color.rgb = RGBColor(*color_rgb)


def add_heading_bar(doc, text, color_hex="1B365D"):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(6)
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color_hex)
    pPr.append(shd)
    r = p.add_run(f"  {text}")
    set_run_font(r, size_pt=13, bold=True, color_rgb=(255, 255, 255))
    return p


def add_bullet(doc, title, desc):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(4)
    r1 = p.add_run(title)
    set_run_font(r1, size_pt=11, bold=True, color_rgb=(27, 54, 93))
    if desc:
        r2 = p.add_run(desc)
        set_run_font(r2, size_pt=11, bold=False, color_rgb=(31, 41, 55))
    return p


def add_callout(doc, title, body, bg_hex="FFF5F5", border_hex="DC3545", title_rgb=(185, 28, 28)):
    tbl = doc.add_table(rows=1, cols=1)
    cell = tbl.cell(0, 0)
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), bg_hex)
    tcPr.append(shd)
    borders = OxmlElement("w:tcBorders")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "24")
    left.set(qn("w:color"), border_hex)
    borders.append(left)
    tcPr.append(borders)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(4)
    r1 = p.add_run(title + "\n")
    set_run_font(r1, size_pt=11.5, bold=True, color_rgb=title_rgb)
    r2 = p.add_run(body)
    set_run_font(r2, size_pt=10.5, bold=False, color_rgb=(31, 41, 55))
    doc.add_paragraph()


def build():
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.65)
        section.bottom_margin = Inches(0.65)
        section.left_margin = Inches(0.75)
        section.right_margin = Inches(0.75)

    # 封面標題
    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_title = title_p.add_run("回收液入料記錄 App (v25.0-D1)\n現場人員操作手冊")
    set_run_font(r_title, size_pt=20, bold=True, color_rgb=(27, 54, 93))

    sub_p = doc.add_paragraph()
    sub_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_sub = sub_p.add_run("線上正式網址：https://recycle-portal.pages.dev ｜ 適用對象：現場操作員、取樣人員、現場主管")
    set_run_font(r_sub, size_pt=10.5, bold=True, color_rgb=(3, 105, 161))

    # 一、系統簡介與安裝
    add_heading_bar(doc, "一、系統簡介與手機 PWA 安裝方式")
    add_bullet(doc, "線上網址：", "使用手機 Chrome / Safari 或電腦瀏覽器開啟 https://recycle-portal.pages.dev 即可使用。")
    add_bullet(doc, "安裝至手機桌面：", "瀏覽器跳出「安裝 App」橫幅或點選右上角「加入主畫面」，即可像原生 App 一樣一鍵開啟，並支援儲槽區離線暫存。")
    add_bullet(doc, "版本更新：", "畫面頂部出現綠色「🎉 系統已發布新版本！點擊此處立即更新」橫幅時，點擊即可秒速更新；亦可點擊標題列版本號（v25.0-D1）強制更新。")

    # 二、步驟一：取樣建檔
    add_heading_bar(doc, "二、步驟一：🧪 取樣建檔（QC 同款排程直選 × 防呆過濾）", "036EB8")
    add_bullet(doc, "1. 挑選 T100 回收液進料排程：", "綠色排程區塊僅抓取「回收液進料」車次，系統已自動排除所有非回收液（如 IPA、UPS、電子級）與出貨單（ESXM），避免人員選錯。支援「📅 今日排程 / 📆 昨日排程 / 📦 待取樣排程 / 🔍 顯示全部」切換。")
    add_bullet(doc, "2. 同車次多單號自動合併：", "若選取 EBR-P1R、NBAC-P1R、CPN-P1R 且同車牌／櫃號有 2 筆以上單號，系統會自動彈出「🚛 同車次多單號合併確認」視窗，預設勾選當日未建檔的連續單號，確認後自動以逗號串接單號並加總數量（例如 8000 KG + 8000 KG = 16000 KG）。")
    add_bullet(doc, "3. 固定防呆欄位：", "「動向」固定為進料、「等級」固定為回收液，防止誤選其他等級或出貨動向。")
    add_bullet(doc, "4. 工號自動帶出姓名：", "在「送樣人員」左側欄位掃描或輸入工號（會自動轉大寫），右側即自動帶出姓名；若查無工號亦可直接手動輸入姓名。")
    add_bullet(doc, "5. 備註與儲存：", "若為半夜放櫃可點「🌙 半夜放櫃」快捷鈕，按下「💾 儲存並進入「📋 待洩車輛」」即完成建檔並自動跳轉。")

    # 三、步驟二：待洩車輛看板
    add_heading_bar(doc, "三、步驟二：📋 待洩車輛看板（三段獨立拍照防呆）", "6F42C1")
    add_bullet(doc, "跨夜紅底置頂提醒：", "凡建檔日期早於今日且尚未卸畢結案的車輛，卡片會自動以紅底置頂並標註「⚠️ 跨夜未卸」，交接班一眼辨識。")
    add_bullet(doc, "🧪 上傳品管照（紫色按鈕）：", "送樣至品管室時點擊開啟相機拍照上傳，完成後卡片顯示「✅ 品管照已傳」。")
    add_bullet(doc, "📥 拍儲槽液位＋車輛照（藍色按鈕）：", "準備開卸時點擊，免重打車號，依序拍攝「入料前儲槽液位照片」與「車輛照片」，儲存後狀態轉為「⏳ 卸料中」。")
    add_bullet(doc, "✅ 確認卸畢（拍後液位）（綠色按鈕）：", "務必現場實測確認儲槽液位增量相符且槽車歸零卸空後再點擊，拍攝「入料後儲槽液位照片」，系統自動計算卸料歷時並歸檔至歷史查詢。")

    # 四、步驟三：查詢歷史與管理員維護
    add_heading_bar(doc, "四、步驟三：🔍 查詢歷史與管理員維護", "28A745")
    add_bullet(doc, "密碼解鎖查詢：", "切換至「🔍 查詢歷史」輸入授權密碼（預設 7588555）後，可依狀態篩選（全部 / 已取樣 / 待入料 / 已完成）或搜尋車號、單號、品名、槽號、送樣人員，並可點擊查看 4 張照片。")
    add_bullet(doc, "管理員快捷處理：", "若發生誤建單或需免拍照結案，可點擊卡片下方「⚡ 管理員強制結案」或「🗑️ 作廢刪除」（輸入管理密碼後同步清除 Cloudflare D1、R2 與 Google 試算表）。")

    # 五、三大防呆鐵律
    add_callout(
        doc,
        "🛡️ 現場人員三大防呆鐵律",
        "1. 【跨班交接先看紅底車】早晚班交接第一件事打開「📋 待洩車輛」，確認所有「⚠️ 跨夜未卸」紅底車輛，實測液位前絕不放行。\n"
        "2. 【沒按結案不歸還鑰匙／不解氣壓鎖】一般車收車鑰匙、半夜放櫃鎖尾車氣壓煞車鎖，唯有拍完後液位照確認卸畢才開鎖放行。\n"
        "3. 【半夜放櫃必建檔】夜班取樣完成立刻建檔並點「🌙 半夜放櫃」，確保隔日早班與地磅室同步掌握在場車況。"
    )

    # 六、常見問題 Q&A
    add_heading_bar(doc, "五、常見問題 Q&A", "334155")
    add_bullet(doc, "Q1：為何在 T100 排程下拉選單找不到 IPA 或出貨的車次？", "本系統為回收液入料專用，已自動排除所有非回收液（工業級/電子級/UPS/IF）及出貨單（ESXM），只保留「回收液進料」排程，避免選錯。")
    add_bullet(doc, "Q2：儲槽區沒有 4G / Wi-Fi 訊號時怎麼辦？", "可照常建檔與拍照，資料與照片會先安全暫存於手機 IndexedDB，回到有訊號處時系統會自動背景補傳至雲端。")
    add_bullet(doc, "Q3：如何手動將 D1 資料同步回寫至 Google 試算表？", "進入「🔍 查詢歷史」解鎖後，點擊上方「🔄 同步 D1 回寫試算表」即可。")

    doc.save(OUT_DOCX)
    print("GENERATED_DOCX:", OUT_DOCX)

    # 嘗試使用 Word COM 轉存 PDF
    ps_cmd = (
        f'$word = New-Object -ComObject Word.Application; '
        f'$word.Visible = $false; '
        f'$doc = $word.Documents.Open("{OUT_DOCX}"); '
        f'$doc.SaveAs([ref]"{OUT_PDF}", [ref]17); '
        f'$doc.Close(); $word.Quit()'
    )
    try:
        res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True, timeout=60)
        if res.returncode == 0 and os.path.exists(OUT_PDF):
            print("GENERATED_PDF:", OUT_PDF)
        else:
            print("PDF_EXPORT_SKIPPED:", res.stderr.strip())
    except Exception as ex:
        print("PDF_EXPORT_SKIPPED:", ex)


if __name__ == "__main__":
    build()
