---
name: Outlook Daily Brief to Teams
description: 每日自動讀取本機桌面版 Outlook 365 收件匣信件，透過 Gemini 多金鑰輪詢整理重點並推播至 Microsoft Teams Workflows Webhook。
---

# Outlook Daily Brief to Teams 說明書

## 環境依賴
- Windows + 經典版 Microsoft Outlook 365 桌面程式（支援 COM 介面）
- Python 3.10+
- 套件：`pywin32`、`google-genai`、`requests`、`python-dotenv`

## 常用指令
- **環境初始化**：`powershell -ExecutionPolicy Bypass -File .\setup_env.ps1`
- **僅終端預覽（不推播 Teams）**：`python outlook_daily_brief.py --hours 24 --dry-run`
- **立即讀取並推播至 Teams**：`python outlook_daily_brief.py --hours 24`（或雙擊 `run_brief.bat`）
- **設定每日 08:30 與 16:30 自動排程**：`powershell -ExecutionPolicy Bypass -File .\setup_schedule.ps1`
- **查看今日執行 Log**：檢查 `logs\brief_YYYYMMDD.log`

## 安全與規範
- `.env` 存放 `TEAMS_WEBHOOK_URL` 與 `GEMINI_API_KEYS`，已列入 `.gitignore`，絕不可提交至 Git。
- 預設掃描全部信箱的收件匣與所有與收件匣同層之自訂郵件資料夾（自動排除刪除的郵件／寄件備份／草稿／垃圾郵件等系統夾，並自動合併跨信箱重複信件）。
- 預設早／午智慧回溯：上午 08:30 看近 16 小時（週一上午 64 小時）、下午 16:30 看近 9 小時，單次上限 `MAX_EMAILS=150`；可於 `.env` 調整 `EXCLUDE_FOLDERS`、`EXCLUDE_CATEGORIES` 與 `EXCLUDE_SUBJECT_KEYWORDS`。
