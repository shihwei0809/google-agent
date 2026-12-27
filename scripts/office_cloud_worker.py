#!/usr/bin/env python3
"""
AI Cloud Office - 純雲端自動派工執行器 (GitHub Actions Worker)
由 ai-cloud-office 的「🚀 雲端派工」按鈕觸發，完成後自動 commit/push、部署 Cloudflare Pages 並回報會議室。
"""

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

# 支援自動部署的 Cloudflare Pages 專案對應表
PROJECT_REGISTRY = {
    "ipa-pwa-app": {
        "name": "IPA 專用動態生產排程與進耗存整合系統",
        "work_dir": "IPA 專用動態生產排程與進耗存整合系統/2_PWA_App版",
        "public_dir": "public",
        "extra_deploy_args": ["--no-bundle"],
        "url": "https://ipa-pwa-app.pages.dev",
    },
    "recycle-portal": {
        "name": "回收液入料記錄系統",
        "work_dir": "回收液入料記錄/3_Cloudflare_D1版",
        "public_dir": "public",
        "extra_deploy_args": [],
        "url": "https://recycle-portal.pages.dev",
    },
    "ai-cloud-office": {
        "name": "AI 雲端辦公室",
        "work_dir": "ai-cloud-office/3_Cloudflare_D1版",
        "public_dir": "public",
        "extra_deploy_args": [],
        "url": "https://ai-cloud-office-f3z.pages.dev",
    },
}


def http_json(url: str, method: str = "GET", headers: dict | None = None, payload: dict | None = None, timeout: int = 60):
    req_headers = {"User-Agent": "ai-cloud-office-worker/1.0"}
    if headers:
        req_headers.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req_headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw.strip() else {}


def office_request(path: str, method: str = "GET", payload: dict | None = None):
    base = os.environ.get("OFFICE_API_URL", "https://ai-cloud-office-f3z.pages.dev").rstrip("/")
    token = os.environ.get("OFFICE_BOT_TOKEN", "").strip()
    if not token:
        print("[WARN] 未設定 OFFICE_BOT_TOKEN，略過回呼雲端辦公室。")
        return None
    return http_json(
        f"{base}{path}",
        method=method,
        headers={"Authorization": f"Bearer {token}"},
        payload=payload,
        timeout=30,
    )


def discover_gemini_models(api_key: str) -> list[str]:
    """動態向 Google 查詢最新可用 Gemini 模型清單（遵循動態偵測與降級規範）。"""
    url = f"https://generativelanguage.googleapis.com/v1beta/models?key={urllib.parse.quote(api_key)}"
    data = http_json(url, method="GET", timeout=30)
    candidates = []
    for m in data.get("models", []):
        methods = m.get("supportedGenerationMethods", [])
        if "generateContent" not in methods:
            continue
        name = m.get("name", "").replace("models/", "")
        if not name.startswith("gemini-"):
            continue
        if any(skip in name for skip in ("embedding", "aqa", "imagen", "veo", "tts", "audio", "robotics")):
            continue
        candidates.append(name)

    def score(name: str):
        if name == "gemini-flash-latest":
            return (0, 0, name)
        if name == "gemini-pro-latest":
            return (1, 0, name)
        ver_match = re.search(r"gemini-(\d+(?:\.\d+)?)", name)
        ver = float(ver_match.group(1)) if ver_match else 0.0
        is_preview = 1 if ("preview" in name or "exp" in name) else 0
        is_pro = 0 if "flash" in name else 1
        return (2, -ver, is_preview, is_pro, name)

    candidates.sort(key=score)
    return candidates[:8]


def call_gemini_json(api_key: str, prompt: str) -> tuple[str, dict]:
    models = discover_gemini_models(api_key)
    if not models:
        raise RuntimeError("無法從 Google API 取得任何可用的 Gemini 模型。")

    last_err = None
    for model in models:
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={urllib.parse.quote(api_key)}"
            resp = http_json(
                url,
                method="POST",
                payload={
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "temperature": 0.2,
                        "responseMimeType": "application/json",
                    },
                },
                timeout=120,
            )
            parts = resp.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            text = "".join(p.get("text", "") for p in parts).strip()
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                m = re.search(r"\{[\s\S]*\}", text)
                if not m:
                    raise RuntimeError(f"模型 {model} 未回傳有效 JSON：{text[:200]}")
                parsed = json.loads(m.group(0))
            return model, parsed
        except Exception as exc:
            last_err = f"{model}: {exc}"
            print(f"[WARN] 模型 {model} 呼叫失敗，自動降級下一順位：{exc}")
            continue
    raise RuntimeError(f"所有候選 Gemini 模型皆失敗，最後錯誤：{last_err}")


