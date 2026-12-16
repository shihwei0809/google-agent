import http.server
import socket
import socketserver
import webbrowser
import os

os.chdir(os.path.dirname(os.path.abspath(__file__)))


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def find_available_port(start_port=8018):
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
            if port == start_port:
                print(f"預設 Port {start_port} 已被佔用，自動切換至下一個可用 Port...")
            port += 1
    return start_port


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    default_port = 8018
    port = find_available_port(default_port)
    if port != default_port:
        print(f"預設 Port {default_port} 已被佔用，已自動切換至可用 Port: {port}")
    local_ip = get_local_ip()
    print("=========================================")
    print("  優缺失巡檢記錄系統 - PWA 本機測試伺服器")
    print(f"  本機網址: http://localhost:{port}")
    print(f"  區網分享: http://{local_ip}:{port}")
    print("=========================================")
    webbrowser.open(f"http://localhost:{port}/index.html")
    with socketserver.TCPServer(("", port), QuietHandler) as httpd:
        httpd.serve_forever()
