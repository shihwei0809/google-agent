"""2027 鴻勝化學家庭日｜1080p 官方宣傳與操作教學影片一鍵合成腳本
完全依照正式站家庭日時間軸排序 18 支 Veo 3.1 影片，自動生成台灣國語旁白 (edge-tts)、
高質感圓角時段標與字幕疊層 (Pillow PNG)、片尾真實可掃描 QR Code 與輕快出遊風 BGM。
"""

from __future__ import annotations

import asyncio
import math
import ssl
import struct
import subprocess
import sys
import wave
from pathlib import Path

try:
    import truststore
    truststore.inject_into_ssl()
except Exception:
    pass

import edge_tts
import qrcode
from PIL import Image, ImageDraw, ImageFont

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
CLIPS_DIR = BASE_DIR / "flow_clips"
WORK_DIR = BASE_DIR / "_video_build"
AUDIO_DIR = WORK_DIR / "audio"
OVERLAY_DIR = WORK_DIR / "overlays"
SEG_DIR = WORK_DIR / "segments"
OUT_MP4 = BASE_DIR / "2027鴻勝化學家庭日_官方宣傳教學影片_1080p.mp4"

EVENT_URL = "https://event-checkin-system.pages.dev/"
VOICE_NAME = "zh-TW-HsiaoChenNeural"
VOICE_RATE = "+26%"
CUSTOM_BGM_PATH = WORK_DIR / "bgm_flowmusic.mp3"
XFADE_SEC = 0.35

FONT_BOLD = Path(r"C:\Windows\Fonts\msjhbd.ttc")
FONT_REG = Path(r"C:\Windows\Fonts\msjh.ttc")

