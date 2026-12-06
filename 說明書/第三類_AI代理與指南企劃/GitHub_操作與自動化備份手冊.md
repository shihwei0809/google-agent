# 📘 GitHub 操作與自動化備份白話手冊

## 1. GitHub 免費版空間限制速查

| 項目 | 免費版額度 | 備註 |
|---|---|---|
| **單一檔案大小上限** | **100 MB** | 超過會被拒絕推送 |
| **單一倉庫 (Repo) 建議大小** | **1 GB 以內**（硬上限約 5 GB） | 程式碼與文字檔幾乎用不完 |
| **Actions 備份暫存區 (Artifacts)** | **500 MB**（共計） | 我們設定保留 30 天，目前 D1+R2 合計約 150 MB，完全夠用 |
| **Actions 每月免費執行時間** | **2,000 分鐘 / 月**（Private Repo） | Public Repo 無限制；每週備份一次只花約 2 分鐘 |

> [!TIP]
> 如果未來 R2 照片超過 500 MB，建議設定 `RCLONE_GDRIVE_CONFIG` Secret，讓 GitHub Actions 直接把備份同步到 **Google Drive**，就不受 500 MB 限制。

---

## 2. 網頁版最常用 3 個操作

### ① 新增檔案
1. 打開新增直達網址：`https://github.com/shihwei0809/google-agent/new/main`
2. 上方輸入檔名（含路徑，例如 `.github/workflows/test.yml`）。
3. 貼上內容 → 按右上角綠色 **`Commit changes...`** → 再按一次 **`Commit changes`** 存檔。

### ② 修改現有檔案
1. 在倉庫頁面點進目標檔案。
2. 點右上角的 **鉛筆圖示（Edit this file）**。
3. 修改完畢 → 按右上角 **`Commit changes...`** 存檔。

### ③ 查看誰改了什麼（Commit 紀錄）
- 點倉庫首頁檔案列表右上角的 **時鐘圖示（History / Commits）**，就能看到每次存檔的時間與修改內容。

---

## 3. GitHub Actions 自動備份操作

### ① 手動立刻備份一次
1. 進入 Actions 分頁：`https://github.com/shihwei0809/google-agent/actions`
2. 左側點選 **`Cloudflare Weekly Full Backup (D1 + R2)`**。
3. 右側點 **`Run workflow`** → 按綠色 **`Run workflow`** 開始執行。

### ② 查看備份是否成功 & 下載備份檔
1. 在 Actions 分頁點進最近一次的執行紀錄：
   - **綠色勾勾 ✅**：備份成功。
   - **紅色叉叉 ❌**：失敗（點進去可看哪一個步驟出錯）。
2. 成功後，頁面最下方會出現 **`Artifacts`** 區塊，點擊 **`cloudflare-full-backup-xxxx`** 即可下載完整壓縮包（內含全部 6 個 D1 `.sql` 與 3 個 R2 照片資料夾）。

---

## 4. Secrets（密碼/金鑰）管理

1. 進入設定直達網址：`https://github.com/shihwei0809/google-agent/settings/secrets/actions`
2. **新增**：按 **`New repository secret`**，填入 Name 與 Secret 後存檔。
3. **修改**：找到該 Secret 右側的 **鉛筆圖示**，重新貼上新值覆蓋即可（基於安全考量，GitHub 不會顯示舊密碼內容）。
