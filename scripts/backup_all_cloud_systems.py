#!/usr/bin/env python3
r"""
全廠 AI 雲端系統統一資料自動備份腳本
備份目標：O:\資材部\資材部\AI系統雲端資料自動備份
- 00_每日快照\YYYYMMDD\ : 各系統 JSON / Markdown 備份（滾動保留最近 14 天）
- 01_共用媒體庫\education-training-images\ : 教育訓練教材截圖（增量同步，不重複佔空間）
- logs\backup_YYYYMMDD.log : 執行紀錄
"""

import datetime
import json
import os
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BACKUP_ROOT = Path(r"O:\資材部\資材部\AI系統雲端資料自動備份")
SNAPSHOT_ROOT = BACKUP_ROOT / "00_每日快照"
MEDIA_ROOT = BACKUP_ROOT / "01_共用媒體庫" / "education-training-images"
LOG_DIR = BACKUP_ROOT / "logs"
RETENTION_DAYS = 14

# 各系統公開讀取 API（單一失敗不影響其他系統）
SYSTEM_ENDPOINTS = {
    "wi-checklist-system": [
        ("records.json", "https://wi-checklist-system.pages.dev/api/records"),
        ("templates.json", "https://wi-checklist-system.pages.dev/api/templates"),
        ("drafts.json", "https://wi-checklist-system.pages.dev/api/drafts"),
        ("options.json", "https://wi-checklist-system.pages.dev/api/options"),
        ("signatures.json", "https://wi-checklist-system.pages.dev/api/signatures"),
    ],
    "inspection-log-pwa": [
        ("records.json", "https://inspection-log-pwa.pages.dev/api/records"),
        ("options.json", "https://inspection-log-pwa.pages.dev/api/options"),
    ],
    "material-ocap-pwa": [
        ("records.json", "https://material-ocap-pwa.pages.dev/api/records"),
        ("options.json", "https://material-ocap-pwa.pages.dev/api/options"),
    ],
    "event-checkin-system": [
        ("state.json", "https://event-checkin-system.pages.dev/api/state"),
    ],
    "hs-material-quarterly-report": [
        ("metrics.json", "https://hs-material-quarterly-report.pages.dev/api/metrics"),
        ("daily.json", "https://hs-material-quarterly-report.pages.dev/api/daily"),
        ("projects.json", "https://hs-material-quarterly-report.pages.dev/api/projects"),
    ],
    "weighbridge-log-system": [
        ("records.json", "https://weighbridge-log-system.pages.dev/api/records"),
    ],
    "tank-daily-trend": [
        ("records.json", "https://tank-daily-trend.pages.dev/api/records"),
        ("charts.json", "https://tank-daily-trend.pages.dev/api/charts"),
    ],
    "recycle-portal": [
        ("records.json", "https://recycle-portal.pages.dev/api/records"),
    ],
    "storage-rack-pwa": [
        ("state.json", "https://storage-rack-pwa.pages.dev/api/state"),
    ],
    "hs-work-hub": [
        ("apps.json", "https://hs-work-hub.pages.dev/api/apps"),
    ],
    "weather-monitor-pwa": [
        ("logs.json", "https://weather-monitor-pwa.pages.dev/api/logs"),
    ],
    "ipa-quote-vessel-tracker": [
        ("quotes.json", "https://ipa-quote-vessel-tracker.pages.dev/api/quotes"),
        ("shipments.json", "https://ipa-quote-vessel-tracker.pages.dev/api/shipments"),
    ],
}


