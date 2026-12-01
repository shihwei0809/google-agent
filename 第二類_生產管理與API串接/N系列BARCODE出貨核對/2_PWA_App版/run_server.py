import http.server
import socket
import socketserver
import os
import sys

DEFAULT_PORT = 8080


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def find_available_port(start_port):
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
        port += 1
    return start_port


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = find_available_port(DEFAULT_PORT)
    if port != DEFAULT_PORT:
        print(f"⚠️ 預設 Port {DEFAULT_PORT} 已被佔用，已自動切換至可用 Port: {port}")

    lan_ip = get_lan_ip()
    print("=" * 55)
    print("🚀 N系列 BARCODE 出貨核對系統 - PWA 本機測試伺服器")
    print(f"💻 本機開啟：http://localhost:{port}")
    print(f"📱 區網開啟：http://{lan_ip}:{port}")
    print("=" * 55)

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", port), QuietHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n🛑 伺服器已停止")
            sys.exit(0)
