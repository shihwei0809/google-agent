"""《鴻勝地磅過磅記錄系統 v1.1.4》1080p 正式成片建置器（Veo Prod 實景 + UI 動態 + 字幕 + 配音 + BGM 閃避混音）"""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
BLENDER_DIR = BASE_DIR.parent
CINEMA_SCRIPTS = Path(r"C:\GOOGLE ANGET\.agents\skills\sop-cinema-video\scripts")
for p in (BLENDER_DIR, CINEMA_SCRIPTS):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

import cinema_post_engine as engine  # noqa: E402

PROD_DIR = BASE_DIR / "veo_prod_clips"
DRAFT_DIR = BASE_DIR / "veo_draft_clips"
UI_DIR = BASE_DIR / "ui_segments"
AUDIO_DIR = BASE_DIR / "audio"
F25_VOICE_DIR = BASE_DIR / "voice_f25_breezy"
WORK_DIR = BASE_DIR / "_final_work"
BGM_PATH = BLENDER_DIR / "three_systems_mv" / "_build" / "auto_bgm.wav"
OUT_FINAL = BASE_DIR / "鴻勝地磅過磅記錄系統_操作教學正式版.mp4"

W, H = 1920, 1080
FPS = 30

# 20 鏡正式腳本：(id, source_type, filename, min_dur, subtitle_text, narration_text)
SHOTS = [
    ("s01", "veo", "s01", 2.8, "廠區進出貨過磅，還在手動抄表嗎？", "廠區進出貨過磅，流程還在手動抄表嗎？"),
    ("s02", "ui", "s02_overview.mp4", 2.4, "鴻勝地磅系統｜四大作業模式一頁搞定", "鴻勝地磅系統，四大作業模式一頁搞定。"),
    ("s03", "ui", "s03_t100_import.mp4", 2.4, "純本機離線匯入｜秒讀 T100 八頁完整排程", "純本機離線直接讀取 T 一百八頁完整排程，免連外網一秒匯入。"),
    ("s04", "ui", "s04_t100_filter.mp4", 2.4, "自動篩選「昨・今・明」與隱藏樣品列", "系統自動篩選昨今明排程並隱藏樣品列，只留現場要跑的車。"),
    ("s05", "ui", "s05_general.mp4", 2.4, "一般車模式｜進出場兩次過磅直接結案", "一般槽車不放櫃，進出場兩次過磅直接結案。"),
    ("s06", "veo", "s06", 3.0, "放櫃（甩櫃）入料／充填｜支援跨日換車頭", "遇到放櫃入料或充填，最怕隔天換不同車頭拖走對不上。"),
    ("s07", "ui", "s07_drop_in.mp4", 2.2, "僅建空櫃重主檔｜不綁車頭、空櫃差警告門檻可自訂", "我們只建空櫃主檔、不綁車頭，填入進廠資料自動帶出預估淨重。"),
    ("s07b", "ui", "s07b_drop_saved.mp4", 2.2, "進廠先留「在廠待結」清單，隨時可查", "存檔後先留在在廠待結清單，現場進度一目了然。"),
    ("s08", "ui", "s08_drop_checkout.mp4", 2.8, "隔日換新車頭出廠｜同列精準配對結案", "隔天換別台車頭拖走，點開待結一樣同列精準配對結案。"),
    ("s09", "veo", "s09", 3.0, "小包材一車多單｜歐翼車裝載拆重不失誤", "小包材一車多單出貨，手動拆算淨重最容易算錯。"),
    ("s10", "ui", "s10_pkg_pick.mp4", 2.4, "一鍵快算棧板扣重｜從排程勾選包材單", "在結案抽屜可一鍵快算棧板扣重，或直接從排程勾選包材單，"),
    ("s11", "ui", "s11_pkg_expr.mp4", 2.8, "自動帶入 209*8 算式｜餘數尾差自動攤平", "自動帶入單重乘數量算式，餘數尾差也幫你自動攤平。"),
    ("s12", "ui", "s12_masters.mp4", 2.4, "客戶／空櫃／包材棧板主檔｜支援即時編輯", "常用客戶、空櫃與包材棧板主檔都支援即時編輯，現場改單不用重打。"),
    ("s12b", "ui", "s12b_pallet_bind.mp4", 2.6, "成品綁定棧板＋每板裝載數｜整板總重即時預覽", "成品主檔還能綁定棧板、填入每板裝載數，整板總重即時算好。"),
    ("s12c", "ui", "s12c_combo_est.mp4", 2.6, "結案自動估算板數｜⚡ 一鍵帶入預估棧板扣重", "結案時自動估出板數與整車預估重，一鍵帶入棧板扣重。"),
    ("s13", "ui", "s13_done_filter.mp4", 2.4, "支援日期區間篩選｜月報與雙月報一拉即出", "已結案清單支援日期區間篩選，月報雙月報一拉即出。"),
    ("s14", "ui", "s14_excel_erp.mp4", 2.6, "一鍵匯出含「期間彙總統計」標準 Excel 報表", "一鍵匯出包含期間彙總統計的標準 Excel 報表。"),
    ("s15", "ui", "s15_backup_warn.mp4", 2.6, "綁定 Google Drive｜每次存檔自動三重備份", "綁定本機或 Google Drive 資料夾，每次存檔自動三重備份，沒綁定還會亮橘條提醒。"),
    ("s17", "veo", "s17", 2.8, "從過磅、跨日甩櫃到月報歸檔一次到位", "從進廠過磅、跨日甩櫃到月報歸檔一次到位。"),
    ("s18", "ui", "s18_outro.mp4", 2.8, "鴻勝地磅過磅記錄系統 v1.1.4｜零紙本・零算錯", "鴻勝地磅過磅記錄系統，讓現場零紙本、零算錯。"),
]


