// 企業 SOP 互動影音教學平台 核心前端 (v2.0.0)
// 支援：Cloudflare D1 雲端版 / 本機 PWA 伺服器版 / 純網頁離線版 + 離線佇列自動補傳 + Canvas 錄影 + Lv.5 同步

const IS_FILE_PROTO = window.location.protocol === 'file:';
const IS_LOCAL_SERVER = !IS_FILE_PROTO && (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(window.location.hostname)
);
const ENV_LABEL = IS_FILE_PROTO
  ? '純網頁離線版'
  : (IS_LOCAL_SERVER ? '本機 PWA 測試版' : 'Cloudflare D1 雲端正式版');

const STORAGE_KEYS = {
  COURSES: 'edu_courses_cache_v2',
  COMPLETIONS: 'edu_completions_cache_v2',
  QUEUE: 'edu_offline_queue_v2',
  LEARNER: 'edu_learner_name',
  GEMINI_KEY: 'edu_gemini_key',
  TTS_VOICE: 'edu_tts_voice_uri'
};

let courses = [];
let completions = [];
let activeCategory = '全部';
let currentCourse = null;
let currentSlideIdx = 0;
let isPlaying = false;
let playTimer = null;
let animFrameId = null;
let animStartTime = 0;
let quizAnswersState = {}; // { slideIndex: { selected, correct } }
let completionRecordedForCourse = {};

// AI Studio draft state
let draftCourse = null;
let studioUploadedFile = null; // { name, mimeType, base64Data, textContent }

// Lv.5 Live Classroom state
let currentLiveCourseId = '';
let liveRole = 'tutor';
let livePollTimer = null;
let liveState = { currentSlide: 1, roundId: 1, answers: { A: 0, B: 0, C: 0, D: 0 }, voters: [], totalVotes: 0, audio: { configured: false, active: false, sfuSessionId: '', trackName: '' } };
let studentSubmittedRoundKey = '';
let studentSelectedOpt = '';

// Lv.5 Cloudflare Realtime SFU 語音廣播狀態
let livePubPc = null;
let livePubStream = null;
let livePubCourseId = '';
let livePubMuted = false;
let liveAudioCtx = null;
let liveMeterRaf = null;
let liveSubPc = null;
let liveSubSessionId = '';
let liveSubListening = false;
let liveSubRemoteSessionId = '';

// Admin state
let adminUnlocked = false;
let verifiedAdminPwd = '';
let currentQrUrl = '';

function adminHeaders(extra = {}) {
  return {
    'Content-Type': 'application/json',
    'X-Admin-Password': verifiedAdminPwd,
    ...extra
  };
}
let deferredInstallPrompt = null;
let currentAudio = null;
let selectedVoiceURI = localStorage.getItem(STORAGE_KEYS.TTS_VOICE) || '';
const slideImageCache = new Map();
const svgImageCache = new Map();
let isRecordingWebm = false;

// ---------------- Theme Toggle (Shiny Chemical Light / Dark) ----------------
function updateThemeBtn() {
  const theme = document.documentElement.getAttribute('data-theme') || 'light';
  const icon = document.getElementById('theme-toggle-icon');
  const label = document.getElementById('theme-toggle-label');
  if (icon) icon.textContent = theme === 'dark' ? '🌙' : '☀️';
  if (label) label.textContent = theme === 'dark' ? '深色' : '淺色';
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('edu_theme', next);
  updateThemeBtn();
}

// ---------------- Initialization ----------------
window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('env-footer-badge').textContent = ENV_LABEL;
  updateThemeBtn();
  updateNetworkBadge();
  populateTtsVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = populateTtsVoices;
  }

  const savedLearner = localStorage.getItem(STORAGE_KEYS.LEARNER) || '';
  if (savedLearner) document.getElementById('learner-name-input').value = savedLearner;

  const savedKey = localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || '';
  if (savedKey) document.getElementById('studio-api-key').value = savedKey;

  initPwaInstallAndUpdate();
  window.addEventListener('online', () => {
    updateNetworkBadge();
    syncOfflineQueue();
  });
  window.addEventListener('offline', updateNetworkBadge);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'slide-completed' && currentCourse) {
      jumpToCourseQuiz();
      showToast('🎉 動畫教學觀看完成！請完成下方隨堂測驗以登錄完課紀錄', '📝');
    }
  });

  await loadCourses(false);
  await syncOfflineQueue();

  // Check URL params for direct course or live student mode
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const role = params.get('role');
  const cId = params.get('course');
  if (mode === 'live') {
    if (cId) currentLiveCourseId = cId;
    switchTab('live');
    setLiveRole(role === 'student' ? 'student' : 'tutor');
  } else if (cId) {
    openCoursePlayer(cId);
  }
});

function showToast(msg, icon = '✅') {
  const el = document.getElementById('toast');
  document.getElementById('toast-icon').textContent = icon;
  document.getElementById('toast-msg').textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3200);
}

function saveLearnerName(val) {
  localStorage.setItem(STORAGE_KEYS.LEARNER, val.trim());
  if (typeof liveRole !== 'undefined' && liveRole === 'student' && typeof sendLivePresence === 'function') {
    sendLivePresence(false);
  }
}

let pendingNameAction = null;

function getLearnerName() {
  return (document.getElementById('learner-name-input').value || '').trim();
}

function requireLearnerName(onReady) {
  const val = getLearnerName();
  if (val && val !== '匿名學員') {
    return val;
  }
  pendingNameAction = typeof onReady === 'function' ? onReady : null;
  const modal = document.getElementById('learner-name-modal');
  const inp = document.getElementById('modal-learner-input');
  if (modal && inp) {
    inp.value = '';
    modal.classList.remove('hidden');
    setTimeout(() => inp.focus(), 50);
  }
  showToast('請先填寫姓名／工號（系統禁止匿名送出）', '⚠️');
  return null;
}

function submitLearnerNameModal() {
  const inp = document.getElementById('modal-learner-input');
  const val = (inp?.value || '').trim();
  if (!val || val === '匿名學員') {
    showToast('請輸入真實姓名或工號，不可使用匿名！', '❌');
    if (inp) inp.focus();
    return;
  }
  const topInp = document.getElementById('learner-name-input');
  if (topInp) topInp.value = val;
  saveLearnerName(val);
  document.getElementById('learner-name-modal')?.classList.add('hidden');
  const cb = pendingNameAction;
  pendingNameAction = null;
  if (cb) cb();
}

function updateNetworkBadge() {
  const dot = document.getElementById('net-dot');
  const label = document.getElementById('net-label');
  const queue = getOfflineQueue();
  const qBadge = document.getElementById('queue-badge');
  document.getElementById('queue-count').textContent = queue.length;
  qBadge.classList.toggle('hidden', queue.length === 0);

  if (IS_FILE_PROTO) {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    label.textContent = '純網頁離線版 (LocalStorage)';
  } else if (!navigator.onLine) {
    dot.className = 'w-2 h-2 rounded-full bg-rose-500';
    label.textContent = '離線模式 (自動暫存)';
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    label.textContent = `連線中 (${ENV_LABEL})`;
  }
}

function initPwaInstallAndUpdate() {
  if (IS_FILE_PROTO) return;
  const banner = document.getElementById('pwa-install-banner');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!sessionStorage.getItem('pwa_banner_dismissed')) {
      banner.classList.remove('hidden');
    }
  });
  document.getElementById('btn-pwa-install').onclick = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    banner.classList.add('hidden');
  };
  document.getElementById('btn-pwa-dismiss').onclick = () => {
    sessionStorage.setItem('pwa_banner_dismissed', '1');
    banner.classList.add('hidden');
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
      reg.onupdatefound = () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.onstatechange = () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            document.getElementById('updateBanner').classList.remove('hidden');
          }
        };
      };
    }).catch(() => {});
  }
}

