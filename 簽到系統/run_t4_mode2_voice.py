"""一鍵透過 Colab CLI (t4voice) 執行模式 2：
VoxCPM2 捏聲定妝音 → 聯發科 BreezyVoice 18 鏡台灣女主持配音 → Whisper 驗字挑音 → 下載替換 → 重建零頓點母片與 4 支 BGM 影片。
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

BASE_DIR = Path(r"C:\GOOGLE ANGET\簽到系統")
WORK_LOCAL = BASE_DIR / "_video_build"
AUDIO_DIR = WORK_LOCAL / "audio"
BACKUP_EDGE_DIR = WORK_LOCAL / "audio_edge_backup"
T4_OUT_DIR = WORK_LOCAL / "t4_mode2_voice"
JOBS_JSON = BASE_DIR / "family_day_voice_jobs.json"
SESSION = "t4voice"

VOICE_PROMPT = "一位親切活潑的台灣年輕女主持人，面帶微笑、聲音清亮溫暖、元氣自然、語速輕快流暢"
VIRTUAL_ANCHOR_TEXT = "大家好，歡迎來到二〇二七鴻勝化學家庭日！今天天氣超好，全家大小一起開心玩樂，留下最棒的美好回憶吧！"
VIRTUAL_ANCHOR_SEED = 42
SEEDS_PER_SHOT = 2

COLAB_BIN = shutil.which("colab") or str(Path.home() / ".local" / "bin" / "colab.EXE")
RETRY_MARKERS = ("Connection was lost", "Timeout waiting for reply", "Read timed out", "ConnectionError", "RemoteDisconnected")


def cx(args: list[str], inp: str | None = None, timeout: int = 1200, tries: int = 4) -> str:
    out = ""
    for k in range(tries):
        try:
            r = subprocess.run(
                [COLAB_BIN] + [str(a) for a in args],
                input=inp,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                env={**os.environ, "PYTHONIOENCODING": "utf-8"},
            )
            out = (r.stdout or "") + (r.stderr or "")
        except subprocess.TimeoutExpired:
            out = "Timeout waiting for reply (local timeout)"
        if not any(m in out for m in RETRY_MARKERS):
            break
        print(f"[colab] 連線暫時中斷，{5*(k+1)}s 後重試...", flush=True)
        time.sleep(5 * (k + 1))
    return out


def vm(code: str, timeout: int = 1800) -> str:
    return cx(["exec", "-s", SESSION, "--timeout", str(timeout)], inp=code, timeout=timeout)


REMOTE_SETUP = r'''
import os, shutil, subprocess, sys
from pathlib import Path

def sh(cmd, check=True, env=None):
    merged = {**os.environ, **(env or {})}
    r = subprocess.run(cmd, shell=isinstance(cmd, str), text=True, capture_output=True, env=merged)
    if r.returncode != 0:
        print((r.stdout or "")[-1500:], flush=True)
        print((r.stderr or "")[-1500:], flush=True)
        if check:
            raise RuntimeError(f"cmd failed (exit={r.returncode}): {cmd}")
    return r

MODEL_CACHE = Path("/content/model_cache")
MODEL_CACHE.mkdir(parents=True, exist_ok=True)
Path("/content/work").mkdir(parents=True, exist_ok=True)

res = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], capture_output=True, text=True)
print("[GPU]", res.stdout.strip(), flush=True)

if shutil.which("uv") is None:
    sh([sys.executable, "-m", "pip", "install", "-q", "uv"])
if shutil.which("ffmpeg") is None:
    sh("apt-get -qq update && apt-get -qq install -y ffmpeg")
sh([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub", "faster-whisper", "opencc-python-reimplemented", "soundfile", "librosa"])

def install_torch_with_fallback(py_exe, pinned_version=None):
    for cu in ("cu128", "cu126", "cu124"):
        pkgs = [f"torch=={pinned_version}", f"torchaudio=={pinned_version}"] if pinned_version else ["torch", "torchaudio"]
        cmd = ["uv", "pip", "install", "-q", "--python", str(py_exe), *pkgs, "--index-url", f"https://download.pytorch.org/whl/{cu}"]
        r = sh(cmd, check=False)
        if r.returncode == 0:
            chk = sh([str(py_exe), "-c", "import torch; assert torch.cuda.is_available(); print(torch.__version__, torch.cuda.get_device_name(0))"], check=False)
            if chk.returncode == 0:
                print(f"[PyTorch {cu}]", chk.stdout.strip(), flush=True)
                return
    raise RuntimeError("No CUDA PyTorch installed")

# 1. BreezyVoice
BV_ROOT = Path("/content/BreezyVoice")
BV_CODE = BV_ROOT / "code"
BV_STUB = BV_ROOT / "winstub"
BV_VENV = BV_ROOT / "venv"
BV_PY = BV_VENV / "bin" / "python"
BV_MODEL = MODEL_CACHE / "BreezyVoice-300M"

if not (BV_CODE / "single_inference.py").exists():
    print("Cloning BreezyVoice...", flush=True)
    sh(["git", "clone", "-q", "--recurse-submodules", "https://github.com/mtkresearch/BreezyVoice", str(BV_CODE)])
    sh(["git", "-C", str(BV_CODE), "checkout", "-q", "d592c9d3e8927a0f53f68616387060dcd32a05ea"])
    sh(["git", "-C", str(BV_CODE), "submodule", "update", "-q", "--init", "--recursive"])

for rel, body in {
    "tn/__init__.py": "",
    "tn/chinese/__init__.py": "",
    "tn/chinese/normalizer.py": "class Normalizer:\n    def __init__(self, *a, **k): pass\n    def normalize(self, text): return text\n",
    "tn/english/__init__.py": "",
    "tn/english/normalizer.py": "class Normalizer:\n    def __init__(self, *a, **k): pass\n    def normalize(self, text): return text\n",
}.items():
    p = BV_STUB / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(body, encoding="utf-8")

if not BV_PY.exists():
    print("Installing BreezyVoice venv...", flush=True)
    sh(["uv", "venv", "-q", "-p", "3.10", str(BV_VENV)])
    sh(["uv", "pip", "install", "-q", "--python", str(BV_PY), "setuptools<70", "wheel"])
    install_torch_with_fallback(BV_PY, pinned_version="2.7.1")
    bv_req = [
        "absl-py==2.5.0", "aiohappyeyeballs==2.7.1", "aiohttp==3.14.4", "aiosignal==1.4.0",
        "annotated-types==0.8.0", "antlr4-python3-runtime==4.9.3", "anyio==4.15.1", "async-timeout==5.0.1",
        "attrs==26.1.0", "audioread==3.1.0", "beautifulsoup4==4.15.0", "certifi", "cffi",
        "charset-normalizer", "click", "cloudpickle==3.1.2", "coloredlogs==15.0.1", "conformer==0.3.2",
        "contourpy", "cryptography", "cycler", "datasets", "decorator==5.3.1", "diffusers==0.32.0",
        "dill", "einops==0.8.2", "exceptiongroup", "filelock", "flatbuffers", "fonttools",
        "frozenlist", "fsspec==2024.12.0", "g2pw==0.1.1", "gdown==5.1.0", "google-auth",
        "google-auth-oauthlib", "grpcio", "grpcio-tools", "h11", "huggingface-hub==0.36.2",
        "humanfriendly", "hydra-core==1.3.2", "hyperpyyaml==1.2.2", "idna", "importlib-metadata",
        "inflect==7.3.1", "jinja2", "joblib", "kiwisolver", "lazy-loader", "librosa==0.10.2",
        "lightning==2.2.4", "lightning-utilities", "llvmlite", "markdown", "markdown-it-py",
        "markupsafe", "matplotlib==3.7.5", "mdurl", "more-itertools", "mpmath", "msgpack",
        "multidict", "multiprocess", "networkx==3.1", "numba", "numpy==1.26.4", "oauthlib",
        "omegaconf==2.3.0", "onnxruntime-gpu", "openai-whisper==20231117",
        "opencc-python-reimplemented==0.1.7", "packaging==24.2", "pandas", "pillow",
        "platformdirs", "pooch", "propcache", "protobuf==4.25.0", "pyarrow", "pyasn1",
        "pyasn1-modules", "pycparser", "pydantic==2.7.0", "pydantic-core==2.18.1",
        "pydantic-settings==2.7.0", "pygments", "pyparsing", "pysocks", "python-dateutil",
        "python-dotenv", "pytorch-lightning", "pytz", "pyyaml", "regex", "requests",
        "requests-oauthlib", "rich==13.7.1", "ruamel-yaml==0.17.40", "ruamel-yaml-clib==0.2.15",
        "safetensors", "scikit-learn", "scipy", "six", "soundfile==0.12.1", "soupsieve",
        "soxr", "sympy", "tensorboard", "tensorboard-data-server", "threadpoolctl", "tiktoken",
        "tokenizers==0.20.3", "tomli", "torchmetrics", "tqdm", "transformers==4.46.3", "truststore", "typeguard",
        "typing-extensions", "tzdata", "urllib3", "werkzeug", "wget==3.2", "xxhash", "yarl", "zipp",
    ]
    req_file = Path("/content/req_bv.txt")
    req_file.write_text("\n".join(bv_req), encoding="utf-8")
    sh(["uv", "pip", "install", "-q", "--python", str(BV_PY), "--no-build-isolation", "--no-deps", "-r", str(req_file), "--index-strategy", "unsafe-best-match"])

from huggingface_hub import snapshot_download
if not (BV_MODEL / "llm.pt").exists():
    print("Downloading BreezyVoice-300M...", flush=True)
    snapshot_download("MediaTek-Research/BreezyVoice-300M", revision="e33b502e0ac21c16b0ee0d00df66ac3fa737393d", local_dir=str(BV_MODEL))
if not Path("/content/G2PWModel/g2pW.onnx").exists():
    print("Downloading G2PWModel...", flush=True)
    snapshot_download("alextomcat/G2PWModel", local_dir="/content/G2PWModel")
sh("ln -sfn /content/G2PWModel/g2pW.onnx /content/G2PWModel/g2pw.onnx")
sh(f"ln -sfn /content/G2PWModel {BV_CODE}/G2PWModel")

# 2. VoxCPM2
VX_ROOT = Path("/content/VoxCPM2")
VX_VENV = VX_ROOT / "venv"
VX_PY = VX_VENV / "bin" / "python"
VX_MODEL = MODEL_CACHE / "VoxCPM2"

if not VX_PY.exists():
    print("Installing VoxCPM2 venv...", flush=True)
    sh(["uv", "venv", "-q", "-p", "3.12", str(VX_VENV)])
    install_torch_with_fallback(VX_PY, pinned_version=None)
    sh(["uv", "pip", "install", "-q", "--python", str(VX_PY), "voxcpm==2.0.3", "soundfile", "huggingface_hub", "opencc-python-reimplemented"])

if not (VX_MODEL / "model.safetensors").exists():
    print("Downloading VoxCPM2...", flush=True)
    snapshot_download("openbmb/VoxCPM2", revision="32279effe8c19989596f05d353d1447f51d9e915", local_dir=str(VX_MODEL))

print("SETUP_MODE2_READY", flush=True)
'''


def build_remote_run_script() -> str:
    return f"""