# 依正式站家庭日時間軸重排之 18 鏡清單（精簡俐落台詞，配合 24fps 原速絲滑播放）
TIMELINE = [
    {
        "idx": 1,
        "clip": "v01_陽光草地開場.mp4",
        "badge": "2027 鴻勝化學家庭日",
        "badge_color": (15, 118, 110),
        "title": "2027/01/16（六）09:30 竹子坑－文山休閒農場",
        "sub": "各位鴻勝化學的夥伴與家人們，2027 家庭日就要熱鬧登場囉！",
        "vo": "各位鴻勝化學的夥伴與家人們，二〇二七家庭日，一月十六號星期六熱鬧登場！",
    },
    {
        "idx": 2,
        "clip": "v13_行前裝備Check長褲球鞋防蚊.mp4",
        "badge": "行前裝備 Check",
        "badge_color": (217, 119, 6),
        "title": "戶外草地活動：請穿長褲、球鞋，並攜帶防蚊用品",
        "sub": "出發前記得幫大人小孩準備長褲、球鞋與防蚊用品喔！",
        "vo": "出發前裝備檢查！戶外農場活動，請大家穿著長褲、球鞋，並記得帶防蚊用品喔！",
    },
    {
        "idx": 3,
        "clip": "v06_車內導航出發.mp4",
        "badge": "出發導航 ｜ Step 1",
        "badge_color": (15, 118, 110),
        "title": "打開活動網址 ➔ 一鍵開啟 Google Maps 導航直達農場",
        "sub": "免下載 App，點一下「開啟 Google Maps 導航」直接帶路！",
        "vo": "上車先開活動網址，點一下開啟 Google Maps 導航，一鍵帶你直達文山休閒農場！",
    },
    {
        "idx": 4,
        "clip": "v02_農場入口迎接.mp4",
        "badge": "09:30 準時集合報到",
        "badge_color": (15, 118, 110),
        "title": "臺中市大里區健民里健東路 123 號・文山休閒農場",
        "sub": "早上 09:30 準時抵達文山休閒農場，開啟歡樂的一天！",
        "vo": "早上九點半準時在台中大里文山休閒農場集合，歡迎所有鴻勝家人一起同樂！",
    },
    {
        "idx": 5,
        "clip": "v07_員工報到眷屬休息.mp4",
        "badge": "數位報到 ｜ Step 2",
        "badge_color": (15, 118, 110),
        "title": "由員工本人代表報到，眷屬可先至休息區輕鬆等候",
        "sub": "輸入工號或姓名即可查詢，系統自動遮罩保護個資！",
        "vo": "現場由員工本人代表報到，家人先到休息區等候，輸入工號或姓名就能秒查！",
    },
    {
        "idx": 6,
        "clip": "v08_亮出憑證三秒通關.mp4",
        "badge": "數位報到 ｜ Step 3",
        "badge_color": (15, 118, 110),
        "title": "勾選實到眷屬人數 ➔ 出示 QR Code 與組別三秒通關",
        "sub": "亮出專屬數位憑證與組別號碼，現場核對三秒完成！",
        "vo": "勾選實到眷屬人數按下確認，出示專屬 QR Code 與組別，三秒鐘輕鬆通關！",
    },
    {
        "idx": 7,
        "clip": "v09_手動補簽協助.mp4",
        "badge": "貼心小提醒",
        "badge_color": (217, 119, 6),
        "title": "不在名單內免緊張 ➔ 點下方「手動填寫部門＋姓名補簽」",
        "sub": "查無資料也能一鍵手動補簽，順暢報到不卡關！",
        "vo": "如果查不到名單別緊張，點下方手動填寫部門與姓名補簽，一樣順暢報到！",
    },
    {
        "idx": 8,
        "clip": "v10_查看分組行程.mp4",
        "badge": "分組行程 ｜ Step 4",
        "badge_color": (15, 118, 110),
        "title": "「並排總表 / 時間軸」自由切換・報到後自動標出您的組別",
        "sub": "白底是全體共同行程，黃底是分流時段，再也不怕跑錯場！",
        "vo": "往下滑可切換並排總表與時間軸，系統會自動標出您的組別，再也不怕跑錯場！",
    },
    {
        "idx": 9,
        "clip": "v03_竹筒飯DIY與堆土窯.mp4",
        "badge": "09:30–10:30 ｜ 全體體驗",
        "badge_color": (15, 118, 110),
        "title": "09:30 竹筒飯 DIY ➔ 10:00 堆土窯（5人備料 / 5人堆窯生火）",
        "sub": "親子動手裝填竹筒飯，接著全組分工堆土窯生火！",
        "vo": "九點半全體一起做竹筒飯 DIY，十點鐘五人備料、五人堆土窯生火，超好玩！",
    },
    {
        "idx": 10,
        "clip": "v11_上午分流DIY與遊園導覽.mp4",
        "badge": "10:30–11:20 ｜ 上午分流",
        "badge_color": (217, 119, 6),
        "title": "第 1～10 組：多肉＆陀螺 DIY ｜ 第 11～19 組：遊園導覽",
        "sub": "十點半兩大組別錯開玩，不擁擠、體驗最舒服！",
        "vo": "十點半上午分流！一到十組先做多肉跟陀螺 DIY，十一到十九組參加遊園導覽！",
    },
    {
        "idx": 11,
        "clip": "v04_多肉陶盆與陀螺彩繪.mp4",
        "badge": "10:30–12:00 ｜ 手作與封窯",
        "badge_color": (15, 118, 110),
        "title": "每組多肉陶盆 5 份 ＋ 陀螺彩繪 5 份 ｜ 11:20 全體集合封窯",
        "sub": "打造專屬多肉盆栽與彩繪陀螺，11:20 記得全體回來封窯！",
        "vo": "每組都有多肉陶盆跟陀螺彩繪各五份，十一點二十全體記得一起回來封窯喔！",
    },
    {
        "idx": 12,
        "clip": "v17_夕陽草地大合照.mp4",
        "badge": "12:00–13:00 ｜ 合照與午餐",
        "badge_color": (15, 118, 110),
        "title": "12:00 全體大合照留下美好回憶 ➔ 12:10 竹筒飯風味午餐",
        "sub": "中午 12:00 全體拍大合照，接著享用香噴噴竹筒飯風味餐！",
        "vo": "中午十二點全體大合照留念，十二點十分準時開飯，享用香噴噴竹筒飯風味餐！",
    },
    {
        "idx": 13,
        "clip": "v12_下午開窯時刻.mp4",
        "badge": "13:00–14:20 ｜ 下午分流",
        "badge_color": (217, 119, 6),
        "title": "13:00（1~10開窯 / 11~19 DIY）➔ 13:40（1~10導覽 / 11~19開窯）",
        "sub": "下午一點起依封窯順序輪流開窯，DIY 與遊園導覽接力玩！",
        "vo": "下午一點起，一到十組先開窯再導覽；十一到十九組先做 DIY、一點四十再開窯！",
    },
    {
        "idx": 14,
        "clip": "v05_開窯品嘗土窯美食.mp4",
        "badge": "14:20–15:00 ｜ 全體共享",
        "badge_color": (15, 118, 110),
        "title": "14:20 驚喜開窯・全體一起品嘗熱騰騰的土窯美食！",
        "sub": "烤地瓜、土窯雞香氣四溢，全家共享最滿足的午後時光！",
        "vo": "兩點二十全體一起大口品嘗熱騰騰的烤地瓜跟土窯雞，享受最滿足的午後時光！",
    },
    {
        "idx": 15,
        "clip": "v14_環保小尖兵撕膜疊杯回收.mp4",
        "badge": "安全與環保提醒",
        "badge_color": (217, 119, 6),
        "title": "土窯高溫請留意防燙 ｜ 手搖杯請撕膜、疊杯投入資源回收桶",
        "sub": "照看好小朋友遠離高溫窯爐，隨手分類當最棒環保小尖兵！",
        "vo": "窯爐高溫請留意防燙！手搖杯喝完請撕膜、疊好杯子投入回收桶，一起愛護環境！",
    },
    {
        "idx": 16,
        "clip": "v15_現場HR服務台.mp4",
        "badge": "現場即時協助",
        "badge_color": (234, 88, 12),
        "title": "園區內有任何問題 ➔ 點手機底部橘色「現場 HR 服務台」一鍵聯繫",
        "sub": "找不到集合點或臨時有狀況，一鍵撥號找主辦夥伴協助！",
        "vo": "園區內有任何問題，點手機底部橘色的現場 HR 服務台按鈕，就能一鍵找到主辦夥伴！",
    },
    {
        "idx": 17,
        "clip": "v16_賦歸回程車上填寫滿意度.mp4",
        "badge": "15:00 快樂賦歸",
        "badge_color": (15, 118, 110),
        "title": "15:00 返家記得檢查隨身物品 ｜ 同網址 30 秒填滿意度問卷",
        "sub": "回程路上打開同一個網址，給我們寶貴回饋讓下次更好玩！",
        "vo": "下午三點返家前記得檢查隨身物品，回程打開同一個網址，三十秒填滿意度問卷喔！",
    },
    {
        "idx": 18,
        "clip": "v18_片尾封底純淨海報背景.mp4",
        "badge": "END_CARD",
        "badge_color": (15, 118, 110),
        "title": "2027 鴻勝化學家庭日",
        "sub": "現在就掃碼收藏活動網址，1/16（六）09:30 文山休閒農場不見不散！",
        "vo": "現在就掃碼收藏活動網址！一月十六號早上九點半，文山休閒農場，我們不見不散！",
    },
]


