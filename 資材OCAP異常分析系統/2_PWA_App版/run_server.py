"""資材 OCAP 異常通報與常態化分析系統 - 本機 PWA 測試伺服器 (支援自動自簽 HTTPS、區網 IP、Port 自動切換、SQLite)"""
import http.server
import ipaddress
import json
import os
import shutil
import socket
import socketserver
import sqlite3
import ssl
import subprocess
import threading
import time
import urllib.parse
import webbrowser
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
SSL_DIR = DATA_DIR / "ssl"
DB_PATH = DATA_DIR / "ocap_local.db"
DEFAULT_PORT = 8092
TAIPEI_TZ = timezone(timedelta(hours=8))

DEFAULT_OPTIONS = {
    "areas": ["IPA 卸料區", "回收液區", "倉庫", "68區入料", "F02CCB"],
    "materials": ["IPA", "HF (桶裝氫氟酸)", "回收液", "包材/容器", "其他"],
    "sops": [
        "WI-6.1 槽車/儲槽入料作業",
        "WI-6.2 成品/回收液出貨作業",
        "SOP-HF 桶裝氫氟酸收料/搬運/換桶與急救作業",
        "SOP-儲槽液位與閥門切換作業",
        "SOP-原料倉儲與先進先出管理",
        "SOP-68區入料與接地防靜電作業",
        "SOP-F02CCB 化學品分裝與移槽作業",
        "未歸類 / 尚無對應 SOP",
    ],
    "phenomena": [
        "閥門誤開關",
        "接管未鎖緊/墊片洩漏",
        "滿槽溢流/液位誤判",
        "錯接管線/混料風險",
        "HF 桶搬運撞擊/傾倒破損",
        "HF 開蓋/換桶正壓噴濺或白煙",
        "HF 桶鼓脹/滲漏/防溢棧板積液",
        "HF 空桶殘液未封蓋/誤置",
        "PPE 穿戴不全/未雙人作業(HF)",
        "急救設備異常(洗眼器/葡萄糖酸鈣)",
        "容器破損/傾倒",
        "漏接靜電接地線",
        "跳過檢點/未雙人覆核",
        "儲位/標籤錯置",
        "其他異常",
    ],
    "owners": ["資材課長", "現場領班", "倉管人員", "工安環保", "設備工程"],
}


def taipei_now():
    dt = datetime.now(TAIPEI_TZ)
    return {
        "date": dt.strftime("%Y-%m-%d"),
        "time": dt.strftime("%Y-%m-%d %H:%M:%S"),
        "minute": dt.strftime("%Y-%m-%d %H:%M"),
        "compact": dt.strftime("%Y%m%d"),
        "ms": int(time.time() * 1000),
    }