def load_dotenv_key() -> str:
    env_file = Path(r"C:\GOOGLE ANGET\.env")
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.strip().startswith("GEMINI_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return os.environ.get("GEMINI_API_KEY", "").strip()


def probe_dur(path: Path) -> float:
    return engine.probe_duration("ffmpeg", path)


async def _edge_tts(text: str, out_mp3: Path) -> None:
    import edge_tts
    comm = edge_tts.Communicate(text, voice="zh-TW-HsiaoChenNeural", rate="+6%")
    await comm.save(str(out_mp3))


def synth_voice(sid: str, text: str, out_mp3: Path, api_key: str) -> str:
    # 0. 若已有 Colab T4 BreezyVoice F25 音檔，優先使用並轉為標準 mp3
    for ext in (".mp3", ".wav"):
        f25_file = F25_VOICE_DIR / f"{sid}{ext}"
        if f25_file.exists() and f25_file.stat().st_size > 2000:
            if ext == ".wav":
                subprocess.run(
                    ["ffmpeg", "-y", "-i", str(f25_file), "-ar", "44100", "-ac", "2", "-b:a", "192k", str(out_mp3)],
                    check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                )
            else:
                out_mp3.write_bytes(f25_file.read_bytes())
            return "f25-breezyvoice"

    if out_mp3.exists() and out_mp3.stat().st_size > 2000:
        return "cached"
    tw_text = engine.normalize_tw_tts_text(text)

    # 1. 優先試 edge-tts 台灣女聲（速度快、自然）
    try:
        asyncio.run(_edge_tts(tw_text, out_mp3))
        if out_mp3.exists() and out_mp3.stat().st_size > 2000:
            return "edge-tts"
    except Exception as e:
        print(f"  [{sid}] edge-tts 略過 ({e})", flush=True)

    # 2. 次選 Gemini TTS
    if api_key:
        try:
            used = engine.synthesize_gemini_tts(tw_text, out_mp3, "ffmpeg", voice_name="Kore", api_key=api_key)
            return f"gemini:{used}"
        except Exception as e:
            print(f"  [{sid}] Gemini TTS 略過 ({e})", flush=True)

    # 3. 保底 gTTS 台灣國語
    from gtts import gTTS
    tts = gTTS(text=tw_text, lang="zh-tw", slow=False)
    tmp_raw = out_mp3.with_suffix(".raw.mp3")
    tts.save(str(tmp_raw))
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(tmp_raw), "-filter:a", "atempo=1.12", "-ar", "44100", "-ac", "2", str(out_mp3)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    tmp_raw.unlink(missing_ok=True)
    return "gtts"


def make_subtitle_png(text: str, out_png: Path) -> None:
    """產出 1920x1080 透明底底部膠囊字幕圖（保證中文銳利無缺字）"""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    font_path = r"C:\Windows\Fonts\msjhbd.ttc"
    if not Path(font_path).exists():
        font_path = r"C:\Windows\Fonts\msjh.ttc"
    font = ImageFont.truetype(font_path, 42)

    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    pad_x, pad_y = 36, 16
    bx0 = (W - tw) // 2 - pad_x
    by0 = H - 108 - th // 2 - pad_y
    bx1 = (W + tw) // 2 + pad_x
    by1 = H - 108 + th // 2 + pad_y

    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=22, fill=(15, 23, 42, 218), outline=(56, 189, 248, 220), width=3)
    tx = (W - tw) // 2
    ty = by0 + pad_y - bbox[1]
    draw.text((tx, ty), text, font=font, fill=(248, 250, 252, 255))
    img.save(out_png)