// ---------------- Tab Switching ----------------
function switchTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabId}`).classList.remove('hidden');
  const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  if (btn) btn.classList.add('active');

  if (tabId !== 'player') stopAutoPlay();
  if (tabId === 'live') {
    populateLiveCourseSelect();
    startLivePolling();
  } else {
    stopLivePolling();
  }
  if (tabId === 'studio') {
    if (!adminUnlocked) {
      const inp = document.getElementById('studio-pwd-input');
      if (inp) {
        inp.value = '';
        setTimeout(() => inp.focus(), 50);
      }
    } else {
      document.getElementById('studio-lock-box')?.classList.add('hidden');
      document.getElementById('studio-content')?.classList.remove('hidden');
    }
  }
  if (tabId === 'admin') {
    if (!adminUnlocked) {
      const inp = document.getElementById('admin-pwd-input');
      inp.value = '';
      setTimeout(() => inp.focus(), 50);
    } else {
      document.getElementById('admin-lock-box')?.classList.add('hidden');
      document.getElementById('admin-content')?.classList.remove('hidden');
      loadCompletions();
      renderAdminCourses();
    }
  }
}

function handleVisibilityChange() {
  const liveVisible = !document.getElementById('tab-live').classList.contains('hidden');
  if (document.hidden) {
    stopLivePolling();
  } else if (liveVisible) {
    startLivePolling();
  }
}

// ---------------- Data Loading & Offline Queue ----------------
function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.QUEUE) || '[]');
  } catch {
    return [];
  }
}

function pushOfflineQueue(item) {
  const q = getOfflineQueue();
  q.push(item);
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(q));
  updateNetworkBadge();
}

async function syncOfflineQueue() {
  if (IS_FILE_PROTO || !navigator.onLine) return;
  const q = getOfflineQueue();
  if (q.length === 0) return;

  const remaining = [];
  let synced = 0;
  for (const item of q) {
    try {
      const res = await fetch(item.url, {
        method: item.method || 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.body)
      });
      if (res.ok) synced++;
      else remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(remaining));
  updateNetworkBadge();
  if (synced > 0) showToast(`已自動補傳 ${synced} 筆離線學習紀錄至雲端！`, '☁️');
}

async function loadCourses(showNotice = false) {
  const defaults = Array.isArray(window.DEFAULT_COURSES) ? window.DEFAULT_COURSES : [];
  let loaded = null;

  if (!IS_FILE_PROTO && navigator.onLine) {
    try {
      const res = await fetch('/api/courses');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.courses) && data.courses.length > 0) {
          loaded = data.courses;
        }
      }
    } catch { /* fallback below */ }
  }

  if (!loaded) {
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.COURSES) || 'null');
      if (Array.isArray(cached) && cached.length > 0) loaded = cached;
    } catch { /* ignore */ }
  }

  // Merge defaults so built-in enterprise courses are always available if missing
  const map = new Map();
  defaults.forEach(c => map.set(c.id, c));
  (loaded || []).forEach(c => map.set(c.id, c));
  courses = Array.from(map.values());
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));

  renderLobby();
  if (showNotice) showToast(`已載入 ${courses.length} 堂教學課程`, '📚');
}

// ---------------- TAB 1: Lobby ----------------
function renderLobby() {
  const cats = ['全部', ...new Set(courses.map(c => c.category || '一般SOP'))];
  const catBox = document.getElementById('lobby-categories');
  catBox.innerHTML = cats.map(cat => `
    <button type="button" onclick="activeCategory='${cat.replace(/'/g, "\\'")}'; renderLobby();"
      class="px-3 py-1 rounded-full text-xs font-semibold border transition ${
        activeCategory === cat
          ? 'bg-[#036eb8] text-white border-[#036eb8] shadow-sm'
          : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:border-[#036eb8] hover:text-[var(--primary)]'
      }">${cat}</button>
  `).join('');

  const kw = (document.getElementById('lobby-search').value || '').trim().toLowerCase();
  const filtered = courses.filter(c => {
    const matchCat = activeCategory === '全部' || (c.category || '一般SOP') === activeCategory;
    const matchKw = !kw || `${c.code} ${c.title} ${c.summary}`.toLowerCase().includes(kw);
    return matchCat && matchKw;
  });

  const grid = document.getElementById('lobby-grid');
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full text-center py-12 text-xs text-[var(--muted-foreground)]">找不到符合條件的課程，可前往「✨ AI 匯入生課工作站」立即建立！</div>`;
    return;
  }

  grid.innerHTML = filtered.map(c => {
    const slideCount = (c.slides || []).length;
    const quizCount = (c.slides || []).filter(s => s.type === 'interactive').length;
    const hasExt = Boolean(c.externalVideoUrl);
    const hasImg = (c.slides || []).some(s => Boolean(s.imageUrl));
    const rev = getReviewStatus(c);
    return `
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-3 hover:border-sky-500/50 transition">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono font-bold">${escapeHtml(c.code || 'SOP')}</span>
            <span class="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-semibold">${escapeHtml(c.category || '一般SOP')}</span>
          </div>
          <h3 class="text-sm font-bold leading-snug">${escapeHtml(c.title)}</h3>
          <p class="text-xs text-[var(--muted-foreground)] line-clamp-2">${escapeHtml(c.summary || '')}</p>
          <div class="flex flex-wrap gap-2 text-[11px] text-[var(--muted-foreground)] pt-1">
            <span>🎞️ ${slideCount} 分鏡</span>
            <span>📝 ${quizCount} 測驗</span>
            ${hasImg ? '<span class="text-sky-400">🖼️ 原版簡報+台灣配音</span>' : ''}
            ${hasExt ? `<span class="text-emerald-400">${/\.html(?:[?#].*)?$/i.test(c.externalVideoUrl) ? '🎬 互動模擬動畫' : '🎬 含實拍影片'}</span>` : ''}
            <span class="px-1.5 py-0.5 rounded ${rev.badgeClass}" title="對應文件版次 ${escapeAttr(c.docVersion || 'v1.0')}｜上次檢視 ${escapeAttr(c.lastReviewedAt || '未設定')}">${rev.icon} ${escapeHtml(c.docVersion || 'v1.0')}</span>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border)] text-xs">
          <button type="button" onclick="openCoursePlayer('${escapeAttr(c.id)}')" class="col-span-2 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-bold hover:opacity-90">
            ▶️ 開始觀看互動教學影片
          </button>
          <button type="button" onclick="openLiveTutor('${escapeAttr(c.id)}')" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-semibold hover:border-indigo-400">
            📡 現場帶班
          </button>
          <button type="button" onclick="showQrModal('${escapeAttr(c.id)}', false)" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-semibold hover:border-sky-400">
            🔗 QR 分享
          </button>
        </div>
      </div>
    `;
  }).join('');
}

// ---------------- TAB 2: Video Player & Canvas Recorder ----------------
function openCoursePlayer(courseId) {
  const found = courses.find(c => c.id === courseId);
  if (!found) return;
  currentCourse = found;
  currentSlideIdx = 0;
  quizAnswersState = {};
  stopAutoPlay();

  document.getElementById('player-course-code').textContent = found.code || 'SOP';
  document.getElementById('player-course-cat').textContent = found.category || '一般SOP';
  document.getElementById('player-course-title').textContent = found.title;

  const modeSwitch = document.getElementById('player-mode-switch');
  const btnC = document.getElementById('btn-mode-canvas');
  const btnE = document.getElementById('btn-mode-external');
  const isInteractiveHtml = /\.html(?:[?#].*)?$/i.test(found.externalVideoUrl || '');

  if (found.externalVideoUrl) {
    modeSwitch.classList.remove('hidden');
    btnE.textContent = isInteractiveHtml ? '🎬 互動動畫教學' : '🎞️ 實拍影片';
    btnC.textContent = isInteractiveHtml ? '📝 簡報分鏡與測驗' : '✨ AI 互動動畫';
  } else {
    modeSwitch.classList.add('hidden');
  }
  renderPlayerChapters();
  loadPlayerSlide(0);
  setPlayerMediaMode(isInteractiveHtml ? 'external' : 'canvas');
  switchTab('player');
}

function setPlayerMediaMode(mode) {
  const canvasWrap = document.getElementById('canvas-stage-wrap');
  const extWrap = document.getElementById('external-video-wrap');
  const btnC = document.getElementById('btn-mode-canvas');
  const btnE = document.getElementById('btn-mode-external');
  const btnJump = document.getElementById('btn-jump-quiz');
  const isInteractiveHtml = /\.html(?:[?#].*)?$/i.test(currentCourse?.externalVideoUrl || '');
  const hasQuiz = Boolean((currentCourse?.slides || []).some(s => s.type === 'interactive'));

  if (mode === 'external' && currentCourse?.externalVideoUrl) {
    stopAutoPlay();
    canvasWrap.classList.add('hidden');
    extWrap.classList.remove('hidden');
    extWrap.className = isInteractiveHtml
      ? 'w-full h-[620px] sm:h-[660px] rounded-xl overflow-hidden border border-[var(--border)] bg-[#0b0f19]'
      : 'w-full aspect-video rounded-xl overflow-hidden border border-[var(--border)] bg-black';
    btnE.className = 'px-2.5 py-1 bg-[#036eb8] text-white font-semibold';
    btnC.className = 'px-2.5 py-1 bg-[var(--background)] text-[var(--muted-foreground)] font-semibold';
    if (btnJump) btnJump.classList.toggle('hidden', !(isInteractiveHtml && hasQuiz));
    extWrap.innerHTML = buildExternalVideoEmbed(currentCourse.externalVideoUrl);
  } else {
    extWrap.classList.add('hidden');
    extWrap.innerHTML = '';
    canvasWrap.classList.remove('hidden');
    btnC.className = 'px-2.5 py-1 bg-[#036eb8] text-white font-semibold';
    btnE.className = 'px-2.5 py-1 bg-[var(--background)] text-[var(--muted-foreground)] font-semibold';
    if (btnJump) btnJump.classList.add('hidden');
  }
}

function jumpToCourseQuiz() {
  if (!currentCourse?.slides?.length) return;
  setPlayerMediaMode('canvas');
  const firstQuizIdx = currentCourse.slides.findIndex(s => s.type === 'interactive');
  loadPlayerSlide(firstQuizIdx >= 0 ? firstQuizIdx : currentCourse.slides.length - 1);
  const quizCard = document.getElementById('player-quiz-card');
  if (quizCard) {
    setTimeout(() => quizCard.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  }
}

function buildExternalVideoEmbed(url) {
  if (/\.html(?:[?#].*)?$/i.test(url)) {
    return `<iframe class="w-full h-full border-0 bg-[#0b0f19]" src="${escapeAttr(url)}" allow="autoplay" allowfullscreen></iframe>`;
  }
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    return `<iframe class="w-full h-full" src="https://www.youtube.com/embed/${ytMatch[1]}" frameborder="0" allowfullscreen></iframe>`;
  }
  return `<video class="w-full h-full" src="${escapeAttr(url)}" controls playsinline></video>`;
}

function renderPlayerChapters() {
  const box = document.getElementById('player-chapters');
  if (!currentCourse) return;
  box.innerHTML = (currentCourse.slides || []).map((s, idx) => `
    <button type="button" onclick="loadPlayerSlide(${idx})"
      class="p-2 rounded-lg border text-left text-[11px] transition ${
        idx === currentSlideIdx
          ? 'border-[#fd7924] bg-[var(--accent-soft)] text-[var(--foreground)] font-semibold'
          : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[#036eb8] hover:text-[var(--primary)]'
      }">
      <div class="font-bold">${idx + 1}. ${s.type === 'interactive' ? '📝 測驗' : '🎞️ 講解'}</div>
      <div class="truncate">${escapeHtml(s.title || '')}</div>
    </button>
  `).join('');
}

function sanitizeSvg(raw) {
  const s = String(raw || '').trim();
  if (!s || !/<svg[\s>]/i.test(s)) return '';
  let clean = s
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
  clean = clean.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
    let next = attrs.replace(/\s(width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    if (!/preserveAspectRatio/i.test(next)) next += ' preserveAspectRatio="xMidYMid meet"';
    return `<svg${next} width="100%" height="100%">`;
  });
  return clean;
}

function buildAutoProcessSvg(slide) {
  const steps = (slide.bullets && slide.bullets.length ? slide.bullets : [slide.headline || slide.title || '重點步驟']).slice(0, 4);
  const colors = ['#38bdf8', '#10b981', '#f59e0b', '#a855f7'];
  const rowH = 66;
  const gap = 16;
  const startY = Math.max(20, Math.round((360 - (steps.length * rowH + (steps.length - 1) * gap)) / 2));

  const nodes = steps.map((txt, i) => {
    const y = startY + i * (rowH + gap);
    const col = colors[i % colors.length];
    const shortTxt = escapeHtml(String(txt).slice(0, 24) + (String(txt).length > 24 ? '…' : ''));
    const arrow = i < steps.length - 1 ? `
      <line x1="280" y1="${y + rowH}" x2="280" y2="${y + rowH + gap}" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="4 4">
        <animate attributeName="stroke-dashoffset" from="8" to="0" dur="0.9s" repeatCount="indefinite" />
      </line>
      <polygon points="274,${y + rowH + gap - 5} 286,${y + rowH + gap - 5} 280,${y + rowH + gap}" fill="#38bdf8" />` : '';
    return `
      <g>
        <rect x="28" y="${y}" width="504" height="${rowH}" rx="12" fill="#1e293b" stroke="${col}" stroke-width="1.6" stroke-opacity="0.7" />
        <circle cx="62" cy="${y + rowH / 2}" r="15" fill="${col}" fill-opacity="0.2" stroke="${col}" stroke-width="1.5">
          <animate attributeName="r" values="14;16;14" dur="2.2s" begin="${(i * 0.4).toFixed(1)}s" repeatCount="indefinite" />
        </circle>
        <text x="62" y="${y + rowH / 2 + 5}" text-anchor="middle" fill="${col}" font-size="14" font-weight="bold" font-family="sans-serif">${i + 1}</text>
        <text x="92" y="${y + rowH / 2 + 5}" fill="#f8fafc" font-size="16" font-weight="600" font-family="sans-serif">${shortTxt}</text>
      </g>${arrow}`;
  }).join('');

  return `<svg viewBox="0 0 560 360" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
    <rect width="560" height="360" rx="14" fill="#0f172a" />
    ${nodes}
  </svg>`;
}

function getCachedSvgImage(svgMarkup) {
  if (!svgMarkup) return null;
  let img = svgImageCache.get(svgMarkup);
  if (!img) {
    img = new Image();
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    img.src = URL.createObjectURL(blob);
    svgImageCache.set(svgMarkup, img);
  }
  return img;
}

function loadPlayerSlide(idx) {
  if (!currentCourse || !currentCourse.slides?.length) return;
  currentSlideIdx = Math.max(0, Math.min(idx, currentCourse.slides.length - 1));
  const slide = currentCourse.slides[currentSlideIdx];
  document.getElementById('player-slide-badge').textContent = `${currentSlideIdx + 1} / ${currentCourse.slides.length}`;
  renderPlayerChapters();

  // Sync embedded interactive animation iframe (e.g. pvrv / nitrogen) on slide change / autoplay
  const extIframe = document.querySelector('#external-video-wrap iframe');
  if (extIframe && extIframe.contentWindow) {
    try {
      extIframe.contentWindow.postMessage({
        type: 'sync-slide',
        slideIndex: currentSlideIdx,
        slideType: slide.type || 'slide',
        slideTitle: slide.title || ''
      }, '*');
    } catch (_) {}
  }

  // Live animated SVG stage overlay for lecture slides without static imageUrl
  const svgOverlay = document.getElementById('svg-stage-overlay');
  if (svgOverlay) {
    if (slide.type === 'slide' && !slide.imageUrl) {
      const svgMarkup = sanitizeSvg(slide.svgCode) || buildAutoProcessSvg(slide);
      svgOverlay.innerHTML = svgMarkup;
      svgOverlay.classList.remove('hidden');
      getCachedSvgImage(svgMarkup);
    } else {
      svgOverlay.classList.add('hidden');
      svgOverlay.innerHTML = '';
    }
  }

  // Start canvas animation
  animStartTime = performance.now();
  if (animFrameId) cancelAnimationFrame(animFrameId);
  const loop = (now) => {
    const elapsed = (now - animStartTime) / 1000;
    renderSlideToCanvas(slide, currentCourse, currentSlideIdx, currentCourse.slides.length, elapsed);
    animFrameId = requestAnimationFrame(loop);
  };
  animFrameId = requestAnimationFrame(loop);

  // Quiz card handling
  const quizCard = document.getElementById('player-quiz-card');
  if (slide.type === 'interactive') {
    quizCard.classList.remove('hidden');
    renderPlayerQuiz(slide);
  } else {
    quizCard.classList.add('hidden');
  }

  // TTS / MP3 if playing
  if (isPlaying) {
    speakNarration(slide, () => {
      if (!isPlaying) return;
      if (slide.type === 'interactive' && !quizAnswersState[slide.index]) {
        stopAutoPlay();
        showToast('已暫停於隨堂測驗，請作答後繼續！', '📝');
        return;
      }
      if (currentSlideIdx < currentCourse.slides.length - 1) {
        playTimer = setTimeout(() => loadPlayerSlide(currentSlideIdx + 1), 900);
      } else {
        stopAutoPlay();
        recordSelfCompletion();
      }
    });
  } else if (currentSlideIdx === currentCourse.slides.length - 1) {
    // Check if all quizzes answered on last slide
    const quizzes = currentCourse.slides.filter(s => s.type === 'interactive');
    if (quizzes.length === 0 || Object.keys(quizAnswersState).length >= quizzes.length) {
      recordSelfCompletion();
    }
  }
}

function renderPlayerQuiz(slide) {
  document.getElementById('player-quiz-question').textContent = slide.headline;
  document.getElementById('player-quiz-progress').textContent = `第 ${slide.index} 鏡`;
  const optBox = document.getElementById('player-quiz-options');
  const fbBox = document.getElementById('player-quiz-feedback');
  const prevState = quizAnswersState[slide.index];

  optBox.innerHTML = Object.entries(slide.options || {}).map(([key, val]) => {
    let cls = 'border-[var(--border)] bg-[var(--background)] hover:border-sky-400';
    if (prevState) {
      if (key === slide.correctAnswer) cls = 'border-emerald-500 bg-emerald-500/20 text-emerald-200';
      else if (key === prevState.selected) cls = 'border-rose-500 bg-rose-500/20 text-rose-200';
    }
    return `
      <button type="button" onclick="answerPlayerQuiz(${slide.index}, '${key}')"
        class="p-3 rounded-lg border text-left text-xs font-medium transition ${cls}">
        <span class="font-bold mr-1.5">${key}.</span>${escapeHtml(val)}
      </button>
    `;
  }).join('');

  if (prevState) {
    fbBox.classList.remove('hidden');
    fbBox.className = `rounded-lg p-3 text-xs font-medium ${
      prevState.correct ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40' : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
    }`;
    fbBox.textContent = (prevState.correct ? '🎉 答對了！' : `❌ 答錯了，正確答案為 ${slide.correctAnswer}。`) + (slide.explanation || '');
  } else {
    fbBox.classList.add('hidden');
  }
}

function answerPlayerQuiz(slideIndex, selectedKey) {
  const slide = currentCourse.slides.find(s => s.index === slideIndex);
  if (!slide) return;
  const isCorrect = selectedKey === slide.correctAnswer;
  quizAnswersState[slideIndex] = { selected: selectedKey, correct: isCorrect };
  renderPlayerQuiz(slide);

  const quizzes = currentCourse.slides.filter(s => s.type === 'interactive');
  if (Object.keys(quizAnswersState).length >= quizzes.length && currentSlideIdx === currentCourse.slides.length - 1) {
    recordSelfCompletion();
  } else if (isCorrect && currentSlideIdx < currentCourse.slides.length - 1) {
    showToast('答對了！可點擊「下一鏡」或「自動播放」繼續', '🎉');
  }
}

function togglePlayPause() {
  if (!currentCourse) return;
  if (isPlaying) {
    stopAutoPlay();
  } else {
    isPlaying = true;
    document.getElementById('btn-play-toggle').textContent = '⏸ 暫停播放';
    loadPlayerSlide(currentSlideIdx);
  }
}

function stopAutoPlay() {
  isPlaying = false;
  clearTimeout(playTimer);
  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.currentTime = 0; } catch {}
    currentAudio = null;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  const btn = document.getElementById('btn-play-toggle');
  if (btn) btn.textContent = '▶️ 自動播放';
}

function playerPrev() {
  stopAutoPlay();
  if (currentSlideIdx > 0) loadPlayerSlide(currentSlideIdx - 1);
}

function playerNext() {
  stopAutoPlay();
  if (currentCourse && currentSlideIdx < currentCourse.slides.length - 1) {
    loadPlayerSlide(currentSlideIdx + 1);
  } else if (currentCourse) {
    recordSelfCompletion();
  }
}

function getRankedTaiwanVoices() {
  if (!('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const score = (v) => {
    const lang = (v.lang || '').toLowerCase();
    const name = (v.name || '').toLowerCase();
    if (lang.includes('zh-cn') || lang.includes('zh_cn') || name.includes('mainland') || name.includes('china')) return -100;
    let s = 0;
    if (lang === 'zh-tw' || lang === 'zh_tw') s += 100;
    else if (lang.startsWith('zh') && (name.includes('taiwan') || name.includes('臺灣') || name.includes('台灣'))) s += 90;
    else if (lang.startsWith('zh-hk') || lang.startsWith('zh-hant')) s += 30;
    else return -200;

    if (name.includes('hsiaochen') || name.includes('曉臻')) s += 60;
    if (name.includes('yunjhe') || name.includes('雲哲')) s += 55;
    if (name.includes('hsiaoyu') || name.includes('曉雨')) s += 50;
    if (name.includes('natural') || name.includes('online')) s += 30;
    if (name.includes('google') && (name.includes('taiwan') || name.includes('臺灣') || name.includes('台灣'))) s += 45;
    if (name.includes('meijia') || name.includes('美佳')) s += 40;
    if (name.includes('yating') || name.includes('hanhan') || name.includes('zhiwei')) s += 20;
    return s;
  };
  return voices
    .map(v => ({ voice: v, score: score(v) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(x => x.voice);
}

function populateTtsVoices() {
  const sel = document.getElementById('sel-tts-voice');
  if (!sel) return;
  const twVoices = getRankedTaiwanVoices();
  const prev = selectedVoiceURI || sel.value;
  sel.innerHTML = `<option value="">🇹🇼 自動推薦台灣聲線${twVoices[0] ? ` (${twVoices[0].name.replace(/Microsoft |Google |Online \(Natural\) - /g, '')})` : ''}</option>` +
    twVoices.map(v => `<option value="${escapeAttr(v.voiceURI)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`).join('');
  if (prev && twVoices.some(v => v.voiceURI === prev)) {
    sel.value = prev;
  }
}

function onTtsVoiceChange(uri) {
  selectedVoiceURI = uri;
  localStorage.setItem(STORAGE_KEYS.TTS_VOICE, uri);
}

function speakNarration(slideOrText, onDone) {
  const slide = typeof slideOrText === 'object' && slideOrText !== null ? slideOrText : { narration: String(slideOrText || '') };
  const text = slide.narration || slide.headline || '';
  const audioUrl = slide.audioUrl || '';
  const ttsOn = document.getElementById('chk-tts-enabled').checked;
  const speed = parseFloat(document.getElementById('sel-play-speed').value || '1.2');

  if (!ttsOn) {
    const dur = Math.max(3500, Math.min(9000, text.length * 140 / speed));
    playTimer = setTimeout(() => onDone && onDone(), dur);
    return;
  }

  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.currentTime = 0; } catch {}
    currentAudio = null;
  }

  if (audioUrl) {
    let finished = false;
    const doneOnce = () => {
      if (finished) return;
      finished = true;
      onDone && onDone();
    };
    const audio = new Audio(audioUrl);
    audio.playbackRate = speed;
    currentAudio = audio;
    audio.onended = doneOnce;
    audio.onerror = () => {
      if (finished) return;
      finished = true;
      speakWithTaiwanTts(text, speed, onDone);
    };
    audio.play().catch(() => {
      if (finished) return;
      finished = true;
      speakWithTaiwanTts(text, speed, onDone);
    });
    return;
  }

  speakWithTaiwanTts(text, speed, onDone);
}

