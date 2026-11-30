from pathlib import Path
from docx import Document
from docx.shared import Pt, RGBColor

ROOT = Path(__file__).resolve().parent
OUT_DOCX = ROOT / "萌車學霸大冒險_操作手冊.docx"


def build():
    doc = Document()
    title = doc.add_heading("🏎️ 萌車學霸大冒險｜操作與擴充手冊", level=0)
    title.runs[0].font.color.rgb = RGBColor(0xD9, 0x48, 0x0F)

    doc.add_paragraph("版本：v1.0.0 ｜ 製作人：shihwei0809 ｜ 線上正式站：https://chibi-race-academy.pages.dev")

    doc.add_heading("1. 系統簡介與三軌架構", level=1)
    doc.add_paragraph(
        "本系統將原版單一單元英文賽車全面升級為國小 1–6 年級「英文 × 數學」雙科 3D 賽車學習樂園，"
        "提供純靜態網頁版（1_Web_網頁版）、可安裝離線 PWA 本機版（2_PWA_App版）及 Cloudflare Pages + D1 雲端正式版（3_Cloudflare_D1版）。"
    )

    doc.add_heading("2. 六大核心功能", level=1)
    features = [
        "3D 萌車競速：支援 1–6 年級英文與數學，答對觸發氮氣加速與連勝火苗，連對 3 題自動升級高階題（自適應難度）。",
        "LINE 單元分享連結：選擇科目、年級與單元後，點擊「🔗 複製 LINE 單元連結」，學生點開直接進入指定賽道。",
        "互動學習卡：英文單字點按發音與例句；數學提供視覺化 SVG 圖解（圓點、時鐘、披薩分數、幾何邊長）與分步詳解。",
        "平板雙人同機 PK：上下分割 180° 對坐搶答，把平板放桌上就能親子或同學即時對戰。",
        "模擬考、錯題本與冠軍獎狀：支援 10/24 題模擬考、一鍵「錯題復仇賽」與專屬 Canvas 冠軍獎狀圖片下載。",
        "班級排行榜與錯題熱區：對接 Cloudflare D1 雲端資料庫，離線先暫存、連網自動補傳。"
    ]
    for f in features:
        doc.add_paragraph(f, style="List Bullet")

    doc.add_heading("3. 如何新增課程模組（含線上 AI 一鍵新增）", level=1)
    methods = [
        ("方法一：線上 AI 一鍵生成（最推薦）",
         "切換至「🤖 老師題庫與 AI 出題」分頁，填入免費 Gemini API Key（僅存於本機瀏覽器），輸入主題如「小四英文交通工具 12 題」，系統會動態查詢 Google 最新可用 Gemini 模型並自動產生完整單字卡與測驗題。"),
        ("方法二：30 秒貼上段考單字表或題庫",
         "直接貼上「單字,中文,例句」或「題目|正解|干擾1|干擾2|干擾3|解析」，一鍵轉成專屬賽車賽道。"),
        ("方法三：雲端分享碼 (?pack=代碼) 與 JSON 匯入匯出",
         "建立好的模組可點擊「☁️ 上傳並複製 LINE 連結」存入 Cloudflare D1，產生專屬短碼分享給全班。")
    ]
    for h, body in methods:
        doc.add_heading(h, level=2)
        p = doc.add_paragraph(body)
        p.runs[0].font.size = Pt(11)

    doc.save(OUT_DOCX)
    print(f"Generated: {OUT_DOCX}")


if __name__ == "__main__":
    build()
