"""使用 Playwright 擷取優缺失巡檢記錄系統 v1.8.0 組長操作實機截圖（攔截 /api/* 避免污染正式 D1）"""
import os
import json
import threading
import http.server
import socketserver
from playwright.sync_api import sync_playwright

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "3_Cloudflare_D1版", "public")
OUT_DIR = os.path.join(BASE_DIR, "_manual_assets", "screenshots")
os.makedirs(OUT_DIR, exist_ok=True)

MOCK_OPTIONS = {
    "ok": True,
    "options": {
        "locations": ["地磅區", "68區", "69區", "倉儲區", "C區", "A區", "B區", "D區", "E區", "崙尾倉庫", "崙尾61區", "崙尾入料區"],
        "staff": ["原暢", "俊翰", "彥志", "敬宗", "源松", "承河", "振榮", "健利", "聖國", "皓楷", "宏吉", "志修", "立杰", "俊源", "東和", "崇恩", "家宏", "志弘", "明宏", "博文", "建霖", "韋勝", "世民", "佳隆", "溢銜", "孟賢", "令融", "玟寧", "育綾", "莠婷", "俊宏"],
        "categories": ["工安環保", "作業流程", "設備保養", "5S整理整頓", "服務態度與紀律"],
        "phrases_deficiency": [
            "地面有油漬需立即清理",
            "動線堆放雜物影響通行",
            "未依規定配戴安全帽/反光背心",
            "標示牌模糊脫落需更新",
            "設備異常異音待檢修",
        ],
        "phrases_strength": [
            "區域 5S 維持優異、工具歸位確實",
            "主動協助司機引導動線順暢",
            "落實自主檢查發現設備/工安異常並即時通報改善",
            "主動支援突發異常應變與跨區協助",
            "重大異常即時應變處置/攔截事故避免災損",
        ],
    },
    "location_custodians": {
        "地磅區": ["原暢", "健利"],
        "68區": ["敬宗", "源松"],
        "倉儲區": ["承河", "振榮", "聖國"],
        "A區": ["皓楷", "志修"],
        "B區": ["俊源", "東和"],
    },
    "staff_roles": {
        "俊翰": "leader",
        "彥志": "leader",
        "宏吉": "leader",
        "立杰": "leader",
    },
    "leaders": ["俊翰", "彥志", "宏吉", "立杰"],
    "leader_accounts": [
        {"id": "俊翰", "label": "俊翰"},
        {"id": "彥志", "label": "彥志"},
        {"id": "宏吉", "label": "宏吉"},
        {"id": "立杰", "label": "立杰"},
    ],
    "bonus_points": {
        "一般優點表揚": 1,
        "落實自主檢查與異常通報": 2,
        "主動支援突發／跨區協助": 2,
        "提報不安全行為（工安預防）": 2,
        "工作方法改進／節能減廢": 2,
        "主動學習與專業證照提升": 2,
        "全月零缺失獎勵": 2,
        "改善提案（具方案計畫）": 3,
        "重大異常應變／攔截事故／緊急救護": 5,
        "重大改善落地成效／連續一季零缺失": 5,
    },
}