def init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS ocap_records (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              seq INTEGER NOT NULL UNIQUE,
              ocap_no TEXT NOT NULL UNIQUE,
              client_uid TEXT UNIQUE,
              reporter TEXT NOT NULL DEFAULT 'shihwei',
              occurred_at_tw TEXT NOT NULL,
              detected_at_tw TEXT NOT NULL,
              area TEXT NOT NULL,
              material TEXT NOT NULL,
              shift TEXT NOT NULL DEFAULT '日班',
              severity TEXT NOT NULL,
              sop_ref TEXT DEFAULT '',
              phenomenon TEXT NOT NULL,
              description TEXT NOT NULL,
              containment_json TEXT NOT NULL DEFAULT '[]',
              containment_note TEXT DEFAULT '',
              root_causes_json TEXT NOT NULL DEFAULT '[]',
              root_cause_detail TEXT DEFAULT '',
              poka_yoke_level TEXT DEFAULT '',
              capa_action TEXT DEFAULT '',
              owner TEXT DEFAULT '',
              due_date TEXT DEFAULT '',
              photos_json TEXT NOT NULL DEFAULT '[]',
              close_photo TEXT DEFAULT '',
              status TEXT NOT NULL DEFAULT 'open',
              closed_at_tw TEXT DEFAULT '',
              source_system TEXT DEFAULT 'ocap',
              source_ref_no TEXT DEFAULT '',
              record_date_tw TEXT NOT NULL,
              created_at_tw TEXT NOT NULL,
              updated_at_tw TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS ocap_options (
              group_key TEXT PRIMARY KEY,
              items_json TEXT NOT NULL,
              updated_at_tw TEXT NOT NULL
            );
            """
        )


def normalize_row(row):
    def jarr(s):
        try:
            v = json.loads(s or "[]")
            return v if isinstance(v, list) else []
        except Exception:
            return []

    return {
        "id": row["id"],
        "seq": row["seq"],
        "ocap_no": row["ocap_no"],
        "client_uid": row["client_uid"] or "",
        "reporter": row["reporter"] or "shihwei",
        "occurred_at_tw": row["occurred_at_tw"] or "",
        "detected_at_tw": row["detected_at_tw"] or "",
        "area": row["area"] or "",
        "material": row["material"] or "",
        "shift": row["shift"] or "日班",
        "severity": row["severity"] or "L0",
        "sop_ref": row["sop_ref"] or "",
        "phenomenon": row["phenomenon"] or "",
        "description": row["description"] or "",
        "containment": jarr(row["containment_json"]),
        "containment_note": row["containment_note"] or "",
        "root_causes": jarr(row["root_causes_json"]),
        "root_cause_detail": row["root_cause_detail"] or "",
        "poka_yoke_level": row["poka_yoke_level"] or "",
        "capa_action": row["capa_action"] or "",
        "owner": row["owner"] or "",
        "due_date": row["due_date"] or "",
        "photos": jarr(row["photos_json"]),
        "close_photo": row["close_photo"] or "",
        "status": row["status"] or "open",
        "closed_at_tw": row["closed_at_tw"] or "",
        "source_system": row["source_system"] or "ocap",
        "source_ref_no": row["source_ref_no"] or "",
        "record_date_tw": row["record_date_tw"] or "",
        "created_at_tw": row["created_at_tw"] or "",
        "updated_at_tw": row["updated_at_tw"] or "",
    }


class OcapHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def send_json(self, obj: dict, status: int = 200):
        tw = taipei_now()
        body = json.dumps(
            {**obj, "serverTimeMs": tw["ms"], "serverTimeTw": tw["time"]},
            ensure_ascii=False,
        ).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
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
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            return super().do_GET()

        if parsed.path == "/api/health":
            with sqlite3.connect(DB_PATH) as conn:
                cnt = conn.execute("SELECT COUNT(*) FROM ocap_records").fetchone()[0]
            return self.send_json(
                {"ok": True, "mode": "LOCAL_PWA_SQLITE", "version": "v1.3.0", "hasDb": True, "dbReady": True, "recordCount": cnt}
            )

        if parsed.path == "/api/options":
            opts = {k: list(v) for k, v in DEFAULT_OPTIONS.items()}
            with sqlite3.connect(DB_PATH) as conn:
                for gk, ij in conn.execute("SELECT group_key, items_json FROM ocap_options").fetchall():
                    try:
                        arr = json.loads(ij)
                        if isinstance(arr, list) and arr:
                            opts[gk] = arr
                    except Exception:
                        pass
            return self.send_json({"ok": True, "options": opts})

        if parsed.path == "/api/flows":
            flows = []
            with sqlite3.connect(DB_PATH) as conn:
                row = conn.execute("SELECT items_json FROM ocap_options WHERE group_key = 'custom_flows'").fetchone()
                if row and row[0]:
                    try:
                        v = json.loads(row[0])
                        if isinstance(v, list):
                            flows = v
                    except Exception:
                        pass
            return self.send_json({"ok": True, "flows": flows})

        if parsed.path == "/api/records":
            with sqlite3.connect(DB_PATH) as conn:
                conn.row_factory = sqlite3.Row
                rows = conn.execute("SELECT * FROM ocap_records ORDER BY seq DESC LIMIT 1000").fetchall()
            return self.send_json({"ok": True, "records": [normalize_row(r) for r in rows]})

        return self.send_json({"ok": False, "error": "Not found"}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        body = self.read_json()
        tw = taipei_now()

        if parsed.path == "/api/options":
            gk = str(body.get("group_key", "")).strip()
            items = [str(x).strip() for x in (body.get("items") or []) if str(x).strip()]
            if gk not in DEFAULT_OPTIONS or not items:
                return self.send_json({"ok": False, "error": "參數無效"}, 400)
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute(
                    "INSERT INTO ocap_options (group_key, items_json, updated_at_tw) VALUES (?, ?, ?) "
                    "ON CONFLICT(group_key) DO UPDATE SET items_json=excluded.items_json, updated_at_tw=excluded.updated_at_tw",
                    (gk, json.dumps(items, ensure_ascii=False), tw["time"]),
                )
            return self.send_json({"ok": True, "group_key": gk, "items": items})

        if parsed.path == "/api/flows":
            flows = body.get("flows")
            if not isinstance(flows, list):
                return self.send_json({"ok": False, "error": "flows 必須為陣列"}, 400)
            with sqlite3.connect(DB_PATH) as conn:
                conn.execute(
                    "INSERT INTO ocap_options (group_key, items_json, updated_at_tw) VALUES ('custom_flows', ?, ?) "
                    "ON CONFLICT(group_key) DO UPDATE SET items_json=excluded.items_json, updated_at_tw=excluded.updated_at_tw",
                    (json.dumps(flows, ensure_ascii=False), tw["time"]),
                )
            return self.send_json({"ok": True, "flows": flows})

        if parsed.path == "/api/records":
            cuid = str(body.get("client_uid") or "").strip() or None
            with sqlite3.connect(DB_PATH) as conn:
                conn.row_factory = sqlite3.Row
                if cuid:
                    ex = conn.execute("SELECT * FROM ocap_records WHERE client_uid = ?", (cuid,)).fetchone()
                    if ex:
                        return self.send_json({"ok": True, "deduplicated": True, "record": normalize_row(ex)})
                next_seq = (conn.execute("SELECT COALESCE(MAX(seq), 0) + 1 FROM ocap_records").fetchone()[0])
                ocap_no = f"OCAP-{tw['compact']}-{next_seq:04d}"
                occ = str(body.get("occurred_at_tw") or tw["minute"]).strip()
                det = str(body.get("detected_at_tw") or tw["minute"]).strip()
                rec_date = occ[:10] if len(occ) >= 10 else tw["date"]
                cur = conn.execute(
                    """INSERT INTO ocap_records (
                        seq, ocap_no, client_uid, reporter, occurred_at_tw, detected_at_tw,
                        area, material, shift, severity, sop_ref, phenomenon, description,
                        containment_json, containment_note, root_causes_json, root_cause_detail,
                        poka_yoke_level, capa_action, owner, due_date, photos_json,
                        status, source_system, source_ref_no, record_date_tw, created_at_tw, updated_at_tw
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        next_seq, ocap_no, cuid,
                        str(body.get("reporter") or "shihwei").strip(),
                        occ, det,
                        str(body.get("area") or "").strip(),
                        str(body.get("material") or "").strip(),
                        str(body.get("shift") or "日班").strip(),
                        str(body.get("severity") or "L0").strip(),
                        str(body.get("sop_ref") or "").strip(),
                        str(body.get("phenomenon") or "").strip(),
                        str(body.get("description") or "").strip(),
                        json.dumps(body.get("containment") or [], ensure_ascii=False),
                        str(body.get("containment_note") or "").strip(),
                        json.dumps(body.get("root_causes") or [], ensure_ascii=False),
                        str(body.get("root_cause_detail") or "").strip(),
                        str(body.get("poka_yoke_level") or "").strip(),
                        str(body.get("capa_action") or "").strip(),
                        str(body.get("owner") or "").strip(),
                        str(body.get("due_date") or "").strip(),
                        json.dumps((body.get("photos") or [])[:4], ensure_ascii=False),
                        "open",
                        str(body.get("source_system") or "ocap"),
                        str(body.get("source_ref_no") or ""),
                        rec_date, tw["time"], tw["time"],
                    ),
                )
                row = conn.execute("SELECT * FROM ocap_records WHERE id = ?", (cur.lastrowid,)).fetchone()
            return self.send_json({"ok": True, "record": normalize_row(row)}, 201)

        return self.send_json({"ok": False, "error": "Not found"}, 404)

    def do_PATCH(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/records":
            return self.send_json({"ok": False, "error": "Not found"}, 404)
        body = self.read_json()
        rid = int(body.get("id") or 0)
        tw = taipei_now()
        with sqlite3.connect(DB_PATH) as conn:
            conn.row_factory = sqlite3.Row
            ex = conn.execute("SELECT * FROM ocap_records WHERE id = ?", (rid,)).fetchone()
            if not ex:
                return self.send_json({"ok": False, "error": "找不到紀錄"}, 404)
            nxt_status = body.get("status") or ex["status"]
            rcs = body.get("root_causes") if "root_causes" in body else json.loads(ex["root_causes_json"] or "[]")
            poka = str(body.get("poka_yoke_level", ex["poka_yoke_level"]) or "").strip()
            capa = str(body.get("capa_action", ex["capa_action"]) or "").strip()
            if nxt_status == "closed" and (not rcs or not poka or not capa):
                return self.send_json({"ok": False, "error": "結案前必須填寫偏離真因、防呆等級與永久對策"}, 400)
            closed_at = (ex["closed_at_tw"] or tw["time"]) if nxt_status == "closed" else ""
            conn.execute(
                """UPDATE ocap_records SET
                    root_causes_json=?, root_cause_detail=?, poka_yoke_level=?, capa_action=?,
                    owner=?, due_date=?, close_photo=?, status=?, closed_at_tw=?, updated_at_tw=?
                WHERE id=?""",
                (
                    json.dumps(rcs, ensure_ascii=False),
                    str(body.get("root_cause_detail", ex["root_cause_detail"]) or "").strip(),
                    poka, capa,
                    str(body.get("owner", ex["owner"]) or "").strip(),
                    str(body.get("due_date", ex["due_date"]) or "").strip(),
                    str(body.get("close_photo", ex["close_photo"]) or ""),
                    nxt_status, closed_at, tw["time"], rid,
                ),
            )
            row = conn.execute("SELECT * FROM ocap_records WHERE id = ?", (rid,)).fetchone()
        return self.send_json({"ok": True, "record": normalize_row(row)})

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/records":
            return self.send_json({"ok": False, "error": "Not found"}, 404)
        qs = urllib.parse.parse_qs(parsed.query)
        rid = int((qs.get("id") or ["0"])[0])
        with sqlite3.connect(DB_PATH) as conn:
            cur = conn.execute("DELETE FROM ocap_records WHERE id = ?", (rid,))
        return self.send_json({"ok": True, "deleted": cur.rowcount})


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

    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name([
            x509.NameAttribute(NameOID.COMMON_NAME, ip if ip != "127.0.0.1" else "localhost"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Material OCAP PWA Local"),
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

    openssl_bin = shutil.which("openssl")
    if openssl_bin:
        san = "DNS:localhost,IP:127.0.0.1" + (f",IP:{ip}" if ip and ip != "127.0.0.1" else "")
        try:
            subprocess.run(
                [
                    openssl_bin, "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-keyout", str(key_path), "-out", str(cert_path),
                    "-days", "825", "-subj", f"/CN={ip}",
                    "-addext", f"subjectAltName={san}",
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            )
            ip_marker.write_text(ip, encoding="utf-8")
            return cert_path, key_path
        except Exception as e:
            print(f"⚠️ openssl 產生憑證失敗：{e}")

    print("⚠️ 無法自動產生 HTTPS 憑證，已降級為 HTTP 模式。")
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
    print(f"🛡️ 資材 OCAP 異常分析系統 (PWA 本機伺服器 - {scheme.upper()}) 已啟動")
    print(f"💻 本機網址：{scheme}://localhost:{port}")
    print(f"📱 區網平板/手機連線網址：{scheme}://{ip}:{port}")
    if cert_pair:
        print("🔒 已啟用自動自簽 HTTPS 憑證（含區網 IP SAN）")
        print("💡 首次開啟若出現「連線不安全」，請點「進階」→「繼續前往」即可")
    print("=" * 60)

    if os.environ.get("NO_OPEN_BROWSER", "").strip() not in ("1", "true", "TRUE"):
        threading.Timer(1.5, lambda: webbrowser.open(f"{scheme}://localhost:{port}")).start()

    with ReusableThreadingTCPServer(("0.0.0.0", port), OcapHandler) as httpd:
        if cert_pair:
            cert_path, key_path = cert_pair
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            raw_ctx = getattr(ctx, "_ctx", ctx)
            raw_ctx.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))
            httpd.socket = raw_ctx.wrap_socket(httpd.socket, server_side=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n已停止伺服器。")


if __name__ == "__main__":
    main()