function speakWithTaiwanTts(text, speed, onDone) {
  if (!('speechSynthesis' in window) || !text) {
    const dur = Math.max(3500, Math.min(9000, (text || '').length * 140 / speed));
    playTimer = setTimeout(() => onDone && onDone(), dur);
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'zh-TW';
  utter.rate = speed;

  const twVoices = getRankedTaiwanVoices();
  const chosen = (selectedVoiceURI && twVoices.find(v => v.voiceURI === selectedVoiceURI)) || twVoices[0];
  if (chosen) utter.voice = chosen;

  let finished = false;
  const doneOnce = () => {
    if (finished) return;
    finished = true;
    onDone && onDone();
  };
  utter.onend = doneOnce;
  utter.onerror = doneOnce;
  window.speechSynthesis.speak(utter);
  // Safety timeout in case browser speechSynthesis stalls
  playTimer = setTimeout(doneOnce, Math.max(6000, text.length * 260 / speed));
}

async function recordSelfCompletion() {
  if (!currentCourse || completionRecordedForCourse[currentCourse.id]) return;
  const learnerName = requireLearnerName(() => recordSelfCompletion());
  if (!learnerName) return;

  const quizzes = currentCourse.slides.filter(s => s.type === 'interactive');
  const correctCount = quizzes.filter(q => quizAnswersState[q.index]?.correct).length;
  const score = quizzes.length > 0 ? Math.round((correctCount / quizzes.length) * 100) : 100;

  completionRecordedForCourse[currentCourse.id] = true;
  const payload = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    courseId: currentCourse.id,
    courseTitle: currentCourse.title,
    learnerName,
    score,
    totalQuestions: quizzes.length,
    mode: 'self',
    details: quizAnswersState
  };

  if (IS_FILE_PROTO || !navigator.onLine) {
    pushOfflineQueue({ url: '/api/completions', method: 'POST', body: payload });
    showToast(`完課紀錄已離線暫存（得分 ${score} 分），連網後自動補傳！`, '💾');
    return;
  }

  try {
    const res = await fetch('/api/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      showToast(`恭喜完課！已登錄 ${payload.learnerName} 成績（${score} 分）`, '🏆');
    } else {
      pushOfflineQueue({ url: '/api/completions', method: 'POST', body: payload });
      showToast('雲端暫忙，完課紀錄已自動排入離線補傳佇列', '⏳');
    }
  } catch {
    pushOfflineQueue({ url: '/api/completions', method: 'POST', body: payload });
    showToast('網路中斷，完課紀錄已暫存並將於連網時自動補傳', '💾');
  }
}

// ---------------- Canvas Renderer & WebM Recorder ----------------
function renderSlideToCanvas(slide, course, idx, total, elapsedSec) {
  const canvas = document.getElementById('video-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#091124');
  grad.addColorStop(1, '#14203c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // Top Header Bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(0, 0, W, 76);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(0, 74, W * ((idx + 1) / total), 4);

  ctx.font = 'bold 22px "Noto Sans TC", sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`${course.code || 'SOP'} ｜ ${course.category || ''}`, 44, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`第 ${idx + 1} / ${total} 鏡`, W - 44, 46);
  ctx.textAlign = 'left';

  // Body: Image Slide, Quiz Options, or Bullets
  if (slide.imageUrl) {
    let img = slideImageCache.get(slide.imageUrl);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = slide.imageUrl;
      slideImageCache.set(slide.imageUrl, img);
    }
    const boxX = 40;
    const boxY = 84;
    const boxW = W - 80;
    const boxH = H - 188;
    if (img.complete && img.naturalWidth > 0) {
      const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = boxX + (boxW - dw) / 2;
      const dy = boxY + (boxH - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    } else {
      ctx.font = 'bold 24px "Noto Sans TC", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.fillText('🖼️ 正在載入原版簡報圖卡...', W / 2, boxY + boxH / 2);
      ctx.textAlign = 'left';
    }
  } else {
    // Badge
    ctx.fillStyle = slide.type === 'interactive' ? 'rgba(16,185,129,0.2)' : 'rgba(14,165,233,0.2)';
    ctx.fillRect(44, 102, 160, 34);
    ctx.font = 'bold 18px "Noto Sans TC", sans-serif';
    ctx.fillStyle = slide.type === 'interactive' ? '#34d399' : '#38bdf8';
    ctx.fillText(slide.type === 'interactive' ? '📝 隨堂互動測驗' : '🎬 實務重點講解', 56, 125);

    const hasSvgPanel = slide.type === 'slide';
    const contentMaxW = hasSvgPanel ? Math.floor(W * 0.49) : (W - 100);

    // Headline
    ctx.font = `bold ${hasSvgPanel ? 32 : 38}px "Noto Sans TC", sans-serif`;
    ctx.fillStyle = '#f8fafc';
    const headLines = wrapText(ctx, slide.headline || slide.title || '', contentMaxW);
    let curY = 186;
    headLines.slice(0, 2).forEach(line => {
      ctx.fillText(line, 48, curY);
      curY += hasSvgPanel ? 42 : 48;
    });

    curY += 16;
    if (slide.type === 'interactive' && slide.options) {
      Object.entries(slide.options).forEach(([k, v], i) => {
        const alpha = Math.min(1, Math.max(0.15, (elapsedSec - i * 0.2) * 2));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(48, curY, W - 96, 56);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.strokeRect(48, curY, W - 96, 56);
        ctx.font = 'bold 23px "Noto Sans TC", sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`${k}. ${v}`, 68, curY + 36);
        curY += 68;
      });
      ctx.globalAlpha = 1;
    } else {
      (slide.bullets || []).slice(0, 4).forEach((b, i) => {
        const alpha = Math.min(1, Math.max(0.15, (elapsedSec - i * 0.35) * 1.8));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(62, curY - 7, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `${hasSvgPanel ? 22 : 25}px "Noto Sans TC", sans-serif`;
        ctx.fillStyle = '#e2e8f0';
        const lines = wrapText(ctx, b, contentMaxW - 40);
        lines.slice(0, 2).forEach(ln => {
          ctx.fillText(ln, 82, curY);
          curY += 32;
        });
        curY += 12;
      });
      ctx.globalAlpha = 1;

      if (slide.callout) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
        ctx.fillRect(48, H - 180, contentMaxW, 62);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(48, H - 180, 6, 62);
        ctx.font = 'bold 19px "Noto Sans TC", sans-serif';
        ctx.fillStyle = '#fcd34d';
        const callText = wrapText(ctx, `💡 ${slide.callout}`, contentMaxW - 36)[0] || '';
        ctx.fillText(callText, 66, H - 142);
      }

      if (isRecordingWebm) {
        const svgImg = getCachedSvgImage(sanitizeSvg(slide.svgCode) || buildAutoProcessSvg(slide));
        if (svgImg && svgImg.complete && svgImg.naturalWidth > 0) {
          ctx.drawImage(svgImg, Math.floor(W * 0.53), 94, Math.floor(W * 0.44), H - 208);
        }
      }
    }
  }

  // Subtitle Bar
  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
  ctx.fillRect(0, H - 96, W, 96);
  ctx.font = '22px "Noto Sans TC", sans-serif';
  ctx.fillStyle = '#f1f5f9';
  const subLines = wrapText(ctx, slide.narration || '', W - 100);
  ctx.textAlign = 'center';
  if (subLines[0]) ctx.fillText(subLines[0], W / 2, H - 56);
  if (subLines[1]) ctx.fillText(subLines[1], W / 2, H - 24);
  ctx.textAlign = 'left';
}

function wrapText(ctx, text, maxWidth) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  for (const ch of chars) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function recordCourseWebm() {
  if (!currentCourse || !currentCourse.slides?.length) return;
  if (typeof MediaRecorder === 'undefined') {
    showToast('此瀏覽器不支援 MediaRecorder 錄影', '❌');
    return;
  }
  stopAutoPlay();
  const canvas = document.getElementById('video-canvas');
  const stream = canvas.captureStream(30);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    isRecordingWebm = false;
    document.getElementById('recording-indicator').classList.add('hidden');
    const blob = new Blob(chunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${currentCourse.code || 'SOP'}_${currentCourse.title}.webm`;
    a.click();
    showToast('教學影片 (.webm) 錄製完成並已開始下載！', '🎬');
  };

  isRecordingWebm = true;
  document.getElementById('recording-indicator').classList.remove('hidden');
  recorder.start();
  showToast('開始逐鏡錄製影片，請勿切換分頁...', '⏺');

  for (let i = 0; i < currentCourse.slides.length; i++) {
    loadPlayerSlide(i);
    await new Promise(r => setTimeout(r, 3200));
  }
  recorder.stop();
}

function exportVoiceJobsJson() {
  if (!currentCourse) return;
  const jobs = (currentCourse.slides || []).map(s => ({
    id: `s${String(s.index).padStart(2, '0')}`,
    title: s.title,
    text: s.narration || s.headline
  }));
  const blob = new Blob([JSON.stringify(jobs, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${currentCourse.code || 'course'}_voice_jobs.json`;
  a.click();
  showToast('已匯出 Colab T4 配音工作單 (voice_jobs.json)', '🎙️');
}

// ---------------- TAB 3: AI Studio ----------------
async function handleStudioFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const statusEl = document.getElementById('studio-file-status');
  statusEl.textContent = `讀取中：${file.name}...`;
  const lower = file.name.toLowerCase();

  try {
    if (lower.endsWith('.docx')) {
      if (typeof mammoth === 'undefined') throw new Error('mammoth.js 尚未載入');
      const buf = await file.arrayBuffer();
      const res = await mammoth.extractRawText({ arrayBuffer: buf });
      studioUploadedFile = { name: file.name, mimeType: 'text/plain', base64Data: null, textContent: res.value };
      document.getElementById('studio-raw-text').value = res.value.slice(0, 15000);
      statusEl.textContent = `✅ Word 解析成功 (${res.value.length} 字)`;
    } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
      const txt = await file.text();
      studioUploadedFile = { name: file.name, mimeType: 'text/plain', base64Data: null, textContent: txt };
      document.getElementById('studio-raw-text').value = txt.slice(0, 15000);
      statusEl.textContent = `✅ 文字檔載入成功 (${txt.length} 字)`;
    } else if (lower.endsWith('.pdf')) {
      const b64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      studioUploadedFile = { name: file.name, mimeType: 'application/pdf', base64Data: b64, textContent: '' };
      statusEl.textContent = `✅ PDF 載入成功 (${Math.round(file.size / 1024)} KB)`;
    } else {
      throw new Error('僅支援 .pdf / .docx / .txt / .md');
    }
  } catch (err) {
    statusEl.textContent = `❌ 讀取失敗：${err.message}`;
    studioUploadedFile = null;
  }
}

