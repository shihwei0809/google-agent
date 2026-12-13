"""鴻勝數位作業啟動台 (hs-work-hub) 操作手冊自動產生腳本"""
from pathlib import Path
from docx import Document

BASE = Path(__file__).resolve().parent
OUT_DOCX = BASE / "鴻勝數位作業啟動台_操作手冊.docx"


def build():
    doc = Document()
    doc.add_heading("鴻勝數位作業啟動台 (hs-work-hub) 操作手冊", level=0)
    doc.add_paragraph("正式網址：https://hs-work-hub.pages.dev")
    doc.add_paragraph("雲端資料庫：Cloudflare D1 hs-material-report-db（資料表前綴 hub_*）")

    doc.add_heading("1. 一般同仁使用方式", level=1)
    doc.add_paragraph("• 直接於手機、平板或電腦瀏覽器開啟 https://hs-work-hub.pages.dev，點選「加到主畫面」即可安裝為單一桌面 App。")
    doc.add_paragraph("• 點擊上方分類膠囊（現場與倉管／品管與檢驗／排程與報表／教育與行政）快速篩選，或點卡片右上角 ☆ 釘選至「我的常用釘選」。")
    doc.add_paragraph("• 支援分部門直達網址（例：?role=ops、?role=qc），點右上角「📱 分享 QR」即可產出當前分組 QR Code。")

    doc.add_heading("2. 鎖定系統解鎖方式", level=1)
    doc.add_paragraph("• 標示「🔒 需密碼」之系統（預設：原物料季年報系統、產品製程流程圖）在未驗證前不會傳送網址至前端。")
    doc.add_paragraph("• 點擊「🔑 輸入密碼開啟」並輸入授權密碼，驗證通過後立即開啟；關閉分頁或點擊「🔒 全部重新上鎖」即恢復鎖定。")

    doc.add_heading("3. 管理者維護方式", level=1)
    doc.add_paragraph("• 點右上角「⚙️ 管理設定」並輸入管理者密碼，可即時勾選鎖定／隱藏任意系統、設定個別系統密碼、新增或編輯系統卡片，以及更新全廠公告與密碼。")

    doc.save(OUT_DOCX)
    print(f"MANUAL_READY: {OUT_DOCX}")


if __name__ == "__main__":
    build()
