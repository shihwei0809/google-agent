"""自動產出「優缺失巡檢記錄系統_組長操作手冊.docx」與「.pdf」（含 v1.8.0 全套真實系統截圖）"""
import os
from docx import Document
from docx.shared import Pt, Inches, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SHOT_DIR = os.path.join(BASE_DIR, "_manual_assets", "screenshots")
DOCX_PATH = os.path.join(BASE_DIR, "優缺失巡檢記錄系統_組長操作手冊.docx")
PDF_PATH = os.path.join(BASE_DIR, "優缺失巡檢記錄系統_組長操作手冊.pdf")

NAVY = RGBColor(0x0F, 0x2B, 0x5B)
BLUE = RGBColor(0x1D, 0x4E, 0xD8)
DARK = RGBColor(0x1F, 0x29, 0x37)
MUTED = RGBColor(0x4B, 0x55, 0x63)


def set_cell_bg(cell, hex_color):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=80, bottom=80, left=120, right=120):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for m, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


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


def style_run(run, size=10.5, bold=False, color=DARK, font_name="微軟正黑體"):
    run.font.name = font_name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = color


def add_heading_bar(doc, text, page_break=False):
    if page_break:
        doc.add_page_break()
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    set_cell_bg(cell, "0F2B5B")
    set_cell_margins(cell, top=100, bottom=100, left=160, right=160)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    r = p.add_run(text)
    style_run(r, size=13, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(3)
    sp.paragraph_format.space_after = Pt(3)


def add_tip_box(doc, title, text, bg="EFF6FF", border_color="3B82F6"):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, color=border_color)
    cell = tbl.cell(0, 0)
    set_cell_bg(cell, bg)
    set_cell_margins(cell, top=90, bottom=90, left=150, right=150)
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    r1 = p.add_run(title + "：")
    style_run(r1, size=10, bold=True, color=NAVY)
    r2 = p.add_run(text)
    style_run(r2, size=10, bold=False, color=DARK)
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(2)
    sp.paragraph_format.space_after = Pt(2)


def add_bullet(doc, lead, body):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.5)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(3)
    r1 = p.add_run("▸ " + lead)
    style_run(r1, size=10.5, bold=True, color=BLUE)
    r2 = p.add_run(body)
    style_run(r2, size=10.5, bold=False, color=DARK)


def add_screenshot(doc, filename, caption, width_in=5.8):
    path = os.path.join(SHOT_DIR, filename)
    if not os.path.exists(path):
        print(f"[WARN] Missing screenshot: {path}")
        return
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(4)
    p_img.paragraph_format.space_after = Pt(2)
    p_img.paragraph_format.keep_with_next = True
    run = p_img.add_run()
    run.add_picture(path, width=Inches(width_in))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_before = Pt(0)
    p_cap.paragraph_format.space_after = Pt(8)
    rc = p_cap.add_run(caption)
    style_run(rc, size=9.5, bold=True, color=MUTED)