async function generateCourseWithAI() {
  const errEl = document.getElementById('studio-ai-error');
  errEl.textContent = '';
  if (IS_FILE_PROTO) {
    errEl.textContent = '純網頁 file:// 模式無法呼叫 AI 代理，請使用本機 PWA 伺服器或雲端版。';
    return;
  }

  const btn = document.getElementById('btn-ai-generate');
  const rawText = document.getElementById('studio-raw-text').value.trim();
  const pagesCount = document.getElementById('studio-pages').value;
  const clientApiKey = document.getElementById('studio-api-key').value.trim();

  if (!studioUploadedFile && !rawText) {
    errEl.textContent = '請先上傳檔案或貼上教材文字內容！';
    return;
  }

  btn.disabled = true;
  btn.textContent = '⏳ AI 正在動態偵測最新模型並生成課程...';

  try {
    const res = await fetch('/api/ai/generate-course', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({
        fileName: studioUploadedFile?.name || '貼上教材',
        mimeType: studioUploadedFile?.mimeType || 'text/plain',
        base64Data: studioUploadedFile?.base64Data || null,
        textContent: rawText || studioUploadedFile?.textContent || '',
        pagesCount,
        clientApiKey
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'AI 生成失敗');
    }

    document.getElementById('studio-model-badge').textContent = `模型: ${data.modelUsed}`;
    const c = data.course || {};
    draftCourse = {
      id: `course-${Date.now()}`,
      code: document.getElementById('studio-code').value.trim() || 'SOP-NEW',
      title: c.title || 'AI 生成互動教學課程',
      category: document.getElementById('studio-category').value.trim() || c.category || '一般SOP',
      summary: c.summary || '',
      externalVideoUrl: document.getElementById('studio-ext-video').value.trim(),
      slides: Array.isArray(c.slides) ? c.slides : []
    };
    renderStudioEditor();
    showToast(`生成完成！使用模型 ${data.modelUsed}`, '✨');
  } catch (err) {
    errEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '🤖 AI 立即生成互動教學影片';
  }
}

function createBlankDraft() {
  draftCourse = {
    id: `course-${Date.now()}`,
    code: document.getElementById('studio-code').value.trim() || 'SOP-CUSTOM',
    title: '自訂 SOP 互動教學課程',
    category: document.getElementById('studio-category').value.trim() || '一般SOP',
    summary: '請填寫課程簡介',
    externalVideoUrl: document.getElementById('studio-ext-video').value.trim(),
    slides: [
      { index: 1, type: 'slide', title: '第 1 頁重點', headline: '作業標準簡介', bullets: ['重點 1', '重點 2'], callout: '注意事項', narration: '歡迎學習本單元。' }
    ]
  };
  renderStudioEditor();
}

function renderStudioEditor() {
  if (!draftCourse) return;
  document.getElementById('studio-editor-panel').classList.remove('hidden');
  document.getElementById('edit-course-title').value = draftCourse.title || '';
  document.getElementById('edit-course-summary').value = draftCourse.summary || '';
  const verEl = document.getElementById('edit-course-version');
  if (verEl) verEl.value = draftCourse.docVersion || 'v1.0';
  const cycEl = document.getElementById('edit-course-cycle');
  const cycCustomEl = document.getElementById('edit-course-cycle-custom');
  if (cycEl) {
    const val = String(draftCourse.reviewCycleDays || 1095);
    const presets = ['90', '180', '365', '730', '1095'];
    if (presets.includes(val)) {
      cycEl.value = val;
      if (cycCustomEl) cycCustomEl.classList.add('hidden');
    } else {
      cycEl.value = 'custom';
      if (cycCustomEl) {
        cycCustomEl.value = val;
        cycCustomEl.classList.remove('hidden');
      }
    }
  }

  const box = document.getElementById('studio-slides-editor');
  box.innerHTML = (draftCourse.slides || []).map((s, idx) => `
    <div class="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-2 text-xs">
      <div class="flex items-center justify-between">
        <span class="font-bold text-sky-300">第 ${idx + 1} 鏡 (${s.type === 'interactive' ? '互動測驗' : '講解頁'})</span>
        <button type="button" onclick="draftCourse.slides.splice(${idx}, 1); renderStudioEditor();" class="text-rose-400 hover:underline">🗑️ 刪除此鏡</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input value="${escapeAttr(s.title || '')}" onchange="draftCourse.slides[${idx}].title=this.value" placeholder="短標題" class="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]" />
        <input value="${escapeAttr(s.headline || '')}" onchange="draftCourse.slides[${idx}].headline=this.value" placeholder="主標題 / 題幹" class="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]" />
      </div>
      ${s.type === 'interactive' ? `
        <div class="grid grid-cols-2 gap-2">
          ${['A','B','C','D'].map(k => `
            <input value="${escapeAttr(s.options?.[k] || '')}" onchange="draftCourse.slides[${idx}].options['${k}']=this.value" placeholder="選項 ${k}" class="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]" />
          `).join('')}
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
          <select onchange="draftCourse.slides[${idx}].correctAnswer=this.value" class="px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]">
            ${['A','B','C','D'].map(k => `<option value="${k}" ${s.correctAnswer === k ? 'selected' : ''}>正解: ${k}</option>`).join('')}
          </select>
          <input value="${escapeAttr(s.explanation || '')}" onchange="draftCourse.slides[${idx}].explanation=this.value" placeholder="答案解析" class="md:col-span-2 px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]" />
        </div>
      ` : `
        <textarea rows="2" onchange="draftCourse.slides[${idx}].bullets=this.value.split('\\n').filter(Boolean)" placeholder="每行一項重點" class="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]">${escapeHtml((s.bullets || []).join('\n'))}</textarea>
        <input value="${escapeAttr(s.callout || '')}" onchange="draftCourse.slides[${idx}].callout=this.value" placeholder="重點提醒 (Callout)" class="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]" />
        <details class="rounded-lg border border-[var(--border)] bg-[var(--card)] p-2">
          <summary class="cursor-pointer font-semibold text-sky-300">🎨 動態 SVG 示意圖（AI 自動生成，點此預覽或微調）</summary>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
            <div class="h-36 rounded border border-[var(--border)] bg-slate-950 p-1 flex items-center justify-center overflow-hidden">${sanitizeSvg(s.svgCode) || buildAutoProcessSvg(s)}</div>
            <textarea rows="5" onchange="draftCourse.slides[${idx}].svgCode=this.value; renderStudioEditor();" placeholder="<svg viewBox='0 0 560 360'>...</svg>（留空則自動產出動態流程圖）" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] font-mono text-[11px]">${escapeHtml(s.svgCode || '')}</textarea>
          </div>
        </details>
      `}
      <textarea rows="2" onchange="draftCourse.slides[${idx}].narration=this.value" placeholder="語音口播逐字稿" class="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)]">${escapeHtml(s.narration || '')}</textarea>
    </div>
  `).join('');
}

function addEditorSlide(type) {
  if (!draftCourse) return;
  const idx = draftCourse.slides.length + 1;
  if (type === 'interactive') {
    draftCourse.slides.push({
      index: idx, type: 'interactive', title: `隨堂測驗 ${idx}`, headline: '請輸入測驗題目？',
      options: { A: '選項 A', B: '選項 B', C: '選項 C', D: '選項 D' }, correctAnswer: 'A', explanation: '', narration: '請選擇正確答案。'
    });
  } else {
    draftCourse.slides.push({
      index: idx, type: 'slide', title: `講解頁 ${idx}`, headline: '請輸入主題',
      bullets: ['重點說明一', '重點說明二'], callout: '', narration: '請輸入旁白口播稿。'
    });
  }
  renderStudioEditor();
}

async function publishDraftCourse() {
  if (!draftCourse) return;
  draftCourse.title = document.getElementById('edit-course-title').value.trim() || draftCourse.title;
  draftCourse.summary = document.getElementById('edit-course-summary').value.trim();
  draftCourse.code = document.getElementById('studio-code').value.trim() || draftCourse.code;
  draftCourse.category = document.getElementById('studio-category').value.trim() || draftCourse.category;
  draftCourse.externalVideoUrl = document.getElementById('studio-ext-video').value.trim();
  draftCourse.docVersion = (document.getElementById('edit-course-version')?.value || '').trim() || 'v1.0';
  const studioCycleSel = document.getElementById('edit-course-cycle')?.value || '1095';
  const studioCycleRaw = studioCycleSel === 'custom'
    ? document.getElementById('edit-course-cycle-custom')?.value
    : studioCycleSel;
  draftCourse.reviewCycleDays = Math.max(30, parseInt(studioCycleRaw || '1095', 10) || 1095);
  draftCourse.lastReviewedAt = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  draftCourse.reviewer = getLearnerName();
  draftCourse.slides = draftCourse.slides.map((s, i) => ({ ...s, index: i + 1 }));

  courses = [draftCourse, ...courses.filter(c => c.id !== draftCourse.id)];
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));

  if (!IS_FILE_PROTO && navigator.onLine) {
    try {
      const res = await fetch('/api/courses', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify(draftCourse)
      });
      if (!res.ok) throw new Error('雲端儲存失敗');
    } catch {
      pushOfflineQueue({ url: '/api/courses', method: 'POST', body: draftCourse });
    }
  }
  renderLobby();
  showToast('課程已發佈至大廳！', '🎉');
  switchTab('lobby');
}

// ---------------- TAB 4: Lv.5 Live Classroom ----------------
function openLiveTutor(courseId) {
  currentLiveCourseId = courseId;
  switchTab('live');
  setLiveRole('tutor');
}