def load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    path = FONT_BOLD if bold else FONT_REG
    if not path.exists():
        path = FONT_REG
    return ImageFont.truetype(str(path), size=size)


def run_cmd(cmd: list[str], desc: str = ""):
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        raise RuntimeError(f"指令失敗 ({desc}):\n{' '.join(cmd)}\n{res.stderr[-1500:]}")
    return res.stdout


def probe_duration(path: Path) -> float:
    out = run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        f"ffprobe {path.name}",
    )
    return float(out.strip())


def probe_video_duration(path: Path) -> float:
    out = run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        f"ffprobe v:0 {path.name}",
    )
    return float(out.strip())


async def gen_all_tts():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    try:
        import edge_tts.communicate as _ec
        if hasattr(ssl, "enum_certificates") and hasattr(_ec, "_SSL_CTX"):
            pem_chunks = []
            for store in ("ROOT", "CA"):
                for cert, enc, _trust in ssl.enum_certificates(store):
                    if enc == "x509_asn":
                        pem_chunks.append(ssl.DER_cert_to_PEM_cert(cert))
            if pem_chunks:
                _ec._SSL_CTX.load_verify_locations(cadata="\n".join(pem_chunks))
            if hasattr(ssl, "VERIFY_X509_STRICT"):
                _ec._SSL_CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT
    except Exception:
        pass
    for item in TIMELINE:
        mp3 = AUDIO_DIR / f"vo_{item['idx']:02d}.mp3"
        if mp3.exists() and mp3.stat().st_size > 1000:
            continue
        last_err = None
        for attempt in range(1, 5):
            try:
                comm = edge_tts.Communicate(item["vo"], VOICE_NAME, rate=VOICE_RATE, receive_timeout=30)
                await comm.save(str(mp3))
                if mp3.exists() and mp3.stat().st_size > 1000:
                    print(f"[TTS] ✅ {mp3.name}", flush=True)
                    last_err = None
                    break
            except Exception as e:
                last_err = e
                print(f"[TTS] ⚠️ {mp3.name} 第 {attempt} 次失敗 ({e})，重試中...", flush=True)
                await asyncio.sleep(1.5)
        if last_err:
            raise last_err


