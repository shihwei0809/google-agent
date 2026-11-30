# 🏎️ 萌車學霸大冒險（國小 1–6 年級 英文 × 數學 3D 賽車樂園）

免費、免註冊、支援手機平板與電腦的 **國小 1–6 年級英文 × 數學 3D 互動賽車學習系統**！
完整保留小姨子原版 `abc-racing-adventure` 小三 Unit 3 經典內容，並全面擴充為一到六年級雙科課程、平板雙人同機 PK、LINE 單元連結分享、線上 AI 一鍵出題與 Cloudflare D1 雲端班級排行榜。

---

## ✨ 核心功能亮點
- **一到六年級 × 英文 / 數學雙維度切換**：
  - 🔤 **英文（14+ 單元）**：字母、顏色數字、動物、短母音、家人身體、**小三 Unit 3（文具 `a/an` 完整保留）**、食物、天氣時間、現在進行式、日常作息、規則/不規則過去式、未來式與比較級。
  - 🔢 **數學（15+ 動態無限出題引擎）**：20/100 以內加減、時鐘圖解、九九乘法、公分公尺、三位數乘除、披薩分數圖、周長、面積、四則運算、三角形角度、因數倍數、異分母通分、體積打折、分數除法、圓面積、賽車速率。
- **🔗 LINE 連結一鍵鎖定單元**：點擊「複製 LINE 單元連結」產生 `?subject=math&grade=4&unit=area` 或 `?pack=代碼`，學生點開直達指定賽道。
- **⚔️ 平板雙人同機 PK**：上下分割 180° 對坐搶答，適合親子或同學對戰。
- **🤖 新增模組三大方法（含線上 AI 新增）**：
  1. **線上 AI 一鍵生成**：輸入主題（如「小四英文交通工具 12 題」），自動向 Google `/v1beta/models` 動態偵測最新可用 Gemini 模型並生成完整題庫。
  2. **30 秒貼上單字表/題庫**：直接貼上 `單字,中文,例句` 或 `題目|正解|干擾1|干擾2|干擾3|解析` 立即轉賽道。
  3. **JSON 匯入/匯出 ＋ 雲端分享碼**：可上傳至 Cloudflare D1 產生專屬 `?pack=代碼`。
- **☁️ Cloudflare D1 雲端班級排行與錯題熱區**：支援離線暫存、連網自動補傳。

---

## 📁 完整檔案結構 (File Tree)

```text
萌車學霸大冒險_英文數學1-6年級/
├── README.md                          # 人類操作與部署說明書
├── SKILL.md                           # AI 助理開發與擴充規範
├── setup_env.ps1                      # 一鍵環境檢查與上雲腳本
├── build_manual_doc.py                # 一鍵生成 Word 操作手冊腳本
├── 萌車學霸大冒險_操作手冊.docx        # 圖文操作手冊
├── 1_Web_網頁版/                      # 純靜態網頁版（可直接開箱即玩或放 GitHub Pages）
│   ├── index.html, styles.css, app.js
│   ├── race3d.js, curriculum_en.js, curriculum_math.js
│   ├── ai_module_gen.js, offline_sync.js
├── 2_PWA_App版/                       # 可安裝離線 PWA + Python 本機區網伺服器
│   ├── (同上前端檔 + manifest.json + sw.js + icons/)
│   ├── run_server.py                  # 本機/區網伺服器 (Port 8088 自動順延)
│   └── 啟動PWA本機測試.bat            # 一鍵雙擊啟動本機測試
└── 3_Cloudflare_D1版/                 # Cloudflare Pages + D1 雲端正式版
    ├── public/                        # 雲端靜態前端 + PWA 三件套
    ├── functions/api/[[route]].js     # Pages Functions REST API (原子 SQL + Asia/Taipei)
    ├── schema.sql                     # 共用 D1 主庫 hs-material-report-db (race_* 前綴)
    ├── wrangler.toml                  # Cloudflare 設定檔
    └── 一鍵自動部署上雲端.bat          # 一鍵部署上 Cloudflare Pages + D1
```

---

## 🚀 快速啟動與部署
1. **線上正式站**：`https://chibi-race-academy.pages.dev`
2. **本機 PWA 測試**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`
3. **部署上雲端**：雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`（或執行 `.\setup_env.ps1 -Deploy`）