function populateLiveCourseSelect() {
  const sel = document.getElementById('live-course-select');
  sel.innerHTML = courses.map(c => `<option value="${escapeAttr(c.id)}">${escapeHtml(c.code)} - ${escapeHtml(c.title)}</option>`).join('');
  if (!currentLiveCourseId || !courses.some(c => c.id === currentLiveCourseId)) {
    currentLiveCourseId = courses[0]?.id || '';
  }
  sel.value = currentLiveCourseId;
  renderLiveUI();
}

function onLiveCourseChange() {
  const prevCourseId = currentLiveCourseId;
  if (liveRole === 'student' && prevCourseId) {
    sendLivePresence(true, prevCourseId);
  }
  if (livePubPc) stopLiveBroadcast(true);
  if (liveSubPc) stopLiveListen();
  currentLiveCourseId = document.getElementById('live-course-select').value;
  if (liveRole === 'student') {
    sendLivePresence(false);
  }
  fetchLiveState();
}

function setLiveRole(role) {
  const prevRole = liveRole;
  liveRole = role;
  document.getElementById('live-tutor-panel').classList.toggle('hidden', role !== 'tutor');
  document.getElementById('live-student-panel').classList.toggle('hidden', role !== 'student');
  document.getElementById('btn-role-tutor').className = role === 'tutor'
    ? 'px-3 py-1.5 rounded-lg bg-[#036eb8] text-white font-bold'
    : 'px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-semibold';
  document.getElementById('btn-role-student').className = role === 'student'
    ? 'px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold'
    : 'px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-semibold';
  if (role === 'student') {
    sendLivePresence(false);
  } else if (prevRole === 'student') {
    sendLivePresence(true);
  }
  renderLiveUI();
}

const LIVE_CLIENT_ID = (() => {
  let id = sessionStorage.getItem('edu_live_client_id');
  if (!id) {
    id = `stu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('edu_live_client_id', id);
  }
  return id;
})();
let livePresenceTimer = null;

function sendLivePresence(leaving = false, overrideCourseId = null) {
  const courseId = overrideCourseId || currentLiveCourseId;
  if (IS_FILE_PROTO || !courseId) return;
  const payload = {
    courseId,
    clientId: LIVE_CLIENT_ID,
    learnerName: getLearnerName() || '未填姓名學員',
    role: liveRole || 'student',
    listening: Boolean(liveSubListening),
    leaving: Boolean(leaving)
  };
  if (leaving && navigator.sendBeacon) {
    try {
      navigator.sendBeacon('/api/live/presence', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      return;
    } catch { /* fallback to fetch */ }
  }
  fetch('/api/live/presence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: Boolean(leaving)
  }).catch(() => {});
}

function startLivePolling() {
  stopLivePolling();
  fetchLiveState();
  if (liveRole === 'student') {
    sendLivePresence(false);
  }
  livePollTimer = setInterval(() => {
    if (!document.hidden) fetchLiveState();
  }, 3000);
  livePresenceTimer = setInterval(() => {
    if (!document.hidden && liveRole === 'student') {
      sendLivePresence(false);
    }
  }, 6000);
}

function stopLivePolling() {
  clearInterval(livePollTimer);
  livePollTimer = null;
  clearInterval(livePresenceTimer);
  livePresenceTimer = null;
  if (liveRole === 'student') {
    sendLivePresence(true);
  }
}

async function fetchLiveState() {
  if (IS_FILE_PROTO || !currentLiveCourseId) return;
  try {
    const res = await fetch(`/api/live/state?courseId=${encodeURIComponent(currentLiveCourseId)}`);
    if (!res.ok) return;
    liveState = await res.json();
    renderLiveUI();
  } catch { /* silent */ }
}

async function liveGoToSlide(slideIdx, resetRound = false) {
  if (!currentLiveCourseId) return;
  liveState.currentSlide = slideIdx;
  if (!IS_FILE_PROTO) {
    await fetch('/api/live/slide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId: currentLiveCourseId, currentSlide: slideIdx, resetRound })
    }).catch(() => {});
    await fetchLiveState();
  } else {
    renderLiveUI();
  }
}

function liveStepSlide(delta) {
  const c = courses.find(x => x.id === currentLiveCourseId);
  if (!c) return;
  const next = Math.max(1, Math.min(c.slides.length, (liveState.currentSlide || 1) + delta));
  liveGoToSlide(next);
}

function liveResetVotes() {
  liveGoToSlide(liveState.currentSlide || 1, true);
  showToast('已重置本題投票統計', '🔄');
}

function renderLiveUI() {
  const c = courses.find(x => x.id === currentLiveCourseId);
  if (!c || !c.slides?.length) return;
  const sIdx = Math.max(1, Math.min(c.slides.length, liveState.currentSlide || 1));
  const slide = c.slides[sIdx - 1];

  // Tutor View
  document.getElementById('live-tutor-slides').innerHTML = c.slides.map(s => `
    <button type="button" onclick="liveGoToSlide(${s.index})"
      class="w-full p-2.5 rounded-lg border text-left text-xs transition ${
        s.index === sIdx ? 'border-[#fd7924] bg-[var(--accent-soft)] text-[var(--foreground)] font-semibold' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[#036eb8]'
      }">
      <div class="font-bold">${s.index}. ${s.type === 'interactive' ? '📝 測驗' : '🎞️ 投影片'}</div>
      <div class="truncate">${escapeHtml(s.title)}</div>
    </button>
  `).join('');

  document.getElementById('live-tutor-tag').textContent = slide.type === 'interactive' ? '隨堂即時測驗 (Donut 統計)' : '簡報講授中';
  document.getElementById('live-tutor-headline').textContent = slide.headline || slide.title;
  document.getElementById('live-tutor-page').textContent = `${sIdx} / ${c.slides.length}`;

  const tutorBody = document.getElementById('live-tutor-body');
  if (slide.type === 'slide') {
    tutorBody.innerHTML = `
      <ul class="space-y-2 text-sm text-[var(--foreground)] list-disc pl-5">
        ${(slide.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}
      </ul>
      ${slide.callout ? `<div class="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">💡 ${escapeHtml(slide.callout)}</div>` : ''}
    `;
  } else {
    const ans = liveState.answers || { A: 0, B: 0, C: 0, D: 0 };
    const total = (ans.A + ans.B + ans.C + ans.D) || 0;
    const colors = { A: '#10b981', B: '#f97316', C: '#06b6d4', D: '#8b5cf6' };
    let acc = 0;
    const stops = total === 0
      ? '#334155 0% 100%'
      : ['A', 'B', 'C', 'D'].map(k => {
          const pct = (ans[k] / total) * 100;
          const seg = `${colors[k]} ${acc}% ${acc + pct}%`;
          acc += pct;
          return seg;
        }).join(', ');

    tutorBody.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        <div class="sm:col-span-5 flex justify-center">
          <div class="donut-ring" style="background: conic-gradient(${stops});">
            <div class="donut-inner">
              <div class="text-3xl font-black">${total}</div>
              <div class="text-[11px] text-[var(--muted-foreground)]">總作答數</div>
            </div>
          </div>
        </div>
        <div class="sm:col-span-7 space-y-2 text-xs">
          ${['A', 'B', 'C', 'D'].map(k => {
            const pct = total ? Math.round((ans[k] / total) * 100) : 0;
            return `
              <div class="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]">
                <span class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full" style="background:${colors[k]}"></span><b>${k}.</b> ${escapeHtml(slide.options?.[k] || '')}</span>
                <span class="font-mono font-bold">${ans[k]} 票 (${pct}%)</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Student View
  const stuBody = document.getElementById('live-student-body');
  const roundKey = `${currentLiveCourseId}:${liveState.roundId}:${sIdx}`;
  if (slide.type === 'slide') {
    const mediaHtml = slide.imageUrl
      ? `<div class="rounded-lg border border-[var(--border)] bg-[#0a132e] overflow-hidden"><img src="${escapeAttr(slide.imageUrl)}" alt="${escapeAttr(slide.title)}" class="w-full max-h-72 object-contain mx-auto" /></div>`
      : (slide.svgCode
        ? `<div class="rounded-lg border border-[var(--border)] bg-[#0a132e] p-2 overflow-hidden flex items-center justify-center max-h-64">${sanitizeSvg(slide.svgCode)}</div>`
        : '');
    const bulletsHtml = (slide.bullets || []).length
      ? `<ul class="space-y-1.5 text-xs sm:text-sm text-[var(--foreground)] list-disc pl-5">${slide.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
      : '';
    const calloutHtml = slide.callout
      ? `<div class="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">💡 ${escapeHtml(slide.callout)}</div>`
      : '';
    stuBody.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2 py-0.5 rounded bg-[#036eb8]/15 text-[var(--primary)] text-[11px] font-bold">📺 講師即時同步畫面</span>
          <span class="text-[11px] font-mono text-[var(--muted-foreground)]">第 ${sIdx} / ${c.slides.length} 頁</span>
        </div>
        <h4 class="text-base font-bold text-[var(--foreground)] leading-snug">${escapeHtml(slide.headline || slide.title)}</h4>
        ${mediaHtml}
        ${bulletsHtml}
        ${calloutHtml}
        <p class="text-[11px] text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)]">畫面會隨講師翻頁即時同步；切換至隨堂測驗時將自動顯示作答選項</p>
      </div>
    `;
  } else {
    const alreadyVoted = studentSubmittedRoundKey === roundKey;
    stuBody.innerHTML = `
      <div class="text-sm font-bold">${escapeHtml(slide.headline)}</div>
      <div class="space-y-2">
        ${Object.entries(slide.options || {}).map(([k, v]) => `
          <button type="button" onclick="studentSelectedOpt='${k}'; renderLiveUI();"
            class="w-full p-3 rounded-lg border text-left text-xs transition ${
              studentSelectedOpt === k ? 'border-[#036eb8] bg-[var(--primary-soft)] text-[var(--foreground)] font-semibold' : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]'
            }">
            <b>${k}.</b> ${escapeHtml(v)}
          </button>
        `).join('')}
      </div>
      <button type="button" ${alreadyVoted ? 'disabled' : ''} onclick="submitLiveVote(${sIdx}, '${escapeAttr(slide.correctAnswer)}')"
        class="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold">
        ${alreadyVoted ? '✅ 本題已提交作答' : '送出答案'}
      </button>
      <div id="live-student-feedback" class="${alreadyVoted ? '' : 'hidden'} p-3 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs">
        ${alreadyVoted ? (studentSelectedOpt === slide.correctAnswer ? '🎉 答對了！' : `❌ 正解為 ${slide.correctAnswer}。`) + escapeHtml(slide.explanation || '') : ''}
      </div>
    `;
  }
  updateLiveAudioUI();

  // Online presence board (Tutor & Student)
  const onlineList = Array.isArray(liveState.onlineStudents) ? liveState.onlineStudents : [];
  const onlineCount = typeof liveState.onlineCount === 'number' ? liveState.onlineCount : onlineList.length;
  const listeningCount = typeof liveState.listeningCount === 'number'
    ? liveState.listeningCount
    : onlineList.filter(s => s.listening).length;

  const onlineBadge = document.getElementById('live-online-count-badge');
  const listenBadge = document.getElementById('live-listening-count-badge');
  const onlineListEl = document.getElementById('live-online-list');
  const stuOnlineBadge = document.getElementById('live-student-online-badge');

  if (onlineBadge) {
    onlineBadge.textContent = `🟢 ${onlineCount} 人在線`;
  }
  if (listenBadge) {
    listenBadge.textContent = `🔊 ${listeningCount} 人收聽語音`;
  }
  if (stuOnlineBadge) {
    stuOnlineBadge.textContent = onlineCount > 0 ? `👥 ${onlineCount} 人在線` : '';
  }
  if (onlineListEl) {
    if (onlineList.length === 0) {
      onlineListEl.innerHTML = '<span class="text-[var(--muted-foreground)]">目前尚無學員連線，請點擊上方「🔗 學員掃碼加入」讓學員掃碼進入</span>';
    } else {
      onlineListEl.innerHTML = onlineList.map(s => `
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
          s.listening
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]'
        }">
          <span>${s.listening ? '🔊' : '🟢'}</span>
          <span>${escapeHtml(s.name || '未填姓名學員')}</span>
        </span>
      `).join('');
    }
  }
}

async function submitLiveVote(slideIndex, correctAnswer) {
  if (!studentSelectedOpt) {
    showToast('請先選擇一個答案選項', '⚠️');
    return;
  }
  const learnerName = requireLearnerName(() => submitLiveVote(slideIndex, correctAnswer));
  if (!learnerName) return;
  const roundKey = `${currentLiveCourseId}:${liveState.roundId}:${slideIndex}`;
  const isCorrect = studentSelectedOpt === correctAnswer;
  try {
    const res = await fetch('/api/live/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: currentLiveCourseId,
        roundId: liveState.roundId,
        slideIndex,
        learnerName,
        answer: studentSelectedOpt,
        isCorrect
      })
    });
    const data = await res.json();
    if (!res.ok && !data.duplicate) throw new Error(data.error || '投票失敗');
    studentSubmittedRoundKey = roundKey;
    renderLiveUI();
    showToast('已送出答案！', '✅');
  } catch (err) {
    showToast(err.message, '❌');
  }
}

