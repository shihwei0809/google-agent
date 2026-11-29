"""自動生成《企業SOP互動影音教學系統_操作手冊.docx》"""
from pathlib import Path
from docx import Document
from docx.shared import Pt

OUT_PATH = Path(__file__).resolve().parent / "企業SOP互動影音教學系統_操作手冊.docx"


def main():
    doc = Document()
    doc.add_heading("企業 SOP / WI 互動影音教學平台 操作手冊 (v2.0.0)", level=0)
    doc.add_paragraph("製作人：shihwei0809 ｜ 支援純網頁離線版 / PWA 獨立 App 版 / Cloudflare D1 雲端正式版")

    doc.add_heading("一、系統核心架構", level=1)
    for item in [
        "1. 教學影音大廳：依作業類別瀏覽 SOP / WI 課程卡片，支援搜尋與 QR Code 掃碼即學。",
        "2. 互動教學影片播放器：16:9 動畫舞台 + 台灣國語語音朗讀 + 隨堂測驗暫停機制 + 一鍵錄製 .webm 影片下載。",
        "3. AI 匯入生課工作站：上傳 .pdf / .docx / .txt / .md，動態偵測 Google 最新 Gemini 模型生成分鏡與測驗。",
        "4. Lv.5 現場同步課堂：講師翻頁同步學員手機端作答，即時顯示 Donut 圓餅圖統計。",
        "5. 學習紀錄與管理：預設密碼鎖定，支援一鍵匯出 Excel (.xlsx) 與 CSV 訓練報表。",
    ]:
        p = doc.add_paragraph(item)
        p.runs[0].font.size = Pt(11)

    doc.add_heading("二、三軌版本啟動與部署方式", level=1)
    doc.add_paragraph("• 純網頁版：直接雙擊 1_Web_網頁版/index.html 即可離線瀏覽與播放預設課程。")
    doc.add_paragraph("• 本機 PWA 版：雙擊 2_PWA_App版/啟動PWA本機測試.bat，主控台將自動顯示本機與區網 IP 供手機/平板安裝。")
    doc.add_paragraph("• Cloudflare D1 雲端正式版：雙擊 3_Cloudflare_D1版/一鍵自動部署上雲端.bat，系統將自動套用 schema.sql 至共用主庫 hs-material-report-db 並部署至 Cloudflare Pages (edu-video-pwa)。")

    doc.add_heading("三、常見操作與防呆說明", level=1)
    doc.add_paragraph("• 斷網時完課紀錄會自動暫存於瀏覽器離線佇列，恢復連線後自動補傳至雲端 D1。")
    doc.add_paragraph("• 管理員專區預設密碼為 8888，可於該頁籤匯出完課報表或管理大廳課程。")

    doc.save(OUT_PATH)
    print(f"✅ 已產出操作手冊：{OUT_PATH}")


if __name__ == "__main__":
    main()
