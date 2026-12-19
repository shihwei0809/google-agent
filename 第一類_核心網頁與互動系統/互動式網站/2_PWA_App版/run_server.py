"""本機 PWA 測試伺服器 (支援自動自簽 HTTPS、區網 IP、自動切換可用 Port、SQLite + Rule 10 動態 Gemini 模型查詢)"""
import base64
import http.server
import ipaddress
import json
import os
import re
import shutil
import socket
import socketserver
import sqlite3
import ssl
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
SSL_DIR = DATA_DIR / "ssl"
DB_PATH = DATA_DIR / "edu_local.db"
DEFAULT_PORT = 8088
TAIPEI_TZ = timezone(timedelta(hours=8))

_MODEL_CACHE = {"models": None, "at": 0.0}


def now_taipei() -> str:
    return datetime.now(TAIPEI_TZ).strftime("%Y-%m-%d %H:%M:%S")


def load_env_key() -> str:
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"].strip()
    for candidate in [BASE_DIR / ".env", BASE_DIR.parent / ".env"]:
        if candidate.exists():
            for line in candidate.read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.match(r"^\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$", line)
                if m:
                    return m.group(1).strip().strip('"').strip("'")
    return ""


def init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS edu_courses (
              id TEXT PRIMARY KEY, code TEXT, title TEXT, category TEXT,
              summary TEXT, external_video_url TEXT, slides_json TEXT, updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS edu_completions (
              id TEXT PRIMARY KEY, seq INTEGER, course_id TEXT, course_title TEXT,
              learner_name TEXT, score INTEGER, total_questions INTEGER,
              mode TEXT, details_json TEXT, created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS edu_live_sessions (
              course_id TEXT PRIMARY KEY, current_slide INTEGER DEFAULT 1, round_id INTEGER DEFAULT 1, updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS edu_live_votes (
              session_key TEXT PRIMARY KEY, course_id TEXT, round_id INTEGER, slide_index INTEGER,
              learner_name TEXT, answer TEXT, is_correct INTEGER, created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS edu_live_audio (
              course_id TEXT PRIMARY KEY, active INTEGER DEFAULT 0, sfu_session_id TEXT DEFAULT '',
              track_name TEXT DEFAULT '', started_at TEXT DEFAULT '', updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS edu_live_presence (
              course_id TEXT NOT NULL, client_id TEXT NOT NULL, learner_name TEXT DEFAULT '未填姓名學員',
              role TEXT DEFAULT 'student', listening INTEGER DEFAULT 0, last_seen_ms INTEGER NOT NULL,
              updated_at TEXT NOT NULL, PRIMARY KEY (course_id, client_id)
            );
            CREATE TABLE IF NOT EXISTS edu_live_audio_chunks (
              course_id TEXT NOT NULL, seq INTEGER NOT NULL, data_b64 TEXT NOT NULL,
              created_at TEXT NOT NULL, PRIMARY KEY (course_id, seq)
            );
            """
        )


def score_model(name: str) -> float:
    if name == "gemini-flash-latest":
        return 100000
    if name == "gemini-pro-latest":
        return 90000
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", name)
    ver = float(m.group(1)) * 1000 if m else 0
    bonus = 200 if "flash" in name else (100 if "pro" in name else 0)
    if "lite" in name:
        bonus -= 50
    return ver + bonus


def discover_models(api_key: str, force: bool = False):
    now = time.time()
    if not force and _MODEL_CACHE["models"] and (now - _MODEL_CACHE["at"]) < 21600:
        return _MODEL_CACHE["models"]
    url = f"https://generativelanguage.googleapis.com/v1beta/models?key={urllib.parse.quote(api_key)}"
    with urllib.request.urlopen(url, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    models = []
    for m in data.get("models", []):
        methods = m.get("supportedGenerationMethods", [])
        name = (m.get("name") or "").replace("models/", "")
        if "generateContent" in methods and "gemini" in name and not any(x in name for x in ("embedding", "tts", "image")):
            models.append(name)
    models = sorted(set(models), key=score_model, reverse=True)
    if models:
        _MODEL_CACHE["models"] = models
        _MODEL_CACHE["at"] = now
    return models


def call_gemini_dynamic(api_key: str, payload: dict):
    attempted = []
    last_error = ""
    for pass_idx in range(2):
        force = pass_idx == 1
        try:
            models = discover_models(api_key, force=force)
        except Exception as e:
            last_error = str(e)
            continue
        for model_name in models:
            if model_name in attempted and not force:
                continue
            attempted.append(model_name)
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model_name)}:generateContent?key={urllib.parse.quote(api_key)}"
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    parsed = json.loads(resp.read().decode("utf-8"))
                    text = parsed["candidates"][0]["content"]["parts"][0]["text"]
                    return text, model_name, attempted
            except urllib.error.HTTPError as he:
                last_error = f"{model_name} HTTP {he.code}: {he.read().decode('utf-8', 'ignore')[:200]}"
            except Exception as e:
                last_error = f"{model_name}: {e}"
    raise RuntimeError(f"所有模型皆失敗。已嘗試: {attempted}；最後錯誤: {last_error}")


class EduHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def send_json(self, obj: dict, status: int = 200):
        body = json.dumps({**obj, "serverTimeMs": int(time.time() * 1000), "serverTimeTaipei": now_taipei()}, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            return super().do_GET()
        route = parsed.path[5:]
        qs = urllib.parse.parse_qs(parsed.query)
        with sqlite3.connect(DB_PATH) as conn:
            conn.row_factory = sqlite3.Row
            if route == "courses":
                rows = conn.execute("SELECT * FROM edu_courses ORDER BY updated_at DESC").fetchall()
                return self.send_json({"courses": [{
                    "id": r["id"], "code": r["code"], "title": r["title"], "category": r["category"],
                    "summary": r["summary"], "externalVideoUrl": r["external_video_url"],
                    "slides": json.loads(r["slides_json"] or "[]"), "updatedAt": r["updated_at"]
                } for r in rows]})
            if route == "completions":
                rows = conn.execute("SELECT * FROM edu_completions ORDER BY seq DESC LIMIT 300").fetchall()
                return self.send_json({"records": [{
                    "id": r["id"], "seq": r["seq"], "courseId": r["course_id"], "courseTitle": r["course_title"],
                    "learnerName": r["learner_name"], "score": r["score"], "totalQuestions": r["total_questions"],
                    "mode": r["mode"], "createdAt": r["created_at"]
                } for r in rows]})
            if route == "live/state":
                cid = qs.get("courseId", [""])[0]
                s = conn.execute("SELECT * FROM edu_live_sessions WHERE course_id=?", (cid,)).fetchone()
                cur_s = s["current_slide"] if s else 1
                rnd = s["round_id"] if s else 1
                votes = conn.execute("SELECT learner_name, answer FROM edu_live_votes WHERE course_id=? AND round_id=? AND slide_index=?", (cid, rnd, cur_s)).fetchall()
                ans = {"A": 0, "B": 0, "C": 0, "D": 0}
                voters = []
                for v in votes:
                    if v["answer"] in ans:
                        ans[v["answer"]] += 1
                    voters.append(v["learner_name"])
                cutoff_ms = int(time.time() * 1000) - 20000
                pres_rows = conn.execute(
                    "SELECT client_id, learner_name, listening, updated_at FROM edu_live_presence WHERE course_id=? AND role='student' AND last_seen_ms>=? ORDER BY last_seen_ms DESC",
                    (cid, cutoff_ms)
                ).fetchall()
                online_students = [{
                    "clientId": r["client_id"], "name": r["learner_name"] or "未填姓名學員",
                    "listening": bool(r["listening"]), "lastSeenAt": r["updated_at"]
                } for r in pres_rows]
                aud = conn.execute("SELECT active, sfu_session_id, track_name, started_at FROM edu_live_audio WHERE course_id=?", (cid,)).fetchone()
                mode = "https" if (aud and aud["sfu_session_id"] == "https-chunked") else "webrtc"
                latest_seq = int(aud["track_name"] or 0) if (aud and mode == "https") else 0
                return self.send_json({
                    "courseId": cid, "currentSlide": cur_s, "roundId": rnd,
                    "answers": ans, "voters": voters, "totalVotes": len(voters),
                    "onlineCount": len(online_students),
                    "listeningCount": sum(1 for x in online_students if x["listening"]),
                    "onlineStudents": online_students,
                    "audio": {
                        "configured": True,
                        "active": bool(aud and aud["active"]),
                        "mode": mode,
                        "latestSeq": latest_seq,
                        "sfuSessionId": aud["sfu_session_id"] if aud else "",
                        "trackName": aud["track_name"] if aud else "",
                        "startedAt": aud["started_at"] if aud else ""
                    }
                })
            if route == "live/audio/chunk":
                cid = qs.get("courseId", [""])[0]
                seq_p = qs.get("seq", [None])[0]
                if seq_p is not None and seq_p != "":
                    row = conn.execute("SELECT seq, data_b64 FROM edu_live_audio_chunks WHERE course_id=? AND seq=?", (cid, int(seq_p))).fetchone()
                else:
                    row = conn.execute("SELECT seq, data_b64 FROM edu_live_audio_chunks WHERE course_id=? ORDER BY seq DESC LIMIT 1", (cid,)).fetchone()
                if not row:
                    self.send_response(404)
                    self.end_headers()
                    return
                wav_bytes = base64.b64decode(row["data_b64"])
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("X-Audio-Seq", str(row["seq"]))
                self.send_header("Content-Length", str(len(wav_bytes)))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(wav_bytes)
                return
        return self.send_json({"error": "Not found"}, 404)

    def is_admin(self) -> bool:
        expected = os.environ.get("ADMIN_PASSWORD", "8888").strip()
        provided = (self.headers.get("X-Admin-Password") or "").strip()
        return bool(provided and provided == expected)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            return self.send_json({"error": "Method not allowed"}, 405)
        route = parsed.path[5:]
        data = self.read_json()
        ts = now_taipei()
        if route == "admin/verify":
            expected = os.environ.get("ADMIN_PASSWORD", "8888").strip()
            provided = str(data.get("password") or self.headers.get("X-Admin-Password") or "").strip()
            if not provided or provided != expected:
                return self.send_json({"ok": False, "error": "管理員密碼錯誤"}, 401)
            return self.send_json({"ok": True})
        with sqlite3.connect(DB_PATH) as conn:
            if route == "courses":
                if not self.is_admin():
                    return self.send_json({"error": "此功能僅限管理員使用，請先驗證管理密碼"}, 401)
                conn.execute(
                    """INSERT INTO edu_courses (id, code, title, category, summary, external_video_url, slides_json, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET code=excluded.code, title=excluded.title, category=excluded.category,
                       summary=excluded.summary, external_video_url=excluded.external_video_url, slides_json=excluded.slides_json, updated_at=excluded.updated_at""",
                    (data["id"], data.get("code", ""), data["title"], data.get("category", "一般SOP"),
                     data.get("summary", ""), data.get("externalVideoUrl", ""), json.dumps(data.get("slides", []), ensure_ascii=False), ts)
                )
                return self.send_json({"ok": True, "id": data["id"]})
            if route == "completions":
                learner_name = str(data.get("learnerName") or "").strip()
                if not data.get("courseId") or not learner_name or learner_name == "匿名學員":
                    return self.send_json({"error": "不可匿名送出，請先填寫姓名／工號"}, 400)
                seq = conn.execute("SELECT COALESCE(MAX(seq), 0) + 1 FROM edu_completions").fetchone()[0]
                conn.execute(
                    """INSERT INTO edu_completions (id, seq, course_id, course_title, learner_name, score, total_questions, mode, details_json, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (data.get("id", f"cmp-{int(time.time())}"), seq, data["courseId"], data.get("courseTitle", ""),
                     learner_name, int(data.get("score", 0)), int(data.get("totalQuestions", 0)),
                     data.get("mode", "self"), json.dumps(data.get("details", {})), ts)
                )
                return self.send_json({"ok": True, "seq": seq})
            if route == "live/slide":
                cid = data["courseId"]
                target = max(1, int(data.get("currentSlide", 1)))
                existing = conn.execute("SELECT current_slide, round_id FROM edu_live_sessions WHERE course_id=?", (cid,)).fetchone()
                rnd = 1 if not existing else (existing[1] + 1 if data.get("resetRound") or existing[0] != target else existing[1])
                conn.execute(
                    """INSERT INTO edu_live_sessions (course_id, current_slide, round_id, updated_at) VALUES (?, ?, ?, ?)
                       ON CONFLICT(course_id) DO UPDATE SET current_slide=excluded.current_slide, round_id=excluded.round_id, updated_at=excluded.updated_at""",
                    (cid, target, rnd, ts)
                )
                return self.send_json({"ok": True, "currentSlide": target, "roundId": rnd})
            if route == "live/vote":
                learner_name = str(data.get("learnerName") or "").strip()
                if not data.get("courseId") or not learner_name or learner_name == "匿名學員":
                    return self.send_json({"error": "不可匿名投票，請先填寫姓名／工號"}, 400)
                key = f"{data['courseId']}:{data.get('roundId', 1)}:{data.get('slideIndex', 1)}:{learner_name}"
                cur = conn.execute(
                    "INSERT OR IGNORE INTO edu_live_votes VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (key, data["courseId"], int(data.get("roundId", 1)), int(data.get("slideIndex", 1)),
                     learner_name, data["answer"].upper(), 1 if data.get("isCorrect") else 0, ts)
                )
                if cur.rowcount == 0:
                    return self.send_json({"error": "您已經提交過答案囉", "duplicate": True}, 409)
                return self.send_json({"ok": True})
            if route == "live/presence":
                cid = str(data.get("courseId") or "").strip()
                clid = str(data.get("clientId") or "").strip()
                if not cid or not clid:
                    return self.send_json({"error": "缺少 courseId 或 clientId"}, 400)
                if data.get("leaving"):
                    conn.execute("DELETE FROM edu_live_presence WHERE course_id=? AND client_id=?", (cid, clid))
                    return self.send_json({"ok": True, "left": True})
                now_ms = int(time.time() * 1000)
                conn.execute(
                    """INSERT INTO edu_live_presence (course_id, client_id, learner_name, role, listening, last_seen_ms, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(course_id, client_id) DO UPDATE SET
                         learner_name=excluded.learner_name, role=excluded.role, listening=excluded.listening,
                         last_seen_ms=excluded.last_seen_ms, updated_at=excluded.updated_at""",
                    (cid, clid, str(data.get("learnerName") or "未填姓名學員").strip() or "未填姓名學員",
                     "tutor" if data.get("role") == "tutor" else "student", 1 if data.get("listening") else 0, now_ms, ts)
                )
                return self.send_json({"ok": True, "updatedAt": ts})
            if route == "live/audio/chunk":
                cid = str(data.get("courseId") or "").strip()
                b64 = str(data.get("dataB64") or "").strip()
                if not cid or not b64:
                    return self.send_json({"error": "缺少 courseId 或 dataB64"}, 400)
                next_seq = conn.execute("SELECT COALESCE(MAX(seq), 0) + 1 FROM edu_live_audio_chunks WHERE course_id=?", (cid,)).fetchone()[0]
                conn.execute("INSERT INTO edu_live_audio_chunks (course_id, seq, data_b64, created_at) VALUES (?, ?, ?, ?)", (cid, next_seq, b64, ts))
                conn.execute("DELETE FROM edu_live_audio_chunks WHERE course_id=? AND seq<=?", (cid, next_seq - 8))
                conn.execute(
                    """INSERT INTO edu_live_audio (course_id, active, sfu_session_id, track_name, started_at, updated_at)
                       VALUES (?, 1, 'https-chunked', ?, ?, ?)
                       ON CONFLICT(course_id) DO UPDATE SET
                         active=1, sfu_session_id='https-chunked', track_name=excluded.track_name, updated_at=excluded.updated_at""",
                    (cid, str(next_seq), ts, ts)
                )
                return self.send_json({"ok": True, "seq": next_seq})
            if route == "live/audio/stop":
                cid = str(data.get("courseId") or "").strip()
                if cid:
                    conn.execute("UPDATE edu_live_audio SET active=0, updated_at=? WHERE course_id=?", (ts, cid))
                    conn.execute("DELETE FROM edu_live_audio_chunks WHERE course_id=?", (cid,))
                return self.send_json({"ok": True, "courseId": cid})
            if route == "ai/generate-course":
                if not self.is_admin():
                    return self.send_json({"error": "此功能僅限管理員使用，請先驗證管理密碼"}, 401)
                api_key = (data.get("clientApiKey") or load_env_key()).strip()
                if not api_key:
                    return self.send_json({"error": "未設定 GEMINI_API_KEY"}, 401)
                pages = max(4, min(15, int(data.get("pagesCount") or 6)))
                parts = []
                if data.get("base64Data"):
                    b64 = data["base64Data"].split(";base64,")[-1]
                    parts.append({"inlineData": {"mimeType": data.get("mimeType", "application/pdf"), "data": b64}})
                if data.get("textContent"):
                    parts.append({"text": f"【教材內容】\n{str(data['textContent'])[:60000]}"})
                parts.append({"text": f"請將教材轉為 {pages} 頁繁體中文 SOP 互動教學影片 JSON 物件 (含 title, category, summary, slides 陣列，slide 與 interactive 交錯)。每個 type 為 slide 的講解頁皆須包含 svgCode 欄位（viewBox='0 0 560 360' 的深色主題純 SVG 動態流程/設備示意圖，含 <animate> 動畫，禁用 <script> 與 <foreignObject>）。純輸出合法 JSON。"})
                try:
                    text, model_used, attempted = call_gemini_dynamic(api_key, {"contents": [{"parts": parts}], "generationConfig": {"responseMimeType": "application/json"}})
                    cleaned = re.sub(r"^```json\s*|```\s*$", "", text.strip(), flags=re.IGNORECASE)
                    return self.send_json({"ok": True, "modelUsed": model_used, "attempted": attempted, "course": json.loads(cleaned)})
                except Exception as e:
                    return self.send_json({"error": str(e)}, 500)
        return self.send_json({"error": "Not found"}, 404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/courses/"):
            if not self.is_admin():
                return self.send_json({"error": "此功能僅限管理員使用，請先驗證管理密碼"}, 401)
            cid = urllib.parse.unquote(parsed.path[len("/api/courses/"):])
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute("DELETE FROM edu_courses WHERE id=?", (cid,))
            return self.send_json({"ok": True})
        return self.send_json({"error": "Not found"}, 404)


def get_local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def find_port(start: int) -> int:
    for p in range(start, start + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", p)) != 0:
                return p
    return start


def ensure_https_cert(ip: str):
    """自動產生含區網 IP SAN 的本機自簽 HTTPS 憑證 (優先 cryptography，備援 openssl)。"""
    SSL_DIR.mkdir(parents=True, exist_ok=True)
    cert_path = SSL_DIR / "cert.pem"
    key_path = SSL_DIR / "key.pem"
    ip_marker = SSL_DIR / "cert_ip.txt"

    if cert_path.exists() and key_path.exists() and ip_marker.exists():
        if ip_marker.read_text(encoding="utf-8", errors="ignore").strip() == ip:
            return cert_path, key_path

    # 方式 1：使用 Python cryptography 產生自簽憑證（含 IP SAN）
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name([
            x509.NameAttribute(NameOID.COMMON_NAME, ip if ip != "127.0.0.1" else "localhost"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Enterprise SOP PWA Local"),
        ])
        san_entries = [
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
        ]
        if ip and ip != "127.0.0.1":
            try:
                san_entries.append(x509.IPAddress(ipaddress.ip_address(ip)))
            except ValueError:
                pass

        now_utc = datetime.now(timezone.utc)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(issuer)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now_utc - timedelta(days=1))
            .not_valid_after(now_utc + timedelta(days=825))
            .add_extension(x509.SubjectAlternativeName(san_entries), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .sign(key, hashes.SHA256())
        )
        key_path.write_bytes(
            key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption(),
            )
        )
        cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
        ip_marker.write_text(ip, encoding="utf-8")
        return cert_path, key_path
    except Exception as e:
        print(f"⚠️ cryptography 產生憑證失敗，嘗試 openssl 備援：{e}")

    # 方式 2：備援呼叫系統 openssl
    openssl_bin = shutil.which("openssl")
    if openssl_bin:
        san = f"DNS:localhost,IP:127.0.0.1" + (f",IP:{ip}" if ip and ip != "127.0.0.1" else "")
        try:
            subprocess.run(
                [
                    openssl_bin, "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-keyout", str(key_path), "-out", str(cert_path),
                    "-days", "825", "-subj", f"/CN={ip}",
                    "-addext", f"subjectAltName={san}",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            ip_marker.write_text(ip, encoding="utf-8")
            return cert_path, key_path
        except Exception as e:
            print(f"⚠️ openssl 產生憑證失敗：{e}")

    print("⚠️ 無法自動產生 HTTPS 憑證（請安裝 `pip install cryptography` 或 openssl），已自動降級為 HTTP 模式。")
    return None


class ReusableThreadingTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    init_db()
    port = find_port(DEFAULT_PORT)
    if port != DEFAULT_PORT:
        print(f"⚠️ 預設 Port {DEFAULT_PORT} 已被佔用，已自動切換至可用 Port: {port}")
    ip = get_local_ip()

    use_https = os.environ.get("NO_HTTPS", "").strip() not in ("1", "true", "TRUE")
    cert_pair = ensure_https_cert(ip) if use_https else None
    scheme = "https" if cert_pair else "http"

    print("=" * 60)
    print(f"🚀 企業 SOP 互動影音教學平台 (PWA App 本機伺服器 - {scheme.upper()}) 已啟動")
    print(f"💻 本機網址：{scheme}://localhost:{port}")
    print(f"📱 區網平板/手機連線網址：{scheme}://{ip}:{port}")
    if cert_pair:
        print("🔒 已啟用自動自簽 HTTPS 憑證（含區網 IP SAN）")
        print("💡 首次開啟若瀏覽器出現「連線不安全」警告，請點「進階」→「繼續前往」即可正常使用")
    print("=" * 60)

    if os.environ.get("NO_OPEN_BROWSER", "").strip() not in ("1", "true", "TRUE"):
        threading.Timer(1.5, lambda: webbrowser.open(f"{scheme}://localhost:{port}")).start()

    with ReusableThreadingTCPServer(("0.0.0.0", port), EduHandler) as httpd:
        if cert_pair:
            cert_path, key_path = cert_pair
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            raw_ctx = getattr(ctx, "_ctx", ctx)  # 避免全域 truststore monkey-patch 干擾 server_side=True
            raw_ctx.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))
            httpd.socket = raw_ctx.wrap_socket(httpd.socket, server_side=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n已停止伺服器。")


if __name__ == "__main__":
    main()