// ---------------- Lv.5 HTTPS 內網穿透 / Cloudflare Realtime SFU 語音廣播 ----------------
let liveHttpsPubActive = false;
let liveHttpsPubTimer = null;
let liveHttpsPubSeq = 0;
let liveHttpsPubPeak = 0;
let liveHttpsPubBuffers = [];
let liveHttpsPubCtx = null;
let liveHttpsPubProc = null;

let liveHttpsSubTimer = null;
let liveHttpsSubSeq = 0;
let liveHttpsSubPlayed = 0;
let liveHttpsSubRxPeak = 0;
let liveHttpsSubBusy = false;
let liveHttpsAudioQueue = [];
let liveHttpsPlaying = false;
let liveHttpsPlayError = '';

function encodeWav16k(float32Chunks, inputSampleRate) {
  let totalLen = 0;
  for (let i = 0; i < float32Chunks.length; i++) totalLen += float32Chunks[i].length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (let i = 0; i < float32Chunks.length; i++) {
    merged.set(float32Chunks[i], offset);
    offset += float32Chunks[i].length;
  }

  const targetRate = 16000;
  const ratio = (inputSampleRate || 48000) / targetRate;
  const outLen = Math.max(1, Math.floor(merged.length / ratio));
  const pcmBytes = outLen * 2;
  const buf = new ArrayBuffer(44 + pcmBytes);
  const view = new DataView(buf);

  const writeStr = (pos, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes, true);

  let maxAbs = 0;
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(merged.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    const sample = merged[i0] * (1 - frac) + merged[i1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    const absVal = Math.abs(clamped);
    if (absVal > maxAbs) maxAbs = absVal;
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return { buffer: buf, peakPct: Math.min(100, Math.round(maxAbs * 100)) };
}

function getWavPeakPct(arrBuf) {
  if (!arrBuf || arrBuf.byteLength <= 44) return 0;
  const dv = new DataView(arrBuf);
  let maxAbs = 0;
  for (let off = 44; off + 1 < arrBuf.byteLength; off += 8) {
    const s = Math.abs(dv.getInt16(off, true));
    if (s > maxAbs) maxAbs = s;
  }
  return Math.min(100, Math.round((maxAbs / 32768) * 100));
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function updateLiveAudioUI() {
  const audioState = liveState.audio || {};
  const micBtn = document.getElementById('btn-live-mic-toggle');
  const muteBtn = document.getElementById('btn-live-mic-mute');
  const micStatus = document.getElementById('live-mic-status');
  const modeSel = document.getElementById('live-audio-mode');
  const stuBar = document.getElementById('live-student-audio-bar');
  const stuStatus = document.getElementById('live-student-audio-status');
  const listenBtn = document.getElementById('btn-live-listen');
  const isPublishing = Boolean(livePubPc || liveHttpsPubActive);

  if (modeSel) modeSel.disabled = isPublishing;

  if (micBtn && micStatus && muteBtn) {
    if (isPublishing) {
      micBtn.textContent = '⏹️ 停止廣播';
      micBtn.className = 'px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow cursor-pointer';
      muteBtn.classList.remove('hidden');
      muteBtn.textContent = livePubMuted ? '🔊 恢復收音' : '🔇 暫時靜音';
      if (liveHttpsPubActive) {
        micStatus.textContent = livePubMuted
          ? '🟡 麥克風已暫時靜音（HTTPS 廣播保持中）'
          : `🔴 HTTPS 內網廣播中（已傳送第 ${liveHttpsPubSeq} 段｜收音峰值 ${liveHttpsPubPeak}%）`;
      } else {
        micStatus.textContent = livePubMuted ? '🟡 麥克風已暫時靜音（連線保持中）' : '🔴 正在向全體學員即時廣播中...';
      }
    } else {
      micBtn.textContent = '🎙️ 開啟麥克風廣播';
      micBtn.className = 'px-3 py-1.5 rounded-lg bg-[#036eb8] hover:bg-[#025a99] text-white text-xs font-bold shadow cursor-pointer';
      muteBtn.classList.add('hidden');
      micStatus.textContent = audioState.active
        ? '🟡 其他裝置正在廣播中（點擊可接管開播）'
        : '尚未開播（預設 HTTPS 443 穿透公司 Wi-Fi 防火牆）';
    }
  }

  if (stuBar && stuStatus && listenBtn) {
    if (audioState.active) {
      stuBar.classList.remove('hidden');
      // 若講師切換模式或重新開播，自動斷開舊訂閱
      if (liveSubListening) {
        if (liveHttpsSubTimer && audioState.mode !== 'https') {
          stopLiveListen(true);
        } else if (!liveHttpsSubTimer && audioState.mode === 'https') {
          stopLiveListen(true);
        } else if (!liveHttpsSubTimer && liveSubRemoteSessionId && audioState.sfuSessionId && liveSubRemoteSessionId !== audioState.sfuSessionId) {
          stopLiveListen(true);
        }
      }
      if (liveSubListening) {
        if (liveHttpsSubTimer) {
          if (liveHttpsPlayError) {
            stuStatus.textContent = liveHttpsPlayError;
          } else {
            stuStatus.textContent = liveHttpsSubPlayed > 0
              ? `🟢 已播放第 ${liveHttpsSubPlayed} 段｜語音訊號 ${liveHttpsSubRxPeak}%`
              : '⏳ 正在接收講師語音封包（HTTPS 16kHz WAV）...';
          }
        } else if (livePubPc === null && liveSubPc && (liveSubPc.connectionState === 'connected' || liveSubPc.iceConnectionState === 'connected')) {
          stuStatus.textContent = '🟢 已連線，正在收聽講師即時語音';
        }
        listenBtn.textContent = '🔇 關閉聲音';
        listenBtn.className = 'px-3 py-1.5 rounded-lg border border-slate-500 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold cursor-pointer';
      } else {
        stuStatus.textContent = audioState.mode === 'https'
          ? '講師正在語音講解（HTTPS 內網穿透，點擊右側收聽）'
          : '講師正在即時語音講解（點擊右側按鈕即可收聽）';
        listenBtn.textContent = '🔊 點此收聽講師語音';
        listenBtn.className = 'px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer';
      }
    } else {
      if (liveSubListening) stopLiveListen(true);
      stuBar.classList.add('hidden');
    }
  }
}

async function toggleLiveBroadcast() {
  if (livePubPc || liveHttpsPubActive) {
    await stopLiveBroadcast(false);
  } else {
    await startLiveBroadcast();
  }
}

async function startLiveBroadcast() {
  if (IS_FILE_PROTO) {
    showToast('本機 file:// 模式無法使用雲端廣播', '⚠️');
    return;
  }
  if (!currentLiveCourseId) {
    showToast('請先選擇同步課程', '⚠️');
    return;
  }
  const mode = document.getElementById('live-audio-mode')?.value || 'https';
  if (mode === 'https') {
    await startLiveBroadcastHttps();
    return;
  }

  const micStatus = document.getElementById('live-mic-status');
  if (micStatus) micStatus.textContent = '⏳ 正在請求麥克風權限並連線 Cloudflare SFU...';

  try {
    livePubStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    const audioTrack = livePubStream.getAudioTracks()[0];
    if (!audioTrack) throw new Error('找不到可用的麥克風裝置');

    livePubCourseId = currentLiveCourseId;
    livePubMuted = false;
    livePubPc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
      bundlePolicy: 'max-bundle'
    });
    livePubPc.onconnectionstatechange = () => {
      const st = livePubPc?.connectionState;
      if (st === 'failed' || st === 'disconnected') {
        if (micStatus) micStatus.textContent = '⚠️ 語音廣播連線中斷，請改用「🛡️ 公司內網穿透模式」';
      }
    };

    const transceiver = livePubPc.addTransceiver(audioTrack, { direction: 'sendonly' });
    const offer = await livePubPc.createOffer();
    await livePubPc.setLocalDescription(offer);

    const trackName = `tutor-mic-${Date.now()}`;
    const res = await fetch('/api/live/audio/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: livePubCourseId,
        offerSdp: livePubPc.localDescription?.sdp || offer.sdp,
        mid: transceiver.mid || '0',
        trackName
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '開播失敗');

    await livePubPc.setRemoteDescription({ type: 'answer', sdp: data.answerSdp });
    startMicMeter(livePubStream);
    updateLiveAudioUI();
    await fetchLiveState();
    showToast('WebRTC 麥克風廣播已開播！', '🎙️');
  } catch (err) {
    await stopLiveBroadcast(true);
    showToast(err.message || '麥克風開播失敗', '❌');
  }
}

async function startLiveBroadcastHttps() {
  const micStatus = document.getElementById('live-mic-status');
  if (micStatus) micStatus.textContent = '⏳ 正在開啟麥克風並啟動 HTTPS 內網穿透廣播...';

  try {
    livePubStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    const audioTrack = livePubStream.getAudioTracks()[0];
    if (!audioTrack) throw new Error('找不到可用的麥克風裝置');

    livePubCourseId = currentLiveCourseId;
    livePubMuted = false;
    liveHttpsPubActive = true;
    liveHttpsPubSeq = 0;
    liveHttpsPubPeak = 0;
    liveHttpsPubBuffers = [];

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error('此瀏覽器不支援 Web Audio API');
    liveHttpsPubCtx = new AudioCtx();
    if (liveHttpsPubCtx.state === 'suspended') {
      await liveHttpsPubCtx.resume();
    }
    const src = liveHttpsPubCtx.createMediaStreamSource(livePubStream);
    const proc = liveHttpsPubCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = liveHttpsPubCtx.createGain();
    silentGain.gain.value = 0.00001;

    proc.onaudioprocess = (e) => {
      if (!liveHttpsPubActive) return;
      const input = e.inputBuffer.getChannelData(0);
      let blockMax = 0;
      if (!livePubMuted) {
        for (let i = 0; i < input.length; i += 8) {
          const a = Math.abs(input[i]);
          if (a > blockMax) blockMax = a;
        }
      }
      const bar = document.getElementById('live-mic-meter-bar');
      if (bar) bar.style.width = `${livePubMuted ? 0 : Math.min(100, Math.round(blockMax * 180))}%`;

      if (livePubMuted) {
        liveHttpsPubBuffers.push(new Float32Array(input.length));
      } else {
        liveHttpsPubBuffers.push(new Float32Array(input));
      }
    };
    src.connect(proc);
    proc.connect(silentGain);
    silentGain.connect(liveHttpsPubCtx.destination);
    liveHttpsPubProc = proc;

    updateLiveAudioUI();

    const uploadChunk = async () => {
      if (!liveHttpsPubActive || !livePubCourseId || liveHttpsPubBuffers.length === 0) return;
      const chunks = liveHttpsPubBuffers.splice(0, liveHttpsPubBuffers.length);
      const { buffer: wavBuf, peakPct } = encodeWav16k(chunks, liveHttpsPubCtx?.sampleRate || 48000);
      liveHttpsPubPeak = peakPct;
      const dataB64 = arrayBufferToBase64(wavBuf);
      try {
        const res = await fetch('/api/live/audio/chunk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courseId: livePubCourseId, dataB64 })
        });
        if (res.ok) {
          const d = await res.json();
          liveHttpsPubSeq = d.seq || (liveHttpsPubSeq + 1);
          updateLiveAudioUI();
        }
      } catch { /* ignore transient error */ }
    };

    liveHttpsPubTimer = setInterval(uploadChunk, 1000);
    setTimeout(uploadChunk, 350);
    await fetchLiveState();
    showToast('已啟動公司內網穿透語音廣播 (HTTPS 443)！', '🛡️');
  } catch (err) {
    await stopLiveBroadcast(true);
    showToast(err.message || '麥克風開播失敗', '❌');
  }
}

async function stopLiveBroadcast(silent = false) {
  const courseIdToStop = livePubCourseId || currentLiveCourseId;
  liveHttpsPubActive = false;
  if (liveHttpsPubTimer) {
    clearInterval(liveHttpsPubTimer);
    liveHttpsPubTimer = null;
  }
  liveHttpsPubBuffers = [];
  if (liveHttpsPubProc) {
    try { liveHttpsPubProc.disconnect(); } catch {}
    liveHttpsPubProc = null;
  }
  if (liveHttpsPubCtx) {
    try { await liveHttpsPubCtx.close(); } catch {}
    liveHttpsPubCtx = null;
  }
  if (liveMeterRaf) {
    cancelAnimationFrame(liveMeterRaf);
    liveMeterRaf = null;
  }
  if (liveAudioCtx) {
    try { await liveAudioCtx.close(); } catch {}
    liveAudioCtx = null;
  }
  const bar = document.getElementById('live-mic-meter-bar');
  if (bar) bar.style.width = '0%';

  if (livePubPc) {
    try { livePubPc.close(); } catch {}
    livePubPc = null;
  }
  if (livePubStream) {
    livePubStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
    livePubStream = null;
  }
  livePubMuted = false;
  livePubCourseId = '';

  if (courseIdToStop && !IS_FILE_PROTO) {
    await fetch('/api/live/audio/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId: courseIdToStop })
    }).catch(() => {});
  }
  updateLiveAudioUI();
  if (!silent) {
    await fetchLiveState();
    showToast('已停止麥克風廣播', '⏹️');
  }
}

