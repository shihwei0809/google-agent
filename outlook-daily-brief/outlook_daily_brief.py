#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Outlook 365 每日信件重點整理 → Microsoft Teams 推播機器人
- 透過 pywin32 讀取本機經典版 Outlook 365 收件匣近 N 小時信件
- 使用 Gemini API（支援多金鑰輪詢 + 多模型降級備援）分類整理重點
- 透過 Teams Workflows Webhook 推播 Adaptive Card v1.4
"""

import argparse
import datetime as dt
import json
import logging
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import requests
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)

# 確保 Windows 主控台支援 UTF-8 輸出
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

load_dotenv(BASE_DIR / ".env", encoding="utf-8-sig")


def setup_logger() -> logging.Logger:
    log_file = LOG_DIR / f"brief_{dt.datetime.now().strftime('%Y%m%d')}.log"
    logger = logging.getLogger("outlook_daily_brief")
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


def get_gemini_keys() -> List[str]:
    raw = os.getenv("GEMINI_API_KEYS", "") or os.getenv("GEMINI_API_KEY", "")
    keys = [k.strip() for k in raw.split(",") if k.strip() and not k.strip().startswith("your_")]
    return keys


def get_gemini_models() -> List[str]:
    raw = os.getenv("GEMINI_MODELS", "gemini-3.8-flash,gemini-3.7-flash,gemini-3.5-flash-lite,gemini-flash-latest")
    models = [m.strip() for m in raw.split(",") if m.strip()]
    return models or ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"]


def clean_body_text(text: str, max_len: int = 550) -> str:
    if not text:
        return ""
    # 移除多餘空白、分隔線與常見長引言
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # 截斷於常見回覆引用線之前
    for marker in [
        "\nFrom:",
        "\n寄件者:",
        "\n-----Original Message-----",
        "\n________________________________",
    ]:
        idx = text.find(marker)
        if idx > 80:
            text = text[:idx]
            break
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in text.split("\n")]
    lines = [ln for ln in lines if ln]
    cleaned = " ".join(lines)
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len] + "…"
    return cleaned


def _parse_csv_env(name: str) -> List[str]:
    return [x.strip().lower() for x in (os.getenv(name, "") or "").split(",") if x.strip()]


# 內建排除之 Outlook 非收件系統資料夾（避免掃到寄件備份、草稿、垃圾桶、同步問題等）
BUILTIN_SKIP_FOLDERS = {
    "刪除的郵件",
    "deleted items",
    "寄件匣",
    "outbox",
    "寄件備份",
    "sent items",
    "草稿",
    "drafts",
    "垃圾郵件",
    "junk email",
    "同步問題",
    "sync issues",
    "衝突",
    "conflicts",
    "本機失敗",
    "local failures",
    "伺服器失敗",
    "server failures",
    "rss 訂閱",
    "rss 摘要",
    "rss feeds",
    "yammer 根目錄",
    "新聞摘要",
    "交談動作設定",
    "conversation action settings",
    "快速步驟設定",
    "archive",
    "封存",
    "檔案",
}


def _scan_folder_recursive(
    folder: Any,
    account_label: str,
    cutoff: dt.datetime,
    exclude_folders: List[str],
    exclude_categories: List[str],
    exclude_subject_keywords: List[str],
    skip_entry_ids: set,
    results: List[Dict[str, Any]],
    stats: Dict[str, int],
    folder_path_prefix: str = "",
    per_folder_limit: int = 300,
) -> None:
    folder_name = str(getattr(folder, "Name", "") or "").strip()
    folder_lower = folder_name.lower()

    # 依 EntryID 或名稱略過系統非收件資料夾
    try:
        entry_id = str(getattr(folder, "EntryID", "") or "")
        if entry_id and entry_id in skip_entry_ids:
            return
    except Exception:
        pass
    if folder_lower in BUILTIN_SKIP_FOLDERS:
        return

    # 僅掃描郵件型資料夾 (0 = olMailItem)，自動略過行事曆、連絡人、工作、記事、日誌
    try:
        if getattr(folder, "DefaultItemType", -1) != 0:
            return
    except Exception:
        return

    full_folder_label = f"{folder_path_prefix}/{folder_name}" if folder_path_prefix else folder_name
    if any(ex == folder_lower or ex in folder_lower for ex in exclude_folders):
        logger.info("已略過排除資料夾：%s/%s", account_label, full_folder_label)
        return

    try:
        items = folder.Items
        items.Sort("[ReceivedTime]", True)
        checked = 0
        for item in items:
            checked += 1
            if checked > per_folder_limit:
                break
            try:
                if getattr(item, "Class", None) != 43:
                    continue
                recv_raw = getattr(item, "ReceivedTime", None)
                if recv_raw is None:
                    continue
                recv_dt = dt.datetime(
                    recv_raw.year,
                    recv_raw.month,
                    recv_raw.day,
                    recv_raw.hour,
                    recv_raw.minute,
                    recv_raw.second,
                )
                if recv_dt < cutoff:
                    break

                subject = str(getattr(item, "Subject", "") or "(無主旨)").strip()
                subject_lower = subject.lower()
                if any(kw in subject_lower for kw in exclude_subject_keywords):
                    stats["skipped"] += 1
                    continue

                categories = str(getattr(item, "Categories", "") or "").strip()
                categories_lower = categories.lower()
                if categories_lower and any(cat in categories_lower for cat in exclude_categories):
                    stats["skipped"] += 1
                    continue

                sender = str(getattr(item, "SenderName", "") or "未知寄件者").strip()
                unread = bool(getattr(item, "UnRead", False))
                importance = int(getattr(item, "Importance", 1))
                attachments_count = 0
                try:
                    attachments_count = int(item.Attachments.Count)
                except Exception:
                    pass

                body = ""
                try:
                    body = str(getattr(item, "Body", "") or "")
                except Exception:
                    pass

                results.append(
                    {
                        "_sort_ts": recv_dt.timestamp(),
                        "_dedupe_key": (
                            sender.lower(),
                            re.sub(r"\s+", " ", subject_lower).strip(),
                            recv_dt.strftime("%Y%m%d%H%M"),
                        ),
                        "time": recv_dt.strftime("%m/%d %H:%M"),
                        "account": account_label,
                        "folder": full_folder_label,
                        "sender": sender,
                        "subject": subject,
                        "unread": unread,
                        "high_importance": importance == 2,
                        "attachments": attachments_count,
                        "snippet": clean_body_text(body, max_len=450),
                    }
                )
            except Exception as e:
                logger.warning("略過一封無法解析的項目（%s）：%s", full_folder_label, e)
                continue
    except Exception as e:
        logger.warning("無法讀取資料夾 %s：%s", full_folder_label, e)

    try:
        for sub in folder.Folders:
            _scan_folder_recursive(
                sub,
                account_label,
                cutoff,
                exclude_folders,
                exclude_categories,
                exclude_subject_keywords,
                skip_entry_ids,
                results,
                stats,
                folder_path_prefix=full_folder_label,
                per_folder_limit=per_folder_limit,
            )
    except Exception:
        pass


def fetch_outlook_emails(lookback_hours: int, max_emails: int = 150) -> Tuple[List[Dict[str, Any]], int]:
    """透過本機 Outlook 365 COM 介面，掃描所有信箱的收件匣及全部自訂郵件資料夾（含與收件匣同層之資料夾）近 N 小時信件。"""
    import pythoncom
    import win32com.client

    store_filter = set(_parse_csv_env("OUTLOOK_STORES"))
    exclude_folders = _parse_csv_env("EXCLUDE_FOLDERS")
    exclude_categories = _parse_csv_env("EXCLUDE_CATEGORIES")
    exclude_subject_keywords = _parse_csv_env("EXCLUDE_SUBJECT_KEYWORDS")

    pythoncom.CoInitialize()
    try:
        outlook = win32com.client.Dispatch("Outlook.Application")
        namespace = outlook.GetNamespace("MAPI")
        now = dt.datetime.now()
        cutoff = now - dt.timedelta(hours=lookback_hours)

        raw_results: List[Dict[str, Any]] = []
        stats = {"skipped": 0}
        scanned_stores = []

        for store in namespace.Stores:
            try:
                store_name = str(getattr(store, "DisplayName", "") or "").strip()
                if store_filter and store_name.lower() not in store_filter:
                    continue

                # 收集該信箱的系統非收件資料夾 EntryID（3=刪除, 4=寄件匣, 5=寄件備份, 16=草稿, 23=垃圾郵件）
                skip_entry_ids = set()
                for sys_folder_id in (3, 4, 5, 16, 23):
                    try:
                        sf = store.GetDefaultFolder(sys_folder_id)
                        if sf and getattr(sf, "EntryID", None):
                            skip_entry_ids.add(str(sf.EntryID))
                    except Exception:
                        pass

                root_folder = store.GetRootFolder()
                account_label = store_name.split("@")[0] if "@" in store_name else store_name
                scanned_stores.append(store_name)

                for top_folder in root_folder.Folders:
                    _scan_folder_recursive(
                        top_folder,
                        account_label,
                        cutoff,
                        exclude_folders,
                        exclude_categories,
                        exclude_subject_keywords,
                        skip_entry_ids,
                        raw_results,
                        stats,
                    )
            except Exception as e:
                logger.warning("略過信箱 %s：%s", getattr(store, "DisplayName", "?"), e)
                continue

        # 跨信箱去重（同一封信同時寄到 shihwei 與 asset 時只保留一筆，優先保留未讀或個人信箱）
        deduped_map: Dict[Any, Dict[str, Any]] = {}
        for item in raw_results:
            dkey = item.get("_dedupe_key")
            if dkey not in deduped_map:
                deduped_map[dkey] = item
            else:
                prev = deduped_map[dkey]
                # 合併未讀狀態；若新項目是 shihwei 個人分類夾則優先保留其路徑
                merged_unread = bool(prev.get("unread") or item.get("unread"))
                if prev.get("account") != "shihwei" and item.get("account") == "shihwei":
                    item["unread"] = merged_unread
                    deduped_map[dkey] = item
                else:
                    prev["unread"] = merged_unread

        dup_removed = len(raw_results) - len(deduped_map)
        results = list(deduped_map.values())

        logger.info("已掃描信箱（含收件匣及全部自訂郵件資料夾）：%s", ", ".join(scanned_stores) or "(無)")
        if dup_removed > 0:
            logger.info("已自動合併跨信箱重複信件：%d 封", dup_removed)
        if stats["skipped"] > 0:
            logger.info("已依排除規則略過 %d 封信件（系統信／進出貨明細等）", stats["skipped"])
        results.sort(key=lambda x: x.get("_sort_ts", 0), reverse=True)
        return results[:max_emails], stats["skipped"]
    finally:
        pythoncom.CoUninitialize()


def summarize_with_gemini(
    emails: List[Dict[str, Any]], lookback_hours: int
) -> Tuple[Optional[Dict[str, Any]], str]:
    """
    呼叫 Gemini API 整理信件重點（支援多金鑰輪詢 + 多模型自動降級備援）。
    回傳 (summary_dict_or_None, model_used_label)
    """
    keys = get_gemini_keys()
    if not keys:
        logger.warning("未設定 GEMINI_API_KEYS，改用純信件清單模式。")
        return None, "未使用 AI（純清單模式）"

    models = get_gemini_models()

    email_lines = []
    for idx, m in enumerate(emails, 1):
        flags = []
        if m["unread"]:
            flags.append("未讀")
        if m["high_importance"]:
            flags.append("高重要性")
        if m["attachments"] > 0:
            flags.append(f"附件x{m['attachments']}")
        flag_str = f" [{' / '.join(flags)}]" if flags else ""
        folder_tag = f"{m.get('account', '')}/{m.get('folder', '')}".strip("/")
        email_lines.append(
            f"{idx}. 時間:{m['time']} | 分類:{folder_tag} | 寄件者:{m['sender']}{flag_str}\n"
            f"   主旨:{m['subject']}\n"
            f"   摘要:{m['snippet']}"
        )

    prompt = f"""你是高階主管的專業中文秘書，請幫我把過去 {lookback_hours} 小時內收到的 {len(emails)} 封 Outlook 郵件整理成精簡、易讀的每日重點摘要（繁體中文）。

