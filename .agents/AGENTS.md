# 🤖 專案開發規範：AI 引導與一鍵安裝標準 (AI-Guided & One-Click Setup)

為了使本專案內的所有工具與網頁系統具備極高的可移植性與 AI 自動維護性，往後所有專案（包含主系統目錄與所有子專案資料夾）的建立與修改皆須嚴格遵循以下「標準三件套」設計：

## 1. 專案必要檔案結構 (主系統與所有子專案皆須具備)
每個獨立專案或子資料夾必須包含以下三個核心檔案：
1. **`README.md`**：【給人類閱讀】高質感 Markdown 說明書，使 GitHub 自動渲染。必須包含：
   - 專案名稱與簡介 (必須清楚寫明專案目的)
   - 核心功能亮點 (Bullet points)
   - 完整檔案結構說明 (File Tree，**這是跨電腦同步防呆的關鍵，只要是專案都必須有目錄結構與各檔案簡述**)
   - 跨電腦一鍵啟動與執行步驟
2. **`SKILL.md`**：【給 AI 助理閱讀】說明書。定義該專案的名稱、依賴環境、執行指令，以及如何引導使用者進行環境設定與安裝。
3. **`setup_env.ps1`**：【給真人或 AI 助理執行】的一鍵安裝/環境設定 PowerShell 腳本。必須自動偵測系統環境、安裝必要的套件（如 pip 套件、npm 套件、Netlify CLI 等）。

## 2. AI 助理行為規範
* **引導優先**：當 AI 助理開啟新專案或被調用至特定子專案時，必須優先檢查該目錄下的 `SKILL.md`。若環境尚未初始化，應主動詢問使用者是否要執行 `setup_env.ps1`。
* **說明書同步更新**：在新增任何功能、外部套件或改變執行方式時，必須同步更新 `README.md`、`SKILL.md` 與 `setup_env.ps1`，確保說明書與安裝指令永久可用。

## 3. 專案大廳、雙庫與部署平台全域速查

### GitHub 雙庫（絕不可互相覆蓋）
| 庫 | 帳號 | 用途 |
|---|---|---|
| `google-agent` | `shihwei0809` | **主庫**，所有程式碼、子專案原始碼唯一存放處 |
| `agent-portal` | `mathruffian-dot` | **展示庫**，只放大廳靜態 HTML，由 Cloudflare Pages 自動部署 |

### 四大部署平台
| 平台 | 網址 | 用於哪些專案 |
|---|---|---|
| ☁️ **Cloudflare Pages**（主要大廳） | https://google-agent.pages.dev | 說明書大廳（正式版） |
| 🟠 **Netlify**（備用/草稿） | https://cerulean-praline-6b314d.netlify.app | 說明書大廳（Draft 預覽） |
| 🔴 **Firebase Hosting** | 各子專案獨立站 | `aigc-music-video-hub`、`flowchart-web`、互動投票、簡報系統等 |
| ⚫ **GitHub Pages** | `mathruffian-dot.github.io/...` | 靜態工具、簡報類 |

### 其他連結
- 🧠 **中央大腦 (my-ai-brain)**：https://github.com/shihwei0809/my-ai-brain.git
- 🛠️ **跨電腦技能庫 (cross-device-agent-skills)**：https://github.com/mathruffian-dot/cross-device-agent-skills.git
- 💻 **本機大廳實體路徑**：`C:\\GOOGLE ANGET\\說明書\\index.html`
- ⚡ **本機一鍵開啟**：雙擊 `C:\\GOOGLE ANGET\\點我開啟Cloudflare線上大廳.bat`

### ⚠️ 雙庫防呆鐵律
- **程式碼修改** → 只 push 到 `shihwei0809/google-agent`（用 `origin`）
- **大廳更新** → 只能用 `一鍵更新大廳.bat`，絕不手動 push 到 `agent-portal`
- **Firebase 子專案** → 各自在子資料夾內用 `firebase deploy`，不影響主庫

