#!/usr/bin/env python3
"""
自動產出《SOP與WI檢查表電子化檢點系統_移交公司資訊部架設申請書.docx》
公司正式簽核版 Word 格式（含表格底色、清晰層級、ISO 9001 合規對策與簽核欄）。
"""

from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

OUT_PATH = Path(__file__).resolve().parent / "SOP與WI檢查表電子化檢點系統_移交公司資訊部架設申請書.docx"

FONT_NAME = "微軟正黑體"
NAVY = "1E3A5F"
SUB_BG = "E8F0F8"
ZEBRA_BG = "F8FAFC"
BORDER_COLOR = "CBD5E1"


def set_cell_shading(cell, fill_hex: str):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=80, bottom=80, left=110, right=110):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for m, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{m}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders(table, color=BORDER_COLOR):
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


def style_run(run, size_pt=10, bold=False, color_rgb=None):
    run.font.name = FONT_NAME
    run._element.rPr.rFonts.set(qn("w:eastAsia"), FONT_NAME)
    run.font.size = Pt(size_pt)
    run.bold = bold
    if color_rgb:
        run.font.color.rgb = RGBColor(*color_rgb)


def add_section_heading(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(5)
    p.paragraph_format.keep_with_next = True
    pPr = p._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="12" w:space="2" w:color="{NAVY}"/></w:pBdr>'
    )
    pPr.append(pBdr)
    r = p.add_run(text)
    style_run(r, size_pt=12.5, bold=True, color_rgb=(30, 58, 95))
    return p


def add_bullet(doc, lead: str, body: str):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_before = Pt(1.5)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.15
    if lead:
        r1 = p.add_run(lead)
        style_run(r1, size_pt=10, bold=True, color_rgb=(15, 23, 42))
    r2 = p.add_run(body)
    style_run(r2, size_pt=10, bold=False, color_rgb=(30, 41, 59))
    return p


def add_styled_table(doc, headers, rows, col_widths_cm=None):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)

    # Header row
    hdr_row = table.rows[0]
    trPr = hdr_row._tr.get_or_add_trPr()
    trPr.append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
    trPr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))

    for idx, text in enumerate(headers):
        cell = hdr_row.cells[idx]
        if col_widths_cm:
            cell.width = Cm(col_widths_cm[idx])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, NAVY)
        set_cell_margins(cell, top=90, bottom=90, left=100, right=100)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        style_run(r, size_pt=9.5, bold=True, color_rgb=(255, 255, 255))

    # Data rows
    for r_idx, row_vals in enumerate(rows):
        row = table.rows[r_idx + 1]
        row._tr.get_or_add_trPr().append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
        bg = ZEBRA_BG if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row_vals):
            cell = row.cells[c_idx]
            if col_widths_cm:
                cell.width = Cm(col_widths_cm[c_idx])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            set_cell_shading(cell, bg)
            set_cell_margins(cell, top=70, bottom=70, left=100, right=100)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            r = p.add_run(str(val))
            style_run(r, size_pt=9, bold=(c_idx == 0), color_rgb=(30, 41, 59))

    return table


