# 🛢️ IPA 儲槽作業日報自動同步系統 (O 槽 → Cloudflare D1 + Teams)

本模組透過 Windows 工作排程器每天 **08:10** 自動從公司內網 `O:` 槽讀取一廠與崙尾二廠的當月儲槽作業日報 Excel（`.xlsm`），解析 08:00 真實重量並同步至線上系統 **https://ipa-pwa-app.pages.dev/**（Cloudflare D1 資料庫），自動帶入今日產銷排程起算基準，完成後推播簡短摘要卡片至 Microsoft Teams。

## ✨ 核心功能亮點
- **休假日與國定假日自動跳過**：串接行政院人事行政總處台灣辦公日曆表（`TaiwanCalendar`，含週六日、國定假日、勞動節、12/25 行憲紀念日等）並快取於本機，假日不抓取、不發 Teams 干擾；亦支援 `custom_holidays.json` 自訂公司特殊休假／上班日。
- **雙廠日報自動定位與跨月切換**：自動依當年度與當月份讀取一廠（`2026\儲槽作業日報表YYYY.M月.xlsm`）與崙尾二廠（`崙尾儲槽作業日報表-YYYY.M月.xlsm`），並先複製到暫存區再讀取，避免檔案被他人開啟時鎖定失敗。
- **嚴格 08:00 重量解析**：完全比照 PWA 前端解析規則，只取 08:00 重量並排除 16:00／下午數據。
- **遲交自動重試防呆**：若 08:10 尚未偵測到兩廠今日分頁，預設每 3 分鐘自動重試一次（最長 20 分鐘至 08:30）。
- **雲端 D1 安全合併與自動起算**：先讀取雲端現有設定，依目前勾選的「一廠共用池 (`isSharedPool`)」加總各槽重量，寫入 `tankDailyData`、`salesPlanData`、`calcMode: "SALES"` 與 `tankDailyAutoSyncMeta`，絕不覆蓋其他排程資料。
- **Teams 全槽 IPA 空間與同步推播**：沿用信箱機器人的 Teams Workflows Webhook，每天同步完成自動推送 Adaptive Card v1.4，完整列出全廠原料總空間、一廠（`TK604A/604B/696/697/693/652`）與二廠（`TK617/618/611/613`）所有 IPA 儲槽的剩餘可用空間、現存噸數、滿槽上限與液位百分比（下腳料槽 ≥70% 顯示警戒圖示）。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：`https://ipa-pwa-app.pages.dev`（`ipa-pwa-app`）
- **D1 資料庫名稱 / UUID / Binding**：`qc-db` / `a4cbfe74-f067-462b-b70a-be242f9fafb9` / `DB`
- **主要資料表與寫入鍵值**：`ipa_data`（寫入鍵：`tankDailyData`、`salesPlanData`、`calcMode`、`tankDailyAutoSyncMeta`）

## 📁 完整檔案結構
```text
auto_sync_daily/
├── sync_tank_daily_to_ipa.py  # 核心自動同步與 Teams 推播主程式
├── setup_schedule.ps1         # 註冊 Windows 每日 08:10 工作排程器 (IpaTankDailyAutoSync)
├── setup_env.ps1              # 跨電腦一鍵環境安裝與排程設定腳本
├── 手動立即同步日報.bat         # 雙擊即可手動立即執行同步（跳過假日檢查與等待）
├── requirements.txt           # Python 套件相依清單
├── .env                       # 本機設定檔（含 Teams Webhook，不納入 Git）
├── .env.example               # 設定檔範本
├── .gitignore                 # 忽略 .env、logs/、cache/
├── README.md                  # 人類閱讀說明書
├── SKILL.md                   # AI 助理操作說明書
├── cache/                     # 台灣辦公日曆表年度 JSON 快取
└── logs/                      # 每日執行記錄檔 (sync_YYYYMMDD.log)
```

## 🚀 跨電腦一鍵啟動與安裝步驟
1. 確認已連線公司內網（可存取 `O:\各單位對外\資材部對外\!儲槽作業日報\儲槽作業日報`）。
2. 執行一鍵環境安裝：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup_env.ps1
   ```
3. 註冊每天 `08:10` Windows 工作排程器：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup_schedule.ps1
   ```
4. 如需手動立即同步或測試：
   - 雙擊 `手動立即同步日報.bat`，或執行：
   ```powershell
   python sync_tank_daily_to_ipa.py --no-retry --dry-run   # 試跑不寫入不推播
   python sync_tank_daily_to_ipa.py --no-retry             # 實際寫入 D1 + 推播 Teams
   ```
