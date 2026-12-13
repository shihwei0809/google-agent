# 🚀 鴻勝數位作業啟動台 (hs-work-hub)

全廠數位作業系統**單一共用入口平台（PWA App Launcher）**。與開發者用的「說明書大廳」切分，提供現場倉管、品管、排程與行政同仁零技術雜訊的快速啟動台——手機／平板只要安裝這 **1 個 PWA** 到桌面，即可一鍵開啟全部作業系統。

## ✨ 核心功能亮點

- **🔒 後端零外洩密碼鎖定**：凡於管理設定勾選「鎖定」之機密系統（預設：**原物料季年報系統**、**產品製程流程圖**），公開 API (`/api/hub`) 直接剝除網址回傳 `url: null`，未輸入授權密碼前前端原始碼與封包皆不含連結。
- **⚙️ 線上管理設定面板**：管理者驗證密碼後，可隨時於網頁勾選鎖定／解鎖任意系統、設定個別專屬密碼或共用解鎖碼、新增／編輯／上下架系統卡片、即時更新全廠頂部公告列。
- **⭐ 個人常用釘選＋角色分組**：每位同仁可於本機獨立釘選常用系統，並依部門分組（現場倉管／品管檢驗／排程報表／教育行政）或 `?role=ops` 分部門 QR 網址直達。
- **📱 卡片／大圖示雙視圖＋QR 分享**：支援平板大圖示模式與一鍵生成 QR Code，方便現場掃碼分享。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊

- **Pages 正式網址與專案名**：`https://hs-work-hub.pages.dev`（專案：`hs-work-hub`）
- **D1 資料庫名稱 / UUID / Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **主要資料表與專屬前綴**：`hub_*`（`hub_apps`, `hub_config`）
- **密碼儲存機制**：Web Crypto `SHA-256` 隨機加鹽雜湊（`sha256$<salt>$<hex>`），原始碼與 API 均不出現明文密碼。

## 📁 完整檔案結構 (File Tree)

```text
鴻勝數位作業啟動台/
├── README.md                          # 專案說明書（本文件）
├── SKILL.md                           # AI 助理維護與部署規範
├── setup_env.ps1                      # 一鍵環境檢測與部署腳本
├── build_manual_doc.py                # 操作手冊產生腳本
├── 1_Web_網頁版/
│   └── index.html                     # 單檔 Web 入口（連線雲端 D1 API）
├── 2_PWA_App版/
│   ├── index.html                     # PWA 本機測試版前端
│   ├── manifest.json                  # PWA 設定
│   ├── sw.js                          # Service Worker（放行 /api/）
│   ├── icons/                         # 192x192 / 512x512 App 圖示
│   ├── run_server.py                  # 含本機 IP 與 Port Fallback 伺服器
│   └── 啟動PWA本機測試.bat            # 一鍵啟動本機測試
└── 3_Cloudflare_D1版/
    ├── wrangler.toml                  # Cloudflare Pages + D1 綁定設定
    ├── schema.sql                     # hub_apps / hub_config 建表與預設清單
    ├── lib/hub_auth.js                # SHA-256 加鹽驗證、HMAC Token 與台灣時區工具
    ├── functions/api/                 # Pages Functions (/api/hub, /api/unlock, /api/admin/*)
    ├── public/                        # 線上版靜態前端與 PWA 檔案
    └── 一鍵自動部署上雲端.bat         # 一鍵部署 Cloudflare Pages
```

## 🚀 快速啟動與部署

1. **線上正式版**：直接開啟 `https://hs-work-hub.pages.dev`（支援 `?role=ops|qc|plan|edu`）。
2. **本機測試**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`。
3. **更新上雲**：雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat` 或執行 `.\setup_env.ps1 -Deploy`。
