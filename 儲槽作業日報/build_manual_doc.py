"""儲槽作業日報長期趨勢分析系統操作手冊產生器"""
from pathlib import Path
from docx import Document

BASE = Path(__file__).resolve().parent
OUT_DOCX = BASE / "儲槽作業日報長期趨勢分析_操作手冊.docx"


def build():
    doc = Document()
    doc.add_heading("儲槽作業日報長期趨勢分析系統 操作手冊", level=0)
    doc.add_paragraph("正式網址：https://tank-daily-trend.pages.dev")
    doc.add_paragraph("雲端資料庫：Cloudflare D1 hs-material-report-db（tt_records / tt_charts）")
    doc.add_heading("1. 多圖自訂工作台", level=1)
    doc.add_paragraph("• 點右上角「＋ 新增趨勢圖」可自由增加任意張趨勢圖，每張圖可獨立選擇廠區（鴻勝一廠／崙尾）、指標（噸/kg/液位/溫度/跨年同期對比/上下午變動量Δ）與時段（上午/下午/對比/每日平均）。")
    doc.add_paragraph("• 點卡片左上角「🎯 選此圖配槽」後，從左側清單勾選要繪製在該圖的儲槽；每張圖可改名、上下排序或刪除，設定自動存入雲端 D1。")
    doc.add_heading("2. 點擊異常點即時校正", level=1)
    doc.add_paragraph("• 於「日」粒度下，直接點擊折線圖上異常尖峰點或下方明細列，即可修正上午 08:00 與下午 16:00 之數量、液位、溫度並填寫備註，立即寫入雲端 D1。")
    doc.add_paragraph("• 已手動校正點會標記琥珀色外環與「✏️ 已修正」徽章，日後重匯舊 Excel 時系統會自動保護不被覆蓋。")
    doc.add_heading("3. 批次匯入新月份 Excel", level=1)
    doc.add_paragraph("• 將新的 .xlsm / .xlsx 儲槽作業日報直接拖曳至上方匯入區，系統自動辨識鴻勝一廠或崙尾並分批同步寫入雲端 D1。")
    doc.save(OUT_DOCX)
    print(f"MANUAL_READY: {OUT_DOCX}")


if __name__ == "__main__":
    build()
