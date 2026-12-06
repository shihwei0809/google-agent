# 回收液入料記錄 × QC 檢驗即時看板 系統整合規劃書

> **文件狀態**：技術規劃定案（尚未動工）  
> **建立日期**：2026-12-04  
> **適用範圍**：Phase 1（雙前端獨立 + Cloudflare Multi-D1 跨庫直連）與 Phase 2（選配整併方向）

---

## 1. 專案背景與整合目標

### 1.1 現況雙系統盤點

目前兩套系統皆已運行於 **Cloudflare Pages + D1** 架構，具備直接跨庫整合的技術條件：

| 項目 | 回收液入料記錄系統 (`recycle-portal`) | QC 檢驗即時看板 (`qc-samples`) |
|---|---|---|
| **專案路徑** | `C:\GOOGLE ANGET\回收液入料記錄\3_Cloudflare_D1版` | `C:\GOOGLE ANGET\第二類_生產管理與API串接\QC-系統客製化電子化工廠\3_Cloudflare_D1版` |
| **線上網址** | `https://recycle-portal.pages.dev`（主站 `recycle-feed-records.pages.dev`） | `https://qc-samples.pages.dev` |
| **D1 資料庫名稱** | `egups-db` | `qc-db` |
| **D1 Database ID** | `b87a145c-937d-430b-94f0-1962255abd04` | `a4cbfe74-f067-462b-b70a-be242f9fafb9` |
| **R2 物件儲存** | `recycle-photos`（binding: `PHOTOS`） | 無（`QC_Samples` 預留 `updatePhotoUrl` 寫入 `photoUrl`） |
| **主要資料表** | `recycle_records` | `QC_Samples`、`System_Config`、`Employees`、`T100_Orders`、`Accounts` |
| **外部連動** | Google Apps Script (GAS) 雙寫試算表 | Microsoft Teams Webhook、Cron 定時逾時預警、TSC 條碼列印代理 |

### 1.2 核心痛點與預期效益

1. **消滅現場重複建檔**：目前現場取樣後需在回收液 App 建檔，又得另行通知或登錄 QC 看板。整合後「取樣建檔」一次完成兩邊建單，並直接複用 `qc-db` 內的品名清單與員工主檔。
2. **補齊 `v24.1-D1` 缺少的 QC 放行硬防呆**：目前 `recycle_records` 的 `sampled → pending` 流程缺少品管放行卡控，整合後於前端與 API 雙重鎖定「未取得 `PASS` 或 `特採` 前禁止開始卸料拍照」，從系統層杜絕未驗先卸。
3. **照片與檢驗結果雙向追溯**：現場拍的品管送樣照（存於 R2 `recycle-photos`）可直接透過完整 URL 寫入 `QC_Samples.photoUrl` 供品管預覽；品管的 `PASS` / `需特採` / `特採` / `FAIL` 與 `qcNote` 同步回寫至現場「待洩車輛」卡片與 GAS 報表。

---

## 2. 架構決策

### 2.1 三種架構方案比較

| 維度 | 方案 A：雙前端獨立 + Multi-D1 直連（Phase 1 採用） | 方案 B：硬合併為單一 App（塞入 `qc-samples`） | 方案 C：同網域多頁分流 + 共用 D1/R2（Phase 2 選配） |
|---|---|---|---|
| **核心做法** | 保留各自 PWA 與網址，在 `wrangler.toml` 互相綁定對方的 D1 | 將回收液 3 分頁搬進 `qc-samples`，並將 `recycle_records` 併入 `qc-db` | 同一個 Cloudflare Pages 專案拆 `/index.html`（QC）與 `/recycle.html`（卸料），共用 `qc-db` 與 `recycle-photos` |
| **現場操作體驗** | **最佳**（維持極簡 3 分頁大按鈕與離線拍照佇列） | **差**（QC 介面元素多，現場手機操作易誤觸） | **佳**（介面各自乾淨，僅需記一個網域） |
| **遷移與改動成本** | **最低**（既有 D1、R2、GAS、Teams、Cron 皆原地保留） | **高**（需搬遷歷史資料與重寫離線同步、R2 綁定） | **中**（需合併專案目錄、部署腳本與資料表） |
| **故障隔離度** | **高**（修改 QC 看板不會波及現場卸料拍照） | **低**（單一前端與 API 高度耦合） | **中**（同站部署但頁面分離） |

**不採方案 B 的原因**：卸料現場網路環境不穩且操作需極簡快速，`recycle-portal` 已有成熟的離線暫存佇列與 R2 前端壓縮上傳邏輯；硬塞進機能龐雜的 QC 看板會大幅增加現場誤觸率與開發耦合度。Phase 1 先以**方案 A** 快速落地，待上線穩定運行 1 個月後，若管理端有「單一網址 + 統一帳號權限」需求，再評估往**方案 C** 整併。