MOCK_RECORDS = {
    "ok": True,
    "is_admin": False,
    "serverTimeMs": 1798624800000,
    "records": [
        {
            "id": 101,
            "seq": 101,
            "record_no": "INSP-20270108-001",
            "type": "deficiency",
            "inspector": "俊翰",
            "location": "地磅區",
            "target_person": "",
            "category": "工安環保",
            "severity": "中度",
            "item_code": "1-4",
            "points": None,
            "person_points": None,
            "due_date": "2027-01-10",
            "praise_action": "",
            "description": "槽車卸料巡檢時發現作業人員未依規定配戴耐酸鹼手套與護目鏡，現場已立即口頭提醒補戴。",
            "photos": [],
            "audio": None,
            "status": "open",
            "close_note": "",
            "close_photo": "",
            "closed_by": "",
            "closed_at_tw": "",
            "record_date_tw": "2027-01-08",
            "created_at_tw": "2027-01-08 09:15:22",
        },
        {
            "id": 102,
            "seq": 102,
            "record_no": "INSP-20270107-003",
            "type": "strength",
            "inspector": "俊翰",
            "location": "68區",
            "target_person": "原暢",
            "category": "工安環保",
            "severity": "",
            "item_code": "P-9",
            "points": 5,
            "person_points": {"原暢": 5},
            "due_date": "",
            "praise_action": "早會公開表揚",
            "description": "入料前主動察覺槽車法蘭接頭微滲，第一時間停機圍堵並通報處理，成功攔截潛在洩漏風險。",
            "photos": [],
            "audio": None,
            "status": "open",
            "close_note": "",
            "close_photo": "",
            "closed_by": "",
            "closed_at_tw": "",
            "record_date_tw": "2027-01-07",
            "created_at_tw": "2027-01-07 14:20:10",
        },
        {
            "id": 103,
            "seq": 103,
            "record_no": "INSP-20270105-002",
            "type": "deficiency",
            "inspector": "彥志",
            "location": "倉儲區",
            "target_person": "",
            "category": "5S整理整頓",
            "severity": "一般",
            "item_code": "4-1",
            "points": None,
            "person_points": None,
            "due_date": "2027-01-06",
            "praise_action": "",
            "description": "主走道旁堆放空棧板超出黃色定位線，影響堆高機轉彎動線。",
            "photos": [],
            "audio": None,
            "status": "closed",
            "close_note": "已將空棧板全數移回指定棧板區並重劃整理完成，現場複查動線淨空。",
            "close_photo": "",
            "closed_by": "俊翰",
            "closed_at_tw": "2027-01-05 16:40:00",
            "record_date_tw": "2027-01-05",
            "created_at_tw": "2027-01-05 10:05:11",
        },
    ],
}

MOCK_MY_RECORDS = {
    "ok": True,
    "serverTimeMs": 1798624800000,
    "year": 2027,
    "available_years": [2027, 2026],
    "is_default_password": True,
    "staff": {
        "name": "俊翰",
        "emp_id": "C0704",
        "role": "leader",
        "locations": ["地磅區", "68區"],
    },
    "summary": {
        "base_points": 90,
        "max_points": 0,
        "def_count": 1,
        "str_count": 2,
        "deduct": -2,
        "bonus": 7,
        "current_points": 95,
    },
    "records": [
        {
            "id": 201,
            "record_no": "INSP-20270112-001",
            "type": "strength",
            "location": "68區",
            "category": "工安環保",
            "severity": "",
            "item_code": "P-9",
            "my_points": 5,
            "is_shared": False,
            "due_date": "",
            "praise_action": "早會公開表揚",
            "description": "帶領班組即時完成槽車卸料異常處置與緊急圍堵，避免化學品外洩擴大。",
            "photos": [],
            "status": "open",
            "close_note": "",
            "close_photo": "",
            "closed_by": "",
            "closed_at_tw": "",
            "record_date_tw": "2027-01-12",
            "created_at_tw": "2027-01-12 10:30:00",
        },
        {
            "id": 202,
            "record_no": "INSP-20270108-004",
            "type": "strength",
            "location": "地磅區",
            "category": "服務態度與紀律",
            "severity": "",
            "item_code": "P-3",
            "my_points": 2,
            "is_shared": False,
            "due_date": "",
            "praise_action": "納入月度績效加分",
            "description": "主動跨區協助倉儲區高峰期出貨調度與司機引導，大幅縮短排隊時間。",
            "photos": [],
            "status": "open",
            "close_note": "",
            "close_photo": "",
            "closed_by": "",
            "closed_at_tw": "",
            "record_date_tw": "2027-01-08",
            "created_at_tw": "2027-01-08 15:10:00",
        },
        {
            "id": 203,
            "record_no": "INSP-20270104-002",
            "type": "deficiency",
            "location": "地磅區",
            "category": "5S整理整頓",
            "severity": "一般",
            "item_code": "4-1",
            "my_points": -2,
            "is_shared": True,
            "due_date": "2027-01-05",
            "praise_action": "",
            "description": "走道旁空棧板暫放超出定位線，已立即整理歸位並複查結案。",
            "photos": [],
            "status": "closed",
            "close_note": "已移回指定棧板區並完成複查。",
            "close_photo": "",
            "closed_by": "俊翰",
            "closed_at_tw": "2027-01-04 16:20:00",
            "record_date_tw": "2027-01-04",
            "created_at_tw": "2027-01-04 09:05:00",
        },
    ],
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def log_message(self, format, *args):
        pass


def start_local_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def setup_routes(page):
    def handle_api(route):
        url = route.request.url
        if "/api/options" in url:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_OPTIONS, ensure_ascii=False))
        elif "/api/records" in url:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_RECORDS, ensure_ascii=False))
        elif "/api/auth" in url:
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({"ok": True, "role": "leader", "name": "俊翰", "display_name": "俊翰", "alias": ""}, ensure_ascii=False),
            )
        elif "/api/my-records" in url:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_MY_RECORDS, ensure_ascii=False))
        else:
            route.continue_()

    page.route("**/api/**", handle_api)


