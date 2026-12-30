"""自動產出「優缺失巡檢記錄系統_組長操作演示影片.mp4」（1920x1080 Full HD + 台灣國語 Edge-TTS 配音 + 同步字幕）"""
import os
import json
import asyncio
import subprocess
import textwrap
from PIL import Image, ImageDraw, ImageFont
import edge_tts

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SHOT_DIR = os.path.join(BASE_DIR, "_manual_assets", "screenshots")
WORK_DIR = os.path.join(BASE_DIR, "_manual_assets", "video_build")
AUDIO_DIR = os.path.join(WORK_DIR, "audio")
FRAME_DIR = os.path.join(WORK_DIR, "frames")
SEG_DIR = os.path.join(WORK_DIR, "segments")
OUT_VIDEO = os.path.join(BASE_DIR, "優缺失巡檢記錄系統_組長操作演示影片.mp4")
VOICE_JOBS_JSON = os.path.join(BASE_DIR, "_manual_assets", "leader_demo_voice_jobs.json")

for d in [WORK_DIR, AUDIO_DIR, FRAME_DIR, SEG_DIR]:
    os.makedirs(d, exist_ok=True)

W, H = 1920, 1080
FONT_BOLD = r"C:\Windows\Fonts\msjhbd.ttc"
FONT_REG = r"C:\Windows\Fonts\msjh.ttc"
VOICE_NAME = "zh-TW-HsiaoChenNeural"