function toggleLiveMicMute() {
  if (!livePubStream) return;
  livePubMuted = !livePubMuted;
  livePubStream.getAudioTracks().forEach(t => { t.enabled = !livePubMuted; });
  updateLiveAudioUI();
}

function startMicMeter(stream) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    liveAudioCtx = new AudioCtx();
    const src = liveAudioCtx.createMediaStreamSource(stream);
    const analyser = liveAudioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!livePubPc || !liveAudioCtx) return;
      analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
      const avg = sum / dataArray.length;
      const pct = livePubMuted ? 0 : Math.min(100, Math.round((avg / 90) * 100));
      const bar = document.getElementById('live-mic-meter-bar');
      if (bar) bar.style.width = `${pct}%`;
      liveMeterRaf = requestAnimationFrame(tick);
    };
    tick();
  } catch { /* ignore meter errors */ }
}

async function toggleLiveListen() {
  if (liveSubListening) {
    stopLiveListen(false);
  } else {
    await startLiveListen();
  }
}

let liveSubUnlockCtx = null;
let silentWavBlobUrl = '';

function getSilentWavUrl() {
  if (!silentWavBlobUrl) {
    const { buffer } = encodeWav16k([new Float32Array(1600)], 16000);
    silentWavBlobUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  }
  return silentWavBlobUrl;
}

function testStudentSpeaker() {
  const audioEl = document.getElementById('live-remote-audio');
  const audioWrap = document.getElementById('live-remote-audio-wrap');
  const stuStatus = document.getElementById('live-student-audio-status');
  if (!audioEl) return;

  const rate = 16000;
  const len = Math.floor(rate * 0.35);
  const samples = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const env = Math.min(1, i / 400) * Math.min(1, (len - i) / 800);
    samples[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.55 * env;
  }
  const { buffer } = encodeWav16k([samples], rate);
  const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  if (audioWrap) audioWrap.classList.remove('hidden');
  audioEl.loop = false;
  audioEl.muted = false;
  audioEl.volume = 1.0;
  audioEl.src = url;
  audioEl.onended = () => {
    URL.revokeObjectURL(url);
    if (!liveSubListening && audioWrap) audioWrap.classList.add('hidden');
  };
  const p = audioEl.play();
  if (p && typeof p.then === 'function') {
    p.then(() => {
      showToast('已播放測試提示音 (440Hz)，若沒聽到請確認手機未靜音', '🔔');
    }).catch((err) => {
      if (stuStatus) stuStatus.textContent = `⚠️ 瀏覽器阻擋播放 (${err?.name || 'NotAllowed'})，請點下方 ▶ 鍵`;
      showToast('請點擊下方音訊條 ▶ 鍵測試喇叭', '⚠️');
    });
  }
}

async function startLiveListen() {
  if (IS_FILE_PROTO || !currentLiveCourseId) return;
  const stuStatus = document.getElementById('live-student-audio-status');
  const audioEl = document.getElementById('live-remote-audio');
  const audioWrap = document.getElementById('live-remote-audio-wrap');

  if (navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; } catch {}
  }

  if (liveState.audio?.mode === 'https') {
    if (audioWrap) audioWrap.classList.add('hidden');
    if (audioEl) {
      try {
        audioEl.loop = false;
        audioEl.muted = false;
        audioEl.volume = 1.0;
        audioEl.src = getSilentWavUrl();
        const p = audioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* ignore */ }
    }
    startLiveListenHttps();
    return;
  }

  // WebRTC mode: unlock AudioContext in click gesture
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!liveSubUnlockCtx) liveSubUnlockCtx = new AudioCtx();
      if (liveSubUnlockCtx.state === 'suspended') {
        liveSubUnlockCtx.resume().catch(() => {});
      }
    }
  } catch { /* ignore */ }

  if (stuStatus) stuStatus.textContent = '⏳ 正在連線講師語音通道...';
  if (audioWrap) audioWrap.classList.remove('hidden');
  if (audioEl) {
    audioEl.muted = false;
    audioEl.volume = 1.0;
  }

  try {
    const res = await fetch('/api/live/audio/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId: currentLiveCourseId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '無法連線講師語音');

    liveSubSessionId = data.subscriberSessionId;
    liveSubRemoteSessionId = data.sfuSessionId || liveState.audio?.sfuSessionId || '';
    liveSubPc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
      bundlePolicy: 'max-bundle'
    });

    const updateConnStatus = () => {
      if (!liveSubPc || !stuStatus) return;
      const st = liveSubPc.connectionState || liveSubPc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        stuStatus.textContent = '🟢 已連線，正在收聽講師即時語音';
      } else if (st === 'failed' || st === 'disconnected') {
        stuStatus.textContent = '⚠️ 語音連線不穩或被防火牆阻擋，請點「關閉聲音」後重試';
      }
    };
    liveSubPc.onconnectionstatechange = updateConnStatus;
    liveSubPc.oniceconnectionstatechange = updateConnStatus;

    liveSubPc.ontrack = (event) => {
      if (!audioEl) return;
      const stream = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
      audioEl.srcObject = stream;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (stuStatus) stuStatus.textContent = '⚠️ 瀏覽器阻擋自動播放，請點擊下方音訊列 ▶ 鍵開啟聲音';
          showToast('請點擊音訊播放器 ▶ 鍵開啟講師語音', '🔊');
        });
      }
    };

    await liveSubPc.setRemoteDescription({ type: 'offer', sdp: data.offerSdp });
    const answer = await liveSubPc.createAnswer();
    await liveSubPc.setLocalDescription(answer);

    const ansRes = await fetch('/api/live/audio/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriberSessionId: liveSubSessionId,
        answerSdp: liveSubPc.localDescription?.sdp || answer.sdp
      })
    });
    if (!ansRes.ok) {
      const errData = await ansRes.json().catch(() => ({}));
      throw new Error(errData.error || '語音握手失敗');
    }

    liveSubListening = true;
    updateLiveAudioUI();
    if (liveRole === 'student') sendLivePresence(false);
    showToast('已開啟即時語音收聽', '🔊');
  } catch (err) {
    stopLiveListen(true);
    showToast(err.message || '語音收聽失敗', '❌');
  }
}

function playNextHttpsAudio() {
  if (!liveSubListening || liveHttpsPlaying || liveHttpsAudioQueue.length === 0) return;
  const audioEl = document.getElementById('live-remote-audio');
  const audioWrap = document.getElementById('live-remote-audio-wrap');
  if (!audioEl) return;

  const item = liveHttpsAudioQueue.shift();
  liveHttpsPlaying = true;
  liveHttpsSubPlayed++;
  liveHttpsSubRxPeak = item.rxPeakPct;
  liveHttpsPlayError = '';
  updateLiveAudioUI();

  audioEl.loop = false;
  audioEl.muted = false;
  audioEl.volume = 1.0;
  audioEl.src = item.url;
  audioEl.onended = () => {
    URL.revokeObjectURL(item.url);
    liveHttpsPlaying = false;
    playNextHttpsAudio();
  };
  audioEl.onerror = () => {
    URL.revokeObjectURL(item.url);
    liveHttpsPlaying = false;
    liveHttpsPlayError = '⚠️ 音訊解碼失敗，請重試';
    updateLiveAudioUI();
    playNextHttpsAudio();
  };

  const p = audioEl.play();
  if (p && typeof p.catch === 'function') {
    p.catch((err) => {
      liveHttpsPlaying = false;
      liveHttpsPlayError = `⚠️ 瀏覽器阻擋播放 (${err?.name || 'NotAllowed'})，請點擊下方 ▶ 鍵`;
      if (audioWrap) audioWrap.classList.remove('hidden');
      updateLiveAudioUI();
    });
  }
}

function startLiveListenHttps() {
  liveSubListening = true;
  liveHttpsSubSeq = Math.max(0, Number(liveState.audio?.latestSeq || 0));
  liveHttpsSubPlayed = 0;
  liveHttpsSubRxPeak = 0;
  liveHttpsSubBusy = false;
  liveHttpsPlaying = false;
  liveHttpsPlayError = '';
  while (liveHttpsAudioQueue.length) {
    const old = liveHttpsAudioQueue.shift();
    if (old?.url) URL.revokeObjectURL(old.url);
  }
  updateLiveAudioUI();
  if (liveRole === 'student') sendLivePresence(false);
  showToast('已開啟公司內網穿透語音收聽 (16kHz WAV)', '🛡️');

  const pollAndPlay = async () => {
    if (!liveSubListening || liveHttpsSubBusy || !currentLiveCourseId) return;
    const latest = Number(liveState.audio?.latestSeq || 0);
    if (latest - liveHttpsSubSeq > 2) {
      liveHttpsSubSeq = latest;
    }
    const targetSeq = liveHttpsSubSeq + 1;
    liveHttpsSubBusy = true;
    try {
      const resp = await fetch(`/api/live/audio/chunk?courseId=${encodeURIComponent(currentLiveCourseId)}&seq=${targetSeq}`);
      if (resp.ok) {
        liveHttpsSubSeq = targetSeq;
        const arrBuf = await resp.arrayBuffer();
        if (arrBuf.byteLength > 44) {
          const rxPeakPct = getWavPeakPct(arrBuf);
          const url = URL.createObjectURL(new Blob([arrBuf], { type: 'audio/wav' }));
          if (liveHttpsAudioQueue.length >= 2) {
            const dropped = liveHttpsAudioQueue.shift();
            if (dropped?.url) URL.revokeObjectURL(dropped.url);
          }
          liveHttpsAudioQueue.push({ url, seq: targetSeq, rxPeakPct });
          playNextHttpsAudio();
        }
      }
    } catch { /* ignore transient error */ } finally {
      liveHttpsSubBusy = false;
    }
  };

  liveHttpsSubTimer = setInterval(pollAndPlay, 450);
  pollAndPlay();
}

function stopLiveListen(silent = false) {
  if (liveHttpsSubTimer) {
    clearInterval(liveHttpsSubTimer);
    liveHttpsSubTimer = null;
  }
  liveHttpsSubBusy = false;
  liveHttpsPlaying = false;
  liveHttpsPlayError = '';
  while (liveHttpsAudioQueue.length) {
    const old = liveHttpsAudioQueue.shift();
    if (old?.url) URL.revokeObjectURL(old.url);
  }
  if (liveSubPc) {
    try { liveSubPc.close(); } catch {}
    liveSubPc = null;
  }
  const audioEl = document.getElementById('live-remote-audio');
  if (audioEl) {
    try {
      audioEl.pause();
      audioEl.loop = false;
      audioEl.srcObject = null;
      audioEl.removeAttribute('src');
      audioEl.load();
    } catch {}
  }
  const audioWrap = document.getElementById('live-remote-audio-wrap');
  if (audioWrap) audioWrap.classList.add('hidden');
  liveSubSessionId = '';
  liveSubRemoteSessionId = '';
  liveSubListening = false;
  updateLiveAudioUI();
  if (liveRole === 'student') sendLivePresence(false);
  if (!silent) showToast('已關閉語音收聽', '🔇');
}

window.addEventListener('beforeunload', () => {
  if ((livePubPc || liveHttpsPubActive) && livePubCourseId && navigator.sendBeacon) {
    navigator.sendBeacon('/api/live/audio/stop', JSON.stringify({ courseId: livePubCourseId }));
  }
  if (liveRole === 'student' && currentLiveCourseId) {
    sendLivePresence(true);
  }
});

// ---------------- QR Modal ----------------
function showQrModal(courseId, isLiveStudent) {
  const base = window.location.origin + window.location.pathname;
  currentQrUrl = isLiveStudent
    ? `${base}?mode=live&role=student&course=${encodeURIComponent(courseId)}`
    : `${base}?course=${encodeURIComponent(courseId)}`;
  document.getElementById('qr-modal-title').textContent = isLiveStudent ? '掃碼加入 Lv.5 現場同步測驗' : '掃碼立即觀看 SOP 互動教學影片';
  document.getElementById('qr-url-text').textContent = currentQrUrl;
  document.getElementById('qr-modal').classList.remove('hidden');

  const canvas = document.getElementById('qr-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const size = 440;
  canvas.width = size;
  canvas.height = size;
  canvas.style.width = '220px';
  canvas.style.height = '220px';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  if (typeof qrcode === 'function') {
    try {
      const qr = qrcode(0, 'M');
      qr.addData(currentQrUrl);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 4;
      const cell = size / (count + quiet * 2);
      ctx.fillStyle = '#0a132e';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            const x = Math.floor((c + quiet) * cell);
            const y = Math.floor((r + quiet) * cell);
            const w = Math.ceil((c + quiet + 1) * cell) - x;
            const h = Math.ceil((r + quiet + 1) * cell) - y;
            ctx.fillRect(x, y, w, h);
          }
        }
      }
      return;
    } catch (err) {
      console.error('QR render error:', err);
    }
  }

  ctx.fillStyle = '#be123c';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('QR 產生器載入失敗', size / 2, size / 2 - 14);
  ctx.fillStyle = '#52657b';
  ctx.font = '14px sans-serif';
  ctx.fillText('請使用下方「複製連結」按鈕', size / 2, size / 2 + 16);
}

