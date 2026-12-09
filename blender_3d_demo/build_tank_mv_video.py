"""
儲槽進出貨檢點 (C50110-INV-02-01 v3.1) AI MV 級 36 鏡微鏡頭流水線建置器
=========================================================================
借鏡 BPM 34 鏡 MV 流水線，整合第 1 部（進貨卸料）與第 2 部（出貨灌裝）：
1. 精準卡點音訊：36 段獨立台灣口語旁白 + 工業專有名詞讀音正規化 + 去頭尾靜音 + 微音效 (whoosh/click/stamp/chime)
2. 36 鏡微鏡頭分鏡：每鏡 2.2~6 秒，實景 Flow AI 影片 × 高清 PDF 表單特寫 (6.1/6.2/6.3/6.4/6.5) × 流程圖快速交替
3. 支援單鏡替換真 AI 影片：將 MP4 放入 tank_sop_mv/flow_clips/mXX_flow.mp4 即可自動無縫嵌合
4. 自動輸出中英文對照分鏡表 (儲槽進出貨檢點_MV_36鏡中英文分鏡腳本.md) 與 mv_manifest.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import shutil
import struct
import subprocess
import wave
from pathlib import Path
from typing import Dict, List

from PIL import Image, ImageDraw, ImageFilter

from build_bpm_sop_video import (
    _edge_tts_save,
    _sapi5_fallback_save,
    find_ffmpeg,
    get_font,
    get_media_duration,
)

BASE_DIR = Path(__file__).resolve().parent
INBOUND_ROOT = BASE_DIR / "tank_inbound_sop"
OUTBOUND_ROOT = BASE_DIR / "tank_outbound_sop"

OUT_ROOT = BASE_DIR / "tank_sop_mv"
FLOW_CLIPS_DIR = OUT_ROOT / "flow_clips"
AUDIO_DIR = OUT_ROOT / "audio"
SFX_DIR = OUT_ROOT / "sfx"
CLIPS_DIR = OUT_ROOT / "clips"
MANIFEST_PATH = OUT_ROOT / "mv_manifest.json"
SCRIPT_MD_PATH = OUT_ROOT / "儲槽進出貨檢點_MV_36鏡中英文分鏡腳本.md"
FINAL_VIDEO_PATH = OUT_ROOT / "儲槽進出貨檢點_MV節奏36鏡版.mp4"
ROOT_COPY_PATH = BASE_DIR.parent / "儲槽進出貨檢點_MV節奏36鏡版.mp4"

VIDEO_W, VIDEO_H = 1920, 1080
FPS = 24

ACCENT_COLORS = {
    "cyan": (56, 189, 248),      # 晴空青（進貨 / 一般規範）
    "orange": (249, 115, 22),    # 科技橘（ISO TANK 專屬）
    "amber": (245, 158, 11),     # 琥珀金（核心紅線 / 放櫃 / 保溫）
    "emerald": (16, 185, 129),   # 翡翠綠（品管簽章 / 安全收尾）
}


# ==============================================================================
# 工業與儲槽專有名詞台灣讀音正規化
# ==============================================================================
def normalize_industrial_tts(text: str) -> str:
    replacements = {
        "ISO TANK": "I S O Tank",
        "PPE": "P P E",
        "PDA": "P D A",
        "EBR": "E B R",
        "VOC": "V O C",
        "GAA": "G A A",
        "SDS": "S D S",
        "NSB": "N S B",
        "10Ω": "十歐姆",
        "kg/cm²": "公斤每平方公分",
        "Kg/cm²": "公斤每平方公分",
        "1T桶": "一噸桶",
        "40L": "四十公升",
        "100L": "一百公升",
        "200L": "兩百公升",
        "400L": "四百公升",
        "500L": "五百公升",
        "16°C": "攝氏十六度",
    }
    out = text
    for k, v in replacements.items():
        out = out.replace(k, v)
    return out


# ==============================================================================
# 36 微鏡頭腳本定義 (6 大篇章，涵蓋 C50110-INV-02-01 v3.1 完整進出貨檢點)
# ==============================================================================
SHOTS_MV: List[dict] = [
    # --- 第一篇：開工一般檢查與 PPE (m01 - m05) ---
    {
        "id": "m01", "act": "第一篇｜開工一般檢查與 PPE", "shot_type": "遠景・開場", "theme": "cyan",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "b01_intro_flow.mp4",
        "sfx": "whoosh",
        "narration": "儲槽進出貨作業檢點，安全第一，零洩漏、零混料。",
        "subtitle": "儲槽進出貨檢點 SOP｜安全第一・零洩漏・零混料",
        "badge": "PART 1｜開工一般檢查",
        "flow_prompt_en": "Photorealistic industrial cinema wide shot of a modern chemical tank farm at golden morning light, clean silver storage tanks and pipelines, an operator walking steadily toward the loading bay, 35mm lens, 4K, 3 seconds.",
    },
    {
        "id": "m02", "act": "第一篇｜開工一般檢查與 PPE", "shot_type": "中景・PPE 著裝", "theme": "cyan",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s01_b.mp4",
        "sfx": "click",
        "narration": "開工前 PPE 滿配：安全帽、安全鞋、護目鏡、防毒面具與防護手套。",
        "subtitle": "PPE 滿配｜安全帽・安全鞋・護目鏡・防毒面具・防護手套",
        "badge": "5.4.1 PPE 防護",
        "flow_prompt_en": "Medium shot of a chemical plant operator wearing full PPE including safety helmet, goggles, respirator mask, protective gloves and safety boots performing a pre-shift check, crisp daylight, 4K, 3 seconds.",
    },
    {
        "id": "m03", "act": "第一篇｜開工一般檢查與 PPE", "shot_type": "UI聚焦・一般檢查", "theme": "cyan",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig01_general_flow.png",
        "focus_box": [0.04, 0.04, 0.96, 0.55], "callout": "核對品名與儲槽別・油水分離閥全關",
        "motion": "zoom_focus", "sfx": "click",
        "narration": "核對進貨或調撥通知的品名與槽別，確認泵浦正常、油水分離閥全關。",
        "subtitle": "5.1 一般檢查｜核對品名與槽別・泵浦正常・油水分離閥全關",
        "badge": "通知單與閥件核對",
        "flow_prompt_en": "Close-up of an operator checking a clipboard checklist against industrial tank valves and confirming the oil-water separator valve is fully closed, 4K, 3 seconds.",
    },
    {
        "id": "m04", "act": "第一篇｜開工一般檢查與 PPE", "shot_type": "UI聚焦・接合室", "theme": "amber",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig01_general_flow.png",
        "focus_box": [0.04, 0.50, 0.96, 0.96], "callout": "管線接合室：異動單 + 組長陪同 + PDA 掃描",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "使用管線接合室須先開異動單，請組長陪同並以 PDA 掃描確認。",
        "subtitle": "紅線｜管線接合室須開「異動單」＋組長陪同＋PDA 掃描確認",
        "badge": "接合室管制",
        "flow_prompt_en": "Over-the-shoulder shot inside a clean chemical manifold room, supervisor and operator scanning pipe barcode tags with a rugged PDA handheld device, 4K, 3 seconds.",
    },
    {
        "id": "m05", "act": "第一篇｜開工一般檢查與 PPE", "shot_type": "實景・定位鎖管", "theme": "cyan",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s02_a.mp4",
        "sfx": "click",
        "narration": "槽車定位熄火拉手煞，放好雙輪檔與接地線，車鑰匙交鑰匙箱鎖管。",
        "subtitle": "定位鎖管｜熄火拉手煞・雙輪檔・接地線・車鑰匙入箱鎖管",
        "badge": "5.2.1 進廠定位",
        "flow_prompt_en": "Tracking shot of a chemical tanker truck parking neatly at the unloading bay, wheel chocks placed, grounding clamp attached, and driver handing keys into a lockbox, 4K, 3 seconds.",
    },

    # --- 第二篇：進貨卸料：附件 6.1 表單檢點 (m06 - m13) ---
    {
        "id": "m06", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "實景・取樣輪次", "theme": "amber",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s02_b.mp4",
        "sfx": "stamp",
        "narration": "取樣分輪次：第一、二輪認證操作員取樣，第三輪起品管親自取樣；不合格嚴禁擅卸。",
        "subtitle": "PART 2 取樣紅線｜1–2 輪認證操作員・第 3 輪品管・不合格嚴禁擅卸",
        "badge": "PART 2｜取樣輪次",
        "flow_prompt_en": "Medium close-up of a certified operator in full PPE drawing a chemical sample bottle safely from a tanker sampling port while a QC inspector observes, 4K, 3 seconds.",
    },
    {
        "id": "m07", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "UI特寫・容積試算", "theme": "amber",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig04_form_6_1.png",
        "focus_box": [0.02, 0.055, 0.98, 0.205], "callout": "表頭必算：(A)最大 - (B)目前 = (C)可存容積 × 比重",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "填附件六之一前先算表頭：可存容積乘比重，比對本日預定入槽量嚴防溢料。",
        "subtitle": "附件 6.1 表頭｜可存容積 × 比重 ≥ 預定入槽量（嚴防爆槽溢料）",
        "badge": "6.1 表頭試算",
        "flow_prompt_en": "Macro focus push-in on an industrial tank inspection checklist header showing volume capacity calculation boxes highlighted in warm amber, 4K, 3 seconds.",
    },
    {
        "id": "m08", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "實景・10Ω 接地", "theme": "amber",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s03_a.mp4",
        "sfx": "chime",
        "narration": "入料前實測接地線電阻必須在十歐姆以下，而且一定要把實測歐姆值抄進表格。",
        "subtitle": "紅線 1｜靜電接地電阻須 ≤ 10Ω，且必須實填歐姆值於表單",
        "badge": "≤ 10Ω 實測抄錄",
        "flow_prompt_en": "Close-up of an operator testing a static grounding clamp on a tanker truck with a digital ohmmeter reading below 10 ohms and writing the number on a checklist, 4K, 3 seconds.",
    },
    {
        "id": "m09", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "UI特寫・入料前", "theme": "cyan",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig04_form_6_1.png",
        "focus_box": [0.02, 0.24, 0.98, 0.56], "callout": "卸貨區 2m 淨空・掃描對刷軟管與儲槽編號",
        "motion": "zoom_focus", "sfx": "click",
        "narration": "卸貨區兩公尺內淨空，務必使用掃描設備對刷軟管與儲槽編號，徹底杜絕混料。",
        "subtitle": "紅線 2｜卸貨區 2m 淨空・必用掃描設備對刷軟管與儲槽防混料",
        "badge": "6.1 入料前 12 項",
        "flow_prompt_en": "Macro UI highlight on an inspection form section detailing 2-meter clearance and barcode scanner verification between hose and storage tank, 4K, 3 seconds.",
    },
    {
        "id": "m10", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "實景・對刷接管", "theme": "emerald",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s03_b.mp4",
        "sfx": "chime",
        "narration": "掃碼對刷確認無誤才銜接軟管，並確認該儲槽阻閥與管線全數在正確開關位置。",
        "subtitle": "防混料確認｜掃碼對刷無誤才接管，複核儲槽阻閥與管線開關",
        "badge": "掃碼對刷接管",
        "flow_prompt_en": "Medium shot of an operator scanning barcodes on both the flexible unloading hose and fixed tank flange with a PDA before coupling, 4K, 3 seconds.",
    },
    {
        "id": "m11", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "實景・泵浦口訣", "theme": "cyan",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s04_a.mp4",
        "sfx": "whoosh",
        "narration": "泵浦口訣：開三分之一洩壓排氣、關洩壓啟電、開三分之一出口閥確認壓力再全開，並開槽車排氣閥。",
        "subtitle": "5.2.3 泵浦口訣｜1/3洩壓排氣 → 關洩壓啟電 → 1/3出口閥 → 全開＋開槽車排氣",
        "badge": "泵浦啟動口訣",
        "flow_prompt_en": "Dynamic close-up of a gloved hand smoothly operating an industrial chemical pump relief valve and checking pressure gauge before opening the main discharge valve, 4K, 3 seconds.",
    },
    {
        "id": "m12", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "UI特寫・入料中", "theme": "amber",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig04_form_6_1.png",
        "focus_box": [0.02, 0.555, 0.98, 0.695], "callout": "袋濾器 > 2 kg/cm² / 12個月 / 12,000噸 必換袋",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "入料中實抄泵浦與袋式過濾器壓力，超過兩公斤或滿十二個月、一萬兩千噸就必須換袋。",
        "subtitle": "入料中｜實抄泵浦與袋濾器壓力（> 2 kg/cm² / 12月 / 12,000噸換袋）",
        "badge": "袋濾器換袋基準",
        "flow_prompt_en": "Close-up of a differential pressure gauge on an industrial bag filter housing exceeding 2 kg/cm2 with checklist logging, 4K, 3 seconds.",
    },
    {
        "id": "m13", "act": "第二篇｜進貨卸料：附件 6.1 檢點", "shot_type": "實景・排空簽核", "theme": "emerald",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s04_b.mp4",
        "sfx": "stamp",
        "narration": "泵空後先用氮氣排空並洩壓才拆管，確保化學品不落地，勾完六之一送組長與課長簽核。",
        "subtitle": "入料後｜氮氣排空洩壓才拆管（化學品不落地）➔ 6.1 三級簽核",
        "badge": "排空洩壓・三級簽核",
        "flow_prompt_en": "Clean shot of an operator purging a chemical unloading line with nitrogen, verifying zero pressure on the gauge, disconnecting safely without drips, and signing off, 4K, 3 seconds.",
    },

    # --- 第三篇：ISO TANK 進貨與附件 6.4 (m14 - m18) ---
    {
        "id": "m14", "act": "第三篇｜ISO TANK 進貨與附件 6.4", "shot_type": "實景・拔車頭前", "theme": "orange",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s05_b.mp4",
        "sfx": "whoosh",
        "narration": "ISO TANK 定位後，必須先放妥輪檔、滅火器與接地線，確認完成車頭才可駛離。",
        "subtitle": "PART 3 ISO TANK｜輪檔・滅火器・接地線全妥，車頭才可駛離",
        "badge": "PART 3｜ISO TANK 進貨",
        "flow_prompt_en": "Wide shot of an ISO tank container chassis positioned in a chemical bay, safety chocks, fire extinguisher and grounding wire secured before the tractor uncouples, 4K, 3 seconds.",
    },
    {
        "id": "m15", "act": "第三篇｜ISO TANK 進貨與附件 6.4", "shot_type": "實景・高處防墜", "theme": "orange",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "b02_bridge_flow.mp4",
        "sfx": "stamp",
        "narration": "槽頂作業高度超過兩公尺，人員必穿背負式安全帶並確實勾掛於防墜桿或車體。",
        "subtitle": "高處作業紅線｜逾 2m 必穿背負式安全帶，確實勾掛防墜桿或車體",
        "badge": "2m 高處防墜鐵律",
        "flow_prompt_en": "Medium upward shot of a chemical operator wearing a full-body safety harness clipped securely onto an overhead fall-arrest lifeline atop an ISO tank container, 4K, 3 seconds.",
    },
    {
        "id": "m16", "act": "第三篇｜ISO TANK 進貨與附件 6.4", "shot_type": "UI特寫・附件 6.4", "theme": "orange",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig05_form_6_4.png",
        "focus_box": [0.02, 0.08, 0.98, 0.63], "callout": "接合前 15 項（V/X）＋ 氮氣管先對外排吹 3–5 次",
        "motion": "zoom_focus", "sfx": "click",
        "narration": "頂部取樣前先填附件六之四接合前十五項，氮氣管接槽頂前先對外排吹三到五次。",
        "subtitle": "附件 6.4 接合前｜勾填 15 項（V/X），氮氣管先對外排吹 3–5 次",
        "badge": "6.4 接合前 15 項",
        "flow_prompt_en": "Crisp macro highlight on ISO TANK sampling checklist form 6.4 showing the 15 pre-coupling inspection rows and nitrogen purge reminder, 4K, 3 seconds.",
    },
    {
        "id": "m17", "act": "第三篇｜ISO TANK 進貨與附件 6.4", "shot_type": "實景・品管簽章", "theme": "emerald",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "s06_a.mp4",
        "sfx": "stamp",
        "narration": "壓出四十公升請品管取樣，一定要取得品管人員簽章合格，才能收管與正式卸貨。",
        "subtitle": "強制停等｜Flush 壓出 40L 送檢 ➔ 必經「品管簽章合格」才放行",
        "badge": "品管簽章卡控",
        "flow_prompt_en": "Close-up of a QC inspector reviewing a clear chemical sample and stamping approval signature on the middle bold section of form 6.4, 4K, 3 seconds.",
    },
    {
        "id": "m18", "act": "第三篇｜ISO TANK 進貨與附件 6.4", "shot_type": "UI特寫・Flush 基準", "theme": "amber",
        "source_type": "ui_macro", "fig_path": INBOUND_ROOT / "figures" / "fig05_form_6_4.png",
        "focus_box": [0.02, 0.605, 0.98, 0.97], "callout": "Flush 基準：工業級 40L / 電子級 200L（逾3月未入廠 400L）",
        "motion": "zoom_focus", "sfx": "chime",
        "narration": "卸料 Flush 基準：工業級四十公升、電子級兩百公升，超過三個月未入廠電子級加倍 Flush 四百公升。",
        "subtitle": "5.2.5 Flush 基準｜工業級 40L・電子級 200L・逾 3 月未入廠 400L",
        "badge": "Flush 數值鐵律",
        "flow_prompt_en": "Close-up on form 6.4 footnotes highlighting 40L industrial grade and 200L/400L electronic grade flush standards, 4K, 3 seconds.",
    },

    # --- 第四篇：一般槽車出貨與附件 6.2 (m19 - m25) ---
    {
        "id": "m19", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "實景・出貨入場", "theme": "cyan",
        "source_type": "flow_clip", "clip_path": OUTBOUND_ROOT / "flow_clips" / "b01_outbound_intro.mp4",
        "sfx": "whoosh",
        "narration": "切換到出貨與灌裝篇：核對出貨通知單品名、槽別、數量與車號，完成定位與鑰匙入箱。",
        "subtitle": "PART 4 出貨灌裝｜核對出貨通知單（品名/槽別/數量/車號）＋定位入箱",
        "badge": "PART 4｜一般槽車出貨",
        "flow_prompt_en": "Wide shot of a clean chemical tanker truck entering an outbound loading gantry bay, operator checking shipping manifest with PPE on, 4K, 3 seconds.",
    },
    {
        "id": "m20", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "UI聚焦・EBR 攪拌", "theme": "amber",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig01_tanker_outbound_flow.png",
        "focus_box": [0.04, 0.04, 0.96, 0.52], "callout": "EBR 系列專屬：出貨前氮氣攪拌 10–30 分鐘",
        "motion": "zoom_focus", "sfx": "chime",
        "narration": "EBR 系列產品出貨前，必須先接氮氣攪拌十到三十分鐘，等槽車定位完成後再關閉。",
        "subtitle": "5.3.2(8) EBR 專屬｜出貨前氮氣攪拌 10–30 分鐘，槽車定位後關閉",
        "badge": "EBR 氮氣攪拌",
        "flow_prompt_en": "Close-up of nitrogen sparging valve open on an EBR storage tank with a digital timer showing 10 to 30 minutes agitation, 4K, 3 seconds.",
    },
    {
        "id": "m21", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "UI特寫・6.2 安檢", "theme": "cyan",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig03_form_6_2.png",
        "focus_box": [0.04, 0.135, 0.96, 0.455], "callout": "雙欄核對 11 項：≤ 10Ω 實填・管件與儲槽相符",
        "motion": "zoom_focus", "sfx": "click",
        "narration": "填寫附件六之二裝貨前十一項：運輸公司與現場人員雙欄核對十歐姆以下接地與防混料管件。",
        "subtitle": "附件 6.2 裝貨前｜運輸與現場雙欄核對 ≤ 10Ω 接地與防混料管件",
        "badge": "6.2 雙欄安檢",
        "flow_prompt_en": "Macro view of form 6.2 dual-column inspection table highlighting driver and operator sign-off on grounding resistance and hose-tank matching, 4K, 3 seconds.",
    },
    {
        "id": "m22", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "UI特寫・清潔度", "theme": "amber",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig03_form_6_2.png",
        "focus_box": [0.04, 0.45, 0.96, 0.595], "callout": "清潔度 5 項：確認凡爾數／單雙槽・無殘液無油漬",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "接著檢查清潔度五項：記錄出口凡爾數量與單雙槽，確認槽內無殘液、車外無油漬才接管。",
        "subtitle": "清潔度紅線｜核對凡爾數與單雙槽，槽內無殘液、車外無油漬才接管",
        "badge": "6.2 清潔度 5 項",
        "flow_prompt_en": "Macro close-up on the cleanliness check section of form 6.2 verifying zero residual liquid inside tanker valves and clean exterior, 4K, 3 seconds.",
    },
    {
        "id": "m23", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "UI特寫・裝貨中", "theme": "amber",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig03_form_6_2.png",
        "focus_box": [0.04, 0.59, 0.96, 0.665], "callout": "先算預計下降液位點・灌裝期間嚴禁離場",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "接管後先算儲槽預計下降液位點再啟泵，灌裝期間操作員嚴禁離開現場，並實抄泵浦壓力。",
        "subtitle": "裝貨中鐵律｜先算預計下降液位・操作員嚴禁離場・實抄泵壓",
        "badge": "6.2 裝貨中監控",
        "flow_prompt_en": "Close-up of form 6.2 during-loading rows emphasizing tank level calculation, operator constant presence, and pump pressure logging, 4K, 3 seconds.",
    },
    {
        "id": "m24", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "UI特寫・裝貨完成", "theme": "emerald",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig03_form_6_2.png",
        "focus_box": [0.04, 0.66, 0.96, 0.95], "callout": "壓空洩壓拆管・拔離 VOC 與接地・五方簽核",
        "motion": "zoom_focus", "sfx": "chime",
        "narration": "取樣合格後先以氮氣壓空洩壓再拆管，拔離 VOC 與接地線，完成五方簽核。",
        "subtitle": "裝貨完成｜氮氣壓空洩壓拆管・拔離 VOC 與接地・五方完整簽核",
        "badge": "6.2 五方簽核",
        "flow_prompt_en": "Close-up of the bottom sign-off table of form 6.2 with five signature blocks for driver, operator, QC, team leader, and section chief, 4K, 3 seconds.",
    },
    {
        "id": "m25", "act": "第四篇｜一般槽車出貨與附件 6.2", "shot_type": "實景・設備歸位", "theme": "emerald",
        "source_type": "flow_clip", "clip_path": INBOUND_ROOT / "flow_clips" / "b03_outro_flow.mp4",
        "sfx": "click",
        "narration": "軟管塞頭蓋妥並扣緊掛耳，輪檔與接地線全數歸位，確保現場整潔零殘液。",
        "subtitle": "設備歸位｜塞頭蓋妥扣緊掛耳・輪檔與接地線歸位・零殘液",
        "badge": "設備完整歸位",
        "flow_prompt_en": "Clean shot of an operator capping a hose fitting securely, latching safety ears, and returning wheel chocks and grounding reels to storage racks, 4K, 3 seconds.",
    },

    # --- 第五篇：ISO TANK 出貨灌裝與附件 6.3 (m26 - m30) ---
    {
        "id": "m26", "act": "第五篇｜ISO TANK 出貨與附件 6.3", "shot_type": "實景・ISO 灌裝", "theme": "orange",
        "source_type": "flow_clip", "clip_path": OUTBOUND_ROOT / "flow_clips" / "b02_outbound_isotank.mp4",
        "sfx": "whoosh",
        "narration": "ISO TANK 出貨灌裝：頂部氮氣排吹三到五次，灌裝管線先 Flush 一百公升至一噸桶送檢。",
        "subtitle": "PART 5 ISO TANK 出貨｜氮氣排吹 3–5 次・管線先 Flush 100L 送檢",
        "badge": "PART 5｜ISO TANK 出貨",
        "flow_prompt_en": "Medium shot of an ISO tank outbound loading station, operator purging top nitrogen line 3-5 times and flushing 100L into a 1-ton IBC tote for QC sampling, 4K, 3 seconds.",
    },
    {
        "id": "m27", "act": "第五篇｜ISO TANK 出貨與附件 6.3", "shot_type": "UI聚焦・殘料處置", "theme": "amber",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig02_isotank_outbound_flow.png",
        "focus_box": [0.04, 0.25, 0.96, 0.85], "callout": "受污染槽體：排空＋氮氣排吹 3–5 分鐘＋充填 200L 重檢",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "若槽內有殘料且檢驗受污染，必須徹底排空並氮氣排吹三到五分鐘，再充填兩百公升重檢。",
        "subtitle": "殘料污染處置｜排空＋氮氣排吹 3–5 分鐘＋再充填 200L 重新取樣",
        "badge": "5.3.3 污染洗槽鐵律",
        "flow_prompt_en": "Crisp flowchart highlight detailing ISO tank contamination handling: drain completely, purge with nitrogen 3-5 minutes, refill 200L and re-sample, 4K, 3 seconds.",
    },
    {
        "id": "m28", "act": "第五篇｜ISO TANK 出貨與附件 6.3", "shot_type": "UI特寫・6.3 接合前", "theme": "orange",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig04_form_6_3.png",
        "focus_box": [0.06, 0.08, 0.97, 0.62], "callout": "接合前 17 項：槽壓 0.5–1kg・袋濾器 >2kg 換袋・充填量必抄",
        "motion": "zoom_focus", "sfx": "click",
        "narration": "填附件六之三接合前十七項：實抄槽壓零點五到一公斤、泵壓、袋濾器壓力，以及殘液與充填量。",
        "subtitle": "附件 6.3 接合前｜實抄槽壓 0.5–1kg・濾袋 >2kg 換袋・殘液與充填量",
        "badge": "6.3 接合前 17 項",
        "flow_prompt_en": "Macro view of form 6.3 pre-coupling 17 inspection items highlighting tank pressure, bag filter pressure, residual volume and target fill weight, 4K, 3 seconds.",
    },
    {
        "id": "m29", "act": "第五篇｜ISO TANK 出貨與附件 6.3", "shot_type": "UI特寫・500L 放行", "theme": "emerald",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig04_form_6_3.png",
        "focus_box": [0.06, 0.61, 0.97, 0.72], "callout": "附註 2 強制卡控：入料 500L 壓出取樣＋品管簽章合格",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "請看中段粗框：依附註二入料五百公升壓出取樣，一定要品管簽章合格才可正式充填。",
        "subtitle": "強制卡控｜依附註 2 入料 500L 壓出取樣 ➔ 必經品管簽章才充填",
        "badge": "500L 品管簽章放行",
        "flow_prompt_en": "Tight macro focus on the bold boxed QC release signature row on form 6.3 requiring 500L internal flush sampling approval, 4K, 3 seconds.",
    },
    {
        "id": "m30", "act": "第五篇｜ISO TANK 出貨與附件 6.3", "shot_type": "UI特寫・保壓拆管", "theme": "cyan",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig04_form_6_3.png",
        "focus_box": [0.64, 0.08, 0.97, 0.77], "callout": "保壓 0.5–1.0 kg/cm²・檢驗合格才拆砲管・補完拆卸後",
        "motion": "zoom_focus", "sfx": "chime",
        "narration": "灌畢將槽體保壓零點五到一公斤，確認品質檢驗合格才可拆砲管，並補完拆卸後與三級簽核。",
        "subtitle": "保壓收管｜槽體保壓 0.5–1.0 kg/cm²・合格才拆砲管・完成 6.3 簽核",
        "badge": "6.3 拆卸後與簽核",
        "flow_prompt_en": "Macro view of the right-hand post-disconnection column and three-tier sign-off blocks on form 6.3, 4K, 3 seconds.",
    },

    # --- 第六篇：放櫃例外 6.5、GAA 保溫與安全收尾 (m31 - m36) ---
    {
        "id": "m31", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "UI特寫・放櫃管制", "theme": "amber",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig05_form_6_5.png",
        "focus_box": [0.03, 0.08, 0.98, 0.43], "callout": "原則禁止放櫃（僅台積回收車／特殊製程例外）",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "原則禁止油罐車放櫃，只有台積回收車或特殊製程可例外，作業前必須填妥附件六之五。",
        "subtitle": "PART 6 放櫃管制｜原則禁止放櫃（僅台積回收車/特殊製程例外）➔ 填 6.5",
        "badge": "PART 6｜放櫃管制 6.5",
        "flow_prompt_en": "Macro focus on form 6.5 tanker drop-trailer safety checklist highlighting the 8 pre-operation safety verification rows, 4K, 3 seconds.",
    },
    {
        "id": "m32", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "UI特寫・主管先簽", "theme": "emerald",
        "source_type": "ui_macro", "fig_path": OUTBOUND_ROOT / "figures" / "fig05_form_6_5.png",
        "focus_box": [0.03, 0.42, 0.98, 0.78], "callout": "紅線：放櫃作業前必先經「單位主管簽核」才可動工",
        "motion": "zoom_focus", "sfx": "stamp",
        "narration": "放櫃安檢八項與清潔五項雙欄確認後，必須在作業前先經單位主管簽核批准，才可以動工。",
        "subtitle": "強制卡控｜雙欄核對後，作業前必先經「單位主管簽核」始可作業",
        "badge": "作業前主管先簽核",
        "flow_prompt_en": "Macro close-up on the cleanliness verification and mandatory pre-work supervisor approval signature block on form 6.5, 4K, 3 seconds.",
    },
    {
        "id": "m33", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "場景・磅單軟管", "theme": "cyan",
        "source_type": "ai_scene", "img_path": OUTBOUND_ROOT / "flow_frames" / "b01_outbound_first.png",
        "motion": "dolly_in", "sfx": "click",
        "narration": "超量應泵回原儲槽，實際出貨量以地磅磅單為準；氮氣軟管出現異音、變形或龜裂立即更換。",
        "subtitle": "5.4 出貨鐵律｜超量泵回・實出以地磅為準・軟管異音變形龜裂即換",
        "badge": "磅單控管與軟管檢視",
        "flow_prompt_en": "Smooth dolly-in on a chemical tanker weighbridge and loading rack, operator inspecting flexible nitrogen hose integrity, bright daylight, 4K, 3 seconds.",
    },
    {
        "id": "m34", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "場景・GAA 保溫", "theme": "amber",
        "source_type": "ai_scene", "img_path": OUTBOUND_ROOT / "flow_frames" / "b02_outbound_isotank_first.png",
        "motion": "pan_right", "sfx": "chime",
        "narration": "冬季彰化預報低於等於攝氏十六度，醋酸儲槽須啟熱水泵保溫、抄蒸氣壓並確認回升超過十六度。",
        "subtitle": "冬季 GAA 保溫｜彰化預報 ≤ 16°C 啟熱水泵保溫，抄蒸氣壓並確認 > 16°C",
        "badge": "GAA 醋酸 16°C 保溫",
        "flow_prompt_en": "Cinematic pan across an insulated glacial acetic acid (GAA) storage tank heating loop with hot water circulation pump and steam pressure gauge, 4K, 3 seconds.",
    },
    {
        "id": "m35", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "雙表・四大風險", "theme": "amber",
        "source_type": "ui_dual",
        "figs": [INBOUND_ROOT / "figures" / "fig04_form_6_1.png", OUTBOUND_ROOT / "figures" / "fig03_form_6_2.png"],
        "labels": ["進貨檢查表（附件 6.1）", "出貨檢核表（附件 6.2）"],
        "sfx": "stamp",
        "narration": "杜絕誤接、空轉、過壓、離場四大風險，堅持雙人作業、掃碼對刷與拆管前完全洩壓。",
        "subtitle": "杜絕 4 大風險｜誤接・空轉・過壓・離場 ➔ 雙人作業＋對刷＋洩壓",
        "badge": "四大風險零容忍",
        "flow_prompt_en": "Split-screen corporate safety summary pairing inbound form 6.1 and outbound form 6.2 with glowing safety checkmarks, 4K, 3 seconds.",
    },
    {
        "id": "m36", "act": "第六篇｜放櫃 6.5・GAA 保溫・總結", "shot_type": "實景・安全送行", "theme": "emerald",
        "source_type": "flow_clip", "clip_path": OUTBOUND_ROOT / "flow_clips" / "b03_outbound_outro.mp4",
        "sfx": "chime",
        "narration": "確認現場無洩漏、五大檢點表單簽核完整，即可安心指揮槽車開往地磅，安全下莊！",
        "subtitle": "安全下莊｜確認零洩漏・表單 6.1–6.5 簽核完整 ➔ 指揮開往地磅！",
        "badge": "零事故安全放行",
        "flow_prompt_en": "Warm cinematic pull-back as two smiling operators in full PPE wave a chemical tanker safely toward the weighbridge at sunset, 35mm film look, 4K, 4 seconds.",
    },
]


# ==============================================================================
# 1. 音效合成器 (純 Python 產生細緻微音效)
# ==============================================================================
def ensure_sfx_assets() -> Dict[str, Path]:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    sr = 44100

    def write_wav(path: Path, samples: List[float]):
        with wave.open(str(path), "w") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            raw = bytearray()
            for s in samples:
                v = max(-1.0, min(1.0, s))
                raw.extend(struct.pack("<h", int(v * 32767)))
            wf.writeframes(bytes(raw))

    p_click = SFX_DIR / "click.wav"
    if not p_click.exists():
        n = int(sr * 0.05)
        samples = [
            (math.sin(2 * math.pi * 1450 * (i / sr)) * 0.6 + math.sin(2 * math.pi * 2900 * (i / sr)) * 0.3)
            * math.exp(-(i / sr) * 95.0)
            * 0.35
            for i in range(n)
        ]
        write_wav(p_click, samples)

    p_chime = SFX_DIR / "chime.wav"
    if not p_chime.exists():
        n = int(sr * 0.22)
        samples = [
            (math.sin(2 * math.pi * 880 * (i / sr)) * 0.55 + math.sin(2 * math.pi * 1318.5 * (i / sr)) * 0.35)
            * (math.exp(-(i / sr) * 16.0) * min(1.0, (i / sr) / 0.008))
            * 0.28
            for i in range(n)
        ]
        write_wav(p_chime, samples)

    p_stamp = SFX_DIR / "stamp.wav"
    if not p_stamp.exists():
        n = int(sr * 0.12)
        samples = []
        for i in range(n):
            t = i / sr
            freq = 180.0 * math.exp(-t * 18.0) + 55.0
            samples.append(math.sin(2 * math.pi * freq * t) * math.exp(-t * 32.0) * 0.42)
        write_wav(p_stamp, samples)

    p_whoosh = SFX_DIR / "whoosh.wav"
    if not p_whoosh.exists():
        n = int(sr * 0.24)
        samples = []
        seed = 1234567
        prev = 0.0
        for i in range(n):
            seed = (1103515245 * seed + 12345) & 0x7FFFFFFF
            noise = (seed / 0x7FFFFFFF) * 2.0 - 1.0
            env = math.sin(math.pi * (i / n)) ** 1.5
            alpha = 0.06 + 0.14 * env
            prev = prev + alpha * (noise - prev)
            samples.append(prev * env * 0.32)
        write_wav(p_whoosh, samples)

    return {"click": p_click, "chime": p_chime, "stamp": p_stamp, "whoosh": p_whoosh}


# ==============================================================================
# 2. 合成 36 段緊湊卡點台灣旁白 (去靜音 + 微音效混音)
# ==============================================================================
def synthesize_mv_audio(
    ffmpeg_exe: str, sfx_map: Dict[str, Path], rebuild_audio: bool, rate: str
) -> Dict[str, float]:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    durations: Dict[str, float] = {}
    voice = "zh-TW-HsiaoChenNeural"

    print(f"[1/4] 正在合成 {len(SHOTS_MV)} 段 MV 卡點旁白 ({voice}, rate={rate})...")
    for shot in SHOTS_MV:
        sid = shot["id"]
        raw_mp3 = AUDIO_DIR / f"{sid}_raw.mp3"
        final_mp3 = AUDIO_DIR / f"{sid}.mp3"

        if rebuild_audio or not final_mp3.exists() or final_mp3.stat().st_size < 1000:
            tts_text = normalize_industrial_tts(shot["narration"])
            try:
                asyncio.run(_edge_tts_save(tts_text, raw_mp3, voice, rate=rate))
            except Exception as exc:
                print(f"  [fallback] {sid} edge-tts failed ({exc}), using SAPI5")
                _sapi5_fallback_save(tts_text, raw_mp3, ffmpeg_exe)

            sfx_key = shot.get("sfx")
            sfx_path = sfx_map.get(sfx_key) if sfx_key else None
            if sfx_path and sfx_path.exists():
                cmd = [
                    ffmpeg_exe, "-y",
                    "-i", str(raw_mp3),
                    "-i", str(sfx_path),
                    "-filter_complex",
                    "[0:a]silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB,"
                    "areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-42dB,areverse,"
                    "apad=pad_dur=0.14[v0];"
                    "[1:a]volume=0.45[s1];"
                    "[v0][s1]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[out]",
                    "-map", "[out]",
                    "-c:a", "libmp3lame", "-b:a", "192k",
                    str(final_mp3),
                ]
            else:
                cmd = [
                    ffmpeg_exe, "-y",
                    "-i", str(raw_mp3),
                    "-af",
                    "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB,"
                    "areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-42dB,areverse,"
                    "apad=pad_dur=0.14",
                    "-c:a", "libmp3lame", "-b:a", "192k",
                    str(final_mp3),
                ]
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

        dur = get_media_duration(ffmpeg_exe, final_mp3)
        durations[sid] = round(max(2.2, dur + 0.08), 2)
    total_s = sum(durations.values())
    print(f"      ✓ {len(SHOTS_MV)} 段緊湊旁白就緒！預估總長 {total_s:.1f}s (平均每鏡 {total_s/len(SHOTS_MV):.2f}s)")
    return durations


# ==============================================================================
# 3. 電影級 MV 畫面渲染引擎 (極簡電影字幕 + 動態景別運鏡)
# ==============================================================================
def ease_out_cubic(t: float) -> float:
    return 1.0 - (1.0 - max(0.0, min(1.0, t))) ** 3


def draw_mv_hud(canvas: Image.Image, shot: dict, t_norm: float, shot_idx: int, total_shots: int):
    ov = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    accent = ACCENT_COLORS.get(shot.get("theme", "cyan"), ACCENT_COLORS["cyan"])

    # Top-left clean minimal pill badge
    badge_text = shot.get("badge", shot["act"])
    b_font = get_font(22, bold=True)
    bbox = d.textbbox((0, 0), badge_text, font=b_font)
    bw = (bbox[2] - bbox[0]) + 40
    d.rounded_rectangle(
        [38, 28, 38 + bw, 74],
        radius=22,
        fill=(10, 18, 34, 215),
        outline=(*accent, 230),
        width=2,
    )
    d.text((58, 37), badge_text, fill=(244, 248, 255, 255), font=b_font)

    # Top-right subtle brand tag
    brand_text = "儲槽進出貨檢點 SOP"
    br_font = get_font(20, bold=True)
    br_box = d.textbbox((0, 0), brand_text, font=br_font)
    br_w = (br_box[2] - br_box[0]) + 32
    d.rounded_rectangle(
        [VIDEO_W - 38 - br_w, 28, VIDEO_W - 38, 68],
        radius=18,
        fill=(10, 18, 34, 185),
        outline=(148, 163, 184, 150),
        width=1,
    )
    d.text((VIDEO_W - 38 - br_w + 16, 36), brand_text, fill=(203, 213, 225, 240), font=br_font)

    # Bottom cinematic gradient bar + crisp centered subtitle
    for y in range(VIDEO_H - 160, VIDEO_H):
        alpha = int(218 * ((y - (VIDEO_H - 160)) / 160.0) ** 1.2)
        d.line([(0, y), (VIDEO_W, y)], fill=(8, 13, 24, alpha))

    sub_text = shot["subtitle"]
    s_font = get_font(33, bold=True)
    sb = d.textbbox((0, 0), sub_text, font=s_font)
    sw = sb[2] - sb[0]
    if sw > VIDEO_W - 140:
        s_font = get_font(28, bold=True)
        sb = d.textbbox((0, 0), sub_text, font=s_font)
        sw = sb[2] - sb[0]
    sx = (VIDEO_W - sw) // 2
    sy = VIDEO_H - 96
    d.text((sx + 2, sy + 2), sub_text, fill=(0, 0, 0, 220), font=s_font)
    d.text((sx, sy), sub_text, fill=(255, 255, 255, 255), font=s_font)

    # Sleek thin bottom progress bar across whole MV
    prog = (shot_idx + t_norm) / max(1, total_shots)
    d.rectangle([0, VIDEO_H - 6, VIDEO_W, VIDEO_H], fill=(30, 41, 59, 200))
    d.rectangle([0, VIDEO_H - 6, int(VIDEO_W * prog), VIDEO_H], fill=(*accent, 255))

    canvas.paste(ov, (0, 0), ov)


def render_ai_scene_frame(shot: dict, t_norm: float, cache: Dict[str, Image.Image]) -> Image.Image:
    img_path: Path = shot["img_path"]
    key = str(img_path)
    if key not in cache:
        im = Image.open(img_path).convert("RGB")
        cache[key] = im.resize((2160, 1215), Image.Resampling.LANCZOS)

    base = cache[key]
    bw, bh = base.size
    e = ease_out_cubic(t_norm)
    motion = shot.get("motion", "dolly_in")

    if motion == "dolly_in":
        scale = 1.0 + 0.11 * e
        vw, vh = int(bw / scale), int(bh / scale)
        x0, y0 = (bw - vw) // 2, (bh - vh) // 2
    elif motion == "dolly_out":
        scale = 1.11 - 0.11 * e
        vw, vh = int(bw / scale), int(bh / scale)
        x0, y0 = (bw - vw) // 2, (bh - vh) // 2
    elif motion == "pan_right":
        vw, vh = int(bw / 1.10), int(bh / 1.10)
        x0 = int((bw - vw) * (0.1 + 0.8 * e))
        y0 = (bh - vh) // 2
    else:
        scale = 1.0 + 0.14 * e
        vw, vh = int(bw / scale), int(bh / scale)
        x0, y0 = (bw - vw) // 2, (bh - vh) // 2

    cropped = base.crop((x0, y0, x0 + vw, y0 + vh))
    return cropped.resize((VIDEO_W, VIDEO_H), Image.Resampling.LANCZOS)


def render_ui_macro_frame(shot: dict, t_norm: float, cache: Dict[str, Image.Image]) -> Image.Image:
    fig_path: Path = shot["fig_path"]
    key = str(fig_path)
    if key not in cache:
        im = Image.open(fig_path).convert("RGB")
        cache[key] = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=120, threshold=2))

    src = cache[key]
    sw, sh = src.size
    fx1, fy1, fx2, fy2 = shot["focus_box"]
    e = ease_out_cubic(t_norm)

    pad = 0.08 * (1.0 - e)
    x1 = max(0.0, fx1 - pad)
    y1 = max(0.0, fy1 - pad)
    x2 = min(1.0, fx2 + pad)
    y2 = min(1.0, fy2 + pad)

    crop = src.crop((int(sw * x1), int(sh * y1), int(sw * x2), int(sh * y2)))
    cw, ch = crop.size
    ratio = min(1780 / max(1, cw), 820 / max(1, ch))
    nw, nh = max(1, int(cw * ratio)), max(1, int(ch * ratio))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGB", (VIDEO_W, VIDEO_H), (13, 20, 36))
    px = (VIDEO_W - nw) // 2
    py = 96 + (820 - nh) // 2
    accent = ACCENT_COLORS.get(shot.get("theme", "cyan"), ACCENT_COLORS["cyan"])

    ov = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    d.rounded_rectangle(
        [px - 10, py - 10, px + nw + 10, py + nh + 10],
        radius=16,
        fill=(15, 23, 42, 245),
        outline=(*accent, 235),
        width=4,
    )
    canvas.paste(ov, (0, 0), ov)
    canvas.paste(resized, (px, py))

    callout = shot.get("callout")
    if callout:
        ov2 = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        d2 = ImageDraw.Draw(ov2)
        c_font = get_font(26, bold=True)
        cb = d2.textbbox((0, 0), callout, font=c_font)
        cw_t = (cb[2] - cb[0]) + 48
        cx = (VIDEO_W - cw_t) // 2
        cy = int(28 + 8 * (1.0 - e))
        d2.rounded_rectangle(
            [cx, cy, cx + cw_t, cy + 52],
            radius=26,
            fill=(217, 119, 6, 240),
            outline=(254, 240, 138, 255),
            width=3,
        )
        d2.text((cx + 24, cy + 10), callout, fill=(255, 255, 255, 255), font=c_font)
        canvas.paste(ov2, (0, 0), ov2)

    return canvas


def render_ui_dual_frame(shot: dict, t_norm: float, cache: Dict[str, Image.Image]) -> Image.Image:
    canvas = Image.new("RGB", (VIDEO_W, VIDEO_H), (13, 20, 36))
    e = ease_out_cubic(t_norm)
    scale = 1.0 + 0.04 * e
    slot_w, slot_h = int(680 * scale), int(760 * scale)

    for idx, fpath in enumerate(shot["figs"]):
        key = str(fpath)
        if key not in cache:
            cache[key] = Image.open(fpath).convert("RGB").filter(ImageFilter.UnsharpMask(radius=1.1, percent=120, threshold=2))
        im = cache[key]
        ratio = min(slot_w / im.width, slot_h / im.height)
        nw, nh = int(im.width * ratio), int(im.height * ratio)
        rim = im.resize((nw, nh), Image.Resampling.LANCZOS)
        cx = 520 if idx == 0 else 1400
        px = cx - nw // 2
        py = 105 + (760 - nh) // 2

        ov = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        col = (56, 189, 248, 235) if idx == 0 else (245, 158, 11, 235)
        d.rounded_rectangle([px - 8, py - 8, px + nw + 8, py + nh + 8], radius=14, fill=(15, 23, 42, 240), outline=col, width=4)
        canvas.paste(ov, (0, 0), ov)
        canvas.paste(rim, (px, py))

        lbl = shot["labels"][idx]
        ov2 = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        d2 = ImageDraw.Draw(ov2)
        lf = get_font(24, bold=True)
        lb = d2.textbbox((0, 0), lbl, font=lf)
        lw = (lb[2] - lb[0]) + 36
        d2.rounded_rectangle([cx - lw // 2, py + nh + 16, cx + lw // 2, py + nh + 62], radius=14, fill=(30, 41, 59, 240), outline=col, width=2)
        d2.text((cx - lw // 2 + 18, py + nh + 25), lbl, fill=(248, 250, 252, 255), font=lf)
        canvas.paste(ov2, (0, 0), ov2)

    return canvas


def render_single_mv_clip(
    ffmpeg_exe: str,
    shot: dict,
    shot_idx: int,
    total_shots: int,
    duration: float,
    audio_path: Path,
    out_mp4: Path,
) -> bool:
    sid = shot["id"]
    override_mp4 = FLOW_CLIPS_DIR / f"{sid}_flow.mp4"
    video_src: Path | None = None
    used_override = False

    if override_mp4.exists():
        video_src = override_mp4
        used_override = True
    elif shot["source_type"] == "flow_clip":
        video_src = shot["clip_path"]

    if video_src is not None:
        if not video_src.exists():
            raise FileNotFoundError(f"{sid} 找不到實景影片素材：{video_src}")
        hud = Image.new("RGBA", (VIDEO_W, VIDEO_H), (0, 0, 0, 0))
        draw_mv_hud(hud, shot, 1.0, shot_idx, total_shots)
        hud_png = out_mp4.with_suffix(".hud.png")
        hud.save(hud_png)
        cmd = [
            ffmpeg_exe, "-y",
            "-stream_loop", "-1", "-i", str(video_src),
            "-i", str(hud_png),
            "-i", str(audio_path),
            "-filter_complex",
            f"[0:v]scale={VIDEO_W}:{VIDEO_H}:force_original_aspect_ratio=increase,crop={VIDEO_W}:{VIDEO_H},setsar=1,fps={FPS}[bg];"
            "[bg][1:v]overlay=0:0[v]",
            "-map", "[v]", "-map", "2:a:0",
            "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "192k",
            "-af", "apad", "-t", f"{duration:.2f}",
            str(out_mp4),
        ]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        hud_png.unlink(missing_ok=True)
        return used_override

    total_frames = max(24, int(round(duration * FPS)))
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{VIDEO_W}x{VIDEO_H}", "-r", str(FPS), "-i", "-",
        "-i", str(audio_path),
        "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "192k",
        "-af", "apad", "-t", f"{duration:.2f}",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    cache: Dict[str, Image.Image] = {}
    try:
        for fidx in range(total_frames):
            t_norm = fidx / max(1, total_frames - 1)
            st = shot["source_type"]
            if st == "ai_scene":
                frame = render_ai_scene_frame(shot, t_norm, cache)
            elif st == "ui_macro":
                frame = render_ui_macro_frame(shot, t_norm, cache)
            else:
                frame = render_ui_dual_frame(shot, t_norm, cache)
            draw_mv_hud(frame, shot, t_norm, shot_idx, total_shots)
            assert proc.stdin is not None
            try:
                proc.stdin.write(frame.tobytes())
            except (BrokenPipeError, OSError):
                break
    finally:
        if proc.stdin:
            try:
                proc.stdin.close()
            except OSError:
                pass
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"FFmpeg 渲染 {sid} 失敗 (exit={rc})")
    return False


# ==============================================================================
# 4. 匯出 36 鏡中英文對照分鏡表
# ==============================================================================
def export_bilingual_storyboard_md(durations: Dict[str, float]):
    lines = [
        "# 儲槽進出貨檢點 (C50110-INV-02-01 v3.1) AI MV 級 36 鏡中英文分鏡腳本",
        "",
        "> 整合第 1 部（進貨卸料）與第 2 部（出貨灌裝），全片拆為 **36 個 2.2~6 秒微鏡頭**，實景 Flow AI 影片 × 高清表單聚光燈快速交替。",
        "> **單鏡替換真 AI 影片方式**：將生成的 3~5 秒影片存成 `mXX_flow.mp4` 放入 `tank_sop_mv/flow_clips/`，再執行 `python build_tank_mv_video.py --only mXX` 即可秒換！",
        "",
    ]
    t_acc = 0.0
    cur_act = ""
    for shot in SHOTS_MV:
        sid = shot["id"]
        dur = durations[sid]
        t_start = t_acc
        t_end = t_acc + dur
        t_acc = t_end

        if shot["act"] != cur_act:
            cur_act = shot["act"]
            lines.append(f"## {cur_act}")
            lines.append("")

        if shot["source_type"] == "flow_clip":
            src_desc = f"既有實景 Flow MP4 (`{shot['clip_path'].relative_to(BASE_DIR).as_posix()}`)"
        elif shot["source_type"] == "ai_scene":
            src_desc = f"既有定妝首幀 (`{shot['img_path'].relative_to(BASE_DIR).as_posix()}`)"
        elif shot["source_type"] == "ui_macro":
            src_desc = f"高清表單/流程圖 (`{shot['fig_path'].relative_to(BASE_DIR).as_posix()}`)"
        else:
            src_desc = "雙表單並列 (`fig04_form_6_1.png` + `fig03_form_6_2.png`)"

        lines.extend([
            f"### {sid.upper()}｜`{t_start:05.1f}s - {t_end:05.1f}s` ({dur:.1f}s)｜{shot['shot_type']}",
            f"- **中文旁白**：{shot['narration']}",
            f"- **畫面字幕**：{shot['subtitle']}",
            f"- **素材來源**：{src_desc}",
            f"- **Google Flow / MiniMax 英文 Prompt**：",
            "```text",
            shot["flow_prompt_en"],
            "```",
            "",
        ])

    SCRIPT_MD_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"[4/4] 已匯出 36 鏡中英文腳本 -> {SCRIPT_MD_PATH}")


def main():
    parser = argparse.ArgumentParser(description="儲槽進出貨檢點 AI MV 級 36 鏡微鏡頭總片建置器")
    parser.add_argument("--only", nargs="+", help="僅重算指定鏡次 (例如 m01 m07)")
    parser.add_argument("--rebuild-audio", action="store_true", help="強制重新合成旁白音訊")
    parser.add_argument("--rate", default="+12%", help="旁白語速 (預設 +12%% 緊湊 MV 節奏)")
    args = parser.parse_args()

    only_set = set(args.only) if args.only else None
    ffmpeg_exe = find_ffmpeg()
    print(f"使用 FFmpeg: {ffmpeg_exe}")

    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    FLOW_CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    sfx_map = ensure_sfx_assets()
    durations = synthesize_mv_audio(ffmpeg_exe, sfx_map, args.rebuild_audio, args.rate)

    CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    concat_entries = []
    manifest_shots = []
    elapsed = 0.0
    total_shots = len(SHOTS_MV)

    print(f"[2/4] 正在渲染 {total_shots} 段 1080p 微鏡頭...")
    for idx, shot in enumerate(SHOTS_MV):
        sid = shot["id"]
        dur = durations[sid]
        audio_path = AUDIO_DIR / f"{sid}.mp3"
        out_mp4 = CLIPS_DIR / f"{sid}.mp4"
        need_render = only_set is None or sid in only_set or not out_mp4.exists() or out_mp4.stat().st_size < 30_000

        used_override = False
        if need_render:
            used_override = render_single_mv_clip(ffmpeg_exe, shot, idx, total_shots, dur, audio_path, out_mp4)

        actual_dur = get_media_duration(ffmpeg_exe, out_mp4)
        tag = " [覆寫Flow實片]" if used_override else (" [沿用]" if not need_render else (" [實景Flow]" if shot["source_type"] == "flow_clip" else ""))
        print(f"      ✓ {sid}.mp4 ({actual_dur:.2f}s) | {shot['shot_type']}{tag}")
        concat_entries.append(f"file '{out_mp4.as_posix()}'")

        manifest_shots.append({
            "id": sid,
            "index": idx + 1,
            "act": shot["act"],
            "shot_type": shot["shot_type"],
            "source_type": shot["source_type"],
            "start_sec": round(elapsed, 2),
            "end_sec": round(elapsed + actual_dur, 2),
            "duration": round(actual_dur, 2),
            "narration": shot["narration"],
            "subtitle": shot["subtitle"],
            "flow_prompt_en": shot["flow_prompt_en"],
            "used_override": used_override,
        })
        elapsed += actual_dur

    concat_txt = CLIPS_DIR / "concat_list.txt"
    concat_txt.write_text("\n".join(concat_entries) + "\n", encoding="utf-8")

    print("[3/4] 正在無縫串接 36 鏡 MV 總片...")
    cmd = [
        ffmpeg_exe, "-y",
        "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c", "copy", "-movflags", "+faststart",
        str(FINAL_VIDEO_PATH),
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    shutil.copy2(FINAL_VIDEO_PATH, ROOT_COPY_PATH)

    MANIFEST_PATH.write_text(
        json.dumps({"total_duration": round(elapsed, 2), "shot_count": total_shots, "shots": manifest_shots}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    export_bilingual_storyboard_md(durations)
    print(f"\n🎉 儲槽進出貨檢點 MV 級 36 鏡總片完成！({elapsed:.2f}s) -> {FINAL_VIDEO_PATH}")
    print(f"   已同步至根目錄 -> {ROOT_COPY_PATH}")


if __name__ == "__main__":
    main()