def draw_rounded_box(draw: ImageDraw.ImageDraw, xy, radius: int, fill, outline=None, width: int = 1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def build_overlay_png(item: dict, out_png: Path):
    W, H = 1920, 1080
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if item["badge"] == "END_CARD":
        # 半透明柔暗漸層讓卡片與文字清晰
        draw.rectangle([0, 0, W, H], fill=(10, 35, 34, 105))
        # 中央高質感白底卡片
        card_w, card_h = 1160, 760
        cx0 = (W - card_w) // 2
        cy0 = (H - card_h) // 2 - 20
        draw_rounded_box(draw, [cx0, cy0, cx0 + card_w, cy0 + card_h], 36, fill=(255, 255, 255, 242), outline=(15, 118, 110, 255), width=5)

        f_comp = load_font(30, True)
        f_main = load_font(62, True)
        f_info = load_font(34, True)
        f_cta = load_font(30, True)
        f_url = load_font(26, False)

        # 頂部公司小標
        comp_txt = "鴻勝化學科技股份有限公司"
        bbox = draw.textbbox((0, 0), comp_txt, font=f_comp)
        draw.text(((W - (bbox[2] - bbox[0])) // 2, cy0 + 44), comp_txt, font=f_comp, fill=(15, 118, 110, 255))

        # 主標題
        main_txt = "2027 鴻勝化學家庭日"
        bbox = draw.textbbox((0, 0), main_txt, font=f_main)
        draw.text(((W - (bbox[2] - bbox[0])) // 2, cy0 + 92), main_txt, font=f_main, fill=(15, 23, 42, 255))

        # 日期地點膠囊
        info_txt = "2027/01/16（六）09:30 ｜ 台中大里・竹子坑－文山休閒農場"
        bbox = draw.textbbox((0, 0), info_txt, font=f_info)
        pw = (bbox[2] - bbox[0]) + 64
        px0 = (W - pw) // 2
        draw_rounded_box(draw, [px0, cy0 + 186, px0 + pw, cy0 + 248], 31, fill=(240, 253, 250, 255), outline=(15, 118, 110, 180), width=2)
        draw.text(((W - (bbox[2] - bbox[0])) // 2, cy0 + 196), info_txt, font=f_info, fill=(15, 118, 110, 255))

        # 真實可掃描 QR Code
        qr = qrcode.QRCode(version=2, error_correction=qrcode.constants.ERROR_CORRECT_H, box_size=10, border=2)
        qr.add_data(EVENT_URL)
        qr.make(fit=True)
        qr_img = qr.make_image(fill_color="#0f172a", back_color="#ffffff").convert("RGBA")
        qr_size = 320
        qr_img = qr_img.resize((qr_size, qr_size), Image.Resampling.NEAREST)
        qx = (W - qr_size) // 2
        qy = cy0 + 278
        draw_rounded_box(draw, [qx - 14, qy - 14, qx + qr_size + 14, qy + qr_size + 14], 22, fill=(255, 255, 255, 255), outline=(203, 213, 225, 255), width=3)
        img.paste(qr_img, (qx, qy), qr_img)

        cta_txt = "立即掃碼收藏活動網址・當天 3 秒完成報到！"
        bbox = draw.textbbox((0, 0), cta_txt, font=f_cta)
        draw.text(((W - (bbox[2] - bbox[0])) // 2, qy + qr_size + 28), cta_txt, font=f_cta, fill=(217, 119, 6, 255))

        bbox = draw.textbbox((0, 0), EVENT_URL, font=f_url)
        draw.text(((W - (bbox[2] - bbox[0])) // 2, qy + qr_size + 74), EVENT_URL, font=f_url, fill=(71, 85, 105, 255))

        img.save(out_png)
        return

    # 一般分鏡：左上角時段標籤 ＋ 上方重點副條 ＋ 底部電影字幕條
    f_badge = load_font(32, True)
    f_title = load_font(32, True)
    f_sub = load_font(40, True)

    # 左上角膠囊
    badge_txt = f"  {item['badge']}  "
    b_box = draw.textbbox((0, 0), badge_txt, font=f_badge)
    bw = (b_box[2] - b_box[0]) + 32
    bh = 60
    r, g, b = item["badge_color"]
    draw_rounded_box(draw, [56, 44, 56 + bw, 44 + bh], 18, fill=(r, g, b, 235), outline=(255, 255, 255, 200), width=2)
    draw.text((56 + 16, 44 + 10), badge_txt, font=f_badge, fill=(255, 255, 255, 255))

    # 膠囊右側半透明重點資訊條
    title_txt = item["title"]
    t_box = draw.textbbox((0, 0), title_txt, font=f_title)
    tw = (t_box[2] - t_box[0]) + 44
    tx0 = 56 + bw + 14
    if tx0 + tw < W - 56:
        draw_rounded_box(draw, [tx0, 44, tx0 + tw, 44 + bh], 18, fill=(15, 23, 42, 185), outline=(255, 255, 255, 90), width=1)
        draw.text((tx0 + 22, 44 + 11), title_txt, font=f_title, fill=(255, 255, 255, 255))
    else:
        # 放第二行避免超出右邊界
        draw_rounded_box(draw, [56, 114, 56 + tw, 114 + 54], 15, fill=(15, 23, 42, 185), outline=(255, 255, 255, 90), width=1)
        draw.text((56 + 22, 114 + 9), title_txt, font=f_title, fill=(255, 255, 255, 255))

    # 底部字幕條（半透明漸層背板＋居中大白字）
    sub_txt = item["sub"]
    s_box = draw.textbbox((0, 0), sub_txt, font=f_sub)
    sw = s_box[2] - s_box[0]
    sh = s_box[3] - s_box[1]
    pad_x, pad_y = 48, 22
    bx0 = max(60, (W - sw) // 2 - pad_x)
    bx1 = min(W - 60, (W + sw) // 2 + pad_x)
    by1 = H - 46
    by0 = by1 - sh - pad_y * 2
    draw_rounded_box(draw, [bx0, by0, bx1, by1], 22, fill=(15, 23, 42, 196), outline=(255, 255, 255, 70), width=1)
    # 陰影＋主字
    tx = (W - sw) // 2
    ty = by0 + pad_y - 3
    draw.text((tx + 2, ty + 2), sub_txt, font=f_sub, fill=(0, 0, 0, 180))
    draw.text((tx, ty), sub_txt, font=f_sub, fill=(255, 255, 255, 255))

    img.save(out_png)


def generate_soft_bgm(wav_path: Path, total_sec: float):
    """生成溫暖輕快的無版權純音樂出遊風和弦 BGM（C - G - Am - F 分解和弦）"""
    sr = 44100
    n_samples = int((total_sec + 2.0) * sr)
    chords = [
        [261.63, 329.63, 392.00, 523.25],  # C
        [196.00, 293.66, 392.00, 493.88],  # G
        [220.00, 261.63, 329.63, 440.00],  # Am
        [174.61, 261.63, 349.23, 440.00],  # F
    ]
    beat_sec = 0.50  # 120 BPM
    buf = bytearray()
    fade_out_start = max(0.0, total_sec - 2.5)

    for i in range(n_samples):
        t = i / sr
        bar_idx = int(t // (beat_sec * 4)) % len(chords)
        beat_in_bar = (t % (beat_sec * 4)) / beat_sec
        note_idx = int(beat_in_bar) % 4
        local_t = (t % beat_sec)

        chord = chords[bar_idx]
        # 柔和分解和弦 + 溫暖底層 Pad
        arp_env = math.exp(-local_t * 4.5) * min(1.0, local_t / 0.015)
        f_arp = chord[note_idx]
        val = 0.35 * arp_env * (math.sin(2 * math.pi * f_arp * t) + 0.25 * math.sin(4 * math.pi * f_arp * t))
        # 溫柔長音底墊
        pad = sum(math.sin(2 * math.pi * f * 0.5 * t) for f in chord[:3]) / 3.0
        val += 0.18 * pad

        # 淡入淡出
        if t < 1.0:
            val *= t
        elif t > fade_out_start:
            val *= max(0.0, 1.0 - (t - fade_out_start) / 2.5)

        sample = max(-32767, min(32767, int(val * 32767 * 0.32)))
        buf += struct.pack("<h", sample)

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(buf)


def build_segments() -> list[tuple[Path, float]]:
    OVERLAY_DIR.mkdir(parents=True, exist_ok=True)
    SEG_DIR.mkdir(parents=True, exist_ok=True)
    built = []

    for item in TIMELINE:
        idx = item["idx"]
        src_mp4 = CLIPS_DIR / item["clip"]
        vo_mp3 = AUDIO_DIR / f"vo_{idx:02d}.mp3"
        ov_png = OVERLAY_DIR / f"ov_{idx:02d}.png"
        seg_mp4 = SEG_DIR / f"seg_{idx:02d}.mp4"

        if not src_mp4.exists():
            raise FileNotFoundError(f"缺少影片：{src_mp4}")

        build_overlay_png(item, ov_png)
        vid_dur = probe_duration(src_mp4)
        vo_dur = probe_duration(vo_mp3)
        # 徹底消除結尾定格：不加 tpad 靜止幀，影片從頭動到尾（並預留 0.35s 供 xfade 柔順轉場重疊）
        target_dur = max(vid_dur, vo_dur + 0.45)
        if idx == 18:
            target_dur = max(7.2, vo_dur + 1.0)
        pts_factor = target_dur / max(0.1, vid_dur)
        # 安全限制：最高放慢至 1.38x，確保完整播完旁白且影片從頭動到尾零定格
        if idx != 18 and pts_factor > 1.38:
            pts_factor = 1.38
            target_dur = vid_dur * pts_factor

        # 維持原生 24fps + 1080p + 疊加透明 PNG + 旁白 (無 tpad 停頓)
        fc = (
            f"[0:v]scale=1920:1080:force_original_aspect_ratio=increase,"
            f"crop=1920:1080,setpts={pts_factor:.5f}*PTS,fps=24,format=rgba[bg];"
            f"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[vout];"
            f"[2:a]adelay=150|150,apad=whole_dur={target_dur:.3f},volume=1.18[aout]"
        )
        run_cmd(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(src_mp4),
                "-i",
                str(ov_png),
                "-i",
                str(vo_mp3),
                "-filter_complex",
                fc,
                "-map",
                "[vout]",
                "-map",
                "[aout]",
                "-t",
                f"{target_dur:.3f}",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "22",
                "-c:a",
                "aac",
                "-ar",
                "44100",
                "-ac",
                "2",
                "-b:a",
                "192k",
                str(seg_mp4),
            ],
            f"segment {idx:02d}",
        )
        actual_dur = probe_video_duration(seg_mp4)
        print(f"[SEG {idx:02d}/18] ✅ {item['clip']} → {actual_dur:.2f}s (VO={vo_dur:.2f}s, pts={pts_factor:.2f}x, 零定格)", flush=True)
        built.append((seg_mp4, actual_dur))
    return built


def main():
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    print("=== Step 1: 生成 18 鏡台灣國語旁白 (edge-tts) ===", flush=True)
    asyncio.run(gen_all_tts())

    print("=== Step 2: 依家庭日真實行程順序合成 18 段 1080p 含字幕與 QR 疊層 ===", flush=True)
    segments = build_segments()
    total_dur = sum(d for _, d in segments)
    print(f"總計 18 鏡，預估總片長：{total_dur:.1f} 秒（{total_dur/60:.2f} 分鐘）", flush=True)

    print("=== Step 3: 使用 0.35s 柔順交叉淡化 (xfade) 串接全片並混入 BGM ===", flush=True)
    merged_vo_mp4 = WORK_DIR / "merged_vo.mp4"
    # 建構 xfade + acrossfade 濾鏡鏈，消除所有段落硬切與停頓感
    ff_inputs = []
    for p, _ in segments:
        ff_inputs += ["-i", str(p)]
    v_filters = []
    a_filters = []
    cur_v = "[0:v]"
    cur_a = "[0:a]"
    offset = segments[0][1] - XFADE_SEC
    for i in range(1, len(segments)):
        next_v = f"[{i}:v]"
        next_a = f"[{i}:a]"
        out_v = f"[vx{i}]" if i < len(segments) - 1 else "[vout]"
        out_a = f"[ax{i}]" if i < len(segments) - 1 else "[aout]"
        v_filters.append(f"{cur_v}{next_v}xfade=transition=fade:duration={XFADE_SEC:.2f}:offset={offset:.3f}{out_v}")
        a_filters.append(f"{cur_a}{next_a}acrossfade=d={XFADE_SEC:.2f}:c1=tri:c2=tri{out_a}")
        cur_v = out_v
        cur_a = out_a
        offset += segments[i][1] - XFADE_SEC

    fc_merge = ";".join(v_filters + a_filters)
    run_cmd(
        [
            "ffmpeg",
            "-y",
            *ff_inputs,
            "-filter_complex",
            fc_merge,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "21",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "192k",
            str(merged_vo_mp4),
        ],
        "xfade merge segments",
    )

    merged_dur = probe_duration(merged_vo_mp4)
    if CUSTOM_BGM_PATH.exists() and CUSTOM_BGM_PATH.stat().st_size > 10000:
        bgm_source = CUSTOM_BGM_PATH
        bgm_vol = "0.18"
        print(f"[BGM] 🎵 使用 FlowMusic 自訂輕音樂：{bgm_source.name}", flush=True)
    else:
        bgm_source = WORK_DIR / "bgm_warm.wav"
        generate_soft_bgm(bgm_source, merged_dur)
        bgm_vol = "0.22"

    fade_start = max(0.0, merged_dur - 2.5)
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(merged_vo_mp4),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm_source),
            "-filter_complex",
            f"[0:a]volume=1.0[vo];[1:a]atrim=0:{merged_dur:.3f},afade=t=in:st=0:d=1.2,afade=t=out:st={fade_start:.3f}:d=2.5,volume={bgm_vol}[bgm];[vo][bgm]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[aout]",
            "-map",
            "0:v",
            "-map",
            "[aout]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(OUT_MP4),
        ],
        "mix bgm",
    )

    final_dur = probe_duration(OUT_MP4)
    print(f"\n🎉 正式宣傳影片合成完成：{OUT_MP4}", flush=True)
    print(f"   片長：{final_dur:.1f} 秒 ｜ 大小：{OUT_MP4.stat().st_size / (1024*1024):.2f} MB", flush=True)


if __name__ == "__main__":
    main()