SCENES = [
    {
        "id": "00_intro",
        "kind": "cover",
        "step": "WELCOME",
        "title": "優缺失巡檢記錄系統 v1.8.1",
        "subtitle": "組長專屬實務操作演示教學",
        "narration": "歡迎收看優缺失巡檢記錄系統，組長操作教學影片。接下來三分鐘，帶您快速上手登入、缺失填報、配套加點、改善結案，以及個人年度點數查詢。",
        "caption": "歡迎收看《優缺失巡檢記錄系統 v1.8.1》組長實務操作教學演示！",
    },
    {
        "id": "01_login",
        "kind": "slide",
        "shot": "01_login_gate.png",
        "step": "STEP 01 / 10",
        "title": "統一登入入口與組長登入",
        "narration": "第一步，打開系統網址後，所有人會先看到統一登入首頁。一般同仁輸入工號只會看到自己的查詢畫面；組長請切換到中間的組長登入頁籤，選擇自己的姓名或代號，輸入密碼即可進入完整巡檢介面。",
        "caption": "開啟網址後切換至「組長登入」，選取組長帳號並輸入密碼（預設 1234）即可進入完整作業系統。",
        "box": (0.31, 0.30, 0.69, 0.78),
    },
    {
        "id": "02_def_top",
        "kind": "slide",
        "shot": "02_add_deficiency_top.png",
        "step": "STEP 02 / 10",
        "title": "現場缺失填報：選區自動帶入保管人",
        "narration": "進入新增表單後，點選發生缺失的區域，系統會自動帶出該區的所有保管人；若當天有同仁休假，點一下名字就能取消，避免誤扣。接著點選分類與標準缺失條款，就會自動帶入等級與說明文字。",
        "caption": "點選區域自動帶入保管人（可取消休假同仁），再點擊標準缺失代碼（如 1-4）一鍵帶入條款與等級。",
        "box": (0.14, 0.25, 0.86, 0.94),
    },
    {
        "id": "03_def_bottom",
        "kind": "slide",
        "shot": "03_add_deficiency_bottom.png",
        "step": "STEP 03 / 10",
        "title": "語音輸入、現場拍照與離線補傳",
        "narration": "往下滑動，可以使用語音轉文字直接口述現況，並拍攝最多八張現場照片自動壓縮存證。最後確認改善期限並點擊送出。就算在廠區角落斷網，系統也會暫存在手機裡，連上網後自動補傳。",
        "caption": "支援語音轉文字、最多 8 張拍照自動壓縮存證與離線補傳，按下「送出優缺失記錄」即完成入帳。",
        "box": (0.14, 0.14, 0.86, 0.88),
    },
    {
        "id": "04_strength",
        "kind": "slide",
        "shot": "04_add_strength_bonus.png",
        "step": "STEP 04 / 10",
        "title": "優點表揚與 v1.1 配套加點 P-1～P-10",
        "narration": "看到同仁表現優良時，點擊上方的優點亮點表揚，系統會列出最新版 P一 到 P十 共十項配套加點標準，最高可加五點。組長可以直接幫組員加分，但系統會自動防呆，禁止組長幫自己或其他組長加分。",
        "caption": "切換「優點 / 亮點表揚」可依 P-1～P-10 給組員加點（最高 +5 點）；組長不可幫自己或組長加分。",
        "box": (0.14, 0.12, 0.86, 0.72),
    },
    {
        "id": "05_list",
        "kind": "slide",
        "shot": "05_records_list.png",
        "step": "STEP 05 / 10",
        "title": "記錄清單檢視與隱私保護",
        "narration": "切換到記錄清單與結案分頁，上方統計卡可以一眼掌握全廠待辦缺失數量。為保護同仁隱私，組長視角會自動隱藏缺失當事人姓名與扣點分數，而優良表揚則會公開顯示。",
        "caption": "記錄清單自動隱藏缺失當事人姓名保護隱私，可依區域、狀態與日期快速篩選待改善項目。",
        "box": (0.11, 0.18, 0.89, 0.92),
    },
    {
        "id": "06_close",
        "kind": "slide",
        "shot": "06_close_modal.png",
        "step": "STEP 06 / 10",
        "title": "缺失改善結案與拍照複查",
        "narration": "現場缺失改善完成後，點擊卡片上的結案按鈕。系統會自動帶入您的組長姓名，只要輸入改善說明、附上改善後的複查照片，按下確認結案，就完成整套追蹤閉環。",
        "caption": "點選「✓ 結案」自動帶入組長姓名，填寫改善說明並拍照存證即完成改善閉環。",
        "box": (0.31, 0.15, 0.69, 0.86),
    },
    {
        "id": "07_custodians",
        "kind": "slide",
        "shot": "07_custodians_setting.png",
        "step": "STEP 07 / 10",
        "title": "區域保管人設定（支援多人複選）",
        "narration": "如果各區負責人員有輪調，請到區域保管人設定分頁，點擊同仁名字即可增減，第一位會標示為主保管人。按下儲存後，全廠所有組長填報時都會立即同步最新名單。",
        "caption": "於「區域保管人設定」可複選多位保管人（第一位標記 ★主），儲存後全廠即時同步。",
        "box": (0.11, 0.18, 0.89, 0.88),
    },
    {
        "id": "08_leader_pwd",
        "kind": "slide",
        "shot": "08_leader_pwd_alias.png",
        "step": "STEP 08 / 10",
        "title": "自行修改組長密碼與登入代號",
        "narration": "為了帳號安全，建議首次登入後，點擊右上角的組長姓名按鈕，展開修改密碼功能，把預設密碼改成您的專屬密碼，也可以設定簡短好記的組長代號。",
        "caption": "點擊右上角組長按鈕可隨時自行修改專屬密碼與登入代號，保護帳號安全。",
        "box": (0.32, 0.12, 0.68, 0.88),
    },
    {
        "id": "09_my_records",
        "kind": "slide",
        "shot": "09_my_records_query.png",
        "step": "STEP 09 / 10",
        "title": "個人年度優缺失與計點查詢",
        "narration": "不論是組長或一般同仁，點擊個人查詢，輸入自己的工號與個人密碼，就能查看當年度完整的缺失、表現優良明細與目前剩餘點數，並且可以一鍵修改個人密碼，完全看不到其他同事的資料。",
        "caption": "點擊「個人查詢」輸入工號與個人密碼（預設＝大寫工號），即可檢視自己全年度優缺失與剩餘點數。",
        "box": (0.22, 0.05, 0.78, 0.95),
    },
    {
        "id": "10_mobile",
        "kind": "mobile",
        "shot": "10_pwa_mobile_view.png",
        "step": "STEP 10 / 10",
        "title": "手機加入桌面 App 與安全登出",
        "narration": "最後，強烈建議在手機瀏覽器點選頂部的立即安裝，把系統加到手機桌面，就像獨立 App 一樣好按。如果是在公用電腦操作，離開前記得點右上角紅色登出按鈕，返回登入首頁。感謝收看！",
        "caption": "手機點擊「立即安裝」加入桌面秒開巡檢；公用電腦操作完畢務必點「登出」返回首頁。",
    },
    {
        "id": "11_outro",
        "kind": "outro",
        "step": "SUMMARY",
        "title": "立即開始使用",
        "subtitle": "https://inspection-log-pwa.pages.dev",
        "narration": "以上就是優缺失巡檢記錄系統組長操作演示。有任何問題歡迎隨時聯繫管理員，祝您巡檢順利！",
        "caption": "正式網址：https://inspection-log-pwa.pages.dev ｜ 登入填報 → 拍照結案 → 登出歸位",
    },
]


