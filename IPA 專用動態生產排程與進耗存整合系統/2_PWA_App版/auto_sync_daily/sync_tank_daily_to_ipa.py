#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
IPA 儲槽作業日報自動同步至 Cloudflare D1 (https://ipa-pwa-app.pages.dev/) + Teams 推播

功能：
1. 自動檢查台灣休假日與國定假日（行政院人事行政總處 TaiwanCalendar，含週六日、國定假日與 12/25 行憲紀念日等），假日自動跳過不抓、不發通知。
2. 讀取 O:\各單位對外\資材部對外\!儲槽作業日報\儲槽作業日報 當年度當月「一廠」與「崙尾二廠」.xlsm 檔案（先複製至暫存檔再讀取，避免檔案鎖定）。
3. 嚴格抓取 08:00 儲槽重量（排除 16:00／下午數據），解析本月所有 M.D 分頁。
4. 若 08:10 尚未出現今日分頁，支援自動重試（預設每 3 分鐘重試一次，最長 20 分鐘至 08:30）。
5. 透過 GET/POST https://ipa-pwa-app.pages.dev/api/data 安全合併：
   - 更新雲端 tankDailyData（跨裝置日報清單）
   - 依網頁目前勾選之「一廠共用池 (isSharedPool)」自動加總並帶入今日產銷起算 (salesPlanData)
   - 自動帶入二廠 TK617、TK618 今日產銷起算，並切換為 SALES 產銷排產模式
   - 寫入 tankDailyAutoSyncMeta 供網頁顯示最後自動同步狀態
6. 推播簡短結果卡片至 Microsoft Teams（沿用信箱機器人之 Teams Webhook）。
"""

import argparse
import datetime as dt
import glob
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import openpyxl
import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
LOG_DIR = BASE_DIR / "logs"
CACHE_DIR = BASE_DIR / "cache"
LOG_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# 確保 Windows 主控台支援 UTF-8 輸出
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# 優先載入本目錄 .env；若無 TEAMS_WEBHOOK_URL 則自動沿用 outlook-daily-brief/.env
load_dotenv(BASE_DIR / ".env", encoding="utf-8-sig")
OUTLOOK_ENV = Path(r"d:\GOOGLE ANGET\outlook-daily-brief\.env")
if not os.getenv("TEAMS_WEBHOOK_URL") and OUTLOOK_ENV.exists():
    load_dotenv(OUTLOOK_ENV, encoding="utf-8-sig", override=False)

DEFAULT_O_DRIVE_BASE = r"O:\各單位對外\資材部對外\!儲槽作業日報\儲槽作業日報"
DEFAULT_IPA_API_URL = "https://ipa-pwa-app.pages.dev/api/data"
IPA_SITE_URL = "https://ipa-pwa-app.pages.dev/"
HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

PLANT1_TANKS = {"TK604A", "TK604B", "TK696", "TK697", "TK693", "TK652", "TK611", "TK613"}
LUNWEI_TANKS = {"TK617", "TK618", "TK611", "TK613"}
DEFAULT_P1_SUMMARY_TANKS = ["TK604A", "TK604B", "TK696", "TK697", "TK693"]


def setup_logger() -> logging.Logger:
    log_file = LOG_DIR / f"sync_{dt.datetime.now().strftime('%Y%m%d')}.log"
    logger = logging.getLogger("ipa_tank_daily_sync")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(message)s")
    fh = logging.FileHandler(log_file, encoding="utf-8")
    fh.setFormatter(fmt)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    logger.addHandler(fh)
    logger.addHandler(sh)
    return logger


logger = setup_logger()


def fmt_num(val: float) -> str:
    """格式化數值與前端 JavaScript String(number) 完全一致（例如 236.0 -> '236', 76.97 -> '76.97'）"""
    rounded = round(float(val), 2)
    if rounded == int(rounded):
        return str(int(rounded))
    return f"{rounded:.2f}".rstrip("0").rstrip(".")


def load_taiwan_calendar(year: int) -> Optional[List[Dict[str, Any]]]:
    """載入並快取台灣行政院人事行政總處辦公日曆表 JSON (TaiwanCalendar)"""
    cache_file = CACHE_DIR / f"taiwan_calendar_{year}.json"
    need_fetch = True
    if cache_file.exists():
        age_days = (time.time() - cache_file.stat().st_mtime) / 86400.0
        if age_days < 30:
            need_fetch = False

    if need_fetch:
        url = f"https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/{year}.json"
        try:
            resp = requests.get(url, headers=HTTP_HEADERS, timeout=15)
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, list) and len(data) > 300:
                    cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                    logger.info("已更新台灣辦公日曆表快取：%s", cache_file.name)
                    return data
        except Exception as exc:
            logger.warning("下載 %d 年台灣辦公日曆表失敗（改用本機快取或週末判斷）：%s", year, exc)

    if cache_file.exists():
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("讀取快取日曆表失敗：%s", exc)
    return None


def check_taiwan_holiday(target_date: dt.date) -> Tuple[bool, str]:
    """
    判斷是否為休假日或國定假日：
    1. 優先檢查 custom_holidays.json（若有公司特殊休假/上班覆寫）
    2. 檢查行政院人事行政總處 TaiwanCalendar（含週末、國定假日、彈性放假、補班日）
    3. 離線備援：週六、週日視為休假日
    """
    iso_str = target_date.strftime("%Y-%m-%d")
    ymd_str = target_date.strftime("%Y%m%d")

    custom_file = BASE_DIR / "custom_holidays.json"
    if custom_file.exists():
        try:
            custom = json.loads(custom_file.read_text(encoding="utf-8-sig"))
            if iso_str in (custom.get("workdays") or []):
                return False, "自訂上班日"
            if iso_str in (custom.get("holidays") or []):
                return True, "自訂休假日"
        except Exception as exc:
            logger.warning("讀取 custom_holidays.json 失敗：%s", exc)

    cal = load_taiwan_calendar(target_date.year)
    if cal:
        for entry in cal:
            if str(entry.get("date")) == ymd_str:
                is_hol = bool(entry.get("isHoliday"))
                desc = str(entry.get("description") or "").strip()
                week = str(entry.get("week") or "").strip()
                if is_hol:
                    return True, desc or f"週{week}休假日"
                return False, desc or f"週{week}上班日"

    if target_date.weekday() >= 5:
        return True, "週末休假日（離線備援）"
    return False, "平日上班日（離線備援）"


def find_month_excel_files(base_dir: str, year: int, month: int) -> Tuple[Optional[Path], Optional[Path]]:
    """尋找 O 槽當年度當月份的一廠與崙尾二廠儲槽作業日報 Excel (.xlsm)"""
    base = Path(base_dir)
    if not base.exists():
        return None, None

    # 1. 一廠與其他槽：O:\...\2026\儲槽作業日報表2026.12月.xlsm
    p1_exact = base / str(year) / f"儲槽作業日報表{year}.{month}月.xlsm"
    p1_file: Optional[Path] = p1_exact if p1_exact.exists() else None
    if not p1_file:
        year_dir = base / str(year)
        if year_dir.exists():
            candidates = [
                Path(p)
                for p in glob.glob(str(year_dir / f"*{year}.{month}月*.xls*"))
                if not Path(p).name.startswith("~$")
            ]
            if candidates:
                candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
                p1_file = candidates[0]

    # 2. 崙尾二廠：O:\...\崙尾儲槽作業日報表-2026.12月.xlsm
    p2_exact = base / f"崙尾儲槽作業日報表-{year}.{month}月.xlsm"
    p2_file: Optional[Path] = p2_exact if p2_exact.exists() else None
    if not p2_file:
        candidates = [
            Path(p)
            for p in glob.glob(str(base / f"*崙尾*{year}.{month}月*.xls*"))
            if not Path(p).name.startswith("~$")
        ]
        if candidates:
            candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
            p2_file = candidates[0]

    return p1_file, p2_file


def parse_xlsm_0800(file_path: Path, year: int, target_tanks: set) -> Dict[str, Dict[str, float]]:
    """
    解析儲槽作業日報 .xlsm 檔案，取得所有 M.D 分頁的 08:00 儲槽重量（單位：噸 T）
    先複製至本機暫存檔避免網路磁碟機檔案鎖定衝突。
    """
    parsed: Dict[str, Dict[str, float]] = {}
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_copy = Path(tmp_dir) / file_path.name
        shutil.copy2(file_path, tmp_copy)

        wb = openpyxl.load_workbook(tmp_copy, data_only=True, read_only=True)
        try:
            for sheet_name in wb.sheetnames:
                clean_name = sheet_name.strip()
                m = re.match(r"^(\d{1,2})\.(\d{1,2})$", clean_name)
                if not m:
                    continue
                mm, dd = int(m.group(1)), int(m.group(2))
                try:
                    dt.date(year, mm, dd)
                except ValueError:
                    continue
                date_key = f"{year}-{mm:02d}-{dd:02d}"

                ws = wb[sheet_name]
                rows = list(ws.iter_rows(max_row=80, values_only=True))
                if not rows:
                    continue

                day_tanks: Dict[str, float] = {}
                for r, row in enumerate(rows):
                    if not row:
                        continue
                    for c, val in enumerate(row):
                        norm = str(val or "").strip().upper().replace("-", "").replace(" ", "")
                        if norm in target_tanks and norm not in day_tanks:
                            for sr in range(r + 1, min(r + 8, len(rows))):
                                row_sr = rows[sr] or ()
                                row_text = " ".join(
                                    str(row_sr[i] or "") for i in range(min(3, len(row_sr)))
                                ).lower()
                                # 嚴格排除 16:00 / 下午等次日時段
                                if "16:" in row_text or "1600" in row_text or "下午" in row_text:
                                    continue
                                if "重量" in row_text or "kg" in row_text:
                                    cell_val = row_sr[c] if c < len(row_sr) else None
                                    try:
                                        kg = float(cell_val) if cell_val not in (None, "") else 0.0
                                    except (ValueError, TypeError):
                                        kg = 0.0
                                    day_tanks[norm] = round(kg / 1000.0, 2) if kg > 0 else 0.0
                                    break

                if day_tanks:
                    parsed[date_key] = day_tanks
        finally:
            wb.close()

    return parsed


def collect_daily_reports(
    base_dir: str, target_date: dt.date
) -> Tuple[Dict[str, Dict[str, float]], Dict[str, Any]]:
    """讀取當月一廠與崙尾日報，回傳合併後的當月每日重量表與檔案狀態"""
    year, month = target_date.year, target_date.month
    target_key = target_date.strftime("%Y-%m-%d")

    p1_file, p2_file = find_month_excel_files(base_dir, year, month)
    status: Dict[str, Any] = {
        "p1_file": str(p1_file) if p1_file else None,
        "p2_file": str(p2_file) if p2_file else None,
        "p1_mtime": dt.datetime.fromtimestamp(p1_file.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
        if p1_file
        else None,
        "p2_mtime": dt.datetime.fromtimestamp(p2_file.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
        if p2_file
        else None,
        "p1_has_target": False,
        "p2_has_target": False,
        "p1_sheet_count": 0,
        "p2_sheet_count": 0,
    }

    merged: Dict[str, Dict[str, float]] = {}

    if p1_file:
        p1_data = parse_xlsm_0800(p1_file, year, PLANT1_TANKS)
        status["p1_sheet_count"] = len(p1_data)
        if target_key in p1_data and any(k in p1_data[target_key] for k in ("TK604A", "TK604B")):
            status["p1_has_target"] = True
        for dk, tmap in p1_data.items():
            merged.setdefault(dk, {}).update(tmap)

    if p2_file:
        p2_data = parse_xlsm_0800(p2_file, year, LUNWEI_TANKS)
        status["p2_sheet_count"] = len(p2_data)
        if target_key in p2_data and any(k in p2_data[target_key] for k in ("TK617", "TK618")):
            status["p2_has_target"] = True
        for dk, tmap in p2_data.items():
            merged.setdefault(dk, {}).update(tmap)

    # 計算 plant1 參考合計欄位（與前端 parseDailyReportExcelBuffer 規則一致）
    for dk, tmap in merged.items():
        if any(tk in tmap for tk in DEFAULT_P1_SUMMARY_TANKS):
            p1_sum = round(sum(tmap.get(tk, 0.0) for tk in DEFAULT_P1_SUMMARY_TANKS), 2)
            if p1_sum > 0:
                tmap["plant1"] = p1_sum

    return merged, status


def fetch_cloud_data(api_url: str) -> Dict[str, Any]:
    resp = requests.get(api_url, headers=HTTP_HEADERS, timeout=25)
    if resp.status_code != 200:
        raise RuntimeError(f"GET {api_url} 失敗：HTTP {resp.status_code} - {resp.text[:200]}")
    data = resp.json()
    if isinstance(data, dict) and data.get("_error"):
        raise RuntimeError(f"雲端 D1 回傳錯誤：{data['_error']}")
    return data if isinstance(data, dict) else {}


def post_cloud_data(api_url: str, payload: Dict[str, Any]) -> None:
    resp = requests.post(
        api_url,
        json=payload,
        headers={**HTTP_HEADERS, "Content-Type": "application/json"},
        timeout=30,
    )
    if resp.status_code != 200 or resp.text.strip() != "SUCCESS":
        raise RuntimeError(f"POST {api_url} 失敗：HTTP {resp.status_code} - {resp.text[:200]}")


DEFAULT_IPA_SG = 0.78
DEFAULT_TANKS_FALLBACK = [
    {"id": "TK604A", "plantId": "plant1", "name": "TK604A", "type": "SUPPLY", "isSharedPool": True, "capacity": 450},
    {"id": "TK604B", "plantId": "plant1", "name": "TK604B", "type": "SUPPLY", "isSharedPool": True, "capacity": 450},
    {"id": "TK696", "plantId": "plant1", "name": "TK696", "type": "SUPPLY", "isSharedPool": False, "capacity": 520},
    {"id": "TK697", "plantId": "plant1", "name": "TK697", "type": "SUPPLY", "isSharedPool": False, "capacity": 520},
    {"id": "TK693", "plantId": "plant1", "name": "TK693", "type": "SUPPLY", "isSharedPool": False, "capacity": 220},
    {"id": "TK652", "plantId": "plant1", "name": "TK652", "type": "SCRAP", "capacity": 45},
    {"id": "TK617", "plantId": "plant2", "name": "TK617 (LG)", "type": "SUPPLY", "isSharedPool": False, "capacity": 950},
    {"id": "TK618", "plantId": "plant2", "name": "TK618 (日本)", "type": "SUPPLY", "isSharedPool": False, "capacity": 950},
    {"id": "TK611", "plantId": "plant2", "name": "TK611", "type": "SCRAP", "capacity": 200},
    {"id": "TK613", "plantId": "plant2", "name": "TK613", "type": "SCRAP", "capacity": 100},
]


def compute_tank_spaces(
    tanks_list: List[Dict[str, Any]], today_data: Dict[str, Any], ipa_sg: float
) -> Dict[str, Any]:
    """依網頁設定之各槽容積 (kL) 與 IPA 比重 (ipaSG)，計算全部 IPA 儲槽現存量與剩餘可用空間 (T)"""
    sg = float(ipa_sg) if (ipa_sg and float(ipa_sg) > 0) else DEFAULT_IPA_SG
    effective_tanks = tanks_list if tanks_list else DEFAULT_TANKS_FALLBACK

    plant1_items: List[Dict[str, Any]] = []
    plant2_items: List[Dict[str, Any]] = []
    p1_supply_space = 0.0
    p1_shared_space = 0.0
    p2_supply_space = 0.0

    for t in effective_tanks:
        tid = str(t.get("id") or "").strip()
        if not tid:
            continue
        plant_id = str(t.get("plantId") or "plant1")
        t_type = str(t.get("type") or "SUPPLY")
        is_shared = bool(t.get("isSharedPool"))
        cap_kl = float(t.get("capacity") or (500 if t_type == "SUPPLY" else 200))
        max_tons = round(cap_kl * sg, 2)

        has_val = tid in today_data and today_data[tid] is not None
        cur_tons = round(max(0.0, float(today_data.get(tid, 0.0))), 2) if has_val else None
        remain_tons = round(max(0.0, max_tons - cur_tons), 2) if cur_tons is not None else None
        pct = round(min(100.0, max(0.0, (cur_tons / max_tons) * 100.0)), 1) if (cur_tons is not None and max_tons > 0) else None

        # 簡短標籤
        if t_type == "SCRAP":
            if tid == "TK611":
                label = f"{tid} (下腳料/可回吃)"
            elif tid == "TK613":
                label = f"{tid} (下腳料/不可回吃)"
            else:
                label = f"{tid} (下腳料)"
        elif tid == "TK617":
            label = "TK617 (LG)"
        elif tid == "TK618":
            label = "TK618 (日本)"
        elif is_shared:
            label = f"{tid} (共用)"
        else:
            label = tid

        item = {
            "id": tid,
            "label": label,
            "plantId": plant_id,
            "type": t_type,
            "isSharedPool": is_shared,
            "cap_kl": cap_kl,
            "max_tons": max_tons,
            "cur_tons": cur_tons,
            "remain_tons": remain_tons,
            "pct": pct,
        }

        if plant_id == "plant1":
            plant1_items.append(item)
            if t_type == "SUPPLY" and remain_tons is not None:
                p1_supply_space += remain_tons
                if is_shared:
                    p1_shared_space += remain_tons
        else:
            plant2_items.append(item)
            if t_type == "SUPPLY" and remain_tons is not None:
                p2_supply_space += remain_tons

    return {
        "sg": sg,
        "plant1": plant1_items,
        "plant2": plant2_items,
        "p1_shared_space": round(p1_shared_space, 2),
        "p1_supply_space": round(p1_supply_space, 2),
        "p2_supply_space": round(p2_supply_space, 2),
        "total_supply_space": round(p1_supply_space + p2_supply_space, 2),
    }


def _format_tank_space_fact(item: Dict[str, Any]) -> Dict[str, str]:
    if item["cur_tons"] is None:
        return {"title": item["label"], "value": f"⚠️ 無今日數據（滿槽 {fmt_num(item['max_tons'])} T）"}

    warn = ""
    if item["type"] == "SCRAP" and item["pct"] is not None:
        if item["pct"] >= 85:
            warn = " 🔴"
        elif item["pct"] >= 70:
            warn = " ⚠️"

    pct_int = int(round(item["pct"])) if item["pct"] is not None else 0
    return {
        "title": item["label"],
        "value": (
            f"空間 {fmt_num(item['remain_tons'])} T"
            f"（現存 {fmt_num(item['cur_tons'])} / {fmt_num(item['max_tons'])} T，{pct_int}%）{warn}"
        ),
    }


def build_teams_card(
    target_date: dt.date,
    sync_result: Dict[str, Any],
    is_warning: bool = False,
    warning_msg: str = "",
) -> Dict[str, Any]:
    date_str = target_date.strftime("%Y-%m-%d")
    now_str = dt.datetime.now().strftime("%H:%M")

    if is_warning:
        header_text = f"⚠️ IPA 儲槽日報自動同步提醒（{date_str}）"
        header_color = "Attention"
    elif sync_result.get("status") == "partial":
        header_text = f"⚠️ IPA 儲槽日報部分同步（{date_str}）"
        header_color = "Warning"
    else:
        header_text = f"🛢️ IPA 儲槽日報自動同步完成（{date_str}）"
        header_color = "Good"

    body: List[Dict[str, Any]] = [
        {
            "type": "TextBlock",
            "text": header_text,
            "weight": "Bolder",
            "size": "Medium",
            "color": header_color,
            "wrap": True,
        }
    ]

    if is_warning:
        body.append(
            {
                "type": "TextBlock",
                "text": warning_msg,
                "wrap": True,
                "spacing": "Small",
            }
        )
    else:
        spaces = sync_result.get("spaces") or {}
        facts: List[Dict[str, str]] = []
        if sync_result.get("p1_applied"):
            detail = "、".join(sync_result.get("p1_detail", []))
            shared_sp = spaces.get("p1_shared_space")
            sp_suffix = f"｜剩餘空間 {fmt_num(shared_sp)} T" if shared_sp is not None else ""
            facts.append(
                {
                    "title": "一廠共用池",
                    "value": f"{fmt_num(sync_result['p1_weight'])} T（{detail}）{sp_suffix}",
                }
            )
        else:
            facts.append({"title": "一廠共用池", "value": "⚠️ 尚未偵測到今日分頁"})

        if spaces:
            facts.append(
                {
                    "title": "全廠原料總空間",
                    "value": (
                        f"合計 {fmt_num(spaces['total_supply_space'])} T"
                        f"（一廠 {fmt_num(spaces['p1_supply_space'])} T ／ 二廠 {fmt_num(spaces['p2_supply_space'])} T）"
                    ),
                }
            )

        facts.append(
            {
                "title": "同步範圍",
                "value": f"本月共 {sync_result.get('month_dates_synced', 0)} 個分頁，已帶入今日產銷起算（比重 {spaces.get('sg', DEFAULT_IPA_SG)}）",
            }
        )
        body.append({"type": "FactSet", "facts": facts, "spacing": "Small"})

        # 一廠全部 IPA 槽空間明細
        p1_items = spaces.get("plant1") or []
        if p1_items:
            body.append(
                {
                    "type": "TextBlock",
                    "text": "🏭 一廠 IPA 儲槽空間明細",
                    "weight": "Bolder",
                    "size": "Small",
                    "spacing": "Medium",
                    "separator": True,
                    "wrap": True,
                }
            )
            body.append(
                {
                    "type": "FactSet",
                    "facts": [_format_tank_space_fact(it) for it in p1_items],
                    "spacing": "Small",
                }
            )

        # 二廠（崙尾）全部 IPA 槽空間明細
        p2_items = spaces.get("plant2") or []
        if p2_items:
            body.append(
                {
                    "type": "TextBlock",
                    "text": "🏭 二廠（崙尾）IPA 儲槽空間明細",
                    "weight": "Bolder",
                    "size": "Small",
                    "spacing": "Medium",
                    "separator": True,
                    "wrap": True,
                }
            )
            body.append(
                {
                    "type": "FactSet",
                    "facts": [_format_tank_space_fact(it) for it in p2_items],
                    "spacing": "Small",
                }
            )

        if warning_msg:
            body.append(
                {
                    "type": "TextBlock",
                    "text": f"📌 備註：{warning_msg}",
                    "size": "Small",
                    "color": "Warning",
                    "wrap": True,
                    "spacing": "Small",
                }
            )

    body.append(
        {
            "type": "TextBlock",
            "text": f"🕒 {date_str} {now_str}　｜　🔗 [開啟 IPA 生產排程系統]({IPA_SITE_URL})",
            "size": "Small",
            "isSubtle": True,
            "spacing": "Medium",
            "separator": True,
            "wrap": True,
        }
    )

    return {
        "type": "message",
        "attachments": [
            {
                "contentType": "application/vnd.microsoft.card.adaptive",
                "contentUrl": None,
                "content": {
                    "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
                    "type": "AdaptiveCard",
                    "version": "1.4",
                    "body": body,
                },
            }
        ],
    }


def send_to_teams(webhook_url: str, payload: Dict[str, Any]) -> None:
    resp = requests.post(
        webhook_url,
        json=payload,
        headers={"Content-Type": "application/json"},
        timeout=30,
    )
    if resp.status_code not in (200, 201, 202):
        raise RuntimeError(f"Teams Webhook 回傳錯誤 HTTP {resp.status_code}: {resp.text[:300]}")
    logger.info("Teams 推播成功（HTTP %d）", resp.status_code)


def main() -> int:
    parser = argparse.ArgumentParser(description="O 槽儲槽作業日報自動同步至 IPA PWA 雲端 D1 + Teams 推播")
    parser.add_argument("--date", type=str, default="", help="指定同步日期 YYYY-MM-DD（預設為今天）")
    parser.add_argument("--force", action="store_true", help="略過休假日／國定假日檢查強制執行")
    parser.add_argument("--no-retry", action="store_true", help="若今日分頁尚未就緒，不等待重試")
    parser.add_argument("--dry-run", action="store_true", help="試跑模式：不寫入雲端 D1，也不推播到 Teams")
    parser.add_argument("--no-teams", action="store_true", help="寫入雲端 D1 但不發送 Teams 通知")
    args = parser.parse_args()

    target_date = dt.date.fromisoformat(args.date) if args.date else dt.date.today()
    target_key = target_date.strftime("%Y-%m-%d")
    m_key = target_date.strftime("%Y-%m")
    day_idx = str(target_date.day - 1)

    logger.info("========== 開始執行 IPA 儲槽日報自動同步（目標日期：%s）==========", target_key)

    # 1. 休假日與國定假日檢查
    is_holiday, hol_reason = check_taiwan_holiday(target_date)
    if is_holiday and not args.force:
        logger.info("今日 %s 為休假日／國定假日（%s），自動略過不抓取亦不發推播。", target_key, hol_reason)
        return 0
    logger.info("日期檢查通過：%s（%s）", target_key, hol_reason)

    o_drive_base = os.getenv("O_DRIVE_BASE", DEFAULT_O_DRIVE_BASE).strip()
    api_url = os.getenv("IPA_API_URL", DEFAULT_IPA_API_URL).strip()
    webhook_url = os.getenv("TEAMS_WEBHOOK_URL", "").strip()
    retry_interval = int(os.getenv("RETRY_INTERVAL_SEC", "180"))
    max_retry_minutes = int(os.getenv("MAX_RETRY_MINUTES", "20"))

    # 2. 讀取 O 槽 Excel（含遲交自動重試）
    deadline = time.time() + (0 if args.no_retry else max_retry_minutes * 60)
    attempt = 0
    month_daily: Dict[str, Dict[str, float]] = {}
    file_status: Dict[str, Any] = {}

    while True:
        attempt += 1
        if not Path(o_drive_base).exists():
            logger.warning("第 %d 次檢查：找不到網路磁碟路徑 %s", attempt, o_drive_base)
            file_status = {"p1_has_target": False, "p2_has_target": False}
        else:
            month_daily, file_status = collect_daily_reports(o_drive_base, target_date)
            logger.info(
                "第 %d 次讀取：一廠(%s, 今日=%s, %d頁) ／ 崙尾二廠(%s, 今日=%s, %d頁)",
                attempt,
                Path(file_status["p1_file"]).name if file_status.get("p1_file") else "無檔案",
                file_status.get("p1_has_target"),
                file_status.get("p1_sheet_count", 0),
                Path(file_status["p2_file"]).name if file_status.get("p2_file") else "無檔案",
                file_status.get("p2_has_target"),
                file_status.get("p2_sheet_count", 0),
            )

        if file_status.get("p1_has_target") and file_status.get("p2_has_target"):
            break
        if args.no_retry or time.time() >= deadline:
            break
        logger.info("尚未同時取得兩廠今日分頁 %s，將於 %d 秒後自動重試...", target_key, retry_interval)
        time.sleep(retry_interval)

    # 若 O 槽無法連線或兩廠皆無今日分頁
    if not file_status.get("p1_has_target") and not file_status.get("p2_has_target"):
        msg = (
            f"在 {o_drive_base} 未偵測到 {target_key} 的一廠或崙尾二廠儲槽作業日報分頁"
            f"（請確認 O 槽連線或日報是否已存檔）。"
        )
        logger.warning(msg)
        if not args.dry_run and not args.no_teams and webhook_url:
            send_to_teams(webhook_url, build_teams_card(target_date, {}, is_warning=True, warning_msg=msg))
        return 1

    # 3. 讀取現有雲端 D1 資料（取得即時勾選的共用池設定與既定排程）
    cloud_data = fetch_cloud_data(api_url)
    tanks_list = cloud_data.get("tanksList") or []
    ipa_sg = float(cloud_data.get("ipaSG") or DEFAULT_IPA_SG)
    sales_plan_data = cloud_data.get("salesPlanData") or {}
    existing_daily = cloud_data.get("tankDailyData") or {}
    if not isinstance(existing_daily, dict):
        existing_daily = {}
    if not isinstance(sales_plan_data, dict):
        sales_plan_data = {}

    # 合併日報歷史庫（保留舊月份，更新本月所有分頁）
    merged_daily: Dict[str, Any] = {k: dict(v) for k, v in existing_daily.items() if isinstance(v, dict)}
    for dk, tmap in month_daily.items():
        merged_daily.setdefault(dk, {}).update(tmap)

    today_data = merged_daily.get(target_key, {})

    # 4. 依網頁目前勾選的「一廠共用池 (isSharedPool=True)」計算並帶入 salesPlanData
    shared_tanks = [
        t
        for t in tanks_list
        if t.get("plantId") == "plant1" and t.get("type") == "SUPPLY" and t.get("isSharedPool") is True
    ]
    if not shared_tanks:
        shared_tanks = [{"id": "TK604A"}, {"id": "TK604B"}]

    sales_plan_data.setdefault(m_key, {})

    p1_applied = False
    p1_weight = 0.0
    p1_detail: List[str] = []
    if file_status.get("p1_has_target"):
        for st in shared_tanks:
            tid = st["id"]
            tw = float(today_data.get(tid, 0.0))
            p1_weight += tw
            p1_detail.append(f"{tid}:{fmt_num(tw)}T")
        p1_weight = round(p1_weight, 2)
        if p1_weight == 0 and today_data.get("plant1"):
            p1_weight = round(float(today_data["plant1"]), 2)

        if p1_weight > 0:
            sales_plan_data[m_key].setdefault("plant1", {})[day_idx] = fmt_num(p1_weight)
            for st in shared_tanks:
                tid = st["id"]
                tw = float(today_data.get(tid, 0.0))
                sales_plan_data[m_key].setdefault(tid, {})[day_idx] = fmt_num(tw)
            p1_applied = True

    p2_applied = False
    w617 = float(today_data.get("TK617", 0.0))
    w618 = float(today_data.get("TK618", 0.0))
    if file_status.get("p2_has_target"):
        if w617 > 0:
            sales_plan_data[m_key].setdefault("TK617", {})[day_idx] = fmt_num(w617)
        if w618 > 0:
            sales_plan_data[m_key].setdefault("TK618", {})[day_idx] = fmt_num(w618)
        p2_applied = True

    now_str = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    sync_status = "ok" if (p1_applied and p2_applied) else "partial"
    partial_note = ""
    if not p1_applied:
        partial_note = "一廠日報尚無今日分頁，已先同步崙尾二廠。"
    elif not p2_applied:
        partial_note = "崙尾二廠日報尚無今日分頁，已先同步一廠。"

    meta = {
        "targetDate": target_key,
        "lastSyncAt": now_str,
        "status": sync_status,
        "plant1Weight": p1_weight,
        "plant1SharedTanks": [st["id"] for st in shared_tanks],
        "TK617": w617,
        "TK618": w618,
    }

    spaces = compute_tank_spaces(tanks_list, today_data, ipa_sg)

    sync_result = {
        "status": sync_status,
        "p1_applied": p1_applied,
        "p1_weight": p1_weight,
        "p1_detail": p1_detail,
        "p2_applied": p2_applied,
        "w617": w617,
        "w618": w618,
        "month_dates_synced": len(month_daily),
        "spaces": spaces,
    }

    logger.info(
        "計算完成 -> 一廠共用池: %sT (%s) | 二廠: TK617=%sT, TK618=%sT | 本月分頁數=%d",
        fmt_num(p1_weight),
        ", ".join(p1_detail),
        fmt_num(w617),
        fmt_num(w618),
        len(month_daily),
    )

    if args.dry_run:
        logger.info("[Dry-Run] 不寫入雲端 D1，亦不推播 Teams。預覽 Teams 卡片如下：")
        print(json.dumps(build_teams_card(target_date, sync_result, warning_msg=partial_note), ensure_ascii=False, indent=2))
        return 0

    # 5. 寫入雲端 D1（僅更新日報與產銷起算相關欄位，絕不覆蓋其他排程設定）
    payload = {
        "tankDailyData": merged_daily,
        "salesPlanData": sales_plan_data,
        "calcMode": "SALES",
        "tankDailyAutoSyncMeta": meta,
    }
    post_cloud_data(api_url, payload)
    logger.info("雲端 Cloudflare D1 同步成功！（%s）", api_url)

    # 6. 推播簡短結果到 Teams
    if not args.no_teams:
        if webhook_url:
            card = build_teams_card(target_date, sync_result, warning_msg=partial_note)
            send_to_teams(webhook_url, card)
        else:
            logger.warning("未設定 TEAMS_WEBHOOK_URL，略過 Teams 推播。")

    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        logger.exception("執行過程發生未預期錯誤：%s", exc)
        sys.exit(1)
