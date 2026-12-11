---
name: sop-cinema-video
description: 企業 SOP 微電影化與雙軌教學影片製作技能（路線 B 真人微電影過場＋實務截圖混剪、路線 A 全 Flow 電影宣導片、Colab T4 免費語音克隆與 FFmpeg 後製）。
---

# 企業 SOP 微電影化與雙引擎語音技能

## 1. 雙路線製作規範
- **路線 B（預設推薦）**：使用 Google Flow Agent 搭配固定真人主角生成 3 段關鍵劇情微電影過場（開場／痛點反轉／結尾交件，Omni 1.2 Flash `360p` 省點數後升頻 720p），中間保留 Lanczos 銳化真實系統截圖與聚光燈提醒卡。
- **路線 A**：5–6 段全 Flow 電影感宣導片，拆掉上下簡報邊框，改滿版 1920×1080 電影字幕＋3 秒緩推進封面/封底＋`0.4s` `xfade` 轉場＋`sidechaincompress` BGM 語音閃避。

## 2. 免費 Google Colab T4 雙引擎語音克隆
- **BreezyVoice**（Apache-2.0）：純台灣國語＋注音糾音，適合 SOP 系統教學旁白。
- **VoxCPM2**：48kHz 高保真，支援參考音克隆或純文字設計聲線。
- 子程序隔離執行避免爆 12GB RAM，跑完接 `faster-whisper` 挑選最準確的 Seed，響度標準化 `-16 LUFS` 匯出 ZIP 回本機合片。

## 3. 本機後製與字幕規範
- 使用共用引擎整合字幕燒錄、BGM 閃避混音（`sidechaincompress`）與 TTS 動態模型降級。