### 2.2 端對端整合流程圖

```mermaid
flowchart TD
    A["現場：取樣建檔<br/>(選擇/掃碼 T100或QC單號 doc_no / 車號 / 品名 / 取樣人)"] --> B["POST /api/records (sample_record)<br/>寫入 egups-db.recycle_records (status='sampled')"]
    B --> B1{"qc-db.QC_Samples<br/>是否已有相同單號 barcode?"}
    B1 -- "是 (QC 端已送樣)" --> B2["直接認領綁定既有 QC 單<br/>回填 recycle_record_id，同步現有 QC 狀態（不重複開單）"]
    B1 -- "否 (現場先取樣)" --> C["冪等雙寫 qc-db.QC_Samples<br/>(id='RCY-{id}-R1', barcode=doc_no, flowType='進料', grade='回收液')"]
    B2 --> D["QC 看板即時待驗 / 既有結果連動 + Teams/Cron 預警"]
    C --> D
    D --> E{"QC 檢驗判定<br/>(completeSample / returnForResample)"}
    E -- "PASS / 特採" --> F["回寫 egups-db.recycle_records<br/>(qc_status='PASS' 或 '特採')"]
    E -- "需特採" --> G["回寫 qc_status='需特採'<br/>(待洩清單維持鎖定)"]
    G --> E
    E -- "FAIL (退回重取樣)" --> H["QC 自動建立 Round N+1 新單<br/>回寫 recycle_records.qc_sample_id & qc_status='FAIL'"]
    H --> I["現場補拍重送樣照 → 再次進入 QC 檢驗"]
    I --> D
    F --> J["待洩車輛卡片解鎖<br/>(🟢 QC 放行 / 🟣 特採放行)"]
    J --> K["現場三段拍照卸料<br/>(before_feed → after_feed)"]
    K --> L["寫入 egups-db + R2 照片<br/>非同步回寫 GAS Google 試算表 (含單號與 QC 結果)"]
```

---

## 3. Cloudflare 資源綁定設計（`wrangler.toml`）

Cloudflare Pages Functions 支援單一專案同時綁定多個 D1 資料庫。動工時需於兩專案的 `wrangler.toml` 互相加上對方的 D1 binding：

### 3.1 回收液入料記錄專案

檔案：`C:\GOOGLE ANGET\回收液入料記錄\3_Cloudflare_D1版\wrangler.toml`

```toml
[[d1_databases]]
binding = "DB"
database_name = "egups-db"
database_id = "b87a145c-937d-430b-94f0-1962255abd04"

[[d1_databases]]
binding = "QC_DB"
database_name = "qc-db"
database_id = "a4cbfe74-f067-462b-b70a-be242f9fafb9"

[[r2_buckets]]
binding = "PHOTOS"
bucket_name = "recycle-photos"
```

### 3.2 QC 檢驗即時看板專案

檔案：`C:\GOOGLE ANGET\第二類_生產管理與API串接\QC-系統客製化電子化工廠\3_Cloudflare_D1版\wrangler.toml`

```toml
[[d1_databases]]
binding = "DB"
database_name = "qc-db"
database_id = "a4cbfe74-f067-462b-b70a-be242f9fafb9"

[[d1_databases]]
binding = "RECYCLE_DB"
database_name = "egups-db"
database_id = "b87a145c-937d-430b-94f0-1962255abd04"
```

> [!IMPORTANT]
> Cloudflare Pages 的正式環境（Production / Preview）除修改本機 `wrangler.toml` 外，若以 Dashboard 或 Wrangler 部署，務必確認 **Pages Project Settings → Functions → D1 database bindings** 中已同步設定 `QC_DB` 與 `RECYCLE_DB`。

---

## 4. 資料庫 Schema 擴充（關聯拆表設計）

一台原料車卸料（1 筆 `recycle_records`）可能因初驗 `FAIL` 而觸發多次重取樣（產生多筆 `QC_Samples`，以 `parentId` 與 `round` 串聯），因此**維持兩張獨立資料表並透過 ID 雙向關聯**，不合併成單一寬表。

### 4.1 `egups-db.recycle_records` 新增欄位

於 `records.js` 自動遷移陣列及 `schema.sql` 中補齊以下欄位：