## 3.5 部署平台選擇判斷規則（建立新專案時必須判斷）

建立任何新系統前，AI 必須先判斷系統類型，選擇正確部署平台：

| 系統類型 | 正確平台 | 錯誤示範 |
|---|---|---|
| 純靜態網頁（只顯示內容） | ☁️ Cloudflare Pages | — |
| **需要線上編輯 / 多人同步 / 即時資料** | 🔴 Firebase Hosting + **Firestore** | ❌ 不能只用 Cloudflare（資料功能會失效） |
| 有 Python 後端（FastAPI/Flask） | 本機 .bat 啟動，無法靜態部署 | ❌ 不能上傳到任何靜態平台 |

### 補充說明
- **多平台同時部署不會衝突**：Firestore 資料在雲端，跟網頁放在哪個平台無關，可以同時部署到 Firebase + Cloudflare 作為備用
- **判斷關鍵字**：當需求出現「多人共用」、「線上修改」、「即時同步」、「不需重新整理就更新」→ 必須引入 Firebase Firestore

## 4. 收工規則與雙重備份 (使用者說「收工」時必須自動執行)
每次使用者說「收工」兩個字，AI 必須自動按以下順序完成所有工作，**預設一律直接提交並推送至 `main` 主支，不再彈窗詢問主支或分支**（僅在使用者主動指定「有問題要收工至分支」時，才存至開發分支）：
1. **更新交接日誌**：將今日遇到的錯誤、解決步驟寫入專案根目錄的 `HANDOVER.md` (跨電腦交接日誌)。
2. **顯示今日完成項目表格**：格式為 `# | 功能 | 狀態`
3. **自動執行 `AutoSync_OffWork_Drive.ps1`**：依據 Rule 11 動態偵測雲端硬碟（搜尋「我的雲端硬碟」），僅同步今日 (00:00 起) 修改之子專案至 `00_最近7天收工快照\yyyyMMdd_收工備份`，並將執行結果 (Log) 以 Markdown `text` 區塊完整顯示給使用者看。
4. **自動同步中央大腦 (my-ai-brain)**：若本機 `my-ai-brain` 有任何規則變更，自動執行 `git add + commit + push`，確保筆電能即時取得最新大腦。
5. **主庫自動執行 git add + commit + push**：將本次所有修改推上 GitHub 主庫 (`origin main`)。
6. **顯示 GitHub 推送結果**：包含 Commit hash (短版) 與 GitHub repo 連結。

## 5. 主動開工偵測與「三軌合一智慧對齊」標準程序 (跨機防呆同步)
- **跨電腦動態大腦路徑支援**：
  中央大腦路徑以當前系統環境變數為準，動態指向 `%USERPROFILE%\.ai`（PowerShell 為 `$env:USERPROFILE\.ai`），在不同電腦或不同帳號下皆能自動對齊正確的使用者目錄（例如 `C:\Users\C606\.ai`、`C:\Users\C606-PC\.ai` 或筆電帳號目錄），備用路徑為專案所在磁碟之 `GOOGLE ANGET\my-ai-brain`。
- **觸發時機（每天僅執行一次，絕不重複洗版）**：
  * **僅限「當天發生的第一個對話 / 當天第一次開始作業」**。
  * **判斷邏輯**：檢查大腦目錄下的 `.last_sync_date`（路徑 `$env:USERPROFILE\.ai\.last_sync_date`）內的日期字串（格式 `YYYYMMDD`）。若與當日日期不同（或檔案不存在，或使用者主動輸入「開工」二字），代表今日尚未執行過開工，**必須無條件觸發開工對齊**；若已為當日日期且使用者未主動說「開工」，則直接回答問題，不重複觸發。

