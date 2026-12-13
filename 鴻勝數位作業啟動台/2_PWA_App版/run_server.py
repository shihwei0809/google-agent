import http.server
import socket
import socketserver
import webbrowser
import threading

DEFAULT_PORT = 8095


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def find_free_port(start_port):
    port = start_port
    while port < start_port + 50:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
        port += 1
    raise RuntimeError("找不到可用 Port")


if __name__ == "__main__":
    port = find_free_port(DEFAULT_PORT)
    if port != DEFAULT_PORT:
        print(f"預設 Port {DEFAULT_PORT} 已被佔用，已自動切換至可用 Port: {port}")
    lan_ip = get_lan_ip()
    print(f"鴻勝數位作業啟動台 (PWA 本機測試伺服器)")
    print(f"  本機網址: http://localhost:{port}")
    print(f"  區網網址: http://{lan_ip}:{port}")
    threading.Timer(1.5, lambda: webbrowser.open(f"http://localhost:{port}")).start()
    handler = http.server.SimpleHTTPRequestHandler
    with socketserver.TCPServer(("", port), handler) as httpd:
        httpd.serve_forever()