function copyQrUrl() {
  navigator.clipboard?.writeText(currentQrUrl);
  showToast('已複製連結！', '📋');
}

// ---------------- TAB 5: Admin & Export ----------------
async function unlockAdmin(source = 'admin') {
  const inputId = source === 'studio' ? 'studio-pwd-input' : 'admin-pwd-input';
  const inp = document.getElementById(inputId);
  const val = (inp?.value || '').trim();
  if (!val) {
    showToast('請輸入管理員密碼', '⚠️');
    return;
  }

  let ok = false;
  if (IS_FILE_PROTO || !navigator.onLine) {
    ok = (val === '8888');
  } else {
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: val })
      });
      ok = res.ok;
    } catch {
      ok = (val === '8888');
    }
  }

  if (ok) {
    adminUnlocked = true;
    verifiedAdminPwd = val;
    document.getElementById('admin-lock-box')?.classList.add('hidden');
    document.getElementById('admin-content')?.classList.remove('hidden');
    document.getElementById('studio-lock-box')?.classList.add('hidden');
    document.getElementById('studio-content')?.classList.remove('hidden');
    loadCompletions();
    renderAdminCourses();
    showToast('管理員驗證成功！', '🔓');
  } else {
    showToast('管理員密碼錯誤', '❌');
    if (inp) inp.value = '';
  }
}

async function loadCompletions() {
  if (!IS_FILE_PROTO && navigator.onLine) {
    try {
      const res = await fetch('/api/completions');
      if (res.ok) {
        const data = await res.json();
        completions = data.records || [];
        localStorage.setItem(STORAGE_KEYS.COMPLETIONS, JSON.stringify(completions));
      }
    } catch { /* fallback */ }
  }
  if (completions.length === 0) {
    try {
      completions = JSON.parse(localStorage.getItem(STORAGE_KEYS.COMPLETIONS) || '[]');
    } catch { completions = []; }
  }
  const tbody = document.getElementById('admin-records-tbody');
  tbody.innerHTML = completions.length === 0
    ? `<tr><td colspan="6" class="p-6 text-center text-[var(--muted-foreground)]">尚無完課紀錄</td></tr>`
    : completions.map((r, i) => `
      <tr>
        <td class="p-3 font-mono">${r.seq || (i + 1)}</td>
        <td class="p-3 font-semibold">${escapeHtml(r.learnerName)}</td>
        <td class="p-3">${escapeHtml(r.courseTitle)}</td>
        <td class="p-3 font-mono text-emerald-400 font-bold">${r.score} 分</td>
        <td class="p-3">${r.mode === 'live' ? '現場同步' : '自主影音'}</td>
        <td class="p-3 font-mono text-[var(--muted-foreground)]">${escapeHtml(r.createdAt || '')}</td>
      </tr>
    `).join('');
}

function getReviewStatus(course) {
  const cycleDays = Number(course.reviewCycleDays || 365);
  const lastStr = (course.lastReviewedAt || (course.updatedAt || '').slice(0, 10) || '').slice(0, 10);
  if (!lastStr || isNaN(Date.parse(lastStr + 'T00:00:00+08:00'))) {
    return {
      status: 'overdue',
      icon: '🔴',
      label: '未建立複審日',
      nextReviewDate: '未設定',
      daysLeft: -999,
      badgeClass: 'bg-rose-500/20 text-rose-300'
    };
  }
  const lastMs = Date.parse(lastStr + 'T00:00:00+08:00');
  const nextMs = lastMs + cycleDays * 86400000;
  const nextDate = new Date(nextMs + 8 * 3600000).toISOString().slice(0, 10);
  const daysLeft = Math.ceil((nextMs - Date.now()) / 86400000);

  if (daysLeft < 0) {
    return { status: 'overdue', icon: '🔴', label: `已逾期 ${Math.abs(daysLeft)} 天`, nextReviewDate: nextDate, daysLeft, badgeClass: 'bg-rose-500/20 text-rose-300' };
  }
  if (daysLeft <= 30) {
    return { status: 'soon', icon: '🟡', label: `剩 ${daysLeft} 天到期`, nextReviewDate: nextDate, daysLeft, badgeClass: 'bg-amber-500/20 text-amber-300' };
  }
  return { status: 'ok', icon: '🟢', label: `現行有效 (${daysLeft}天後複審)`, nextReviewDate: nextDate, daysLeft, badgeClass: 'bg-emerald-500/20 text-emerald-300' };
}

function renderAdminCourses() {
  const box = document.getElementById('admin-courses-list');
  box.innerHTML = courses.map(c => {
    const rev = getReviewStatus(c);
    return `
      <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs">
        <div class="space-y-1">
          <div>
            <b class="text-sky-300">${escapeHtml(c.code)}</b> ｜ <span class="font-bold">${escapeHtml(c.title)}</span>
            <span class="ml-1.5 px-1.5 py-0.5 rounded text-[11px] ${rev.badgeClass}">${rev.icon} ${rev.label}</span>
          </div>
          <div class="text-[11px] text-[var(--muted-foreground)]">
            文件版次：<b class="text-white">${escapeHtml(c.docVersion || 'v1.0')}</b> ｜
            上次檢視：${escapeHtml(c.lastReviewedAt || '未設定')} ｜
            下次應檢視：${escapeHtml(rev.nextReviewDate)}（週期 ${Number(c.reviewCycleDays || 365)} 天）｜
            覆核人：${escapeHtml(c.reviewer || '未指定')}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="openReviewModal('${escapeAttr(c.id)}')" class="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/30 font-semibold">✅ 複審／週期設定</button>
          <button type="button" onclick="deleteCourse('${escapeAttr(c.id)}')" class="px-2.5 py-1 rounded bg-rose-500/15 text-rose-300 hover:bg-rose-500/30">刪除</button>
        </div>
      </div>
    `;
  }).join('');
}

function openReviewModal(id) {
  const c = courses.find(x => x.id === id);
  if (!c) return;
  const todayTw = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  document.getElementById('rev-modal-course-id').value = c.id;
  document.getElementById('rev-modal-course-title').textContent = `${c.code || 'SOP'} ｜ ${c.title}`;
  document.getElementById('rev-modal-version').value = c.docVersion || 'v1.0';
  document.getElementById('rev-modal-reviewer').value = c.reviewer || getLearnerName();
  document.getElementById('rev-modal-date').value = (c.lastReviewedAt || todayTw).slice(0, 10);
  document.getElementById('rev-modal-cycle').value = String(Number(c.reviewCycleDays || 365));
  document.getElementById('review-modal').classList.remove('hidden');
}

async function submitReviewModal() {
  const id = document.getElementById('rev-modal-course-id').value;
  const c = courses.find(x => x.id === id);
  if (!c) return;
  const docVersion = document.getElementById('rev-modal-version').value.trim() || 'v1.0';
  const reviewer = document.getElementById('rev-modal-reviewer').value.trim() || '管理員';
  const lastReviewedAt = document.getElementById('rev-modal-date').value || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const reviewCycleDays = Math.max(30, parseInt(document.getElementById('rev-modal-cycle').value, 10) || 365);

  const payload = { ...c, docVersion, reviewer, lastReviewedAt, reviewCycleDays };

  if (!IS_FILE_PROTO && navigator.onLine) {
    try {
      const res = await fetch('/api/courses/review', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '複審更新失敗');
      c.docVersion = data.docVersion;
      c.lastReviewedAt = data.lastReviewedAt;
      c.reviewCycleDays = data.reviewCycleDays;
      c.reviewer = data.reviewer;
      c.updatedAt = data.updatedAt || c.updatedAt;
    } catch (err) {
      showToast(err.message, '❌');
      return;
    }
  } else {
    c.docVersion = docVersion;
    c.lastReviewedAt = lastReviewedAt;
    c.reviewCycleDays = reviewCycleDays;
    c.reviewer = reviewer;
  }

  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));
  document.getElementById('review-modal').classList.add('hidden');
  renderLobby();
  renderAdminCourses();
  showToast(`已更新「${c.title}」複審設定（週期 ${reviewCycleDays} 天）`, '✅');
}

async function batchApplyReviewCycle() {
  const selVal = document.getElementById('admin-batch-cycle').value;
  const rawVal = selVal === 'custom'
    ? document.getElementById('admin-batch-cycle-custom').value
    : selVal;
  const parsed = parseInt(rawVal, 10);
  if (selVal === 'custom' && (!parsed || parsed < 30)) {
    showToast('請輸入有效的自訂檢視天數（至少 30 天）', '⚠️');
    return;
  }
  const days = Math.max(30, parsed || 1095);
  if (!confirm(`確定要將大廳全部 ${courses.length} 堂課程的檢視週期統一設為「${days} 天」嗎？`)) return;
  const todayTw = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

  for (const c of courses) {
    const payload = {
      ...c,
      docVersion: c.docVersion || 'v1.0',
      reviewer: c.reviewer || '管理員',
      lastReviewedAt: (c.lastReviewedAt || todayTw).slice(0, 10),
      reviewCycleDays: days
    };
    if (!IS_FILE_PROTO && navigator.onLine) {
      try {
        const res = await fetch('/api/courses/review', {
          method: 'POST',
          headers: adminHeaders(),
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json();
          c.reviewCycleDays = data.reviewCycleDays;
          c.lastReviewedAt = data.lastReviewedAt;
        }
      } catch { /* ignore individual fallback */ }
    } else {
      c.reviewCycleDays = days;
    }
  }
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));
  renderLobby();
  renderAdminCourses();
  showToast(`已將全部課程檢視週期統一設為 ${days} 天`, '⚙️');
}

async function exportCourseAuditXlsx() {
  const rows = courses.map(c => {
    const rev = getReviewStatus(c);
    return {
      code: c.code || '',
      title: c.title || '',
      category: c.category || '',
      docVersion: c.docVersion || 'v1.0',
      lastReviewedAt: c.lastReviewedAt || '未設定',
      reviewCycleDays: Number(c.reviewCycleDays || 365),
      nextReviewDate: rev.nextReviewDate,
      reviewer: c.reviewer || '未指定',
      status: `${rev.icon} ${rev.label}`
    };
  });

  if (typeof ExcelJS === 'undefined') {
    const csvRows = [['課程代碼', '課程名稱', '分類', '對應文件版次', '上次檢視日', '檢視週期(天)', '下次應檢視日', '覆核人', '稽核狀態']];
    rows.forEach(r => csvRows.push([r.code, r.title, r.category, r.docVersion, r.lastReviewedAt, r.reviewCycleDays, r.nextReviewDate, r.reviewer, r.status]));
    const csv = '\uFEFF' + csvRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `教材定期複審稽核清冊_${new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)}.csv`;
    a.click();
    return;
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('教材定期複審稽核清冊');
  ws.columns = [
    { header: '課程代碼', key: 'code', width: 18 },
    { header: '課程名稱', key: 'title', width: 34 },
    { header: '分類', key: 'category', width: 14 },
    { header: '對應文件版次', key: 'docVersion', width: 15 },
    { header: '上次檢視日', key: 'lastReviewedAt', width: 15 },
    { header: '檢視週期(天)', key: 'reviewCycleDays', width: 14 },
    { header: '下次應檢視日', key: 'nextReviewDate', width: 15 },
    { header: '覆核人', key: 'reviewer', width: 16 },
    { header: '稽核狀態', key: 'status', width: 24 }
  ];
  ws.getRow(1).font = { bold: true };
  rows.forEach(r => ws.addRow(r));
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `教材定期複審稽核清冊_${new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)}.xlsx`;
  a.click();
  showToast('已匯出教材定期複審稽核清冊 (.xlsx)', '📋');
}

async function deleteCourse(id) {
  courses = courses.filter(c => c.id !== id);
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));
  if (!IS_FILE_PROTO && navigator.onLine) {
    await fetch(`/api/courses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders()
    }).catch(() => {});
  }
  renderLobby();
  renderAdminCourses();
  showToast('已移除課程', '🗑️');
}

async function exportCompletionsXlsx() {
  if (typeof ExcelJS === 'undefined') {
    return exportCompletionsCsv();
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('教育訓練完課紀錄');
  ws.columns = [
    { header: '序號', key: 'seq', width: 10 },
    { header: '學員姓名/工號', key: 'learnerName', width: 20 },
    { header: '課程名稱', key: 'courseTitle', width: 34 },
    { header: '測驗得分', key: 'score', width: 12 },
    { header: '學習模式', key: 'mode', width: 14 },
    { header: '完課時間(UTC+8)', key: 'createdAt', width: 22 }
  ];
  ws.getRow(1).font = { bold: true };
  completions.forEach((r, i) => ws.addRow({
    seq: r.seq || (i + 1),
    learnerName: r.learnerName,
    courseTitle: r.courseTitle,
    score: r.score,
    mode: r.mode === 'live' ? '現場同步' : '自主影音',
    createdAt: r.createdAt
  }));
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `SOP教學完課紀錄_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
}

function exportCompletionsCsv() {
  const rows = [['序號', '學員姓名/工號', '課程名稱', '測驗得分', '學習模式', '完課時間']];
  completions.forEach((r, i) => rows.push([r.seq || (i + 1), r.learnerName, r.courseTitle, r.score, r.mode, r.createdAt]));
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `SOP教學完課紀錄_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}