當判定為當天第一次開始作業（或使用者主動輸入「開工」二字）時：
1. **無條件強制攔截與主動同步（僅當日首次）**：在當日首次作業時，**無論使用者發送任何問題或指令（哪怕只是隨口發問、直接交代任務、忘記說開工）**，AI **必須無條件優先主動執行「開工檢查與三軌合一對齊」**，對齊完畢後再無縫接續回答/執行使用者的任務！**絕對不可因為使用者沒說「開工」就跳過，也不可只詢問而不執行！**
   - AI 必須優先回覆：
     > *「為了避免跨電腦進度不同步，我先為您執行『開工檢查與三軌合一智慧對齊』，完成後會立刻執行/回答您的任務。」*
2. **背景執行【三軌合一智慧對齊】標準程序**：
   - **優先呼叫固定開工腳本**：執行單一固定指令 `powershell -ExecutionPolicy Bypass -File "C:\GOOGLE ANGET\AutoSync_StartWork.ps1"`（依實際專案根目錄調整）一次完成三軌對齊；`.last_sync_date` 已列入 `.gitignore`，不需再執行 `git checkout --`。
   - **軌道 1 (中央大腦同步與標記更新)**：動態切換至中央大腦目錄（優先為 `$env:USERPROFILE\.ai`，或備用 `my-ai-brain` 目錄）執行 `git pull origin main`，確保全域規則最新，並將當天的日期 `YYYYMMDD` 寫入該目錄的 `.last_sync_date`。
   - **軌道 2 (主程式庫 `google-agent` 拉取)**：執行 `git pull origin main` 確保本機程式碼為最新。
   - **軌道 3 (讀取 `HANDOVER.md`)**：將 `HANDOVER.md` 內的「前次進度與交接事項」以 Markdown `text` 區塊完整顯示給使用者看，對齊開發狀態。
3. **無縫接軌原任務**：開工同步確認無誤後，AI 必須**自動接續執行使用者剛才交付的原始任務**，不需使用者再次下達指令。

## 6. 本機 Server 啟動與 Port 佔用自動處理規範
凡是在本機執行的 Web / API 伺服器專案，其啟動腳本或主程式必須遵循以下規範：
1. **顯示本機 IP 與網址**：啟動時除了顯示 `http(s)://localhost:[PORT]` 外，**必須自動抓取並顯示本機實體 IP 位址**（例如 `https://192.168.x.x:[PORT]`），方便提供給區域網路同伴使用。
2. **Port 佔用自動切換 (Port Fallback)**：當預設 Port（如 8002）已被其他程式佔用時，系統**不得崩潰中斷**，必須自動搜尋並切換至下一個可用的 Port（如 8003, 8004...），並在主控台上明確提示「*預設 Port [原Port] 已被佔用，已自動切換至可用 Port: [新Port]*」。
3. **PWA 內網預設強制啟用 HTTPS**：凡建立或修改 `2_PWA_App版` 或需供區網手機／平板連線（含拍照、麥克風、PWA 功能）之本機伺服器，**必須綁定 `0.0.0.0`**（不可只綁 `127.0.0.1`），並**預設自動產生含 `localhost`、`127.0.0.1` 與目前區網 IP SAN 的自簽 HTTPS 憑證**（優先 Python `cryptography`，備援 `openssl`；若皆無則安全降級 HTTP，且換 IP 時自動重簽）。伺服器須使用多執行緒（`ThreadingTCPServer`），包裝 SSL Socket 時須以 `raw_ctx = getattr(ctx, "_ctx", ctx)` 避開 Python 全域 `truststore` 對 `server_side=True` 的相容性錯誤，並於啟動畫面提示首次開啟點「進階 → 繼續前往」（同時保留 `NO_HTTPS=1` 環境變數供臨時關閉）。

## 7. 跨電腦交接與錯誤防呆日誌 (Cross-Device Handover)
為避免在公司與家中多台電腦切換時發生覆蓋錯誤，AI 必須維護根目錄的 **`HANDOVER.md`**：
1. **強制記錄**：在本機有任何結構改變、發生嚴重錯誤（例如推錯專案、無限迴圈）時，必須記錄其「發生原因」與「正確處理步驟」。
2. **跨機防呆**：當在另一台電腦讀取到此日誌時，AI 應嚴格遵循其上的「避坑指南」，確保不會用錯誤的方式上傳或執行指令。