def resolve_video_path(src_type: str, name: str) -> Path:
    if src_type == "veo":
        prod = PROD_DIR / f"{name}_prod.mp4"
        if prod.exists():
            return prod
        return DRAFT_DIR / f"{name}_draft.mp4"
    return UI_DIR / name


def build_shot_clip(sid: str, src_vid: Path, voice_mp3: Path, sub_png: Path, min_dur: float, out_mp4: Path) -> None:
    v_dur = probe_dur(src_vid)
    a_dur = probe_dur(voice_mp3)
    target_dur = max(min_dur, a_dur + 0.35)

    # 若來源影片比 target_dur 短（如 4s Veo 要拉到 4.5s），以 setpts 微放慢；若較長則裁切
    if v_dur < target_dur:
        pts_factor = target_dur / max(0.1, v_dur)
        v_filter = f"[0:v]setpts={pts_factor:.4f}*PTS,scale=1920:1080:flags=lanczos,fps=30,setsar=1[vbase]"
    else:
        v_filter = f"[0:v]trim=0:{target_dur:.3f},setpts=PTS-STARTPTS,scale=1920:1080:flags=lanczos,fps=30,setsar=1[vbase]"

    fc = (
        f"{v_filter};"
        f"[vbase][2:v]overlay=0:0:shortest=1[vsub];"
        f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=150|150,apad=whole_dur={target_dur:.3f}[aout]"
    )
    cmd = [
        "ffmpeg", "-y",
        "-i", str(src_vid),
        "-i", str(voice_mp3),
        "-loop", "1", "-t", f"{target_dur:.3f}", "-i", str(sub_png),
        "-filter_complex", fc,
        "-map", "[vsub]", "-map", "[aout]",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
        "-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "192k",
        "-t", f"{target_dur:.3f}",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"  [SHOT] ✅ {sid}: {target_dur:.2f}s (src={src_vid.name})", flush=True)


def main() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    api_key = load_dotenv_key()

    shot_mp4s: list[Path] = []
    for sid, src_type, fname, min_dur, sub_txt, nar_txt in SHOTS:
        src_vid = resolve_video_path(src_type, fname)
        if not src_vid.exists():
            raise FileNotFoundError(f"找不到片段來源：{src_vid}")

        voice_mp3 = AUDIO_DIR / f"{sid}.mp3"
        tts_used = synth_voice(sid, nar_txt, voice_mp3, api_key)
        print(f"  [TTS] {sid} ({tts_used}): {nar_txt}", flush=True)

        sub_png = WORK_DIR / f"{sid}_sub.png"
        make_subtitle_png(sub_txt, sub_png)

        shot_out = WORK_DIR / f"{sid}_final.mp4"
        build_shot_clip(sid, src_vid, voice_mp3, sub_png, min_dur, shot_out)
        shot_mp4s.append(shot_out)

    # 串接全部鏡頭
    concat_txt = WORK_DIR / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{p.as_posix()}'" for p in shot_mp4s), encoding="utf-8")
    merged_mp4 = WORK_DIR / "merged_no_bgm.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(merged_mp4)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    if BGM_PATH.exists():
        print(f"[BGM] 混音背景音樂並啟用旁白閃避：{BGM_PATH.name}", flush=True)
        engine.mix_bgm_with_ducking("ffmpeg", merged_mp4, BGM_PATH, OUT_FINAL, bgm_vol=0.18)
    else:
        print("[BGM] 找不到 auto_bgm.wav，直接輸出含旁白版", flush=True)
        OUT_FINAL.write_bytes(merged_mp4.read_bytes())

    dur = probe_dur(OUT_FINAL)
    print(f"\nFINAL_VIDEO_READY: {OUT_FINAL} ({dur:.2f}s, {OUT_FINAL.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