```sql
ALTER TABLE recycle_records ADD COLUMN doc_no TEXT;          -- 對應 T100_Orders.doc_no 與 QC_Samples.barcode (如 ESPM101-20261204001)
ALTER TABLE recycle_records ADD COLUMN product_name TEXT;
ALTER TABLE recycle_records ADD COLUMN quantity TEXT;        -- 選填，由 T100 排程自動帶入
ALTER TABLE recycle_records ADD COLUMN requester TEXT;
ALTER TABLE recycle_records ADD COLUMN dept TEXT;
ALTER TABLE recycle_records ADD COLUMN customer TEXT;
ALTER TABLE recycle_records ADD COLUMN qc_sample_id TEXT;    -- 指向目前最新一輪 QC_Samples.id
ALTER TABLE recycle_records ADD COLUMN qc_status TEXT;       -- pending | PASS | FAIL | 需特採 | 特採
ALTER TABLE recycle_records ADD COLUMN qc_round INTEGER DEFAULT 1;
ALTER TABLE recycle_records ADD COLUMN qc_note TEXT;
ALTER TABLE recycle_records ADD COLUMN qc_approver TEXT;
ALTER TABLE recycle_records ADD COLUMN qc_completed_at TEXT;

CREATE INDEX IF NOT EXISTS idx_recycle_doc_no ON recycle_records(doc_no);
```

### 4.2 `qc-db.QC_Samples` 新增欄位

於 `QC` 端 `index.js` 與 `schema.sql` 確認／補齊以下欄位：

```sql
ALTER TABLE QC_Samples ADD COLUMN recycle_record_id TEXT;    -- 反向關聯 egups-db.recycle_records.id
ALTER TABLE QC_Samples ADD COLUMN photoUrl TEXT;             -- 存放完整 R2 網址供 QC 看板直接預覽
```

> 說明：`photoUrl` 存入完整網址（例如 `https://recycle-portal.pages.dev/api/photos/${id}_sample.jpg`），QC 看板端無需額外綁定 R2 Bucket 即可直接開圖預覽。

---

## 5. API 改造規格（對應既有檔案與函式）

### 5.1 回收液端：`回收液入料記錄/3_Cloudflare_D1版/functions/api/records.js`

1. **新增 `GET ?action=qc_options`**
   - 從 `env.QC_DB` 讀取：
     1. `System_Config`（`OPTIONS_PRODUCTS`、`OPTIONS_DEPTS`）與 `Employees`（`emp_id, name, department`）。
     2. `T100_Orders` 近 14 天 `flowType = '進料'`（或 `grade = '回收液'` / `doc_no LIKE 'ESPM%'`）排程清單（含 `doc_no, productName, tankNo, container, customer, quantity, date, time`）。
     3. `QC_Samples` 近期 `flowType = '進料'` 且 `recycle_record_id IS NULL` 的既有 QC 單清單（供現場直接認領綁定）。
   - 回傳 JSON 供前端快取至 `localStorage`，確保卸料區斷網時仍可使用單號、品名與取樣人下拉選單。

2. **修改 `POST action=sample_record`（支援雙向起單 + 單號認領）**
   - 接收新增欄位：`doc_no`（可由下拉選取、條碼掃描或手輸，無單號時自動退回 `${date}-${license_plate}`）、`product_name`、`quantity`、`requester`、`dept`、`customer`。
   - **分支 A（認領既有 QC 單）**：若 `doc_no` 非空且在 `env.QC_DB.QC_Samples` 查到相同 `barcode`（依 `round DESC, createdAt DESC` 取最新一輪）：
     - **不重複 `INSERT`** 新單，直接將 `recycle_record_id = id` 回填至該筆 `QC_Samples`（若現場有上傳送樣照且該單尚無 `photoUrl`，順手補上）。
     - 將該筆既有 `QC_Samples` 的 `id`、`status`/`qcResult`、`qcNote`、`qcApprover`、`completedAt`、`round` 同步寫入 `env.DB.recycle_records`（若 QC 端已判 `PASS`，現場建檔完立即呈現綠燈可卸料）。
   - **分支 B（新建 QC 單）**：若 `QC_Samples` 查無該 `doc_no`，才設定 `qc_sample_id = "RCY-" + id + "-R1"`、`qc_status = 'pending'`、`qc_round = 1`，並以**冪等寫入**（`INSERT OR IGNORE`）同步建立 `QC_Samples`：
     - `id = "RCY-" + id + "-R1"`（防止離線佇列重傳重複開單）
     - `barcode = doc_no || (date + '-' + license_plate)`（自然沿用 QC 既有 `ESPM` 動向校正與單號防重機制）
     - `flowType = '進料'`、`grade = '回收液'`、`tankNo = license_plate`
     - `productName = product_name`、`quantity = quantity`、`requester = requester`、`dept = dept`、`customer = customer`
     - `recycle_record_id = id`、`status = 'pending'`、`round = 1`
     - `photoUrl = s_url`（若建檔時同步上傳照片則補上完整 `https://recycle-portal.pages.dev` 前綴）
     - `createdAt = datetime('now', '+8 hours')`（遵循台灣時區規範）。

