# Outlook 365 每日信件重點整理 → Teams 推播機器人

每天 **08:30** 與 **16:30（下午 04:30）** 自動讀取本機經典版 **Outlook 365** 全部信箱的收件匣與所有子資料夾信件，使用 **Gemini AI（支援多金鑰輪詢與多模型自動降級備援）** 整理成精簡重點卡片，透過 **Microsoft Teams Workflows Webhook** 推播至個人聊天室。

## ✨ 核心功能亮點
- **全信箱＋全部自訂資料夾遞迴掃描（含與收件匣同層之資料夾）**：透過 `pywin32` 自動掃描本機 Outlook 365 所有信箱的收件匣及全部自訂規則分類資料夾（如 `資材/陳陸陣高工`、`財會課`、`工務課`、`業務` 等），自動排除寄件備份／草稿／刪除的郵件等系統夾，並自動合併跨信箱重複信件。
- **智慧排除雜訊信件**：支援透過 `.env` 排除指定資料夾（`EXCLUDE_FOLDERS=系統信`）、Outlook 類別標籤（`EXCLUDE_CATEGORIES=系統信`）與主旨關鍵字（`EXCLUDE_SUBJECT_KEYWORDS=進出貨明細`），單次上限最高支援 **150 封**。
- **早／午不重複智慧回溯**：早上 08:30 自動看近 **16 小時**（週一早上自動看近 **64 小時**涵蓋週末）；下午 16:30 只看近 **9 小時**，不與上午重複。
- **AI 多金鑰輪詢與降級備援**：支援 `GEMINI_API_KEYS` 多組金鑰自動輪詢與多模型（`gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash-lite` → `gemini-flash-latest`）自動備援；若 AI 暫時不可用，仍會自動降級推播純信件清單。
- **Teams Adaptive Card 視覺化卡片**：自動分類為「🔴 緊急／需立即回覆」、「📌 待辦與追蹤事項」、「📄 一般通知與資訊摘要」。
- **零金鑰外洩**：Webhook 與 API Key 僅存於本機 `.env`（已列入 `.gitignore`）。

## 📁 檔案結構
```text
outlook-daily-brief/
├── outlook_daily_brief.py   # 主程式：讀 Outlook、呼叫 Gemini 整理、推播 Teams
├── run_brief.bat            # 一鍵手動執行批次檔
├── setup_env.ps1            # 環境檢查與套件自動安裝腳本
├── setup_schedule.ps1       # Windows 工作排程器設定（預設每日 08:30）
├── requirements.txt         # Python 依賴清單
├── .env.example             # 環境變數設定範本
├── .env                     # 本機私密設定檔（不進 Git）
├── .gitignore               # 忽略 .env 與 logs
├── README.md                # 本說明書
├── SKILL.md                 # AI 助理技能說明書
└── logs/                    # 每日執行紀錄（自動建立，不進 Git）
```

## 🚀 跨電腦一鍵啟動與排程步驟
1. **安裝依賴環境**：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup_env.ps1
   ```
2. **設定 `.env`**：填入 `TEAMS_WEBHOOK_URL` 與 `GEMINI_API_KEYS`。
3. **手動測試推播**：雙擊 `run_brief.bat` 或執行 `python outlook_daily_brief.py --hours 24`。
4. **設定每日 08:30 與 16:30 自動執行**：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup_schedule.ps1
   ```
   *(若要自訂時間，例如改為 08:00 與 17:00，可執行 `.\setup_schedule.ps1 -Times @("08:00","17:00")`)*