請嚴格輸出合法 JSON（不要加 markdown ```json 圍欄，只輸出 JSON 物件），格式如下：
{{
  "overview": "一句話總結今日信件重點（約 30~60 字）",
  "urgent": [
    "【寄件者｜時間】主旨重點與建議處理動作（若無則回傳空陣列）"
  ],
  "todos": [
    "【寄件者｜時間】待辦／需追蹤事項（含截止日或關鍵數字）"
  ],
  "general": [
    "【寄件者】一般通知／會議／報表摘要（可合併同類信件，最多 8 條）"
  ]
}}

整理原則：
1. 「urgent」只放真正緊急、異常通報、主管/客戶急件、需要今日立刻回覆或核准的信件。
2. 「todos」放會議邀請、排程變更、文件審核、交辦事項等需要安排處理的信件。
3. 「general」放一般系統通知、例行報表、CC 知會信，同主題可合併成一條以節省篇幅。
4. 每條請精煉控制在 70 字以內，保留關鍵數字、料號、日期或時間。

以下是信件內容：
{chr(10).join(email_lines)}
"""

    from google import genai
    from google.genai import types

    last_err = ""
    for model_name in models:
        for key_idx, api_key in enumerate(keys, 1):
            try:
                client = genai.Client(
                    api_key=api_key,
                    http_options=types.HttpOptions(timeout=35_000),
                )
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.2,
                        response_mime_type="application/json",
                    ),
                )
                raw_text = (resp.text or "").strip()
                # 清理偶發的 markdown 圍欄
                if raw_text.startswith("```"):
                    raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
                    raw_text = re.sub(r"\s*```$", "", raw_text)
                parsed = json.loads(raw_text)
                if isinstance(parsed, dict):
                    logger.info("Gemini 摘要成功（模型：%s，Key #%d）", model_name, key_idx)
                    return parsed, model_name
            except Exception as e:
                last_err = f"{model_name} (Key #{key_idx}): {e}"
                logger.warning("Gemini 呼叫失敗，自動切換下一組：%s", last_err)
                continue

    logger.error("所有 Gemini 金鑰與模型均失敗，改用純信件清單模式。最後錯誤：%s", last_err)
    return None, "AI 暫時不可用（已降級純清單）"


