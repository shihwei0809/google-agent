# 🛡️ 資材 OCAP 異常通報與常態化分析系統 (`material-ocap-pwa`)

專為電子化工廠資材課設計的 **OCAP（Out-of-Control Action Plan）現場快報、未照 SOP 真因拆解、防呆等級追蹤與常態化分析系統**。從零歷史資料起步，納入 `L0 虛驚／SOP 偏離` 與 `L1～L3 洩漏` 全分級，徹底杜絕「只寫人員疏忽／再教育」的無效結案。

## ✨ 核心功能亮點
- **⚡ 30 秒手機現場快報**：支援 `L0 虛驚`～`L3 重大洩漏`、語音輸入（`zh-TW`）、最多 4 張現場照片自動壓縮、離線佇列暫存與連網自動補傳。
- **📍 預設現場區域與物料（皆可原地新增／改名／刪除）**：
  - 區域：`IPA 卸料區`、`回收液區`、`倉庫`、`68區入料`、`F02CCB`
  - 物料：`IPA`、`HF (氫氟酸)`、`回收液`、`包材/容器`、`其他`
- **☢️ HF（桶裝氫氟酸）專屬預防性 OCAP（v1.1.1）**：快報選取 `HF (桶裝氫氟酸)` 即彈出高危紅線提示（雙人作業、2.5% 葡萄糖酸鈣、禁砂土防 SiF₄、空桶視同滿桶、低痛覺延遲致命警訊）；獨立「☢️ HF 預防 OCAP」頁籤內建 6 大桶裝高危觸發情境矩陣與導入前 5 項 L3/L4 防呆檢核表，支援一鍵帶入立單與 Excel 匯出張貼。
- **🔀 品保 OCAP 流程圖（v1.2.0）**：內建「通用 OCAP 流程圖 (`QP-MAT-OCAP-01`)」與「桶裝 HF 專屬流程圖 (`QP-MAT-OCAP-02`)」兩套離線原生向量 SVG，支援點擊節點查閱權責／SLA／品保紀錄、一鍵下載 2x 白底高解析 PNG 與 A4 橫式品保簽核列印版。
- **🔒 防假結案機制**：結案前系統強制要求拆解「偏離 SOP 現場真因（6 大系統性原因）」、選擇「永久對策防呆等級（`L1 軟對策` ～ `L4 物理防呆`）」與具體改善對策。
- **📊 常態化分析儀表板**：自動統計 6 大 KPI（含 MTTD/MTTR、90 天同類再發率、L1 軟對策紅燈佔比）、海因里希冰山結構圖、未照 SOP 真因柏拉圖、防呆成熟度圓餅圖、區域×現象熱點矩陣、未結案 Aging 清單與雙分頁 `.xlsx` Excel 匯出。
- **🔄 三軌架構與無縫整合**：共用 `hs-material-report-db`（專屬前綴 `ocap_`），可先獨立運行，日後無痛掛載至「優缺失巡檢記錄」並與「SOP/WI 檢點表」、「季年報資料」直接連動。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：`https://material-ocap-pwa.pages.dev`（`material-ocap-pwa`）
- **D1 資料庫名稱、UUID 與 Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **R2 Bucket / KV / Workers AI**：無（現場照片自動壓縮後存於 D1 JSON 欄位，每案最多 4 張）
- **主要資料表與專屬前綴**：`ocap_`（`ocap_records`、`ocap_options`）

## 📂 完整檔案結構 (File Tree)
```text
資材OCAP異常分析系統/
├── README.md                              # 專案說明書（本檔）
├── SKILL.md                               # AI 助理開發與維運技能文件
├── setup_env.ps1                          # 跨電腦一鍵環境檢查與安裝腳本
├── build_manual_doc.py                    # 一鍵產生 Word 操作手冊腳本
├── 資材OCAP異常分析系統_操作手冊.docx        # 系統圖文操作手冊
├── 1_Web_網頁版/
│   ├── index.html                         # 純前端網頁版（支援離線 localStorage）
│   └── app.js                             # 前端核心邏輯與分析儀表板
├── 2_PWA_App版/
│   ├── index.html                         # PWA 獨立 App 版入口
│   ├── app.js                             # 前端核心邏輯與離線佇列
│   ├── manifest.json                      # PWA 設定檔
│   ├── sw.js                              # Service Worker（放行 /api/）
│   ├── icons/                             # icon-192.png / icon-512.png
│   ├── run_server.py                      # Python 本機多執行緒 HTTPS 伺服器 (SQLite)
│   └── 啟動PWA本機測試.bat                 # 一鍵啟動本機測試與區網手機連線
└── 3_Cloudflare_D1版/
    ├── wrangler.toml                      # Cloudflare Pages + D1 綁定設定
    ├── schema.sql                         # D1 ocap_records / ocap_options 建表腳本
    ├── 一鍵自動部署上雲端.bat              # 純英文暫存目錄部署腳本
    ├── functions/api/
    │   ├── health.js                      # /api/health 健康檢查與台灣校時
    │   ├── options.js                     # /api/options 自訂選項雲端同步
    │   └── records.js                     # /api/records 高併發單列原子讀寫與配號
    └── public/                            # Cloudflare Pages 靜態前端（含 PWA 三件套）
```

## 🚀 跨電腦一鍵啟動與部署步驟
1. **環境檢查**：執行 `powershell -ExecutionPolicy Bypass -File .\setup_env.ps1`
2. **本機／區網手機測試**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`（預設自動啟用區網自簽 HTTPS，支援手機拍照與麥克風語音輸入；若需臨時停用 HTTPS 可設 `NO_HTTPS=1`）。
3. **部署上 Cloudflare Pages + D1**：確認已登入 `npx wrangler whoami`（公司內網若擋 Cloudflare API 請切換手機熱點），雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`。