## 8. 專案啟動 BAT 自動產生規範 (Auto-Generated Launcher)

**每當 AI 建立或修改任何具有 Python 後端的專案時，必須自動產生或更新該專案的 `.bat` 啟動檔。**

### AI 必須自動執行的動作：
1. **掃描專案的 `requirements.txt` 或 `main.py` 的 import 清單**，自動偵測所有需要的 pip 套件
2. **依據掃描結果，自動填入套件清單**，套用位於 `C:\GOOGLE ANGET\bat_launcher_template.bat` 的通用模板
3. **自動產生完整的 `.bat` 啟動檔**，不需使用者手動修改任何內容

### 產生的 BAT 必須包含以下功能（缺一不可）：
- ✅ 偵測 Python 是否安裝 → 未安裝則顯示提示並自動開啟下載頁
- ✅ 確認 pip 可用 → 損壞則自動修復
- ✅ 逐一 `import` 測試每個套件 → 缺少則自動 `pip install`（只裝缺少的，不重裝已有的）
- ✅ 建立專案必要資料夾（如 `data/`, `data/audios/`, `static/`）
- ✅ 自動偵測可用 Port（預設 Port 被佔用則自動切換）
- ✅ 顯示本機 IP 供同事區網連線使用
- ✅ 延遲 2 秒後自動開啟瀏覽器

### 套件掃描對照表（AI 必須知道的 import 名稱對照）：
| pip 安裝名稱 | Python import 名稱 |
|---|---|
| fastapi | fastapi |
| uvicorn | uvicorn |
| google-genai | google.genai |
| pydantic | pydantic |
| python-multipart | multipart |
| openpyxl | openpyxl |
| python-docx | docx |
| requests | requests |
| beautifulsoup4 | bs4 |
| flask | flask |
| numpy | numpy |
| pandas | pandas |
| pillow | PIL |
| python-dotenv | dotenv |
| aiofiles | aiofiles |

### 範例：AI 看到 requirements.txt 包含 fastapi, openpyxl, google-genai 時，必須自動產生：
```bat
set PKG[0]=fastapi|fastapi>=0.100.0
set PKG[1]=uvicorn|uvicorn>=0.22.0
set PKG[2]=google.genai|google-genai
set PKG[3]=openpyxl|openpyxl
set PKG_COUNT=4
```
**不得要求使用者自行修改 bat 檔內容。**
## 9. 說明書與大廳強制登記 Cloudflare D1 / R2 資料庫資訊規範
為方便後續維運與跨專案反查「哪個系統使用哪座 Cloudflare D1 資料庫」，凡建立、修改 Cloudflare D1 / R2 專案或更新任何說明書時，AI 助理**必須自動同步執行**：
1. **專案說明書與 `README.md` 必備區塊**：在該專案的 `README.md` 與 `說明書/` 對應說明書中，必須加入 `## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊` 區塊，明確列出：
   - **Pages 正式網址與專案名**（如 `https://recycle-portal.pages.dev`）
   - **D1 資料庫名稱、Database UUID 與 Binding**（如 `egups-db` / `b87a145c-...` / `DB`）
   - **R2 Bucket / KV / Workers AI**（若有使用）
   - **主要資料表與專屬前綴**（如 `wi_*`、`race_*`、`sk_*`）
2. **雙處全域總表同步更新**：同步更新根目錄 `D1_資料庫與資料表全域對照總表.md` 及 `說明書/第三類_AI代理與指南企劃/Cloudflare_D1_資料庫與專案對照總表_說明書.md`。
3. **專案大廳同步標註與編譯**：在 `說明書/index.html` 的 `projectsData` 對應專案卡片 `tags` 中標註 `🗄️ D1: <資料庫名稱>`，並執行 `python portal_tools/compile_manuals.py` 重新編譯 `manuals_db.js`。