def build_adaptive_card(
    emails: List[Dict[str, Any]],
    summary: Optional[Dict[str, Any]],
    model_used: str,
    lookback_hours: int,
    skipped_count: int = 0,
) -> Dict[str, Any]:
    now_str = dt.datetime.now().strftime("%Y-%m-%d (%a) %H:%M")
    unread_cnt = sum(1 for e in emails if e["unread"])
    skip_note = f"（已自動略過 {skipped_count} 封排除信件）" if skipped_count > 0 else ""

    body: List[Dict[str, Any]] = [
        {
            "type": "TextBlock",
            "text": f"📬 Outlook 每日信件重點摘要",
            "weight": "Bolder",
            "size": "Large",
            "wrap": True,
            "color": "Accent",
        },
        {
            "type": "TextBlock",
            "text": f"統計時間：{now_str} ｜ 近 {lookback_hours} 小時共 **{len(emails)} 封**（未讀 {unread_cnt} 封）{skip_note}",
            "isSubtle": True,
            "spacing": "None",
            "wrap": True,
        },
    ]

    if not emails:
        body.append(
            {
                "type": "TextBlock",
                "text": "✅ 過去這段期間沒有收到新信件，可以安心專注手邊工作！",
                "wrap": True,
                "spacing": "Medium",
            }
        )
    elif summary:
        overview = str(summary.get("overview") or "").strip()
        if overview:
            body.append(
                {
                    "type": "Container",
                    "style": "emphasis",
                    "spacing": "Medium",
                    "items": [
                        {
                            "type": "TextBlock",
                            "text": f"💡 **今日總覽**：{overview}",
                            "wrap": True,
                        }
                    ],
                }
            )

        sections = [
            ("🔴 緊急／需立即回覆", summary.get("urgent") or [], "Attention"),
            ("📌 待辦與追蹤事項", summary.get("todos") or [], "Warning"),
            ("📄 一般通知與資訊摘要", summary.get("general") or [], "Default"),
        ]
        for title, items, color in sections:
            if not items:
                continue
            body.append(
                {
                    "type": "TextBlock",
                    "text": title,
                    "weight": "Bolder",
                    "size": "Medium",
                    "color": color,
                    "spacing": "Medium",
                    "separator": True,
                }
            )
            bullet_md = "\n".join(f"- {str(it).strip()}" for it in items[:12] if str(it).strip())
            body.append(
                {
                    "type": "TextBlock",
                    "text": bullet_md,
                    "wrap": True,
                    "spacing": "Small",
                }
            )
    else:
        # 降級純信件清單模式
        body.append(
            {
                "type": "TextBlock",
                "text": "📋 最新信件清單（純清單模式）",
                "weight": "Bolder",
                "size": "Medium",
                "spacing": "Medium",
                "separator": True,
            }
        )
        lines = []
        for m in emails[:15]:
            badge = "🔵 " if m["unread"] else ""
            lines.append(f"- {badge}**[{m['time']}] {m['sender']}**：{m['subject']}")
        body.append(
            {
                "type": "TextBlock",
                "text": "\n".join(lines),
                "wrap": True,
                "spacing": "Small",
            }
        )

    body.append(
        {
            "type": "TextBlock",
            "text": f"🤖 摘要引擎：{model_used}",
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


def resolve_lookback_hours(cli_hours: int, now: Optional[dt.datetime] = None) -> int:
    """
    依執行場次決定回溯小時數：
    - 有指定 --hours > 0 時優先使用
    - 上午場（< 12:00，對應 08:30）：週一預設 64 小時（涵蓋週末），其他天預設 16 小時
    - 下午場（>= 12:00，對應 16:30）：預設 9 小時（不與上午重複）
    """
    if cli_hours > 0:
        return cli_hours
    cur = now or dt.datetime.now()
    if cur.hour < 12:
        if cur.weekday() == 0:
            return int(os.getenv("MONDAY_MORNING_LOOKBACK_HOURS", "64"))
        return int(os.getenv("MORNING_LOOKBACK_HOURS", "16"))
    return int(os.getenv("AFTERNOON_LOOKBACK_HOURS", "9"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Outlook 365 每日信件重點整理 → Teams 推播")
    parser.add_argument("--hours", type=int, default=0, help="回溯小時數（未指定時：上午 16h／週一上午 64h／下午 9h）")
    parser.add_argument("--max-emails", type=int, default=int(os.getenv("MAX_EMAILS", "150")), help="最多讀取幾封信")
    parser.add_argument("--dry-run", action="store_true", help="僅在終端機預覽摘要，不推播到 Teams")
    args = parser.parse_args()

    lookback_hours = resolve_lookback_hours(args.hours)

    webhook_url = (os.getenv("TEAMS_WEBHOOK_URL") or "").strip()
    if not args.dry_run and (not webhook_url or "your-powerplatform" in webhook_url):
        logger.error("請先在 .env 設定正確的 TEAMS_WEBHOOK_URL")
        return 1

    logger.info("開始讀取 Outlook 365 收件匣（近 %d 小時，上限 %d 封）...", lookback_hours, args.max_emails)
    emails, skipped_count = fetch_outlook_emails(lookback_hours=lookback_hours, max_emails=args.max_emails)
    logger.info("共讀取到 %d 封待分析信件（未讀 %d 封，已略過 %d 封）", len(emails), sum(1 for e in emails if e["unread"]), skipped_count)

    if not emails:
        logger.info("沒有待分析信件，略過 Teams 推播。")
        return 0

    summary, model_used = summarize_with_gemini(emails, lookback_hours)

    card = build_adaptive_card(emails, summary, model_used, lookback_hours, skipped_count=skipped_count)

    if args.dry_run:
        logger.info("Dry-Run 模式，預覽 Adaptive Card JSON：")
        print(json.dumps(card, ensure_ascii=False, indent=2))
        return 0

    send_to_teams(webhook_url, card)
    return 0


if __name__ == "__main__":
    sys.exit(main())