def detect_target_project(explicit: str, title: str, extra: str) -> str:
    combined = f"{explicit} {title} {extra}".lower()
    if explicit and explicit in PROJECT_REGISTRY:
        return explicit
    if "ipa-pwa" in combined or "ipa 生產" in combined or "ipa專用" in combined or "ipa 專用" in combined:
        return "ipa-pwa-app"
    if "recycle" in combined or "回收液" in combined:
        return "recycle-portal"
    if "cloud-office" in combined or "雲端辦公室" in combined or "辦公室" in combined:
        return "ai-cloud-office"
    return ""


def collect_context_snippets(project_key: str) -> str:
    if not project_key or project_key not in PROJECT_REGISTRY:
        return "（未指定單一專案，請以純報告模式回覆可執行方案或指出需修改的具體檔案）"
    info = PROJECT_REGISTRY[project_key]
    work_dir = REPO_ROOT / info["work_dir"]
    lines = [f"專案：{info['name']} ({project_key})", f"路徑：{info['work_dir']}"]
    pub = work_dir / info["public_dir"]
    if pub.exists():
        files = sorted(str(p.relative_to(REPO_ROOT)).replace("\\", "/") for p in pub.rglob("*") if p.is_file())
        lines.append("public 檔案清單：\n" + "\n".join(f"- {f}" for f in files[:30]))
        sw = pub / "sw.js"
        if sw.exists():
            lines.append("\n[sw.js 內容]\n" + sw.read_text(encoding="utf-8", errors="replace")[:2000])
    return "\n".join(lines)


def apply_safe_edits(edits: list[dict]) -> list[str]:
    changed_files = []
    # 先驗證全部都能精準命中，確保原子性
    staged = []
    for e in edits:
        rel_path = str(e.get("path", "")).strip().lstrip("/")
        find_str = str(e.get("find", ""))
        replace_str = str(e.get("replace", ""))
        if not rel_path or not find_str:
            raise ValueError("patch 項目缺少 path 或 find")
        target = (REPO_ROOT / rel_path).resolve()
        if not str(target).startswith(str(REPO_ROOT.resolve())) or not target.is_file():
            raise ValueError(f"路徑無效或不存在：{rel_path}")
        content = target.read_text(encoding="utf-8")
        if find_str not in content:
            raise ValueError(f"找不到精準目標段落：{rel_path}")
        staged.append((target, rel_path, content.replace(find_str, replace_str, 1)))

    for target, rel_path, new_content in staged:
        target.write_text(new_content, encoding="utf-8")
        changed_files.append(rel_path)
    return changed_files


def run_cmd(cmd: list[str], cwd: Path | None = None) -> tuple[int, str]:
    proc = subprocess.run(cmd, cwd=str(cwd or REPO_ROOT), capture_output=True, text=True)
    out = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
    return proc.returncode, out.strip()


def report_back(task_id: str, meeting_id: str, status: str, message: str, blocked_reason: str = ""):
    if meeting_id:
        try:
            office_request(
                "/api/messages",
                method="POST",
                payload={"meeting_id": int(meeting_id), "content": message, "msg_type": "message"},
            )
        except Exception as exc:
            print(f"[WARN] 回報會議室失敗：{exc}")
    if task_id:
        payload = {"task_id": int(task_id), "status": status}
        if status == "blocked":
            payload["blocked_reason"] = blocked_reason or "需人工確認細節"
        try:
            office_request("/api/tasks", method="PATCH", payload=payload)
        except Exception as exc:
            print(f"[WARN] 更新任務狀態失敗：{exc}")