def main():
    httpd, port = start_local_server()
    base_url = f"http://127.0.0.1:{port}/index.html"
    print(f"Local mock server on {base_url}")

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        page = context.new_page()
        setup_routes(page)

        page.goto(base_url, wait_until="networkidle")
        page.wait_for_timeout(600)

        # 1. 登入首頁（切換至「組長登入」頁籤）
        page.click("#gateTab-leader")
        page.wait_for_timeout(300)
        page.fill("#gateLeaderPwd", "1234")
        page.screenshot(path=os.path.join(OUT_DIR, "01_login_gate.png"))
        print("Saved 01_login_gate.png")

        # 執行組長登入
        page.click("#btnGateLeaderSubmit")
        page.wait_for_timeout(700)

        # 2. 新增缺失記錄（上段：區域、人員、分類、標準項目快選）
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#locationChips button:has-text('地磅區')")
        page.wait_for_timeout(200)
        page.click("#standardItemChips button:has-text('1-4')")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "02_add_deficiency_top.png"))
        print("Saved 02_add_deficiency_top.png")

        # 3. 新增缺失記錄（下段：語音輸入、拍照、等級與送出）
        page.evaluate("window.scrollTo(0, 560)")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "03_add_deficiency_bottom.png"))
        print("Saved 03_add_deficiency_bottom.png")

        # 4. 優點表揚與 10 項配套加點 (P-1~P-10)
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#typeStrength")
        page.wait_for_timeout(300)
        page.click("#bonusTypeChips button:has-text('P-9')")
        page.wait_for_timeout(200)
        page.evaluate("document.getElementById('strengthSection').scrollIntoView({behavior:'instant', block:'start'})")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "04_add_strength_bonus.png"))
        print("Saved 04_add_strength_bonus.png")

        # 5. 記錄清單與結案分頁
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#tabBtnList")
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT_DIR, "05_records_list.png"))
        print("Saved 05_records_list.png")

        # 6. 缺失改善結案彈窗
        page.click("#recordsList button:has-text('結案')")
        page.wait_for_timeout(300)
        page.fill("#closeNoteInput", "現場已補戴耐酸鹼手套與護目鏡，並完成安全宣導與複查確認。")
        page.screenshot(path=os.path.join(OUT_DIR, "06_close_modal.png"))
        print("Saved 06_close_modal.png")
        page.click("#closeModal button:has-text('取消')")
        page.wait_for_timeout(200)

        # 7. 區域保管人設定分頁
        page.click("#tabBtnPoints")
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT_DIR, "07_custodians_setting.png"))
        print("Saved 07_custodians_setting.png")

        # 8. 組長自行修改密碼／代號彈窗
        page.click("#btnLeaderLogin")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(OUT_DIR, "08_leader_pwd_alias.png"))
        print("Saved 08_leader_pwd_alias.png")
        page.click("#leaderModal button:has-text('取消')")
        page.wait_for_timeout(200)

        # 9. 個人年度查詢（組長或同仁查詢本人年度明細）
        page.click("#btnMyRecords")
        page.wait_for_timeout(250)
        page.fill("#myEmpIdInput", "C0704")
        page.fill("#myPwdInput", "C0704")
        page.click("#btnMyRecSubmit")
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(OUT_DIR, "09_my_records_query.png"))
        print("Saved 09_my_records_query.png")

        # 10. 手機版實機畫面 (390x844)
        m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        m_page = m_ctx.new_page()
        setup_routes(m_page)
        m_page.goto(base_url, wait_until="networkidle")
        m_page.wait_for_timeout(500)
        m_page.click("#gateTab-leader")
        m_page.fill("#gateLeaderPwd", "1234")
        m_page.click("#btnGateLeaderSubmit")
        m_page.wait_for_timeout(600)
        m_page.evaluate("document.getElementById('pwa-install-banner')?.classList.remove('hidden')")
        m_page.wait_for_timeout(200)
        m_page.screenshot(path=os.path.join(OUT_DIR, "10_pwa_mobile_view.png"))
        print("Saved 10_pwa_mobile_view.png")

        browser.close()
    httpd.shutdown()
    print("All 10 screenshots captured successfully!")


if __name__ == "__main__":
    main()