import difflib, gc, json, os, re, shutil, subprocess, sys, time, zipfile
from pathlib import Path

WORK = Path("/content/work")
MODEL_CACHE = Path("/content/model_cache")
CAND = WORK / "candidates"
FINAL = WORK / "final_audio"
CAND.mkdir(parents=True, exist_ok=True)
FINAL.mkdir(parents=True, exist_ok=True)

VOICE_PROMPT = {VOICE_PROMPT!r}
VIRTUAL_ANCHOR_TEXT = {VIRTUAL_ANCHOR_TEXT!r}
VIRTUAL_ANCHOR_SEED = {VIRTUAL_ANCHOR_SEED}
SEEDS_PER_SHOT = {SEEDS_PER_SHOT}

def normalize_ref_audio(src_path: Path, dst_path: Path):
    subprocess.run([
        "ffmpeg", "-y", "-i", str(src_path),
        "-ac", "1", "-ar", "24000", "-sample_fmt", "s16",
        "-af", "silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse",
        str(dst_path),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

# Step A: VoxCPM2 捏虛擬講師定妝音
anchor_script = WORK / "gen_virtual_anchor.py"
anchor_raw = WORK / "virtual_ref_raw.wav"
REF_WAV = WORK / "ref_clean.wav"
VIRTUAL_REF_SAVED = WORK / "virtual_ref.wav"

anchor_code = r'''import sys, time
import soundfile as sf
import torch
from voxcpm import VoxCPM

model_dir, out_wav, prompt_desc, anchor_text, seed, steps, cfg = (
    sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), float(sys.argv[7])
)
t0 = time.time()
model = VoxCPM.from_pretrained(model_dir, load_denoiser=False, optimize=False, device="cuda")
torch.manual_seed(seed)
torch.cuda.manual_seed_all(seed)
full_prompt = f"({{prompt_desc.strip()}}){{anchor_text.strip()}}"
wav = model.generate(text=full_prompt, cfg_value=cfg, inference_timesteps=steps, normalize=False, denoise=False)
sf.write(out_wav, wav, model.tts_model.sample_rate, subtype="PCM_16")
print(f"[VoxCPM2 Anchor] Done ({{time.time() - t0:.1f}}s)", flush=True)
'''
anchor_script.write_text(anchor_code, encoding="utf-8")
subprocess.run([
    "/content/VoxCPM2/venv/bin/python", str(anchor_script),
    str(MODEL_CACHE / "VoxCPM2"), str(anchor_raw),
    VOICE_PROMPT, VIRTUAL_ANCHOR_TEXT, str(VIRTUAL_ANCHOR_SEED), "10", "2.0"
], check=True)
normalize_ref_audio(anchor_raw, REF_WAV)
shutil.copy2(REF_WAV, VIRTUAL_REF_SAVED)
(WORK / "resolved_ref_text.txt").write_text(VIRTUAL_ANCHOR_TEXT.strip(), encoding="utf-8")
print("[Step A] Virtual anchor ready & VRAM freed", flush=True)

# Step B: BreezyVoice 鎖定定妝音跑 18 鏡
worker_script = WORK / "run_bv_worker.py"
worker_code = r'''import json, os, re, sys, time
from pathlib import Path
BV_CODE = Path("/content/BreezyVoice/code")
BV_STUB = Path("/content/BreezyVoice/winstub")
MODEL_DIR = Path(sys.argv[1])
JOBS_PATH = Path(sys.argv[2])
REF_WAV = Path(sys.argv[3])
REF_TEXT = Path(sys.argv[4]).read_text(encoding="utf-8").strip()
CAND_DIR = Path(sys.argv[5])
SEEDS = int(sys.argv[6])

os.chdir(BV_CODE)
for p in (BV_STUB, BV_CODE, BV_CODE / "third_party" / "Matcha-TTS"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

import torch
import torchaudio
from g2pw import G2PWConverter
from single_inference import CustomCosyVoice, get_bopomofo_rare
from cosyvoice.utils.file_utils import load_wav

TW_BOPO = {{
    "連假": "連假[:ㄐㄧㄚ4]", "放假": "放假[:ㄐㄧㄚ4]", "請假": "請假[:ㄐㄧㄚ4]",
    "暑假": "暑假[:ㄐㄧㄚ4]", "寒假": "寒假[:ㄐㄧㄚ4]", "假期": "假[:ㄐㄧㄚ4]期", "假日": "假[:ㄐㄧㄚ4]日",
}}
DIG = "零一二三四五六七八九"
def int_zh(n):
    if n < 10: return DIG[n]
    if n < 100:
        t, o = divmod(n, 10)
        return ("" if t == 1 else DIG[t]) + "十" + (DIG[o] if o else "")
    if n < 1000:
        h, r = divmod(n, 100)
        return DIG[h] + "百" + ("" if r == 0 else ("零" + DIG[r] if r < 10 else ("一" + int_zh(r) if r < 20 else int_zh(r))))
    return "".join(DIG[int(c)] for c in str(n))

def prep(text):
    text = re.sub(r"\\[:[^\\]]*\\]|\\d+", lambda m: m.group() if m.group().startswith("[") else int_zh(int(m.group())), text)
    for k, v in TW_BOPO.items():
        if v not in text:
            text = text.replace(k, v)
    return text.replace("……", "，").replace("——", "，").replace("～", "！").strip()

t0 = time.time()
cv = CustomCosyVoice(str(MODEL_DIR))
conv = G2PWConverter()
conv.num_workers = 0
print(f"[BreezyVoice] Loaded ({{time.time() - t0:.1f}}s)", flush=True)

spec = json.loads(JOBS_PATH.read_text(encoding="utf-8-sig"))
ps = load_wav(str(REF_WAV), 16000)
pt = get_bopomofo_rare(cv.frontend.text_normalize_new(REF_TEXT, split=False), conv)

for j in spec["jobs"]:
    text = prep(j["text"])
    ct = get_bopomofo_rare(text if "[" in text else cv.frontend.text_normalize_new(text, split=False), conv)
    n_seeds = int(j.get("seeds", SEEDS))
    for seed in range(1, n_seeds + 1):
        dst = CAND_DIR / f"{{j['name']}}_s{{seed}}.wav"
        if dst.exists():
            continue
        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)
        ts = time.time()
        out = cv.inference_zero_shot_no_normalize(ct, pt, ps)
        torchaudio.save(str(dst), out["tts_speech"], 22050)
        print(f"  OK {{dst.name}} ({{time.time() - ts:.2f}}s)", flush=True)
print(f"[BreezyVoice] All done ({{time.time() - t0:.1f}}s)", flush=True)
'''
worker_script.write_text(worker_code, encoding="utf-8")
subprocess.run([
    "/content/BreezyVoice/venv/bin/python", str(worker_script),
    str(MODEL_CACHE / "BreezyVoice-300M"), str(WORK / "jobs.json"),
    str(REF_WAV), str(WORK / "resolved_ref_text.txt"), str(CAND), str(SEEDS_PER_SHOT)
], check=True)

# Step C: Whisper 自動驗字挑音 + 去靜音 + -16 LUFS + ZIP
import librosa, opencc, soundfile as sf
from faster_whisper import WhisperModel

asr = WhisperModel("small", device="cpu", compute_type="int8")
s2t = opencc.OpenCC("s2twp")
spec = json.loads((WORK / "jobs.json").read_text(encoding="utf-8-sig"))
def cc(s): return re.sub(r"[^\\u4e00-\\u9fffA-Za-z0-9]", "", re.sub(r"\\[:[^\\]]*\\]", "", s)).upper()

report = {{}}
for j in spec["jobs"]:
    name = j["name"]
    tgt = cc(j["text"])
    cands = sorted(CAND.glob(f"{{name}}_s*.wav"), key=lambda p: int(p.stem.rsplit("_s", 1)[1]))
    scored = []
    for c in cands:
        x, sr = sf.read(str(c), dtype="float32")
        mono = x.mean(axis=1) if x.ndim > 1 else x
        tr, _ = librosa.effects.trim(mono, top_db=38)
        dur = round(max(len(tr), 1) / sr, 2)
        arr16 = librosa.resample(mono, orig_sr=sr, target_sr=16000).astype("float32") if sr != 16000 else mono.astype("float32")
        segs, _ = asr.transcribe(arr16, language="zh", beam_size=5)
        heard = s2t.convert("".join(s.text for s in segs)).strip()
        sim = round(difflib.SequenceMatcher(None, cc(heard), tgt).ratio(), 4)
        scored.append(dict(file=c.name, sim=sim, dur_s=dur, heard=heard))
    valid = [r for r in scored if r["dur_s"] >= 0.8] or scored
    best = max(valid, key=lambda r: (r["sim"], -abs(r["dur_s"] - len(tgt) * 0.24)))
    x, sr = sf.read(str(CAND / best["file"]), dtype="float32")
    mono = x.mean(axis=1) if x.ndim > 1 else x
    _, (a, b) = librosa.effects.trim(mono, top_db=40)
    a = max(0, a - int(0.08 * sr))
    b = min(len(x), b + int(0.15 * sr))
    twav = WORK / f"{{name}}_trim.wav"
    sf.write(str(twav), x[a:b], sr, subtype="PCM_16")
    out_mp3 = FINAL / f"{{name}}.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-i", str(twav), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "2", "-b:a", "192k", str(out_mp3)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )
    twav.unlink(missing_ok=True)
    report[name] = dict(picked=best["file"], sim=best["sim"], dur_s=best["dur_s"], candidates=scored)
    print(f"PICK {{name}} -> {{best['file']}} ({{best['sim']*100:.1f}}%, {{best['dur_s']}}s)", flush=True)

(WORK / "pick_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
zout = Path("/content/cloned_audio_ready.zip")
with zipfile.ZipFile(zout, "w", zipfile.ZIP_DEFLATED) as zf:
    zf.write(WORK / "pick_report.json", "pick_report.json")
    zf.write(VIRTUAL_REF_SAVED, "virtual_ref.wav")
    for f in sorted(FINAL.iterdir()):
        zf.write(f, f"final_audio/{{f.name}}")
print("MODE2_VOICE_DONE", flush=True)
"""


def main():
    T4_OUT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        print("=== 1/4: 確認並設定 Colab T4 模式 2 環境 (VoxCPM2 + BreezyVoice) ===", flush=True)
        sess = cx(["sessions"])
        if f"[{SESSION}]" not in sess:
            out = cx(["new", "-s", SESSION, "--gpu", "T4"], timeout=600)
            print(out[-500:], flush=True)
            if "Session READY" not in out:
                raise RuntimeError(f"無法建立 T4 session: {out[-500:]}")

        setup_out = vm(REMOTE_SETUP, timeout=1800)
        print(setup_out[-2000:], flush=True)
        if "SETUP_MODE2_READY" not in setup_out:
            raise RuntimeError("Colab T4 環境設定未完成")

        print("=== 2/4: 上傳 18 鏡配音工作單並執行模式 2（捏聲 → BreezyVoice → Whisper 驗字）===", flush=True)
        up = cx(["upload", "-s", SESSION, str(JOBS_JSON), "/content/work/jobs.json"], timeout=120)
        print(up.strip()[-300:], flush=True)

        run_out = vm(build_remote_run_script(), timeout=1800)
        print(run_out[-3500:], flush=True)
        if "MODE2_VOICE_DONE" not in run_out:
            raise RuntimeError("Colab T4 模式 2 配音未出現完成標記")

        print("=== 3/4: 下載 cloned_audio_ready.zip 並替換 audio/ ===", flush=True)
        local_zip = T4_OUT_DIR / "cloned_audio_ready.zip"
        dl = cx(["download", "-s", SESSION, "/content/cloned_audio_ready.zip", str(local_zip)], timeout=600)
        print(dl.strip()[-300:], flush=True)
        if not local_zip.exists() or local_zip.stat().st_size < 10000:
            raise RuntimeError(f"下載失敗：{dl}")

        # 備份原本 edge-tts 音檔
        if not BACKUP_EDGE_DIR.exists():
            BACKUP_EDGE_DIR.mkdir(parents=True, exist_ok=True)
            for mp3 in AUDIO_DIR.glob("vo_*.mp3"):
                shutil.copy2(mp3, BACKUP_EDGE_DIR / mp3.name)

        with zipfile.ZipFile(local_zip) as zf:
            for member in zf.namelist():
                if member.startswith("final_audio/") and member.endswith(".mp3"):
                    fname = Path(member).name
                    data = zf.read(member)
                    (T4_OUT_DIR / fname).write_bytes(data)
                    (AUDIO_DIR / fname).write_bytes(data)
                elif member in ("pick_report.json", "virtual_ref.wav"):
                    (T4_OUT_DIR / member).write_bytes(zf.read(member))

        print(f"✅ 已完成 18 鏡 T4 模式 2 語音替換！（定妝音備份於 {T4_OUT_DIR / 'virtual_ref.wav'}）", flush=True)
    finally:
        print("=== 釋放 Colab T4 GPU Session ===", flush=True)
        print(cx(["stop", "-s", SESSION], timeout=120).strip()[-300:], flush=True)

    print("=== 4/4: 重新合成零頓點 1080p 母片與 4 支 BGM 影片 ===", flush=True)
    subprocess.run([sys.executable, str(BASE_DIR / "build_family_day_video.py")], check=True)


if __name__ == "__main__":
    main()