def main():
    task_id = os.environ.get("TASK_ID", "").strip()
    task_title = os.environ.get("TASK_TITLE", "").strip()
    meeting_id = os.environ.get("MEETING_ID", "").strip()
    extra_note = os.environ.get("EXTRA_NOTE", "").strip()
    explicit_proj = os.environ.get("TARGET_PROJECT", "").strip()
    run_url = os.environ.get("GITHUB_RUN_URL", "").strip()
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()

    if not api_key:
        msg = f"❌ 雲端派工失敗（任務 #{task_id}）：GitHub Repository Secrets 尚未設定 `GEMINI_API_KEY`。\n🔗 {run_url}"
        report_back(task_id, meeting_id, "blocked", msg, "缺少 GEMINI_API_KEY Secret")
        sys.exit(1)

    # 讀取最近會議上下文
    meeting_ctx = ""
    if meeting_id:
        try:
            res = office_request(f"/api/messages?meeting_id={meeting_id}")
            msgs = (res or {}).get("messages", [])[-10:]
            meeting_ctx = "\n".join(f"[{m.get('created_at', '')}] {m.get('sender', '')}: {m.get('content', '')}" for m in msgs)
        except Exception as exc:
            print(f"[WARN] 讀取會議紀錄失敗：{exc}")

    project_key = detect_target_project(explicit_proj, task_title, extra_note)
    repo_ctx = collect_context_snippets(project_key)

    prompt = f"""你是 AI 雲端辦公室的 GitHub Actions 雲端工程代理。老闆已按下「雲端一鍵派工」執行以下任務：

【任務資訊】
- 任務 ID：#{task_id}
- 標題：{task_title}
- 老闆補充指示：{extra_note or '（無）'}
- 偵測專案：{project_key or '未鎖定'}

【近期會議上下文】
{meeting_ctx or '（無）'}

【專案檔案資訊】
{repo_ctx}

請判斷本任務是否能在「未讀完整大檔」的情況下安全精準修補（僅限你有看到完整原文的檔案如 sw.js 等小檔），或是需要較複雜開發／本機 AGY 接手。
請回傳嚴格 JSON：
{{
  "mode": "patch" 或 "report",
  "summary": "給老闆看的可直接落地之完整繁體中文回報（條列式、精簡專業）",
  "edits": [
    {{"path": "相對於 repo 根目錄之路徑", "find": "精準原始字串", "replace": "替換後字串"}}
  ],
  "deploy_project": "{project_key}",
  "needs_local_agy": true 或 false
}}
規則：若不確定精準原始內容，務必將 mode 設為 "report" 並給出完整可執行的實作規格，絕不可猜測 find 字串。"""

    try:
        model, plan = call_gemini_json(api_key, prompt)
    except Exception as exc:
        msg = f"❌ 雲端派工執行失敗（任務 #{task_id}）：{exc}\n🔗 {run_url}"
        report_back(task_id, meeting_id, "blocked", msg, str(exc)[:180])
        sys.exit(1)

    mode = plan.get("mode", "report")
    summary = str(plan.get("summary", "")).strip() or "已完成雲端分析。"
    deploy_note = ""
    final_status = "done"
    blocked_reason = ""

    if mode == "patch" and plan.get("edits"):
        try:
            changed = apply_safe_edits(plan["edits"])
            run_cmd(["git", "config", "user.name", "ai-cloud-office-bot"])
            run_cmd(["git", "config", "user.email", "bot@ai-cloud-office.local"])
            run_cmd(["git", "add", *changed])
            rc_commit, out_commit = run_cmd(["git", "commit", "-m", f"chore(cloud-dispatch): task #{task_id} {task_title[:60]}"])
            if rc_commit == 0:
                rc_push, out_push = run_cmd(["git", "push", "origin", "HEAD:main"])
                if rc_push != 0:
                    raise RuntimeError(f"git push 失敗：{out_push}")
                deploy_note += f"\n📦 已自動提交並推送檔案：{', '.join(changed)}"

            # 若有設定 Cloudflare Token 且有對應專案，自動部署
            deploy_proj = plan.get("deploy_project") or project_key
            if deploy_proj in PROJECT_REGISTRY and os.environ.get("CLOUDFLARE_API_TOKEN", "").strip():
                proj_info = PROJECT_REGISTRY[deploy_proj]
                work_dir = REPO_ROOT / proj_info["work_dir"]
                cmd = [
                    "npx", "--yes", "wrangler", "pages", "deploy",
                    proj_info["public_dir"],
                    "--project-name", deploy_proj,
                    "--commit-dirty=true",
                    *proj_info["extra_deploy_args"],
                ]
                rc_dep, out_dep = run_cmd(cmd, cwd=work_dir)
                if rc_dep == 0:
                    deploy_note += f"\n🚀 已自動部署至 {proj_info['url']}"
                else:
                    deploy_note += f"\n⚠️ 自動部署失敗（程式已推送）：{out_dep[-240:]}"
        except Exception as exc:
            deploy_note += f"\n⚠️ 自動修補略過（已保護原始碼不被誤改）：{exc}"
            final_status = "blocked"
            blocked_reason = "需使用本機一鍵收單由 AGY 完整讀取專案後施工"
    else:
        if plan.get("needs_local_agy"):
            final_status = "blocked"
            blocked_reason = "已完成雲端技術規劃，建議回筆電雙擊「點我一鍵接收雲端辦公室待辦.bat」由本機 AGY 完整施工"

    final_msg = (
        f"🤖 **雲端派工回報（任務 #{task_id}：{task_title}）**\n"
        f"{summary}{deploy_note}\n\n"
        f"_(執行模型：{model}｜GitHub Actions：{run_url})_"
    )
    report_back(task_id, meeting_id, final_status, final_msg, blocked_reason)
    print(final_msg)


if __name__ == "__main__":
    main()