def build_doc():
    doc = Document()

    # 頁面邊界設定 (A4)
    for sec in doc.sections:
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.top_margin = Cm(1.8)
        sec.bottom_margin = Cm(1.8)
        sec.left_margin = Cm(1.8)
        sec.right_margin = Cm(1.8)

        # 頁首與頁尾
        hdr = sec.header.paragraphs[0]
        hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        hr = hdr.add_run("鴻勝化學科技股份有限公司｜資材課（C50110）系統移交資訊部申請書")
        style_run(hr, size_pt=8.5, color_rgb=(100, 116, 139))

        ftr = sec.footer.paragraphs[0]
        ftr.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fr = ftr.add_run("內部申請文件 — SOP / WI 檢查表電子化檢點系統（C50110-INV-02-01）技術移交規格書")
        style_run(fr, size_pt=8.5, color_rgb=(100, 116, 139))

    # 標題區
    t_p = doc.add_paragraph()
    t_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    t_p.paragraph_format.space_before = Pt(0)
    t_p.paragraph_format.space_after = Pt(4)
    tr = t_p.add_run("SOP / WI 檢查表電子化檢點系統")
    style_run(tr, size_pt=18, bold=True, color_rgb=(30, 58, 95))

    s_p = doc.add_paragraph()
    s_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    s_p.paragraph_format.space_before = Pt(0)
    s_p.paragraph_format.space_after = Pt(10)
    sr = s_p.add_run("移交公司資訊部內部架設申請與技術規格書")
    style_run(sr, size_pt=13, bold=True, color_rgb=(51, 65, 85))

    # 基本資料摘要表
    meta_rows = [
        ["申請單位", "資材部 資材課（C50110）", "申請日期", "2027-01-01"],
        ["對應文件", "C50110-INV-02-01 儲槽進出貨作業方法（3.1版）", "涵蓋表單", "6.1 ～ 6.5 共 5 張檢點表"],
        ["現行試運行站台", "Cloudflare Pages + D1（wi-checklist-system）", "移交目標", "公司內部伺服器正式架設與維運"],
    ]
    meta_tbl = doc.add_table(rows=len(meta_rows), cols=4)
    meta_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(meta_tbl)
    widths = [3.1, 6.2, 2.7, 5.4]
    for r_i, row_vals in enumerate(meta_rows):
        row = meta_tbl.rows[r_i]
        row._tr.get_or_add_trPr().append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
        for c_i, val in enumerate(row_vals):
            cell = row.cells[c_i]
            cell.width = Cm(widths[c_i])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            is_label = c_i in (0, 2)
            set_cell_shading(cell, SUB_BG if is_label else "FFFFFF")
            set_cell_margins(cell, top=65, bottom=65, left=90, right=90)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(val)
            style_run(r, size_pt=9, bold=is_label, color_rgb=(30, 58, 95) if is_label else (30, 41, 59))

    # 一、申請背景與移交目標
    add_section_heading(doc, "一、申請背景與移交目標")
    add_bullet(doc, "現況說明：", "資材課已完成《C50110-INV-02-01》全部 5 張現場檢點表（6.1 槽車泵料入儲槽、6.2 油槽車安檢清潔度、6.3 ISO TANK 作業、6.4 ISO TANK 取樣、6.5 油罐車放櫃前檢點）之電子化原型與試運行，支援平板／手機 PWA 現場填報、溢槽／接地防呆、A4 PDF 與原生 Excel（.xlsx 含手寫簽名圖）匯出。")
    add_bullet(doc, "移交資訊部原因：", "現行試運行架設於外部 Cloudflare Pages + D1；為符合公司資訊安全規範、確保品質紀錄落地於公司內部伺服器統一備份，申請由公司資訊部接手於公司內網正式架設。")
    add_bullet(doc, "ISO 9001 長期合規價值：", "接手後可視資訊部標準架構串接公司 AD / 工號登入與組長線上電子複核鎖定機制，徹底消除混合紙本簽核可能引發之外部稽核風險。")

    # 二、系統架構概覽
    add_section_heading(doc, "二、系統架構概覽（前後端分離、低移轉成本）")
    add_styled_table(
        doc,
        ["架構層級", "現行試運行實作", "公司資訊部接手對應建議"],
        [
            ["前端畫面", "public/ 純靜態 HTML / JS（無編譯框架依賴，含 PWA 離線快取與 ExcelJS 匯出）", "直接部署於公司 IIS / Nginx 靜態站台（須啟用內網 HTTPS 以支援平板拍照與 PWA）"],
            ["後端 API", "functions/api/[[route]].js（單檔約 400 行、12 支標準 JSON REST API）", "可依公司規範改以 Node.js / ASP.NET Core / Python FastAPI 實作相同介面"],
            ["資料庫", "SQLite 相容（Cloudflare D1，共 4 張 wi_* 隔離資料表）", "直接移轉至公司 MS SQL / PostgreSQL / MySQL / SQLite，支援高併發原子寫入"],
            ["待簽推播", "notify_pending_teams.ps1 + /api/notify-pending（Teams Webhook）", "掛載至公司排程伺服器，平日自動推播待主管補簽清單（週六日略過）"],
        ],
        col_widths_cm=[2.6, 7.2, 7.6],
    )

    # 三、資料庫結構
    add_section_heading(doc, "三、資料庫結構（4 張標準資料表，嚴禁整表覆蓋）")
    add_styled_table(
        doc,
        ["資料表名稱", "用途說明", "關鍵欄位設計"],
        [
            ["wi_templates", "檢點表單模板與版次主檔（含儲槽主檔與 Teams 系統保留列）", "id (PK), group_key, form_code, wi_version, is_latest, payload_json, updated_at"],
            ["wi_records", "已完成提交之檢點紀錄（內嵌當下模板快照，升版不影響歷史紀錄）", "id (PK), seq, group_key, form_code, status, created_at, template_snapshot_json, meta_json, answers_json, signatures_json, updated_at"],
            ["wi_saved_signatures", "主管／品管常用簽名檔庫（含 4 碼 PIN 保護）", "role (PK), role_label, name, pin, data_url, updated_at"],
            ["wi_drafts", "跨裝置作業中暫存區（支援換班交接與品管補簽）", "id (PK), group_key, plant, payload_json, updated_at"],
        ],
        col_widths_cm=[3.4, 6.2, 7.8],
    )

    # 四、REST API 清單
    add_section_heading(doc, "四、REST API 端點規格總表（統一回傳台灣時間 UTC+8）")
    add_styled_table(
        doc,
        ["#", "Method", "端點路徑", "功能說明"],
        [
            ["1", "GET", "/api/templates", "取得所有檢點表單模板清單（排除系統保留列）"],
            ["2", "POST", "/api/templates", "單列原子新增／升版模板（同群組舊版自動標記 is_latest=0）"],
            ["3", "DELETE", "/api/templates/:id", "移除誤升版次（保護系統保留列不可刪除）"],
            ["4", "GET / POST", "/api/options", "讀取／更新常用儲槽、泵浦與料品比重主檔"],
            ["5", "GET", "/api/records", "查詢歷史檢點紀錄清單"],
            ["6", "POST", "/api/records", "提交新檢點紀錄（SQL 原子配號 MAX(seq)+1 並回傳）"],
            ["7", "POST", "/api/records/:id/sign", "主管／品管單列原子補簽（不覆蓋其他紀錄與欄位）"],
            ["8", "POST", "/api/records/:id/answers", "主管／管理員補傳現場照片或調整時間標籤"],
            ["9", "GET / POST", "/api/signatures", "讀取／更新主管常用簽名檔庫"],
            ["10", "GET/POST/DEL", "/api/drafts", "跨裝置共享作業中暫存區 CRUD"],
            ["11", "GET / POST", "/api/teams-config", "讀取／更新 Teams Webhook 待簽通知設定"],
            ["12", "GET / POST", "/api/notify-pending", "觸發平日待主管補簽彙整推播（週六日自動略過）"],
        ],
        col_widths_cm=[1.0, 2.5, 4.7, 9.2],
    )

    # 五、ISO 9001 合規規劃
    add_section_heading(doc, "五、ISO 9001:2015（7.5.2 / 7.5.3）合規與稽核防呆規劃")
    add_bullet(doc, "現階段過渡模式（維持現行作業）：", "現場人員於電子系統檢點並電子簽名後，由組長列印紙本手寫簽名或蓋章核定。過渡期需於文管程序明訂「經組長簽章後之紙本（或掃描歸檔 PDF）為最終品質紀錄正本」，組長蓋章務必加押核閱日期，且列印版面固定帶出表單編號、版次、紀錄序號與人員電子簽名時間戳。")
    add_bullet(doc, "公司資訊部接手後建議補強項目：", "為徹底達成全電子閉環並免除雙軌對帳與紙本保存負擔，建議資訊部於內網正式版分期導入以下 4 項控管：")

    add_styled_table(
        doc,
        ["優先級", "建議補強項目", "對應 ISO 9001 要求與稽核效益"],
        [
            ["高", "公司 AD / 工號帳號登入驗證（SSO）", "取代共用 PIN，確保每一筆填報與組長複核皆具不可否認之個人身分識別"],
            ["高", "組長線上電子複核＋核准後鎖定防改", "符合 7.5.3.2 防止非預期變更，完全免除列印、蓋章與雙軌紀錄不一致風險"],
            ["中", "稽核軌跡（Audit Log）", "完整記錄「誰、何時、修改或補簽了哪一筆紀錄」，供內外部稽核直接調閱"],
            ["中", "公司資料庫每日備份與保存年限控管", "符合 7.5.3.2 文件化資訊保存、保護與即時調閱要求"],
        ],
        col_widths_cm=[1.8, 5.6, 10.0],
    )

    # 六、申請前確認清單與交付項目
    add_section_heading(doc, "六、資訊部評估確認事項與隨案交付包")
    add_bullet(doc, "隨案交付資料：", "1. 前端靜態原始碼（3_Cloudflare_D1版/public/）　2. 後端 API 參考實作（functions/api/[[route]].js）　3. 資料庫建表檔（schema.sql）　4. 系統操作手冊（SOP與WI檢查表電子化檢點系統_操作手冊.docx）。")
    add_bullet(doc, "請資訊部協助確認：", "□ 內網主機與 HTTPS 憑證配置　□ 指定資料庫類型與備份機制　□ 第一階段是否串接公司 AD/工號登入　□ 現有試運行歷史資料是否一併匯入　□ Teams Webhook 內網出站權限。")

    # 簽核欄
    add_section_heading(doc, "七、申請與評估簽核欄")
    sign_tbl = doc.add_table(rows=2, cols=4)
    sign_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(sign_tbl)
    sign_headers = ["申請人（資材課）", "申請單位主管", "資訊部評估／承辦", "核定主管"]
    for i, h in enumerate(sign_headers):
        c0 = sign_tbl.rows[0].cells[i]
        c0.width = Cm(4.35)
        set_cell_shading(c0, SUB_BG)
        set_cell_margins(c0, top=70, bottom=70, left=80, right=80)
        p0 = c0.paragraphs[0]
        p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p0.paragraph_format.space_before = Pt(0)
        p0.paragraph_format.space_after = Pt(0)
        r0 = p0.add_run(h)
        style_run(r0, size_pt=9.5, bold=True, color_rgb=(30, 58, 95))

        c1 = sign_tbl.rows[1].cells[i]
        c1.width = Cm(4.35)
        set_cell_margins(c1, top=220, bottom=220, left=80, right=80)
        p1 = c1.paragraphs[0]
        p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r1 = p1.add_run("\n日期：____ / ____ / ____")
        style_run(r1, size_pt=8.5, color_rgb=(100, 116, 139))

    doc.save(str(OUT_PATH))
    print(f"OK: {OUT_PATH}")


if __name__ == "__main__":
    build_doc()