def build_doc():
    doc = Document()

    # 頁面邊界設定（A4）
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(1.6)
        sec.bottom_margin = Cm(1.6)
        sec.left_margin = Cm(1.8)
        sec.right_margin = Cm(1.8)

    # 預設字型
    normal = doc.styles["Normal"]
    normal.font.name = "微軟正黑體"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "微軟正黑體")

    # ==================== 封面抬頭區 ====================
    banner = doc.add_table(rows=1, cols=1)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = banner.cell(0, 0)
    set_cell_bg(c, "0F2B5B")
    set_cell_margins(c, top=220, bottom=220, left=220, right=220)
    p1 = c.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_title = p1.add_run("優缺失巡檢記錄系統 — 組長操作手冊")
    style_run(r_title, size=20, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
    p2 = c.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(6)
    r_sub = p2.add_run("現場巡檢填報 · 配套加點表揚 · 缺失改善結案 · 保管人維護 · 個人年度查詢")
    style_run(r_sub, size=10.5, bold=False, color=RGBColor(0xBF, 0xDB, 0xFE))

    doc.add_paragraph()

    # 文件資訊表
    info_rows = [
        ("系統版本", "v1.8.1（Cloudflare D1 雲端正式版）", "適用對象", "各班組組長（現場巡檢與改善結案）"),
        ("正式網址", "https://inspection-log-pwa.pages.dev", "對應辦法", "現場優缺失巡檢計點辦法 正式版 v1.1"),
        ("登入方式", "組長帳號／代號 ＋ 組長密碼（預設 1234）", "個人查詢", "員工工號 ＋ 個人密碼（預設＝本人大寫工號）"),
    ]
    t_info = doc.add_table(rows=len(info_rows), cols=4)
    t_info.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(t_info)
    for r_idx, (k1, v1, k2, v2) in enumerate(info_rows):
        row = t_info.rows[r_idx]
        for c_idx, txt in enumerate([k1, v1, k2, v2]):
            cell = row.cells[c_idx]
            set_cell_margins(cell, top=65, bottom=65, left=100, right=100)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            if c_idx in (0, 2):
                set_cell_bg(cell, "E2E8F0")
                style_run(p.add_run(txt), size=9.5, bold=True, color=NAVY)
            else:
                set_cell_bg(cell, "FFFFFF")
                style_run(p.add_run(txt), size=9.5, bold=False, color=DARK)

    doc.add_paragraph()

    add_tip_box(
        doc,
        "★ 組長 1 分鐘快速上手口訣",
        "① 開啟網址選「組長登入」進入系統 → ② 現場發現缺失選區域自動帶出保管人、點選標準代碼並拍照送出 → "
        "③ 優良表現選「優點」並依 P-1～P-10 幫組員加分 → ④ 缺失改善後到「記錄清單」點「✓ 結案」拍照存證 → "
        "⑤ 公用電腦用完務必點右上角「登出」返回入口首頁。",
        bg="ECFDF5",
        border_color="10B981",
    )

    # ==================== 第一章：登入系統與手機安裝 ====================
    add_heading_bar(doc, "一、系統登入與角色權限分流（含手機 PWA 安裝）")
    add_bullet(doc, "統一登入首頁：", "開啟 https://inspection-log-pwa.pages.dev 後，所有人員都會先看到入口登入畫面。一般同仁輸入工號僅會進入「個人年度查詢」畫面；組長請切換至「組長登入」頁籤，選擇自己的姓名（或代號）並輸入密碼即可進入完整巡檢作業介面。")
    add_bullet(doc, "組長預設密碼：", "首次登入預設密碼為 1234（登入後可點擊右上角組長名稱自行更改為專屬密碼與代號）。")
    add_screenshot(doc, "01_login_gate.png", "圖 1-1：統一登入入口首頁（切換至「組長登入」頁籤登入系統）", width_in=5.6)

    add_bullet(doc, "手機加入桌面（推薦現場使用）：", "以手機 Chrome（Android）或 Safari（iPhone）開啟網址後，點擊頂部藍色橫幅「立即安裝」（iPhone 點底部「分享 → 加入主畫面」），即可在手機桌面產生專屬 App 圖示，現場單手巡檢秒開、斷網也能先記錄再自動補傳。")
    add_screenshot(doc, "10_pwa_mobile_view.png", "圖 1-2：手機版現場巡檢畫面與頂部 PWA 安裝橫幅", width_in=2.5)

    # ==================== 第二章：現場缺失快速填報 ====================
    add_heading_bar(doc, "二、現場缺失快速填報（30 秒完成拍照存證）", page_break=True)
    add_bullet(doc, "步驟 1｜確認性質：", "預設為「缺失 / 待改善」。")
    add_bullet(doc, "步驟 2｜點選區域（自動帶入保管人）：", "點擊對應區域（如「地磅區」、「68區」、「倉儲區」），系統會自動勾選該區域所有保管人；若當天有人休假或請假，點一下名字即可取消勾選，不會誤扣。")
    add_bullet(doc, "步驟 3｜選擇分類與標準缺失代碼：", "點選 5 大分類（工安環保、作業流程、設備保養、5S整理整頓、服務態度與紀律），再點擊下方標準缺失條款（如 1-4、4-1），系統自動帶入對應等級與說明文字。")
    add_screenshot(doc, "02_add_deficiency_top.png", "圖 2-1：新增缺失記錄（點選區域自動帶入保管人＋一鍵套用標準缺失項目）", width_in=5.7)

    add_bullet(doc, "步驟 4｜語音轉文字與拍照存證：", "可點「開始語音輸入」直接用說的轉繁體中文，或點常用片語快速補述；點擊「立即拍照」最多上傳 8 張現場照片（系統自動壓縮，確保不超流量與資料庫上限）。")
    add_bullet(doc, "步驟 5｜送出與離線防呆：", "設定改善期限後點「送出優缺失記錄」即完成雲端存檔。若廠區角落訊號不良，系統會自動暫存於手機離線佇列，走出廠區連上網路時自動靜默補傳。")
    add_screenshot(doc, "03_add_deficiency_bottom.png", "圖 2-2：語音輸入、現場拍照、改善期限與送出按鈕", width_in=5.7)

    # ==================== 第三章：優點表揚與配套加點 ====================
    add_heading_bar(doc, "三、優點表揚與配套加點（v1.1 P-1～P-10）", page_break=True)
    add_bullet(doc, "切換優點模式：", "點擊「優點 / 亮點表揚」後，系統會展開最新《現場優缺失巡檢計點辦法 v1.1》全套 10 項配套加點標準（P-1～P-10，加點力道 +1 / +2 / +3 / +5）。")
    add_bullet(doc, "組長加分權限與防呆：", "組長可對「組員」直接給予正數加分並依實況調整每人點數；為維持公允，系統自動禁止組長「幫自己加分」或「幫其他組長加分」（組長本人加分由課長／管理員核定）。")
    add_screenshot(doc, "04_add_strength_bonus.png", "圖 3-1：優點表揚與 v1.1 全套 10 項配套加點標準（P-1～P-10 含 +5 點重大獎勵）", width_in=5.7)

    # P-1 ~ P-10 速查簡表
    bonus_rows = [
        ("P-1", "一般優點表揚", "+1", "區域 5S 維持優異、主動協助引導司機、表單詳實零缺漏"),
        ("P-2", "落實自主檢查與異常通報", "+1~+2", "發現設備／品質／健康危害異常，即時呈報並協助釐清改善"),
        ("P-3", "主動支援突發／跨區協助", "+1~+2", "主動支援突發異常應變，或積極協助跨區工作推展表現優異"),
        ("P-4", "提報不安全行為（工安預防）", "+2", "主動發現並即時勸阻／提報人員不安全作業行為（含承攬商或司機）"),
        ("P-5", "工作方法改進／節能減廢", "+2", "改進作業方法提升效率，或推動廢棄物分類減量有具體事蹟"),
        ("P-6", "主動學習與專業證照提升", "+2", "主動參與訓練（如堆高機、工安證照）並實際應用於現場"),
        ("P-7", "全月零缺失獎勵", "+2", "當月個人（或該班組）巡檢完全零缺失紀錄者"),
        ("P-8", "改善提案（具方案計畫）", "+3", "提出具體有效之改善提案（需有方案計畫）並獲採納"),
        ("P-9", "重大異常應變／攔截事故／緊急救護", "+5", "洩漏或災害即時妥善處置、緊急救護、或即時攔截重大工安／錯閥風險"),
        ("P-10", "重大改善落地成效／連續一季零缺失", "+5", "改善方案顯著降本提效，或個人連續 3 個月巡檢完全零缺失"),
    ]
    tb = doc.add_table(rows=len(bonus_rows) + 1, cols=4)
    tb.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tb)
    headers = ["代碼", "配套加點類別", "加點", "適用情形簡述"]
    for i, h in enumerate(headers):
        cell = tb.rows[0].cells[i]
        set_cell_bg(cell, "0F2B5B")
        set_cell_margins(cell, top=55, bottom=55, left=80, right=80)
        style_run(cell.paragraphs[0].add_run(h), size=9, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
    for r_idx, row_data in enumerate(bonus_rows, start=1):
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row_data):
            cell = tb.rows[r_idx].cells[c_idx]
            set_cell_bg(cell, bg)
            set_cell_margins(cell, top=45, bottom=45, left=80, right=80)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            is_hi = c_idx == 2 and "+5" in val
            style_run(p.add_run(val), size=8.8, bold=(c_idx in (0, 2)), color=(RGBColor(0xB4, 0x53, 0x09) if is_hi else DARK))

    # ==================== 第四章：記錄清單與缺失改善結案 ====================
    add_heading_bar(doc, "四、記錄清單檢視與缺失改善結案", page_break=True)
    add_bullet(doc, "隱私遮蔽機制：", "切換至「記錄清單與結案」分頁，組長可即時查看全廠待辦缺失與優點表揚。為避免同儕壓力，系統在組長視角會自動隱藏「缺失當事人姓名與扣點分數」（優點表揚維持公開顯示）。")
    add_bullet(doc, "快速篩選待辦：", "可依「性質（僅缺失／僅優點）」、「狀態（待改善／已結案）」、「區域」與日期區間篩選。")
    add_screenshot(doc, "05_records_list.png", "圖 4-1：記錄清單與結案分頁（組長模式自動遮蔽缺失人員，待改善項目附結案鈕）", width_in=5.7)

    add_bullet(doc, "執行改善結案：", "現場確認缺失已改善完成後，點擊該筆卡片上的「✓ 結案」按鈕，系統會自動帶入您的組長姓名；填寫改善措施說明並上傳改善後照片，按下「確認結案」即完成追蹤閉環。")
    add_screenshot(doc, "06_close_modal.png", "圖 4-2：缺失改善結案彈窗（自動帶入結案組長、填寫改善說明與拍照存證）", width_in=5.5)

    # ==================== 第五章：區域保管人設定 ====================
    add_heading_bar(doc, "五、區域保管人設定（現場異動即時調整）", page_break=True)
    add_bullet(doc, "多位保管人維護：", "切換至「區域保管人設定」分頁，點選各區域下方的同仁姓名即可新增或移除保管人（不限人數）。第一位被選取者會標記「★主」作為主保管人。")
    add_bullet(doc, "即時同步全廠：", "調整完畢後點擊右上角「儲存保管人設定」，全廠組長往後於填報表單選擇該區域時即會自動帶入最新保管人名單。")
    add_screenshot(doc, "07_custodians_setting.png", "圖 5-1：區域保管人設定（支援複選多位保管人，第一位為 ★主保管）", width_in=5.7)

    # ==================== 第六章：改密碼／代號與個人年度查詢 ====================
    add_heading_bar(doc, "六、組長密碼／代號修改與個人年度查詢", page_break=True)
    add_bullet(doc, "修改組長密碼與自訂代號：", "點擊右上角「俊翰 · 切換」按鈕，可於彈窗下方展開「修改密碼／登入代號」功能，將預設密碼 1234 改為專屬密碼，亦可設定簡短代號（如 L01）。")
    add_screenshot(doc, "08_leader_pwd_alias.png", "圖 6-1：組長帳號管理彈窗（支援切換帳號、自行修改密碼與登入代號）", width_in=5.4)

    add_bullet(doc, "查詢個人年度優缺失與點數：", "組長與所有同仁皆可透過「個人查詢」（或未登入首頁的「同仁查詢」），輸入「員工工號＋個人密碼」（預設即本人大寫工號，例 C0704），查看自己當年度的起始基準點、累計扣點、表現優良加點、目前剩餘點數與逐筆完整紀錄，並可切換年份或修改個人密碼。")
    add_screenshot(doc, "09_my_records_query.png", "圖 6-2：個人年度優缺失與計點查詢畫面（僅本人可見，含年度點數摘要與完整明細）", width_in=5.6)

    # ==================== 第七章：權限邊界與常見 Q&A ====================
    add_heading_bar(doc, "七、組長權限邊界與常見問題 Q&A", page_break=True)

    qa_rows = [
        ("組長與管理員權限有何不同？", "組長可執行：新增優缺失（含幫組員加分）、檢視清單與改善結案、維護區域保管人、編輯區域／人員／片語、查詢個人年度點數。僅管理員（課長）可執行：檢視全廠缺失當事人姓名、人員計點總表與 Excel 匯出、課長快速加分、計點規則調整與重設他人密碼。"),
        ("為什麼組長不能幫自己或其他組長加分？", "為符合公平稽核原則，後端 API 已強制鎖定組長僅能對「組員」給正數加分；組長本人的優良表現加點統一由課長於後台核定。"),
        ("在廠區收訊不良或斷網時可以填報嗎？", "可以！系統具備離線優先機制（Offline-First），斷網送出會自動暫存於手機本機佇列，頂部會顯示「待補傳」徽章，連回網路時自動靜默補傳至雲端且不重複入帳。"),
        ("忘記組長密碼或個人查詢密碼怎麼辦？", "請聯絡管理員（課長），於後台「人員角色、工號與密碼管理」一鍵重設即可（組長重設後為 1234；個人查詢重設後恢復為本人大寫工號）。"),
        ("在公用電腦操作完畢要注意什麼？", "務必點擊右上角紅色「登出」按鈕，系統會清除本機登入狀態並立即退回統一登入首頁，避免下一位人員誤用您的組長身分填報或結案。"),
        ("如何更新到最新版本？", "每次系統發布更新時，畫面最上方會出現綠色橫幅「系統已發布新版本！點擊此處立即更新 」，直接點一下即可秒速升級，無需重新安裝。"),
    ]
    tqa = doc.add_table(rows=len(qa_rows) + 1, cols=2)
    tqa.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tqa)
    for i, h in enumerate(["常見問題", "處理方式與說明"]):
        cell = tqa.rows[0].cells[i]
        set_cell_bg(cell, "0F2B5B")
        set_cell_margins(cell, top=65, bottom=65, left=100, right=100)
        style_run(cell.paragraphs[0].add_run(h), size=10, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))
    for r_idx, (q, a) in enumerate(qa_rows, start=1):
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        c0, c1 = tqa.rows[r_idx].cells[0], tqa.rows[r_idx].cells[1]
        set_cell_bg(c0, bg)
        set_cell_bg(c1, bg)
        set_cell_margins(c0, top=60, bottom=60, left=100, right=100)
        set_cell_margins(c1, top=60, bottom=60, left=100, right=100)
        style_run(c0.paragraphs[0].add_run(q), size=9.5, bold=True, color=NAVY)
        style_run(c1.paragraphs[0].add_run(a), size=9.5, bold=False, color=DARK)

    doc.add_paragraph()
    p_end = doc.add_paragraph()
    p_end.alignment = WD_ALIGN_PARAGRAPH.CENTER
    style_run(p_end.add_run("優缺失巡檢記錄系統 v1.8.1 ｜ 製作人 shihwei0809 ｜ https://inspection-log-pwa.pages.dev"), size=9, color=MUTED)

    doc.save(DOCX_PATH)
    print(f"[OK] 已產生組長 Word 手冊：{DOCX_PATH}")

    try:
        import win32com.client
        word = win32com.client.Dispatch("Word.Application")
        word.Visible = False
        d = word.Documents.Open(DOCX_PATH)
        d.SaveAs(PDF_PATH, FileFormat=17)
        d.Close()
        word.Quit()
        print(f"[OK] 已產生組長 PDF 手冊：{PDF_PATH}")
    except Exception as e:
        print(f"[WARN] PDF 轉換略過：{e}")


if __name__ == "__main__":
    build_doc()