3. **修改 `POST action=update_sample_photo`**
   - 更新 `recycle_records.sample_photo_url` 後，查詢該筆的 `qc_sample_id`；若存在且 `env.QC_DB` 可用，同步更新 `QC_Samples.photoUrl` 為完整 R2 URL。

4. **修改 `GET` 查詢端點（`action=sampled`、預設 `pending`、`action=query`）**
   - 回傳欄位補齊 `doc_no`、`product_name`、`quantity`、`requester`、`dept`、`customer`、`qc_sample_id`、`qc_status`、`qc_round`、`qc_note`、`qc_approver`、`qc_completed_at`。
   - 針對 `status = 'sampled'` 清單，若 `qc_status` 仍為 `pending` 或為空，可選擇性向 `env.QC_DB` 補查一次最新狀態作為保險，避免跨庫寫入偶發延遲導致畫面不同步。

5. **修改 `POST action=before_feed`（後端放行硬防呆）**
   - 查詢既有 `record` 時檢查 `record.qc_status`：
     - 若存在 `qc_sample_id` 且 `qc_status` 不屬於 `['PASS', '特採']`，且未帶合法管理員緊急覆寫旗標（`admin_override === true` 且驗證管理員密碼），則回傳 HTTP `403` 與明確訊息（`QC 尚未放行，禁止開始卸料`）。
     - 若為管理員緊急覆寫，將覆寫原因／註記寫入 `sample_note` 供稽核追蹤。

6. **修改 `forwardToGas` 與 `GET ?action=sync_to_gas`**
   - 將 `doc_no`、`product_name`、`quantity`、`requester`、`qc_status`、`qc_approver`、`qc_completed_at` 一併隨 payload 回寫 Google Sheets，使日後月報與 8D 稽核不需人工交叉比對兩張表。

---

### 5.2 QC 端：`QC-系統客製化電子化工廠/3_Cloudflare_D1版/functions/api/index.js`

1. **修改 `completeSample`（約 L169–L246）**
   - 在 `UPDATE QC_Samples` 之後，檢查 `sample.recycle_record_id` 與 `env.RECYCLE_DB`：
     - 當 `result === 'PASS'` 或 `'特採'` 或 `'需特採'`：同步執行
       ```sql
       UPDATE recycle_records
       SET qc_status = ?, qc_note = ?, qc_approver = ?, qc_completed_at = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
       ```
     - **關鍵處理（`result === 'FAIL'`）**：目前 L196–L204 會自動建立下一輪 `newId` 與 `round = parseInt(sample.round || 1) + 1`。該 `INSERT INTO QC_Samples` **必須一併寫入 `recycle_record_id = sample.recycle_record_id`**，並同步回寫 `RECYCLE_DB.recycle_records`：
       - `qc_sample_id = newId`
       - `qc_round = round`
       - `qc_status = 'FAIL'`
       - `qc_note = finalNote`、`qc_approver = approver`、`qc_completed_at = completedAt`。

2. **修改 `returnForResample`（約 L524–L558）**
   - 與 `completeSample` 的 `FAIL` 分支相同：建立新 round 紀錄時必須帶入 `recycle_record_id`，並同步更新 `RECYCLE_DB.recycle_records` 的 `qc_sample_id = newId`、`qc_round = round`、`qc_status = 'FAIL'`、`qc_note = note`。

---

## 6. 前端 UI 與防呆狀態機（`recycle-portal/public/index.html`）

### 6.1 「取樣建檔」分頁調整

- 維持 10 秒內完成建檔的極簡設計，於表單最上方支援單號連動帶入：
  - **T100 / QC 單號 (`doc_no`)**（選填，支援下拉快選近 14 天進料排程或既有 QC 單、條碼掃描、手輸；選取後自動帶入品名、車號/櫃號、客戶、數量，大幅減少現場手打。若選到「QC 端已送樣」的單號，顯示提示標籤 `🔗 將直接連結既有 QC 單並同步檢驗狀態`；無單號臨時車亦可直接建檔）
  - **車號／櫃號**（必填，對應 `license_plate` / `tankNo`）
  - **品名**（必填，下拉選單讀取 `/api/records?action=qc_options` 並提供離線預設清單）
  - **取樣人**（必填，支援員工姓名快選並記憶上次選取）
  - **來源／客戶**（選填，對應 `customer`）
  - **送樣備註**（選填，對應 `sample_note`）