def load_font(size, bold=False):
    path = FONT_BOLD if bold else FONT_REG
    return ImageFont.truetype(path, size)


def draw_rounded_rect(draw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def make_gradient_bg():
    img = Image.new("RGB", (W, H), (11, 18, 32))
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        r = int(11 + 8 * t)
        g = int(18 + 14 * t)
        b = int(32 + 28 * t)
        draw.line([(0, y), (W, y)], fill=(r, g, b))
    return img


def render_cover(scene, is_outro=False):
    img = make_gradient_bg()
    draw = ImageDraw.Draw(img)

    # 裝飾發光圓
    draw.ellipse((-180, -180, 520, 520), fill=(20, 45, 95))
    draw.ellipse((1450, 620, 2150, 1280), fill=(15, 58, 78))

    # 中央卡片
    draw_rounded_rect(draw, (220, 170, W - 220, H - 170), 32, fill=(17, 27, 48), outline=(56, 189, 248), width=3)

    # Logo
    draw_rounded_rect(draw, (W // 2 - 58, 225, W // 2 + 58, 341), 24, fill=(37, 99, 235))
    f_logo = load_font(62, bold=True)
    bbox = draw.textbbox((0, 0), "查", font=f_logo)
    draw.text((W // 2 - (bbox[2] - bbox[0]) // 2, 243), "查", font=f_logo, fill=(255, 255, 255))

    f_title = load_font(64, bold=True)
    f_sub = load_font(38, bold=True)
    f_tag = load_font(28, bold=False)

    t1 = scene["title"]
    b1 = draw.textbbox((0, 0), t1, font=f_title)
    draw.text((W // 2 - (b1[2] - b1[0]) // 2, 385), t1, font=f_title, fill=(255, 255, 255))

    t2 = scene["subtitle"]
    b2 = draw.textbbox((0, 0), t2, font=f_sub)
    draw.text((W // 2 - (b2[2] - b2[0]) // 2, 485), t2, font=f_sub, fill=(56, 189, 248))

    if not is_outro:
        pills = ["組長登入分流", "30秒拍照填報", "P-1~P-10 加點", "改善結案追蹤", "個人年度查詢"]
        f_p = load_font(24, bold=True)
        pill_widths = [(draw.textbbox((0, 0), text, font=f_p)[2] - draw.textbbox((0, 0), text, font=f_p)[0]) + 40 for text in pills]
        total_w = sum(pill_widths) + 18 * (len(pills) - 1)
        start_x = (W - total_w) // 2
        y_pill = 605
        for text, pw in zip(pills, pill_widths):
            draw_rounded_rect(draw, (start_x, y_pill, start_x + pw, y_pill + 52), 26, fill=(23, 42, 74), outline=(59, 130, 246), width=2)
            draw.text((start_x + 20, y_pill + 11), text, font=f_p, fill=(226, 232, 240))
            start_x += pw + 18
        footer = "正式網址：https://inspection-log-pwa.pages.dev  ｜  Cloudflare D1 雲端正式版"
    else:
        steps_txt = "操作三大口訣：  ① 組長登入與選區填報   →   ② 拍照存證與改善結案   →   ③ 公用電腦記得登出"
        bs = draw.textbbox((0, 0), steps_txt, font=f_tag)
        draw.text((W // 2 - (bs[2] - bs[0]) // 2, 595), steps_txt, font=f_tag, fill=(167, 243, 208))
        footer = "製作人 shihwei0809  ｜  優缺失巡檢記錄系統 v1.8.1"

    bf = draw.textbbox((0, 0), footer, font=f_tag)
    draw.text((W // 2 - (bf[2] - bf[0]) // 2, 760), footer, font=f_tag, fill=(148, 163, 184))
    return img


def render_slide(scene, idx, total_slides):
    img = make_gradient_bg()
    draw = ImageDraw.Draw(img)

    # 頂部教學標頭列
    draw.rectangle((0, 0, W, 98), fill=(15, 23, 42))
    draw.line([(0, 98), (W, 98)], fill=(30, 58, 138), width=2)

    # 步驟徽章
    f_step = load_font(24, bold=True)
    draw_rounded_rect(draw, (48, 25, 258, 73), 14, fill=(37, 99, 235))
    bs = draw.textbbox((0, 0), scene["step"], font=f_step)
    draw.text((153 - (bs[2] - bs[0]) // 2, 34), scene["step"], font=f_step, fill=(255, 255, 255))

    # 幕標題
    f_ht = load_font(34, bold=True)
    draw.text((285, 28), scene["title"], font=f_ht, fill=(248, 250, 252))

    # 右上進度條
    bar_x, bar_y, bar_w, bar_h = 1520, 42, 340, 14
    draw_rounded_rect(draw, (bar_x, bar_y, bar_x + bar_w, bar_y + bar_h), 7, fill=(30, 41, 59))
    fill_w = max(18, int(bar_w * (idx / total_slides)))
    draw_rounded_rect(draw, (bar_x, bar_y, bar_x + fill_w, bar_y + bar_h), 7, fill=(56, 189, 248))

    # 截圖擺放區 (y: 118 ~ 922)
    shot_path = os.path.join(SHOT_DIR, scene["shot"])
    shot = Image.open(shot_path).convert("RGB")

    if scene["kind"] == "mobile":
        # 左側放手機實機畫面，右側放 4 大重點卡
        max_h = 780
        scale = max_h / shot.height
        nw, nh = int(shot.width * scale), max_h
        shot_r = shot.resize((nw, nh), Image.Resampling.LANCZOS)
        sx = 220
        sy = 128
        draw_rounded_rect(draw, (sx - 12, sy - 12, sx + nw + 12, sy + nh + 12), 28, fill=(30, 41, 59), outline=(56, 189, 248), width=3)
        img.paste(shot_r, (sx, sy))

        rx = sx + nw + 90
        cards = [
            ("01. 一鍵安裝成桌面 App", "手機開啟網址點頂部「立即安裝」，現場單手秒開免輸入網址。"),
            ("02. 斷網照樣記錄不漏單", "訊號死角送出自動暫存本機佇列，連上網路自動靜默補傳雲端。"),
            ("03. 權限分流保護隱私", "一般同仁登入只看自己年度點數；組長登入解鎖完整填報與結案。"),
            ("04. 公用電腦務必登出", "操作完畢點右上角紅色「登出」，立即退回統一登入入口畫面。"),
        ]
        f_ct = load_font(30, bold=True)
        f_cb = load_font(24, bold=False)
        cy = 155
        for ct, cb in cards:
            draw_rounded_rect(draw, (rx, cy, W - 120, cy + 162), 20, fill=(17, 27, 48), outline=(51, 65, 85), width=2)
            draw.text((rx + 28, cy + 24), ct, font=f_ct, fill=(56, 189, 248))
            lines = textwrap.wrap(cb, width=32)
            ly = cy + 74
            for ln in lines:
                draw.text((rx + 28, ly), ln, font=f_cb, fill=(226, 232, 240))
                ly += 36
            cy += 186
    else:
        max_w, max_h = 1600, 780
        scale = min(max_w / shot.width, max_h / shot.height)
        nw, nh = int(shot.width * scale), int(shot.height * scale)
        shot_r = shot.resize((nw, nh), Image.Resampling.LANCZOS)
        sx = (W - nw) // 2
        sy = 122 + (max_h - nh) // 2
        draw_rounded_rect(draw, (sx - 8, sy - 8, sx + nw + 8, sy + nh + 8), 18, fill=(30, 41, 59), outline=(71, 85, 105), width=2)
        img.paste(shot_r, (sx, sy))

        # 若有指定重點紅框標註
        if "box" in scene:
            x1, y1, x2, y2 = scene["box"]
            bx1 = sx + int(nw * x1)
            by1 = sy + int(nh * y1)
            bx2 = sx + int(nw * x2)
            by2 = sy + int(nh * y2)
            draw.rounded_rectangle((bx1, by1, bx2, by2), radius=14, outline=(245, 158, 11), width=5)

    # 底部高對比字幕條
    draw.rectangle((0, H - 132, W, H), fill=(8, 13, 24))
    draw.line([(0, H - 132), (W, H - 132)], fill=(30, 64, 175), width=2)
    f_cap = load_font(31, bold=True)
    cap_lines = textwrap.wrap(scene["caption"], width=52)
    total_th = len(cap_lines) * 42
    cy = H - 132 + (132 - total_th) // 2 - 4
    for ln in cap_lines:
        bc = draw.textbbox((0, 0), ln, font=f_cap)
        draw.text((W // 2 - (bc[2] - bc[0]) // 2, cy), ln, font=f_cap, fill=(255, 255, 255))
        cy += 42

    return img


async def gen_all_tts():
    voice_jobs = []
    for s in SCENES:
        mp3_path = os.path.join(AUDIO_DIR, f"{s['id']}.mp3")
        voice_jobs.append({"id": s["id"], "text": s["narration"], "out": f"audio/{s['id']}.mp3"})
        if not os.path.exists(mp3_path):
            communicate = edge_tts.Communicate(s["narration"], voice=VOICE_NAME, rate="+6%")
            await communicate.save(mp3_path)
            print(f"[TTS] {s['id']}.mp3 generated")
        else:
            print(f"[TTS] {s['id']}.mp3 cached")
    with open(VOICE_JOBS_JSON, "w", encoding="utf-8") as f:
        json.dump(voice_jobs, f, ensure_ascii=False, indent=2)


def get_audio_duration(mp3_path):
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", mp3_path,
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return float(out)


def build_video():
    print("Step 1/3: Generating Taiwan Mandarin TTS narrations...")
    asyncio.run(gen_all_tts())

    print("Step 2/3: Rendering 1080p frames and encoding segments...")
    slide_count = sum(1 for s in SCENES if s["kind"] in ("slide", "mobile"))
    slide_idx = 0
    seg_files = []

    for s in SCENES:
        frame_path = os.path.join(FRAME_DIR, f"{s['id']}.png")
        mp3_path = os.path.join(AUDIO_DIR, f"{s['id']}.mp3")
        seg_path = os.path.join(SEG_DIR, f"{s['id']}.mp4")

        if s["kind"] == "cover":
            img = render_cover(s, is_outro=False)
        elif s["kind"] == "outro":
            img = render_cover(s, is_outro=True)
        else:
            slide_idx += 1
            img = render_slide(s, slide_idx, slide_count)
        img.save(frame_path)

        dur = get_audio_duration(mp3_path)
        total_dur = dur + 0.9  # 前 0.35s + 後 0.55s 自然停頓
        fade_out_st = max(0.2, total_dur - 0.35)

        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-loop", "1", "-i", frame_path,
            "-i", mp3_path,
            "-filter_complex",
            f"[0:v]fps=30,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st={fade_out_st:.2f}:d=0.35[v];"
            f"[1:a]adelay=350|350,apad=pad_dur=0.55,loudnorm=I=-16:TP=-1.5:LRA=11[a]",
            "-map", "[v]", "-map", "[a]",
            "-t", f"{total_dur:.2f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
            "-movflags", "+faststart",
            seg_path,
        ]
        subprocess.run(cmd, check=True)
        seg_files.append(seg_path)
        print(f"[SEG] {s['id']}.mp4 ({total_dur:.1f}s)")

    print("Step 3/3: Concatenating final 1080p MP4...")
    concat_txt = os.path.join(WORK_DIR, "concat.txt")
    with open(concat_txt, "w", encoding="utf-8") as f:
        for p in seg_files:
            escaped = p.replace("\\", "/").replace("'", "'\\''")
            f.write(f"file '{escaped}'\n")

    cmd_concat = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", concat_txt,
        "-c", "copy", "-movflags", "+faststart",
        OUT_VIDEO,
    ]
    subprocess.run(cmd_concat, check=True)
    final_dur = get_audio_duration(OUT_VIDEO)
    size_mb = os.path.getsize(OUT_VIDEO) / (1024 * 1024)
    print(f"[OK] 組長操作演示影片完成：{OUT_VIDEO} ({final_dur:.1f}s, {size_mb:.2f} MB)")


if __name__ == "__main__":
    build_video()
