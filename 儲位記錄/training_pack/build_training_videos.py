"""
倉儲儲位 PWA 記錄系統 (v1.0.42) — 短小精準分段教學影片自動生成器
遵循 `sop-cinema-video` 規範：
- 6 支獨立短片（每支 20~35 秒，一段只講一個明確主題，確保教學 100% 精準不混淆）
- 1 支完整教學合輯（3 秒緩推進電影封面／封底 + xfade 柔順轉場）
- 真實 v1.0.42 系統截圖 Lanczos 銳化 + 聚光燈暗影遮罩 + 琥珀金/晴空青/翡翠綠雙層標註框（絕不使用紅框）
- 台灣國語 Edge-TTS 配音（同步匯出 storage_voice_jobs.json 供免費 Colab T4 BreezyVoice 克隆替換）
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import edge_tts
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PACK_DIR = Path(__file__).resolve().parent
SHOT_DIR = PACK_DIR / "screenshots"
AUDIO_DIR = PACK_DIR / "audio"
SLIDE_DIR = PACK_DIR / "slides"
CLIP_DIR = PACK_DIR / "clips"
OUT_DIR = PACK_DIR / "videos"

for d in (AUDIO_DIR, SLIDE_DIR, CLIP_DIR, OUT_DIR):
    d.mkdir(parents=True, exist_ok=True)

# 載入 sop-cinema-video 共用後製模組
SKILL_SCRIPTS = ROOT.parent / ".agents" / "skills" / "sop-cinema-video" / "scripts"
sys.path.insert(0, str(SKILL_SCRIPTS))
import cinema_post_engine as cpe  # noqa: E402

VIDEO_W, VIDEO_H = 1920, 1080
FPS = 24
VOICE = "zh-TW-HsiaoChenNeural"
FFMPEG_EXE = shutil.which("ffmpeg") or "ffmpeg"

# 聚光燈顏色（遵循 sop_hybrid_rules.md：禁止純紅框，改用琥珀金 / 晴空青 / 翡翠綠）
COLOR_AMBER = (245, 158, 11)
COLOR_CYAN = (6, 182, 212)
COLOR_EMERALD = (16, 185, 129)

# 6 支短小精準的分段教學影片定義（每支 20~35 秒）
EPISODES = [
    {
        "ep": "01",
        "filename": "01_系統登入與切換倉庫.mp4",
        "title": "第 1 段｜系統登入與安裝手機 App",
        "audience": "現場人員必看",
        "scenes": [
            {
                "id": "ep01_s1",
                "shot": "01_login.png",
                "badge": "01 登入與安裝 PWA",
                "headline": "免安裝直接開啟 · 也可加入手機桌面變 App",
                "subtitle": "打開雲端網址輸入帳號密碼登入，手機點加入主畫面就能全螢幕操作。",
                "narration": "歡迎使用倉儲儲位系統。打開雲端網址並輸入個人帳號密碼即可登入，手機點選加入主畫面，就能像一般App一樣全螢幕快速操作。",
                "callouts": [
                    {"box": (0.36, 0.25, 0.64, 0.74), "color": COLOR_CYAN, "label": "輸入帳號密碼登入（支援斷網暫存）"},
                ],
                "qr_url": "https://storage-rack-pwa.pages.dev",
                "qr_caption": "手機掃碼立即開啟系統",
            },
            {
                "id": "ep01_s2",
                "shot": "02_entry_grid_lunwei.png",
                "badge": "01 切換倉庫",
                "headline": "頂部一鍵切換倉庫 · 底部 5 大功能分頁清楚直覺",
                "subtitle": "登入後可在上方快速切換各廠區倉庫，下方 5 個分頁各司其職。",
                "narration": "登入後，畫面上方可一鍵切換不同廠區倉庫，下方則分為儲位總覽、全景儲位圖、總表看板、統計報表與查詢設定五大分頁，動線清楚不迷路。",
                "callouts": [
                    {"box": (0.005, 0.105, 0.985, 0.165), "color": COLOR_EMERALD, "label": "頂部一鍵切換各倉庫", "label_pos": "top"},
                    {"box": (0.005, 0.930, 0.990, 0.995), "color": COLOR_AMBER, "label": "底部 5 大功能分頁", "label_pos": "top"},
                ],
            },
        ],
    },
    {
        "ep": "02",
        "filename": "02_全幅選位與進出庫修改.mp4",
        "title": "第 2 段｜全幅選位與進出庫修改",
        "audience": "現場人員必看",
        "scenes": [
            {
                "id": "ep02_s1",
                "shot": "02_entry_grid_lunwei.png",
                "badge": "02 全幅選位",
                "headline": "預設收起輸入欄 · 滿版卡片＋區域快切膠囊更好點",
                "subtitle": "用上方區域膠囊或搜尋欄快速找到目標儲位，也可切換精簡總覽一次看更多格。",
                "narration": "進入儲位總覽，右側表單預設收起，讓整面都是寬敞好點的儲位卡片。點上方區域膠囊或輸入品名批號就能秒搜，也能切精簡模式一眼掃全倉。",
                "callouts": [
                    {"box": (0.790, 0.195, 0.975, 0.245), "color": COLOR_AMBER, "label": "標準／精簡切換與手動開啟抽屜", "label_pos": "top_right"},
                    {"box": (0.015, 0.248, 0.975, 0.440), "color": COLOR_CYAN, "label": "區域快切膠囊＋多重搜尋", "label_pos": "bottom"},
                ],
            },
            {
                "id": "ep02_s2",
                "shot": "03_entry_drawer_open.png",
                "badge": "02 自動滑出抽屜",
                "headline": "點格自動滑出抽屜 · 支援入庫／出庫／覆寫與釘選常駐",
                "subtitle": "點擊儲位右側自動彈出修改面板，按釘選可常駐連續錄入，按收起或 ESC 即關閉。",
                "narration": "點選任一儲位，右側自動滑出進出修改面板，帶入現有品名與批號。選好入庫、出庫或盤點覆寫並填數量送出即可；連續作業還能按釘選常駐右側。",
                "callouts": [
                    {"box": (0.720, 0.010, 0.995, 0.980), "color": COLOR_EMERALD, "label": "點格自動滑出 · 支援釘選與送出自動收起", "label_pos": "left_top"},
                ],
            },
        ],
    },
    {
        "ep": "03",
        "filename": "03_全景儲位圖與搜尋高亮.mp4",
        "title": "第 3 段｜全景儲位圖與搜尋高亮找貨",
        "audience": "現場人員必看",
        "scenes": [
            {
                "id": "ep03_s1",
                "shot": "04_rackmap_lunwei.png",
                "badge": "03 整版免滑動地圖",
                "headline": "獨立滿版全景儲位圖 · 上下自動折段免左右捲動",
                "subtitle": "崙尾倉自動折成上下兩段完整呈現 01~26 排，也可切換單區全部樓層一次對照。",
                "narration": "切換到全景儲位圖，崙尾倉自動把零一到二十六排折成上下兩大段，完全不用左右拉捲軸，也能切換單區全樓層總覽，一眼看出哪一層有空位。",
                "callouts": [
                    {"box": (0.015, 0.198, 0.975, 0.295), "color": COLOR_CYAN, "label": "模式切換、小中大縮放、全螢幕與高亮搜尋", "label_pos": "top"},
                    {"box": (0.015, 0.345, 0.975, 0.925), "color": COLOR_EMERALD, "label": "整版排×深座標圖 · 點任一格原地修改", "label_pos": "top_right"},
                ],
            },
            {
                "id": "ep03_s2",
                "shot": "05_rackmap_hongsheng.png",
                "badge": "03 前後排對照＋高亮",
                "headline": "A/B 區前後排自動對照 · 輸入品名批號 3 秒高亮定位",
                "subtitle": "搜尋欄輸入關鍵字，符合格立即亮黃框高亮，點擊格子直接滑出右側修改面板。",
                "narration": "鴻勝倉的A區與B區自動排成上後下前對照卡，免滑動整版呈現。在搜尋欄輸入品名或批號，符合格立刻亮黃框標示，點格子就能原地修改庫存。",
                "callouts": [
                    {"box": (0.175, 0.248, 0.975, 0.292), "color": COLOR_AMBER, "label": "輸入品名／批號 → 命中格立即亮黃框", "label_pos": "top"},
                    {"box": (0.260, 0.690, 0.340, 0.920), "color": COLOR_EMERALD, "label": "命中格亮黃框 · 點擊原地修改", "label_pos": "right_center"},
                ],
            },
        ],
    },
    {
        "ep": "04",
        "filename": "04_總表看板與Excel匯入下載.mp4",
        "title": "第 4 段｜總表即時看板與 Excel 匯入下載",
        "audience": "倉管與現場人員",
        "scenes": [
            {
                "id": "ep04_s1",
                "shot": "06_board_dashboard.png",
                "badge": "04 即時總表看板",
                "headline": "品名包材即時加總 · 各區已用與空位數一目了然",
                "subtitle": "左側即時統計架上品名與包材數量，右側顯示各區容量、已用與剩餘空位。",
                "narration": "第三個分頁總表看板，左側即時統計架上各品名與包材總數，右側清楚列出每個區域的總容量、已用格數與剩餘空位，讓庫存狀況一目了然。",
                "callouts": [
                    {"box": (0.015, 0.250, 0.495, 0.925), "color": COLOR_CYAN, "label": "架上品名與包材即時合計", "label_pos": "top_right"},
                    {"box": (0.498, 0.305, 0.978, 0.925), "color": COLOR_EMERALD, "label": "各區已用與空位統計", "label_pos": "top"},
                ],
            },
            {
                "id": "ep04_s2",
                "shot": "06_board_dashboard.png",
                "badge": "04 Excel 雙向同步",
                "headline": "一鍵匯入更新儲位表 · 隨時下載最新完整 Excel",
                "subtitle": "右上角可直接上傳 Excel/CSV 批次更新，或下載保留原格式與巨集的最新 .xlsm。",
                "narration": "需要批次更新或交報表時，點右上角即可匯入最新儲位表，或一鍵下載保留原格式與巨集的最新Excel檔案，省去人工重複核對時間。",
                "callouts": [
                    {"box": (0.780, 0.198, 0.975, 0.245), "color": COLOR_AMBER, "label": "匯入更新 Excel/CSV · 下載最新 Excel", "label_pos": "top_right"},
                ],
            },
        ],
    },
    {
        "ep": "05",
        "filename": "05_統計報表與久置預警.mp4",
        "title": "第 5 段｜對帳統計報表與久置預警",
        "audience": "倉管與主管",
        "scenes": [
            {
                "id": "ep05_s1",
                "shot": "08_stats_report.png",
                "badge": "05 多週期對帳報表",
                "headline": "日／月／季／半年／年快速切換 · 一鍵匯出 CSV 對帳",
                "subtitle": "自動彙整各批號入出庫板數、操作人員作業量與久置黃紅燈警示清單。",
                "narration": "統計報表分頁支援日、月、季、半年與年度切換，自動彙整入出庫板數、批號核對與人員作業量，下方同步提醒久置批號，點一下就能匯出CSV對帳檔。",
                "callouts": [
                    {"box": (0.015, 0.200, 0.295, 0.245), "color": COLOR_CYAN, "label": "日／月／季／半年／年／自訂區間切換", "label_pos": "top"},
                    {"box": (0.650, 0.270, 0.975, 0.325), "color": COLOR_AMBER, "label": "一鍵匯出彙總／明細 CSV 對帳", "label_pos": "top_right"},
                    {"box": (0.015, 0.345, 0.975, 0.555), "color": COLOR_EMERALD, "label": "入出庫總板數與批號彙總卡片", "label_pos": "inside_bottom_right"},
                ],
            },
        ],
    },
    {
        "ep": "06",
        "filename": "06_管理員設定_容量樓層與倉庫改名.mp4",
        "title": "第 6 段｜管理員設定（容量、樓層與倉庫改名）",
        "audience": "管理員專用",
        "scenes": [
            {
                "id": "ep06_s1",
                "shot": "07_zone_rules_modal.png",
                "badge": "06 樓層與容量設定",
                "headline": "管理員一鍵切換 1~6 層開放 · 自訂各區總存放數與單位",
                "subtitle": "上方快捷鈕一鍵切換 1~4／1~5／1~6 層，表格可自訂各區容量上限與單位並即時試算。",
                "narration": "管理員在總表看板點調整各區存放數，可用上方快捷鈕一鍵切換崙尾一到五層或開放第六層，也能針對各區自訂總存放數與顯示單位，右側會即時試算已用與剩餘空位。",
                "callouts": [
                    {"box": (0.240, 0.305, 0.760, 0.355), "color": COLOR_CYAN, "label": "一鍵切換全區 1~4 / 1~5 / 1~6 層", "label_pos": "top_right"},
                    {"box": (0.240, 0.365, 0.760, 0.795), "color": COLOR_AMBER, "label": "各區總存放數、單位與右側即時試算", "label_pos": "bottom_center"},
                ],
            },
            {
                "id": "ep06_s2",
                "shot": "07_zone_rules_modal.png",
                "badge": "06 四種計算模式詳解",
                "headline": "儲位計算模式 4 大選項用途一次看懂",
                "subtitle": "依各區實際擺放方式，在「計算模式」下拉選單挑選最適合的扣位邏輯，儲存立即生效。",
                "narration": "接著看計算模式的四個選項：第一，逐格計數，預設一格一板，有貨一筆扣一位；第二，每筆固定佔N位，適合K、L等整排區，例如設十，填三筆自動扣三十位；第三，依數量換算，依桶數除以每板數無條件進位，例如每板四桶、四十桶算十位；第四，單筆自訂佔用數，由現場人員錄入時手填實際佔位數，彈性應對特殊區域。",
                "callouts": [
                    {"box": (0.435, 0.365, 0.625, 0.795), "color": COLOR_CYAN, "label": "計算模式 4 種選項與參數欄", "label_pos": "top"},
                ],
                "info_panel": {
                    "title": "計算模式 4 大選項用途說明",
                    "items": [
                        {
                            "num": "1",
                            "name": "逐格計數（1 筆 = 1 位）",
                            "color": COLOR_CYAN,
                            "desc": "【預設標準貨架】一格放一板，有貨 1 筆就扣 1 個空位，適用一般單格儲位。",
                        },
                        {
                            "num": "2",
                            "name": "每筆固定佔 N 位",
                            "color": COLOR_AMBER,
                            "desc": "【整排固定扣位】適合 K、L 等一整排放多排的區域（例：設 10，填 3 筆自動扣 30 位）。",
                        },
                        {
                            "num": "3",
                            "name": "依數量換算（÷每板數）",
                            "color": COLOR_EMERALD,
                            "desc": "【依桶數／數量進位】按該格數量除以每板數無條件進位（例：每板 4 桶，40 桶＝佔 10 位）。",
                        },
                        {
                            "num": "4",
                            "name": "單筆自訂佔用數",
                            "color": (168, 85, 247),
                            "desc": "【現場彈性手填】適合不定量特殊區，由現場人員於進出庫時手填實際佔位數（留空預設 1 位）。",
                        },
                    ],
                },
            },
            {
                "id": "ep06_s3",
                "shot": "09_settings_warehouses.png",
                "badge": "06 倉庫改名與新增三廠",
                "headline": "既有倉庫一鍵改名（一廠／二廠）· 免改程式新增三廠",
                "subtitle": "點改名即可更新為一廠／二廠並保留全部資料；填入代碼與名稱即可擴充三廠倉庫。",
                "narration": "在查詢設定的倉庫管理區，點改名就能把原本倉庫改成一廠或二廠，全部資料完整保留；未來要擴充三廠，填入代碼名稱並匯入儲位表就能立刻上線。",
                "callouts": [
                    {"box": (0.015, 0.335, 0.975, 0.665), "color": COLOR_EMERALD, "label": "倉庫管理：新增三廠倉庫與既有倉庫列表", "label_pos": "top"},
                    {"box": (0.895, 0.548, 0.972, 0.648), "color": COLOR_AMBER, "label": "一鍵「改名」保留全部資料", "label_pos": "left_center"},
                ],
            },
        ],
    },
]


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return cpe._get_font(size, bold=bold)


def render_slide_image(scene: dict, ep_title: str, out_png: Path) -> None:
    """產出 1920x1080 高保真教學畫面：Lanczos 銳化真實截圖 + 聚光燈標註框 + 頂部章節列 + 底部玻璃字幕條。"""
    canvas = Image.new("RGBA", (VIDEO_W, VIDEO_H), (15, 23, 42, 255))
    draw = ImageDraw.Draw(canvas)

    # 頂部精緻深藍標頭列 (0 ~ 86px)
    draw.rectangle([0, 0, VIDEO_W, 86], fill=(15, 23, 42, 255))
    draw.rectangle([0, 84, VIDEO_W, 88], fill=(13, 148, 136, 255))

    f_badge = load_font(24, bold=True)
    f_head = load_font(32, bold=True)
    f_tag = load_font(20, bold=True)
    f_sub = load_font(30, bold=True)

    # 章節膠囊
    badge_txt = scene["badge"]
    bw = int(draw.textlength(badge_txt, font=f_badge)) + 34
    draw.rounded_rectangle([32, 20, 32 + bw, 66], radius=22, fill=(13, 148, 136, 255))
    draw.text((49, 27), badge_txt, font=f_badge, fill=(255, 255, 255, 255))

    # 主標題
    draw.text((32 + bw + 20, 22), scene["headline"], font=f_head, fill=(248, 250, 252, 255))

    # 右上版本標示
    ver_txt = "倉儲儲位 PWA v1.0.42"
    vw = int(draw.textlength(ver_txt, font=f_tag))
    draw.text((VIDEO_W - vw - 36, 30), ver_txt, font=f_tag, fill=(148, 163, 184, 255))

    # 中央截圖區域 (top=98, bottom=946 => max 1856 x 848)
    shot_path = SHOT_DIR / scene["shot"]
    raw_img = Image.open(shot_path).convert("RGBA")
    area_x, area_y, area_w, area_h = 32, 96, 1856, 848
    scale = min(area_w / raw_img.width, area_h / raw_img.height)
    new_w = int(raw_img.width * scale)
    new_h = int(raw_img.height * scale)
    # Lanczos 重採樣 + UnsharpMask 銳化（遵循 sop_hybrid_rules.md）
    sharp_rgb = raw_img.convert("RGB").resize((new_w, new_h), Image.Resampling.LANCZOS)
    sharp_rgb = sharp_rgb.filter(ImageFilter.UnsharpMask(radius=1.2, percent=135, threshold=2))
    img_x = area_x + (area_w - new_w) // 2
    img_y = area_y + (area_h - new_h) // 2

    # 陰影底板
    draw.rounded_rectangle([img_x - 4, img_y - 4, img_x + new_w + 4, img_y + new_h + 4], radius=12, fill=(30, 41, 59, 255))
    canvas.paste(sharp_rgb.convert("RGBA"), (img_x, img_y))

    # 聚光燈壓暗遮罩 + 非紅雙層標註框（琥珀金 / 晴空青 / 翡翠綠）
    callouts = scene.get("callouts") or []
    if callouts:
        dim = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        d_dim = ImageDraw.Draw(dim)
        d_dim.rectangle([img_x, img_y, img_x + new_w, img_y + new_h], fill=(15, 23, 42, 92))
        for co in callouts:
            x1r, y1r, x2r, y2r = co["box"]
            bx1 = img_x + int(new_w * x1r)
            by1 = img_y + int(new_h * y1r)
            bx2 = img_x + int(new_w * x2r)
            by2 = img_y + int(new_h * y2r)
            d_dim.rounded_rectangle([bx1, by1, bx2, by2], radius=12, fill=(0, 0, 0, 0))
        canvas = Image.alpha_composite(canvas, dim)
        draw = ImageDraw.Draw(canvas)

        for co in callouts:
            x1r, y1r, x2r, y2r = co["box"]
            bx1 = img_x + int(new_w * x1r)
            by1 = img_y + int(new_h * y1r)
            bx2 = img_x + int(new_w * x2r)
            by2 = img_y + int(new_h * y2r)
            col = co["color"]
            # 雙層外發光＋實線框
            draw.rounded_rectangle([bx1 - 3, by1 - 3, bx2 + 3, by2 + 3], radius=14, outline=(255, 255, 255, 220), width=3)
            draw.rounded_rectangle([bx1, by1, bx2, by2], radius=12, outline=col + (255,), width=5)
            lbl = co.get("label", "")
            if lbl:
                lw = int(draw.textlength(lbl, font=f_tag)) + 26
                lh = 34
                pos = co.get("label_pos", "top")
                if pos == "top_right":
                    lx = max(img_x + 8, min(bx2 - lw, img_x + new_w - lw - 8))
                    ly = by1 - lh - 6
                elif pos == "bottom":
                    lx = max(img_x + 8, min(bx1, img_x + new_w - lw - 8))
                    ly = by2 + 8
                elif pos == "bottom_center":
                    lx = max(img_x + 8, min((bx1 + bx2 - lw) // 2, img_x + new_w - lw - 8))
                    ly = by2 + 8
                elif pos == "left_top":
                    lx = max(img_x + 8, bx1 - lw - 12)
                    ly = by1 + 12
                elif pos == "left_center":
                    lx = max(img_x + 8, bx1 - lw - 12)
                    ly = (by1 + by2 - lh) // 2
                elif pos == "right_center":
                    lx = min(img_x + new_w - lw - 8, bx2 + 12)
                    ly = (by1 + by2 - lh) // 2
                elif pos == "inside_bottom_right":
                    lx = max(bx1 + 8, bx2 - lw - 12)
                    ly = by2 - lh - 10
                else:
                    lx = max(img_x + 8, min(bx1, img_x + new_w - lw - 8))
                    ly = by1 - lh - 6 if by1 - lh - 10 > img_y else by2 + 8
                if ly < img_y + 2:
                    ly = by2 + 8
                if ly + lh > area_y + area_h:
                    ly = by1 + 10
                draw.rounded_rectangle([lx, ly, lx + lw, ly + lh], radius=10, fill=col + (245,))
                draw.text((lx + 13, ly + 5), lbl, font=f_tag, fill=(15, 23, 42, 255))

    # 右側說明卡片面板（用於第 6 段四種計算模式逐一詳解）
    info_panel = scene.get("info_panel")
    if info_panel:
        px1, py1, px2, py2 = 1200, 128, 1872, 916
        panel_layer = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        d_pan = ImageDraw.Draw(panel_layer)
        d_pan.rounded_rectangle(
            [px1, py1, px2, py2],
            radius=18,
            fill=(15, 23, 42, 242),
            outline=(45, 212, 191, 220),
            width=3,
        )
        canvas = Image.alpha_composite(canvas, panel_layer)
        draw = ImageDraw.Draw(canvas)

        f_ptitle = load_font(26, bold=True)
        f_iname = load_font(23, bold=True)
        f_idesc = load_font(19, bold=False)
        draw.text((px1 + 24, py1 + 20), info_panel["title"], font=f_ptitle, fill=(45, 212, 191, 255))
        draw.line([(px1 + 24, py1 + 60), (px2 - 24, py1 + 60)], fill=(51, 65, 85, 255), width=2)

        items = info_panel["items"]
        card_top = py1 + 76
        card_gap = 14
        card_h = (py2 - card_top - 22 - card_gap * (len(items) - 1)) // len(items)
        for idx, it in enumerate(items):
            cy1 = card_top + idx * (card_h + card_gap)
            cy2 = cy1 + card_h
            icol = it["color"]
            draw.rounded_rectangle(
                [px1 + 20, cy1, px2 - 20, cy2],
                radius=14,
                fill=(30, 41, 59, 255),
                outline=icol + (220,),
                width=2,
            )
            # 編號圓標
            draw.rounded_rectangle([px1 + 34, cy1 + 14, px1 + 70, cy1 + 50], radius=10, fill=icol + (255,))
            nw = int(draw.textlength(it["num"], font=f_iname))
            draw.text((px1 + 34 + (36 - nw) // 2, cy1 + 17), it["num"], font=f_iname, fill=(15, 23, 42, 255))
            # 模式名稱
            draw.text((px1 + 82, cy1 + 17), it["name"], font=f_iname, fill=(248, 250, 252, 255))
            # 用途說明自動換行
            desc_lines = cpe._wrap_text(draw, it["desc"], f_idesc, (px2 - px1) - 80)[:3]
            dy = cy1 + 62
            for dl in desc_lines:
                draw.text((px1 + 36, dy), dl, font=f_idesc, fill=(203, 213, 225, 255))
                dy += 28

    # 連結 QR Code 卡片（凡畫面有連結即自動於右側顯示高對比掃碼卡）
    qr_url = scene.get("qr_url") or cpe.extract_first_url(scene.get("subtitle", ""))
    if qr_url:
        qr_cap = scene.get("qr_caption", "手機掃碼立即連線")
        qr_card = cpe.make_qr_card(qr_url, qr_size=210, caption=qr_cap, accent=COLOR_CYAN)
        qx = img_x + new_w - qr_card.width - 36
        qy = img_y + (new_h - qr_card.height) // 2
        canvas.paste(qr_card, (qx, qy), qr_card)
        draw = ImageDraw.Draw(canvas)
        url_font = load_font(18, bold=True)
        uw = int(draw.textlength(qr_url, font=url_font))
        ux = qx + (qr_card.width - uw) // 2
        uy = qy + qr_card.height + 10
        draw.rounded_rectangle([ux - 10, uy - 4, ux + uw + 10, uy + 26], radius=8, fill=(15, 23, 42, 225))
        draw.text((ux, uy), qr_url, font=url_font, fill=(186, 230, 253, 255))

    # 底部微透明玻璃字幕條 (y=958 ~ 1058)
    sub_layer = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
    d_sub = ImageDraw.Draw(sub_layer)
    d_sub.rounded_rectangle([64, 956, VIDEO_W - 64, 1056], radius=18, fill=(15, 23, 42, 232), outline=(45, 212, 191, 180), width=2)
    canvas = Image.alpha_composite(canvas, sub_layer)
    draw = ImageDraw.Draw(canvas)

    sub_text = scene["subtitle"]
    lines = cpe._wrap_text(draw, sub_text, f_sub, VIDEO_W - 200)[:2]
    total_h = len(lines) * 38
    sy = 956 + (100 - total_h) // 2
    for ln in lines:
        lw = int(draw.textlength(ln, font=f_sub))
        draw.text(((VIDEO_W - lw) // 2, sy), ln, font=f_sub, fill=(255, 255, 255, 255))
        sy += 38

    canvas.convert("RGB").save(out_png, quality=95)


async def synth_all_audio(jobs: List[dict]) -> None:
    for j in jobs:
        out_mp3 = AUDIO_DIR / f"{j['id']}.mp3"
        comm = edge_tts.Communicate(j["tts_text"], voice=VOICE, rate="+6%")
        await comm.save(str(out_mp3))
        print(f"TTS OK: {out_mp3.name}")


def render_scene_clip(slide_png: Path, audio_mp3: Path, out_mp4: Path) -> float:
    dur = cpe.probe_duration(FFMPEG_EXE, audio_mp3) + 0.55
    cmd = [
        FFMPEG_EXE, "-y",
        "-loop", "1", "-t", f"{dur:.2f}", "-i", str(slide_png),
        "-i", str(audio_mp3),
        "-vf", f"scale={VIDEO_W}:{VIDEO_H},fps={FPS},format=yuv420p",
        "-af", "apad=pad_dur=0.55,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "192k",
        "-shortest",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return cpe.probe_duration(FFMPEG_EXE, out_mp4)


def concat_with_xfade(clips: List[Path], out_mp4: Path, fade: float = 0.4) -> float:
    if len(clips) == 1:
        shutil.copy2(clips[0], out_mp4)
        return cpe.probe_duration(FFMPEG_EXE, out_mp4)
    cpe.concat_with_xfade(FFMPEG_EXE, clips, out_mp4, fade_sec=fade, fps=FPS)
    return cpe.probe_duration(FFMPEG_EXE, out_mp4)


def main() -> None:
    # 1. 匯出台灣讀音正規化配音工作單（可供日後 Colab T4 BreezyVoice 克隆替換）
    voice_jobs: List[dict] = []
    for ep in EPISODES:
        for sc in ep["scenes"]:
            norm_txt = cpe.normalize_tw_tts_text(sc["narration"])
            voice_jobs.append({
                "id": sc["id"],
                "episode": ep["ep"],
                "title": ep["title"],
                "raw_text": sc["narration"],
                "tts_text": norm_txt,
            })
    jobs_path = PACK_DIR / "storage_voice_jobs.json"
    jobs_path.write_text(json.dumps(voice_jobs, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"已匯出配音工作單：{jobs_path} ({len(voice_jobs)} 句)")

    # 2. 合成台灣國語配音 (Edge-TTS)
    asyncio.run(synth_all_audio(voice_jobs))

    # 3. 逐段渲染 6 支獨立短片
    ep_outputs: List[Tuple[dict, Path, float]] = []
    all_scene_clips: List[Path] = []
    for ep in EPISODES:
        ep_clips: List[Path] = []
        for sc in ep["scenes"]:
            slide_png = SLIDE_DIR / f"{sc['id']}.png"
            render_slide_image(sc, ep["title"], slide_png)
            clip_mp4 = CLIP_DIR / f"{sc['id']}.mp4"
            render_scene_clip(slide_png, AUDIO_DIR / f"{sc['id']}.mp3", clip_mp4)
            ep_clips.append(clip_mp4)
            all_scene_clips.append(clip_mp4)
        ep_out = OUT_DIR / ep["filename"]
        ep_dur = concat_with_xfade(ep_clips, ep_out, fade=0.4)
        ep_outputs.append((ep, ep_out, ep_dur))
        print(f"EP{ep['ep']} 完成：{ep_out.name} ({ep_dur:.1f}s)")

    # 4. 產出 3 秒電影質感封面與封底 + 完整教學合輯
    cover_mp4 = CLIP_DIR / "00_cover.mp4"
    ending_mp4 = CLIP_DIR / "99_ending.mp4"
    cpe.render_cover_clip(
        FFMPEG_EXE,
        cover_mp4,
        title="倉儲儲位 PWA 記錄系統",
        subtitle="人員操作與管理員設定完整教學（v1.0.42）",
        duration=3.0,
        fps=FPS,
    )
    cpe.render_ending_clip(
        FFMPEG_EXE,
        ending_mp4,
        title="感謝觀看 · 立即上手",
        subtitle="正式系統：https://storage-rack-pwa.pages.dev",
        duration=3.0,
        fps=FPS,
    )
    full_out = OUT_DIR / "00_倉儲儲位系統_完整教學合輯.mp4"
    full_dur = concat_with_xfade([cover_mp4, *all_scene_clips, ending_mp4], full_out, fade=0.4)
    print(f"完整合輯完成：{full_out.name} ({full_dur:.1f}s)")

    # 5. 產出影片清單與分鏡腳本（方便發給同仁點選觀看）
    md_lines = [
        "# 🎬 倉儲儲位 PWA 記錄系統 — 分段教學影片清單（v1.0.42）",
        "",
        "為確保每個操作重點精準清楚、同仁好消化，教學影片拆分為 **6 支 20～35 秒短片**（另附 1 支完整合輯）：",
        "",
        "| 編號 | 檔案名稱 | 主題 | 適用對象 | 片長 |",
        "|---|---|---|---|---:|",
        f"| 合輯 | `videos/{full_out.name}` | 完整教學合輯（含片頭／片尾） | 全體人員 | {full_dur:.0f} 秒 |",
    ]
    for ep, path, dur in ep_outputs:
        md_lines.append(f"| EP{ep['ep']} | `videos/{path.name}` | {ep['title']} | {ep['audience']} | {dur:.0f} 秒 |")
    md_lines += [
        "",
        "## 各段重點旁白腳本",
        "",
    ]
    for ep in EPISODES:
        md_lines.append(f"### {ep['title']}（{ep['audience']}）")
        for sc in ep["scenes"]:
            md_lines.append(f"- **{sc['badge']}**：{sc['narration']}")
        md_lines.append("")
    md_lines += [
        "---",
        "> 💡 若未來想替換成真人聲音克隆，可直接將 `storage_voice_jobs.json` 上傳至免費 Google Colab T4 `BreezyVoice` 工作站生成 MP3 覆蓋 `audio/` 後，重跑 `python training_pack/build_training_videos.py` 即可一鍵重合成。",
    ]
    (PACK_DIR / "影片清單與分鏡腳本.md").write_text("\n".join(md_lines), encoding="utf-8")
    print("已產出 影片清單與分鏡腳本.md")


if __name__ == "__main__":
    main()
