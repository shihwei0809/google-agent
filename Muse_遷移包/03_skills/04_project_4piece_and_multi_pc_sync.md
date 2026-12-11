---
name: project-4piece-and-multi-pc-sync
description: 專案標準四件套（README/SKILL/setup_env/build_manual_doc）、跨電腦開工／收工雙重備份、Google Drive 動態偵測與雙機 Git 防卡死設定。
---

# 專案四件套與跨機雙重備份技能

## 1. 專案標準四件套
每個獨立專案或子資料夾必須維護：
1. `README.md`：給人看（專案簡介、功能亮點、完整 File Tree、啟動方式、Cloudflare D1 資訊）。
2. `SKILL.md`：給 AI 看（環境依賴、指令、引導流程）。
3. `setup_env.ps1`：一鍵環境安裝／部署腳本（自動化不要求手動改檔）。
4. `build_manual_doc.py`：自動產生圖文並茂的操作手冊（`.docx` ＋ 內嵌圖片單檔 `.html`）。

## 2. 跨電腦開工／收工規範
- **開工（每日首次對話觸發一次）**：對齊中央大腦（`%USERPROFILE%\.ai`）、Git 全分支與 `main`、Google Drive 最新快照二進位檔，並讀取顯示 `HANDOVER.md`。
- **收工（使用者說「收工」時自動執行）**：
  1. 更新 `HANDOVER.md`（今日進度與避坑指南）。
  2. 顯示 `# | 功能 | 狀態` 完成表。
  3. 執行收工快照腳本：動態掃描磁碟尋找「我的雲端硬碟」／「My Drive」（**禁止寫死磁碟代號**），同步今日異動專案至 `00_最近7天收工快照\yyyyMMdd_收工備份`，超過 7 天自動歸檔至 `01_歷史按月封存\yyyy年MM月`，並完整印出 Log。
  4. 同步中央大腦與主庫 `git add -A && git commit && git push origin main`，回報短版 Commit hash 與 Repo 連結。

## 3. 雙機 Git 效能防卡死設定
```bash
git config --global status.showUntrackedFiles normal
git config --global pack.threads 2
git config --global grep.threads 2
git config --global core.fsmonitor true
git config --global core.fscache true
git config --global core.preloadindex true
git config --global core.untrackedcache true
```
- 嚴禁將 `.mp4`、`.mov`、`.zip`、`.wrangler`、`node_modules` 等大檔或快取提交入庫。
