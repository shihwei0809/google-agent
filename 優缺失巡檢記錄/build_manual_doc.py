"""自動產出「優缺失巡檢記錄系統_操作手冊.docx」與「.pdf」（若本機有 Word COM 則自動轉 PDF）"""
import os
from docx import Document
from docx.shared import Pt, RGBColor

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOCX_PATH = os.path.join(BASE_DIR, "優缺失巡檢記錄系統_操作手冊.docx")
PDF_PATH = os.path.join(BASE_DIR, "優缺失巡檢記錄系統_操作手冊.pdf")


def build_doc():
    doc = Document()
    title = doc.add_heading("優缺失巡檢記錄系統 操作手冊", level=0)
    for run in title.runs:
        run.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

    doc.add_paragraph("版本：v1.0.0 ｜ 製作人：shihwei0809 ｜ 正式網址：https://inspection-log-pwa.pages.dev")

    sections = [
        ("一、系統簡介與雲端架構", [
            "本系統專為現場巡檢快速記錄「優點」與「缺失」設計，支援手機單手語音轉文字、同步保留錄音、快速片語點擊與拍照自動壓縮存證。",
            "雲端採用 Cloudflare Pages + D1 共用資料庫 hs-material-report-db (UUID: 59cf5d46-4aa5-401a-bc57-29996b4b25c9)，專屬資料表為 insp_records 與 insp_options。",
            "支援離線優先（Offline-First）：斷網時提交會暫存本機佇列，連網後自動補傳並防止重複寫入。",
        ]),
        ("二、快速記錄流程（新增優缺失記錄）", [
            "1. 選擇性質：點擊「⚠️ 缺失 / 待改善」或「✅ 優點 / 亮點表揚」（記錄人自動固定為 shihwei）。",
            "2. 選擇區域、相關人員與分類：直接點擊快選膠囊（人員支援複選）；點擊右上角「✏️ 編輯」可隨時新增、原地改名或刪除選項，並自動同步至雲端。",
            "3. 語音／文字／拍照記錄：點「🎙️ 開始語音輸入」直接說中文即自動轉成文字（可勾選同步保留錄音檔）；點「📷 立即拍照」或「🖼️ 從相簿選擇」最多上傳 4 張照片並自動壓縮。",
            "4. 設定嚴重等級與期限（缺失）或表揚方式（優點），點「💾 送出優缺失記錄」即完成原子寫入。",
        ]),
        ("三、記錄清單查詢、結案與 Excel 匯出", [
            "切換至「📋 記錄清單與 Excel 匯出」分頁，可依性質、狀態、區域、日期區間與關鍵字即時篩選。",
            "缺失項目可點「✔️ 結案」填入改善說明與改善後照片。",
            "點右上角「📊 匯出 Excel (.xlsx)」將依目前篩選結果輸出包含「優缺失巡檢記錄」與「統計彙總（區域／人員統計）」之雙分頁活頁簿。",
        ]),
        ("四、各版本啟動與安裝方式", [
            "1. 雲端正式版（推薦）：手機或電腦直接開啟 https://inspection-log-pwa.pages.dev，點頂部橫幅「立即安裝」即可加入桌面成為獨立 App。",
            "2. 本機 PWA 測試版：雙擊 2_PWA_App版\\啟動PWA本機測試.bat，自動顯示本機與區網 IP。",
            "3. 雲端一鍵重新部署：修改程式後雙擊 3_Cloudflare_D1版\\一鍵自動部署上雲端.bat。",
        ]),
    ]

    for heading, items in sections:
        doc.add_heading(heading, level=1)
        for text in items:
            p = doc.add_paragraph(text)
            for run in p.runs:
                run.font.size = Pt(11)

    doc.save(DOCX_PATH)
    print(f"已產生 Word 手冊：{DOCX_PATH}")

    try:
        import win32com.client
        word = win32com.client.Dispatch("Word.Application")
        word.Visible = False
        d = word.Documents.Open(DOCX_PATH)
        d.SaveAs(PDF_PATH, FileFormat=17)
        d.Close()
        word.Quit()
        print(f"已產生 PDF 手冊：{PDF_PATH}")
    except Exception as e:
        print(f"PDF 轉換略過（無 Word COM 或未安裝 pywin32）：{e}")


if __name__ == "__main__":
    build_doc()