### 6.2 「待洩車輛」分頁 QC 狀態徽章與按鈕卡控

- 每張待洩卡片標題列除車號外，一併顯示 **單號 (`doc_no`)**，方便現場與品管室直接對單號溝通。

| `qc_status` | 卡片徽章顏色與文案 | 「拍儲槽液位＋車輛照」按鈕狀態 | 卡片額外行為與顯示 |
|---|---|---|---|
| `pending`（預設） | 🟡 `QC 檢驗中 (Round N)` | **鎖定（Disabled）** | 提示「等待品管室檢驗放行」 |
| `需特採` | 🟠 `不符內控・待主管特採` | **鎖定（Disabled）** | 顯示初驗 `qc_note` 原因 |
| `FAIL` | 🔴 `QC 不合格・退回重取樣 (Round N)` | **鎖定（Disabled）** | 紅底警示並顯示 `qc_note`，提供「補拍重送樣照」按鈕 |
| `PASS` | 🟢 `QC 合格放行` | **解鎖可用** | 顯示審核人與放行時間，可正常進行入料前後拍照 |
| `特採` | 🟣 `主管特採放行` | **解鎖可用** | 顯示特採主管與 `qc_note` 備註 |

- **緊急覆寫通道**：保留既有管理員密碼（`7588555`）緊急解鎖機制，點擊鎖定按鈕時僅管理員可輸入密碼強制放行，並要求填寫原因回寫後端留痕。

---

## 7. 實作檢核清單與驗證計畫

日後動工時，請依下列順序逐項執行與驗證：

### 7.1 開發與部署清單
- [ ] **Step 1**：更新兩邊 `wrangler.toml` 交叉綁定 `QC_DB` 與 `RECYCLE_DB`，並於 Cloudflare Pages Dashboard 確認 Production 綁定。
- [ ] **Step 2**：確認 `egups-db.recycle_records` 與 `qc-db.QC_Samples` 新欄位遷移（含 `photoUrl` 與 `recycle_record_id`）。
- [ ] **Step 3**：更新 `recycle-portal` 後端 `functions/api/records.js`（`qc_options`、冪等雙寫、放行防呆、`forwardToGas`）。
- [ ] **Step 4**：更新 `qc-samples` 後端 `functions/api/index.js`（`completeSample` 與 `returnForResample` 回寫與 `recycle_record_id` 繼承）。
- [ ] **Step 5**：更新 `recycle-portal/public/index.html` 取樣表單與待洩車輛 QC 狀態機，並遞增 PWA 版本號與 `sw.js` 快取版號。
- [ ] **Step 6**：更新 `Code.gs`（Google Sheets 欄位對應新增 `qc_status`、`qc_approver`、`qc_completed_at`）。
- [ ] **Step 7**：透過各自一鍵部署腳本發布至 Cloudflare Pages 並執行端對端驗證。

### 7.2 端對端驗證 6 大情境
1. **情境一（正常放行）**：現場「取樣建檔」→ 驗證 `QC_Samples` 自動出現待驗單且可預覽 R2 送樣照 → QC 判 `PASS` → 現場卡片變綠解鎖 → 卸料前後拍照結案 → 檢查 Google 試算表含單號與 QC 結果。
2. **情境二（需特採 → 特採）**：QC 初驗判「需特採」→ 現場維持鎖定且顯示橘色警示 → 主管於 QC 端核准「特採」→ 現場解鎖可卸料。
3. **情境三（FAIL 自動重取樣）**：QC 判 `FAIL`（或 `returnForResample`）→ 驗證 `QC_Samples` 自動產生 Round 2 並繼承 `recycle_record_id` → 現場卡片變紅顯示退回原因與 Round 2 → Round 2 判 `PASS` 後現場成功解鎖。
4. **情境四（離線建檔冪等性）**：現場手機斷網建檔 → 連網自動補傳，並重複觸發同一筆 `sample_record` → 驗證 `qc-db.QC_Samples` 不會產生重複待驗單。
5. **情境五（管理員緊急覆寫）**：未放行狀態下，一般作業員無法點擊卸料；輸入管理員密碼可緊急覆寫放行並於 `sample_note` 留下覆寫紀錄。
6. **情境六（QC 端先開單 → 回收液端依單號認領）**：先在 `qc-samples` 建立帶 `ESPM` 單號的送樣單並判 `PASS` → 回收液端選取該單號建檔 → 驗證不重複產生 QC 單、自動帶入品名／車號且待洩卡片直接顯示 🟢 `QC 合格放行`。
