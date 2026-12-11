"""共用 Vertex AI / GCP 抵用金總帳本管理模組。

所有子專案的 Veo / Imagen / Gemini 計費腳本皆應呼叫本模組的 ``record_usage``，
統一寫入 ``blender_3d_demo/vertex_api_usage_log.json``，避免各子資料夾分頭記帳。
"""

from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MASTER_LOG_PATH = BASE_DIR / "vertex_api_usage_log.json"

DEFAULT_GCP_PROJECT = "geminiapi-496605"
DEFAULT_BILLING_ACCOUNT = "014606-9BEFA6-261FD8"
INITIAL_CREDIT_NTD = 2550.0
USD_TO_NTD = 32.0


def recompute_summaries(data: dict) -> dict:
    """依 entries 重算每月統計、各子專案統計、總花費與剩餘抵用金。"""
    entries = sorted(data.get("entries", []), key=lambda e: e.get("timestamp", ""))
    data["entries"] = entries

    initial_credit = float(data.get("initial_credit_ntd", INITIAL_CREDIT_NTD))
    monthly: dict[str, dict[str, float | int]] = {}
    by_subproject: dict[str, dict[str, float | int]] = {}

    for e in entries:
        ntd = float(e.get("est_ntd", 0.0))
        month = str(e.get("timestamp", ""))[:7] or "unknown"
        sub = str(e.get("subproject", "unknown"))

        m_bucket = monthly.setdefault(month, {"count": 0, "total_ntd": 0.0})
        m_bucket["count"] += 1
        m_bucket["total_ntd"] = round(float(m_bucket["total_ntd"]) + ntd, 2)

        s_bucket = by_subproject.setdefault(sub, {"count": 0, "total_ntd": 0.0})
        s_bucket["count"] += 1
        s_bucket["total_ntd"] = round(float(s_bucket["total_ntd"]) + ntd, 2)

    total_spent = round(sum(float(e.get("est_ntd", 0.0)) for e in entries), 2)
    remaining = round(initial_credit - total_spent, 2)

    data["gcp_project"] = data.get("gcp_project", DEFAULT_GCP_PROJECT)
    data["billing_account"] = data.get("billing_account", DEFAULT_BILLING_ACCOUNT)
    data["initial_credit_ntd"] = initial_credit
    data["total_spent_ntd"] = total_spent
    data["remaining_credit_ntd"] = remaining
    data["monthly_summary"] = monthly
    data["by_subproject"] = by_subproject
    return data


def load_master_log() -> dict:
    """讀取總帳本；若尚未建立則回傳初始結構。"""
    if MASTER_LOG_PATH.exists():
        return json.loads(MASTER_LOG_PATH.read_text(encoding="utf-8"))
    return {
        "gcp_project": DEFAULT_GCP_PROJECT,
        "billing_account": DEFAULT_BILLING_ACCOUNT,
        "initial_credit_ntd": INITIAL_CREDIT_NTD,
        "entries": [],
    }


def save_master_log(data: dict) -> dict:
    """重算統計並寫回總帳本。"""
    recompute_summaries(data)
    MASTER_LOG_PATH.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return data


def record_usage(
    subproject: str,
    scene_id: str,
    model: str,
    sec: int,
    usd_per_sec: float,
    mode: str = "prod",
    gcp_project: str = DEFAULT_GCP_PROJECT,
    usd_to_ntd: float = USD_TO_NTD,
) -> tuple[float, float, float]:
    """新增一筆用量紀錄並回傳 (本次預估NTD, 當月累計NTD, 剩餘抵用金NTD)。"""
    est_usd = round(sec * usd_per_sec, 4)
    est_ntd = round(est_usd * usd_to_ntd, 2)
    data = load_master_log()
    ts = datetime.now().isoformat(timespec="seconds")
    month_prefix = ts[:7]

    data.setdefault("entries", []).append(
        {
            "timestamp": ts,
            "project": gcp_project,
            "subproject": subproject,
            "mode": mode,
            "scene_id": scene_id,
            "model": model,
            "duration_sec": sec,
            "est_usd": est_usd,
            "est_ntd": est_ntd,
        }
    )
    save_master_log(data)
    monthly_ntd = float(data["monthly_summary"].get(month_prefix, {}).get("total_ntd", est_ntd))
    remaining_ntd = float(data["remaining_credit_ntd"])
    return est_ntd, monthly_ntd, remaining_ntd


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ledger = load_master_log()
    recompute_summaries(ledger)
    print(f"總帳本：{MASTER_LOG_PATH}")
    print(f"GCP 專案：{ledger['gcp_project']} | 帳單帳戶：{ledger['billing_account']}")
    print(
        f"原始抵用金：NT${ledger['initial_credit_ntd']:.2f} | "
        f"累計已用：NT${ledger['total_spent_ntd']:.2f} | "
        f"推算剩餘：NT${ledger['remaining_credit_ntd']:.2f}"
    )
    print("各子專案明細：")
    for sub, info in ledger["by_subproject"].items():
        print(f"  - {sub}: {info['count']} 筆，NT${info['total_ntd']:.2f}")