def http_get_bytes(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "HS-CloudBackup/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def safe_filename(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*]', "_", name)


def backup_education_training(today_dir: Path, log_lines: list) -> dict:
    base = "https://education-training-pwa.pages.dev"
    out_dir = today_dir / "education-training-pwa" / "materials"
    out_dir.mkdir(parents=True, exist_ok=True)
    MEDIA_ROOT.mkdir(parents=True, exist_ok=True)

    stats = {"md_ok": 0, "md_fail": 0, "img_new": 0, "img_skip": 0, "img_fail": 0, "bytes": 0}
    try:
        raw = http_get_bytes(f"{base}/api/materials", timeout=30)
        mats = json.loads(raw.decode("utf-8")).get("materials", [])
        (today_dir / "education-training-pwa" / "materials_index.json").write_bytes(raw)
        stats["bytes"] += len(raw)
    except Exception as e:
        log_lines.append(f"[ERR] education-training-pwa list failed: {e}")
        return stats

    img_urls = set()
    img_pat = re.compile(r'/api/materials_static/([^\s\)\"\'<>]+)', re.IGNORECASE)

    for fn in mats:
        if not fn.endswith(".md") and not fn.endswith(".txt"):
            continue
        q = urllib.parse.quote(fn, safe="")
        try:
            data = json.loads(http_get_bytes(f"{base}/api/materials?file={q}", timeout=20).decode("utf-8"))
            content = data.get("content", "")
            dest = out_dir / safe_filename(fn)
            b = content.encode("utf-8")
            dest.write_bytes(b)
            stats["md_ok"] += 1
            stats["bytes"] += len(b)
            for m in img_pat.findall(content):
                img_urls.add(m)
        except Exception as e:
            stats["md_fail"] += 1
            log_lines.append(f"  [WARN] edu md fail ({fn}): {e}")

    for enc_name in sorted(img_urls):
        decoded = urllib.parse.unquote(enc_name)
        local_img = MEDIA_ROOT / safe_filename(decoded)
        if local_img.exists() and local_img.stat().st_size > 0:
            stats["img_skip"] += 1
            continue
        try:
            safe_enc = urllib.parse.quote(decoded, safe="")
            img_bytes = http_get_bytes(f"{base}/api/materials_static/{safe_enc}", timeout=25)
            local_img.write_bytes(img_bytes)
            stats["img_new"] += 1
            stats["bytes"] += len(img_bytes)
        except Exception as e:
            stats["img_fail"] += 1
            log_lines.append(f"  [WARN] edu img fail ({decoded}): {e}")

    log_lines.append(
        f"[OK] education-training-pwa: md={stats['md_ok']} (fail={stats['md_fail']}), "
        f"img_new={stats['img_new']}, img_cached={stats['img_skip']}, img_fail={stats['img_fail']}"
    )
    return stats


def cleanup_old_snapshots(log_lines: list):
    if not SNAPSHOT_ROOT.exists():
        return
    dirs = sorted(
        [d for d in SNAPSHOT_ROOT.iterdir() if d.is_dir() and re.fullmatch(r"\d{8}", d.name)],
        key=lambda p: p.name,
        reverse=True,
    )
    for old_dir in dirs[RETENTION_DAYS:]:
        try:
            shutil.rmtree(old_dir)
            log_lines.append(f"[CLEAN] Removed old snapshot: {old_dir.name}")
        except Exception as e:
            log_lines.append(f"[WARN] Failed to remove {old_dir.name}: {e}")


def main():
    t0 = time.time()
    now = datetime.datetime.now()
    today_str = now.strftime("%Y%m%d")
    today_dir = SNAPSHOT_ROOT / today_str

    if not Path(r"O:\資材部\資材部").exists():
        print("ERROR: O:\\資材部\\資材部 不存在或 O 槽未連線！", file=sys.stderr)
        sys.exit(1)

    today_dir.mkdir(parents=True, exist_ok=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log_lines = [f"=== 全廠 AI 雲端系統自動備份開始：{now.strftime('%Y-%m-%d %H:%M:%S')} ==="]

    summary = {
        "timestamp": now.strftime("%Y-%m-%d %H:%M:%S"),
        "snapshotDir": str(today_dir),
        "systems": {},
    }

    # 1. 教育訓練教材平台（Markdown + 截圖增量）
    summary["systems"]["education-training-pwa"] = backup_education_training(today_dir, log_lines)

    # 2. 其他雲端 D1 系統
    total_bytes = summary["systems"]["education-training-pwa"]["bytes"]
    ok_sys = 1 if summary["systems"]["education-training-pwa"]["md_ok"] > 0 else 0

    for sys_name, endpoints in SYSTEM_ENDPOINTS.items():
        sys_dir = today_dir / sys_name
        sys_dir.mkdir(parents=True, exist_ok=True)
        sys_ok = 0
        sys_fail = 0
        sys_bytes = 0
        for fname, url in endpoints:
            try:
                raw = http_get_bytes(url, timeout=30)
                (sys_dir / fname).write_bytes(raw)
                sys_ok += 1
                sys_bytes += len(raw)
            except Exception as e:
                sys_fail += 1
                log_lines.append(f"  [SKIP] {sys_name}/{fname}: {e}")
        total_bytes += sys_bytes
        if sys_ok > 0:
            ok_sys += 1
        summary["systems"][sys_name] = {"ok": sys_ok, "fail": sys_fail, "bytes": sys_bytes}
        log_lines.append(f"[SYS] {sys_name}: ok={sys_ok}/{len(endpoints)}, size={sys_bytes / 1024:.1f} KB")

    # 3. 清理超過 14 天之舊快照
    cleanup_old_snapshots(log_lines)

    elapsed = time.time() - t0
    summary["totalBytes"] = total_bytes
    summary["elapsedSec"] = round(elapsed, 2)
    (today_dir / "backup_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    log_lines.append(
        f"=== 備份完成：成功系統 {ok_sys}/{len(SYSTEM_ENDPOINTS) + 1}，本次寫入 {total_bytes / (1024 * 1024):.2f} MB，耗時 {elapsed:.1f} 秒 ==="
    )
    log_text = "\n".join(log_lines)
    (LOG_DIR / f"backup_{today_str}.log").write_text(log_text, encoding="utf-8")
    print(log_text)


if __name__ == "__main__":
    main()
