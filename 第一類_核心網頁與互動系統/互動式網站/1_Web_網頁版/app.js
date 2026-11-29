// 企業 SOP 互動影音教學平台 核心前端 (v2.0.0 - 純網頁離線版)
// 與 2_PWA_App版 / 3_Cloudflare_D1版 保持完全一致的前端互動邏輯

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
  GEMINI_KEY: 'edu_gemini_key'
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
let quizAnswersState = {};
let completionRecordedForCourse = {};
let draftCourse = null;
let studioUploadedFile = null;
let currentLiveCourseId = '';
let liveRole = 'tutor';
let livePollTimer = null;
let liveState = { currentSlide: 1, roundId: 1, answers: { A: 0, B: 0, C: 0, D: 0 }, voters: [], totalVotes: 0 };
let studentSubmittedRoundKey = '';
let studentSelectedOpt = '';
let adminUnlocked = false;
let currentQrUrl = '';

window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('env-footer-badge').textContent = ENV_LABEL;
  updateNetworkBadge();
  const savedLearner = localStorage.getItem(STORAGE_KEYS.LEARNER) || '';
  if (savedLearner) document.getElementById('learner-name-input').value = savedLearner;
  const savedKey = localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || '';
  if (savedKey) document.getElementById('studio-api-key').value = savedKey;
  await loadCourses(false);
});

function showToast(msg, icon = '✅') {
  const el = document.getElementById('toast');
  document.getElementById('toast-icon').textContent = icon;
  document.getElementById('toast-msg').textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3200);
}
function saveLearnerName(val) { localStorage.setItem(STORAGE_KEYS.LEARNER, val.trim()); }
function getLearnerName() { return (document.getElementById('learner-name-input').value || '').trim() || '匿名學員'; }
function updateNetworkBadge() {
  document.getElementById('net-dot').className = 'w-2 h-2 rounded-full bg-amber-400';
  document.getElementById('net-label').textContent = '純網頁離線版 (LocalStorage)';
}
function getOfflineQueue() { return []; }
function pushOfflineQueue() {}
async function syncOfflineQueue() { showToast('目前為純網頁離線版，紀錄已儲存於瀏覽器本機', '💾'); }

function switchTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabId}`).classList.remove('hidden');
  const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  if (btn) btn.classList.add('active');
  if (tabId !== 'player') stopAutoPlay();
  if (tabId === 'live') populateLiveCourseSelect();
  if (tabId === 'admin' && adminUnlocked) { loadCompletions(); renderAdminCourses(); }
}

async function loadCourses(showNotice = false) {
  const defaults = Array.isArray(window.DEFAULT_COURSES) ? window.DEFAULT_COURSES : [];
  let cached = [];
  try { cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.COURSES) || '[]'); } catch {}
  const map = new Map();
  defaults.forEach(c => map.set(c.id, c));
  (Array.isArray(cached) ? cached : []).forEach(c => map.set(c.id, c));
  courses = Array.from(map.values());
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));
  renderLobby();
  if (showNotice) showToast(`已載入 ${courses.length} 堂教學課程`, '📚');
}

function renderLobby() {
  const cats = ['全部', ...new Set(courses.map(c => c.category || '一般SOP'))];
  document.getElementById('lobby-categories').innerHTML = cats.map(cat => `
    <button type="button" onclick="activeCategory='${cat.replace(/'/g, "\\'")}'; renderLobby();"
      class="px-3 py-1 rounded-full text-xs font-semibold border transition ${activeCategory === cat ? 'bg-sky-500 text-white border-sky-400' : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)]'}">${cat}</button>
  `).join('');
  const kw = (document.getElementById('lobby-search').value || '').trim().toLowerCase();
  const filtered = courses.filter(c => (activeCategory === '全部' || (c.category || '一般SOP') === activeCategory) && (!kw || `${c.code} ${c.title} ${c.summary}`.toLowerCase().includes(kw)));
  document.getElementById('lobby-grid').innerHTML = filtered.map(c => `
    <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-center justify-between text-[11px]"><span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono font-bold">${escapeHtml(c.code || 'SOP')}</span><span class="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">${escapeHtml(c.category || '一般SOP')}</span></div>
        <h3 class="text-sm font-bold">${escapeHtml(c.title)}</h3>
        <p class="text-xs text-[var(--muted-foreground)]">${escapeHtml(c.summary || '')}</p>
      </div>
      <button type="button" onclick="openCoursePlayer('${escapeAttr(c.id)}')" class="w-full py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-bold">▶️ 開始觀看互動教學影片</button>
    </div>
  `).join('');
}

function openCoursePlayer(courseId) {
  const found = courses.find(c => c.id === courseId);
  if (!found) return;
  currentCourse = found; currentSlideIdx = 0; quizAnswersState = {}; stopAutoPlay();
  document.getElementById('player-course-code').textContent = found.code || 'SOP';
  document.getElementById('player-course-cat').textContent = found.category || '一般SOP';
  document.getElementById('player-course-title').textContent = found.title;
  renderPlayerChapters(); loadPlayerSlide(0); switchTab('player');
}
function setPlayerMediaMode() {}
function renderPlayerChapters() {
  document.getElementById('player-chapters').innerHTML = (currentCourse?.slides || []).map((s, idx) => `
    <button type="button" onclick="loadPlayerSlide(${idx})" class="p-2 rounded-lg border text-left text-[11px] ${idx === currentSlideIdx ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]'}">
      <div class="font-bold">${idx + 1}. ${s.type === 'interactive' ? '📝 測驗' : '🎞️ 講解'}</div>
      <div class="truncate">${escapeHtml(s.title || '')}</div>
    </button>
  `).join('');
}
function loadPlayerSlide(idx) {
  if (!currentCourse?.slides?.length) return;
  currentSlideIdx = Math.max(0, Math.min(idx, currentCourse.slides.length - 1));
  const slide = currentCourse.slides[currentSlideIdx];
  document.getElementById('player-slide-badge').textContent = `${currentSlideIdx + 1} / ${currentCourse.slides.length}`;
  renderPlayerChapters();
  animStartTime = performance.now();
  if (animFrameId) cancelAnimationFrame(animFrameId);
  const loop = (now) => { renderSlideToCanvas(slide, currentCourse, currentSlideIdx, currentCourse.slides.length, (now - animStartTime) / 1000); animFrameId = requestAnimationFrame(loop); };
  animFrameId = requestAnimationFrame(loop);
  const quizCard = document.getElementById('player-quiz-card');
  if (slide.type === 'interactive') { quizCard.classList.remove('hidden'); renderPlayerQuiz(slide); } else quizCard.classList.add('hidden');
}
function renderPlayerQuiz(slide) {
  document.getElementById('player-quiz-question').textContent = slide.headline;
  const prev = quizAnswersState[slide.index];
  document.getElementById('player-quiz-options').innerHTML = Object.entries(slide.options || {}).map(([k, v]) => `
    <button type="button" onclick="answerPlayerQuiz(${slide.index}, '${k}')" class="p-3 rounded-lg border text-left text-xs ${prev ? (k === slide.correctAnswer ? 'border-emerald-500 bg-emerald-500/20' : (k === prev.selected ? 'border-rose-500 bg-rose-500/20' : 'border-[var(--border)]')) : 'border-[var(--border)] bg-[var(--background)]'}"><b>${k}.</b> ${escapeHtml(v)}</button>
  `).join('');
}
function answerPlayerQuiz(idx, key) {
  const slide = currentCourse.slides.find(s => s.index === idx);
  if (!slide) return;
  quizAnswersState[idx] = { selected: key, correct: key === slide.correctAnswer };
  renderPlayerQuiz(slide);
}
function togglePlayPause() { isPlaying = !isPlaying; document.getElementById('btn-play-toggle').textContent = isPlaying ? '⏸ 暫停播放' : '▶️ 自動播放'; }
function stopAutoPlay() { isPlaying = false; clearTimeout(playTimer); const b = document.getElementById('btn-play-toggle'); if (b) b.textContent = '▶️ 自動播放'; }
function playerPrev() { if (currentSlideIdx > 0) loadPlayerSlide(currentSlideIdx - 1); }
function playerNext() { if (currentCourse && currentSlideIdx < currentCourse.slides.length - 1) loadPlayerSlide(currentSlideIdx + 1); }
function renderSlideToCanvas(slide, course, idx, total) {
  const canvas = document.getElementById('video-canvas'); if (!canvas) return;
  const ctx = canvas.getContext('2d'); const W = canvas.width; const H = canvas.height;
  ctx.fillStyle = '#091124'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 24px sans-serif'; ctx.fillText(`${course.code} ｜ ${course.title}`, 48, 54);
  ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 36px sans-serif'; ctx.fillText(slide.headline || slide.title || '', 48, 150);
  let y = 230; ctx.font = '24px sans-serif'; ctx.fillStyle = '#cbd5e1';
  (slide.bullets || []).forEach(b => { ctx.fillText(`• ${b}`, 56, y); y += 54; });
}
function recordCourseWebm() { showToast('請於 PWA 或雲端版使用錄影下載功能', 'ℹ️'); }
function exportVoiceJobsJson() {}
function handleStudioFile() {}
function generateCourseWithAI() { showToast('純網頁離線版不支援 AI API，請啟動 PWA 本機或雲端版', '⚠️'); }
function createBlankDraft() {}
function populateLiveCourseSelect() {}
function setLiveRole() {}
function unlockAdmin() { if (document.getElementById('admin-pwd-input').value === '8888') { adminUnlocked = true; document.getElementById('admin-lock-box').classList.add('hidden'); document.getElementById('admin-content').classList.remove('hidden'); } }
function loadCompletions() {}
function renderAdminCourses() {}
function exportCompletionsXlsx() {}
function exportCompletionsCsv() {}
function escapeHtml(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
