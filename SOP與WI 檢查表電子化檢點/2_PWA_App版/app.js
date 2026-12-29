// ============================================================================
// SOP / WI 電子化檢點與模板控管系統 — 核心前端引擎 (v1.0.0)
// 支援 6.1~6.5 全部 5 張表單、3 種通用版型、主管常用簽名檔庫、離線補傳、Cloudflare D1 API
// ============================================================================

const CONFIG = window.APP_CONFIG || { mode: 'local', envLabel: 'Web 網頁版', apiBase: '', demoMode: false };
const ROLE_PINS = { supervisor: '8888', admin: '9999' }; // 正式上線可改由後端/環境變數控管
let unlockedRole = null; // null | 'supervisor' | 'admin'
let pendingAuthTarget = null; // { tab, tplId }
const LS_KEYS = {
  templates: 'wi_sys_templates_v1',
  records: 'wi_sys_records_v1',
  drafts: 'wi_sys_drafts_v1',
  sigs: 'wi_sys_saved_sigs_v1',
  queue: 'wi_sys_offline_queue_v1',
  options: 'wi_sys_options_v1',
  theme: 'wi_sys_theme_v1'
};

const DEFAULT_MASTER_OPTIONS = {
  tanks: ['T-101', 'T-102', 'T-103', 'T-201', 'T-202'],
  pumps: ['P-101A', 'P-101B', 'P-102A', 'P-102B'],
  pumpLimits: [
    { code: 'P-101A', name: '1號入料泵浦 A', min: 1.0, max: 4.0 },
    { code: 'P-101B', name: '1號入料泵浦 B', min: 1.0, max: 4.0 },
    { code: 'P-102A', name: '2號高壓泵浦 A', min: 2.0, max: 6.5 },
    { code: 'P-102B', name: '2號備用泵浦 B', min: 0.5, max: 2.5 }
  ],
  materials: [
    { name: '異丙醇 (IPA)', sg: '0.79' },
    { name: '醋酸 (GAA)', sg: '1.05' },
    { name: '丙酮 (Acetone)', sg: '0.79' },
    { name: '甲醇 (MeOH)', sg: '0.79' },
    { name: '甲苯 (Toluene)', sg: '0.87' },
    { name: '乙酸乙酯 (EAC)', sg: '0.90' },
    { name: '電子級醋酸', sg: '1.05' }
  ]
};

// -------------------- STATE --------------------
let templates = [];
let records = [];
let drafts = [];
let savedSigs = {};
let offlineQueue = [];
let masterOptions = JSON.parse(JSON.stringify(DEFAULT_MASTER_OPTIONS));
let isOnline = navigator.onLine !== false;
let requirePin = false;

function applyTheme(theme) {
  const valid = ['light', 'industrial', 'warm', 'dark'];
  const t = valid.includes(theme) ? theme : 'light';
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem(LS_KEYS.theme, t); } catch (e) {}
  const sel = document.getElementById('theme-switcher');
  if (sel) sel.value = t;
}

function initTheme() {
  let saved = 'light';
  try { saved = localStorage.getItem(LS_KEYS.theme) || 'light'; } catch (e) {}
  applyTheme(saved);
}

let activeGroupKey = '6.1';
let activeDraftId = null;
let draftPlantFilter = 'ALL';
let pendingDeleteDraftId = null;
let editingTplId = '';
let selectedReviewId = '';
let currentMeta = {};
let currentAnswers = {};
let currentStage1Sigs = {}; // 保存已簽好的暫存簽名 PNG
const pads = {};

// -------------------- UTILITIES --------------------
function nowTaipei() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date());
}

function todayIso() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  return parts; // YYYY-MM-DD
}

function makeDemoSig(name) {
  const c = document.createElement('canvas');
  c.width = 300; c.height = 90;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(25, 58);
  ctx.bezierCurveTo(55, 18, 85, 76, 125, 42);
  ctx.bezierCurveTo(155, 22, 185, 70, 245, 46);
  ctx.stroke();
  ctx.font = 'italic bold 24px serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText(name || '簽名', 85, 62);
  return c.toDataURL('image/png');
}

function showToast(msg, icon = '✅') {
  const el = document.getElementById('toast');
  if (!el) return;
  document.getElementById('toast-icon').textContent = icon;
  document.getElementById('toast-msg').textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
}

function getLatestTemplate(groupKey) {
  return templates.find(t => t.groupKey === groupKey && t.isLatest)
    || templates.find(t => t.groupKey === groupKey)
    || templates[0];
}

function getAllLatestTemplates() {
  const seen = new Set();
  const out = [];
  templates.filter(t => t.isLatest).forEach(t => {
    if (!seen.has(t.groupKey)) { seen.add(t.groupKey); out.push(t); }
  });
  return out;
}

// -------------------- STORAGE & CLOUD SYNC --------------------
function saveLocal() {
  try {
    localStorage.setItem(LS_KEYS.templates, JSON.stringify(templates));
    localStorage.setItem(LS_KEYS.records, JSON.stringify(records));
    localStorage.setItem(LS_KEYS.drafts, JSON.stringify(drafts));
    localStorage.setItem(LS_KEYS.sigs, JSON.stringify(savedSigs));
    localStorage.setItem(LS_KEYS.queue, JSON.stringify(offlineQueue));
    localStorage.setItem(LS_KEYS.options, JSON.stringify(masterOptions));
  } catch (e) {}
}

function isCloudEnabled() {
  return CONFIG.mode === 'cloud' || Boolean(CONFIG.apiBase);
}

async function apiFetch(path, opts = {}) {
  if (!isCloudEnabled()) return null;
  const method = (opts.method || 'GET').toUpperCase();
  const res = await fetch((CONFIG.apiBase || '') + path, {
    ...(method === 'GET' ? { cache: 'no-store' } : {}),
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

let activeTab = 'lobby';
let isCloudSyncing = false;
let lastCloudSyncAt = 0;
const AUTO_SYNC_COOLDOWN_MS = 15000;
const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;

function mergeCloudTemplatesWithDefaults(cloudTpls) {
  const list = Array.isArray(cloudTpls) ? [...cloudTpls] : [];
  const existingGroups = new Set(list.map(t => t.groupKey));
  (window.WI_DEFAULT_TEMPLATES || []).forEach(defTpl => {
    if (!existingGroups.has(defTpl.groupKey)) {
      list.push(JSON.parse(JSON.stringify(defTpl)));
    }
  });
  hydrateDefaultPhotoFlags(list);
  return list;
}

async function syncCloudData(silent = true, force = false) {
  if (!isCloudEnabled() || !isOnline || isCloudSyncing) return;
  const now = Date.now();
  if (!force && now - lastCloudSyncAt < AUTO_SYNC_COOLDOWN_MS) return;
  isCloudSyncing = true;
  lastCloudSyncAt = now;
  try {
    const [tRes, rRes, sRes, dRes, oRes] = await Promise.all([
      apiFetch('/api/templates').catch(() => null),
      apiFetch('/api/records').catch(() => null),
      apiFetch('/api/signatures').catch(() => null),
      apiFetch('/api/drafts').catch(() => null),
      apiFetch('/api/options').catch(() => null)
    ]);
    if (tRes && tRes.templates && tRes.templates.length) {
      templates = mergeCloudTemplatesWithDefaults(tRes.templates);
    }
    if (rRes && Array.isArray(rRes.records)) {
      const cloudIds = new Set(rRes.records.map(r => r.id));
      const localOnly = (records || []).filter(r => r && r.id && r.id !== 'CHK-SAMPLE-01' && !cloudIds.has(r.id));
      records = [...localOnly, ...rRes.records];
    }
    if (sRes && sRes.signatures && Object.keys(sRes.signatures).length) {
      savedSigs = { ...savedSigs, ...sRes.signatures };
    }
    if (dRes && Array.isArray(dRes.drafts)) {
      drafts = dRes.drafts;
    }
    if (oRes && oRes.options) {
      masterOptions = {
        tanks: Array.isArray(oRes.options.tanks) ? oRes.options.tanks : masterOptions.tanks,
        pumps: Array.isArray(oRes.options.pumps) ? oRes.options.pumps : masterOptions.pumps,
        pumpLimits: Array.isArray(oRes.options.pumpLimits) ? oRes.options.pumpLimits : masterOptions.pumpLimits,
        materials: Array.isArray(oRes.options.materials) ? oRes.options.materials : masterOptions.materials
      };
    }
    saveLocal();
    updateBadges();
    // 僅重繪瀏覽類分頁，避免在現場填表或編輯範本時覆寫輸入中資料
    if (activeTab === 'lobby') renderLobby();
    else if (activeTab === 'review') renderReviewTab();
    else if (activeTab === 'export') renderExportTab();
    if (!silent) showToast('已同步雲端最新資料', '🔄');
  } catch (e) {
    console.warn('Auto cloud sync skipped:', e);
  } finally {
    isCloudSyncing = false;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(reg => { if (reg) reg.update().catch(() => {}); }).catch(() => {});
    }
    syncCloudData(true, false);
  }
});

setInterval(() => {
  if (isCloudEnabled() && isOnline) {
    syncCloudData(true, true);
  }
}, AUTO_SYNC_INTERVAL_MS);

function hydrateDefaultPhotoFlags(tplList) {
  const defaults = window.WI_DEFAULT_TEMPLATES || [];
  (tplList || []).forEach(tpl => {
    const defTpl = defaults.find(d => d.id === tpl.id) || defaults.find(d => d.groupKey === tpl.groupKey);
    if (!defTpl) return;
    (tpl.items || []).forEach(it => {
      const defIt = (defTpl.items || []).find(d => d.id === it.id);
      if (it.requirePhoto === undefined && defIt && defIt.requirePhoto) {
        it.requirePhoto = true;
      }
      if (it.allowNA === undefined && defIt && defIt.allowNA) {
        it.allowNA = true;
      }
    });
  });
}

async function bootData() {
  // Load defaults or localStorage first
  try {
    templates = JSON.parse(localStorage.getItem(LS_KEYS.templates) || 'null') || JSON.parse(JSON.stringify(window.WI_DEFAULT_TEMPLATES));
    hydrateDefaultPhotoFlags(templates);
    records = JSON.parse(localStorage.getItem(LS_KEYS.records) || 'null') || [];
    drafts = JSON.parse(localStorage.getItem(LS_KEYS.drafts) || '[]');
    savedSigs = JSON.parse(localStorage.getItem(LS_KEYS.sigs) || 'null') || {
      leader: { roleLabel: '組長', name: '李組長', pin: '1234', dataUrl: makeDemoSig('李組長'), updatedAt: nowTaipei() },
      manager: { roleLabel: '課(副)長 / 主管', name: '林課長', pin: '1234', dataUrl: makeDemoSig('林課長'), updatedAt: nowTaipei() }
    };
    offlineQueue = JSON.parse(localStorage.getItem(LS_KEYS.queue) || '[]');
    const cachedOpts = JSON.parse(localStorage.getItem(LS_KEYS.options) || 'null');
    if (cachedOpts && typeof cachedOpts === 'object') {
      masterOptions = {
        tanks: Array.isArray(cachedOpts.tanks) ? cachedOpts.tanks : DEFAULT_MASTER_OPTIONS.tanks,
        pumps: Array.isArray(cachedOpts.pumps) ? cachedOpts.pumps : DEFAULT_MASTER_OPTIONS.pumps,
        pumpLimits: Array.isArray(cachedOpts.pumpLimits) ? cachedOpts.pumpLimits : JSON.parse(JSON.stringify(DEFAULT_MASTER_OPTIONS.pumpLimits)),
        materials: Array.isArray(cachedOpts.materials) ? cachedOpts.materials : DEFAULT_MASTER_OPTIONS.materials
      };
    }
  } catch (e) {
    templates = JSON.parse(JSON.stringify(window.WI_DEFAULT_TEMPLATES));
  }

  // Cloud mode: pull latest from D1 (templates, records, signatures, shared drafts, AND master options!)
  if (isCloudEnabled() && isOnline) {
    try {
      const [tRes, rRes, sRes, dRes, oRes] = await Promise.all([
        apiFetch('/api/templates'),
        apiFetch('/api/records'),
        apiFetch('/api/signatures'),
        apiFetch('/api/drafts'),
        apiFetch('/api/options').catch(() => null)
      ]);
      if (tRes && tRes.templates && tRes.templates.length) {
        templates = mergeCloudTemplatesWithDefaults(tRes.templates);
      }
      if (rRes && Array.isArray(rRes.records)) {
        const cloudIds = new Set(rRes.records.map(r => r.id));
        const localUnsynced = (records || []).filter(r => r && r.id && r.id !== 'CHK-SAMPLE-01' && !cloudIds.has(r.id));
        const syncedNow = [];
        const failedLocal = [];
        for (const uRec of localUnsynced) {
          try {
            await ensureRecordFitsD1(uRec);
            await apiFetch('/api/records', { method: 'POST', body: JSON.stringify(uRec) });
            syncedNow.push(uRec);
          } catch (e) {
            console.warn('Auto-recover local record failed:', uRec.id, e);
            failedLocal.push(uRec);
          }
        }
        records = [...failedLocal, ...syncedNow, ...rRes.records];
        if (syncedNow.length > 0) {
          showToast(`已自動補傳本機 ${syncedNow.length} 筆檢點紀錄至雲端！`, '☁️');
        }
        if (failedLocal.length > 0) {
          showToast(`尚有 ${failedLocal.length} 筆本機紀錄補傳失敗，已保留於本機`, '⚠️');
        }
      }
      if (sRes && sRes.signatures && Object.keys(sRes.signatures).length) savedSigs = { ...savedSigs, ...sRes.signatures };
      if (dRes && Array.isArray(dRes.drafts)) drafts = dRes.drafts;
      if (oRes && oRes.options) {
        masterOptions = {
          tanks: Array.isArray(oRes.options.tanks) ? oRes.options.tanks : masterOptions.tanks,
          pumps: Array.isArray(oRes.options.pumps) ? oRes.options.pumps : masterOptions.pumps,
          pumpLimits: Array.isArray(oRes.options.pumpLimits) ? oRes.options.pumpLimits : masterOptions.pumpLimits,
          materials: Array.isArray(oRes.options.materials) ? oRes.options.materials : masterOptions.materials
        };
      }
      saveLocal();
    } catch (e) {
      console.warn('Cloud sync fallback to local cache:', e);
    }
  }

  // Seed 1 sample record if completely empty so user can inspect immediately
  if (records.length === 0) {
    const t61 = getLatestTemplate('6.1');
    const ans = {};
    t61.items.forEach(it => {
      if (it.id === 'p2') ans[it.id] = { choice: '是', num: '4.2', note: '' };
      else if (it.id === 'p5') ans[it.id] = { choice: '否', num: '', note: '' };
      else if (it.id === 'd3') ans[it.id] = { choice: '是', num: '2.8', note: '' };
      else if (it.id === 'd4') ans[it.id] = { choice: '是', num: '1.4', note: '' };
      else ans[it.id] = { choice: '是', num: '', note: '' };
    });
    records.push({
      id: 'CHK-SAMPLE-01',
      createdAt: nowTaipei(),
      status: 'pending',
      templateSnapshot: JSON.parse(JSON.stringify(t61)),
      meta: { plant: t61.plants[0], date: todayIso(), tankNo: 'T-101', pumpNo: 'P-101B', material: '異丙醇 (IPA)', volA: 120, volB: 50, volC: 70, sg: 0.79, mtAvail: 55.3, trucks: 2.2, mtPlan: 20, remark: '範例檢點紀錄' },
      answers: ans,
      signatures: {
        inspector: { name: '陳大華', dataUrl: makeDemoSig('陳大華'), signedAt: nowTaipei() }
      }
    });
    saveLocal();
  }

  editingTplId = templates[0].id;
  selectedReviewId = records[0].id;
  initMetaForTemplate(getLatestTemplate(activeGroupKey));
  updateBadges();
  switchTab('lobby');
}

async function flushOfflineQueue() {
  if (!isOnline || offlineQueue.length === 0) return;
  const items = [...offlineQueue];
  if (isCloudEnabled()) {
    const remaining = [];
    for (const rec of items) {
      try {
        await apiFetch('/api/records', { method: 'POST', body: JSON.stringify(rec) });
      } catch (e) {
        remaining.push(rec);
      }
    }
    offlineQueue = remaining;
  } else {
    records.unshift(...items);
    offlineQueue = [];
  }
  saveLocal();
  updateBadges();
  showToast(`連線恢復！已自動補傳 ${items.length - offlineQueue.length} 筆離線紀錄`, '🔄');
}

function toggleNetwork() {
  isOnline = !isOnline;
  syncNetworkBadge();
  if (isOnline) flushOfflineQueue();
  else showToast('已切換離線模式：現場仍可正常填寫與手寫簽名，連網後自動補傳', '📡');
}

function syncNetworkBadge() {
  const dot = document.getElementById('net-dot');
  const lbl = document.getElementById('net-label');
  if (dot) dot.className = isOnline ? 'w-2 h-2 rounded-full bg-emerald-500' : 'w-2 h-2 rounded-full bg-amber-500';
  if (lbl) lbl.textContent = isOnline ? `連線中 (${CONFIG.envLabel})` : '離線模式 (本機佇列)';
  updateBadges();
}

function updateBadges() {
  const pending = records.filter(r => r.status !== 'approved').length;
  const pb = document.getElementById('pending-badge');
  if (pb) pb.textContent = pending;
  const qb = document.getElementById('queue-badge');
  if (qb) {
    qb.classList.toggle('hidden', offlineQueue.length === 0);
    document.getElementById('queue-count').textContent = offlineQueue.length;
  }
}

// -------------------- SIGNATURE PAD --------------------
function initPad(key, canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let down = false, inked = false;
  const pt = e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    const y = (e.touches ? e.touches[0].clientY : e.clientY) - r.top;
    return { x: x * (canvas.width / r.width), y: y * (canvas.height / r.height) };
  };
  const start = e => { e.preventDefault(); down = true; inked = true; const p = pt(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const move = e => {
    if (!down) return; e.preventDefault();
    const p = pt(e);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = canvas.width >= 600 ? 4 : 2.5; ctx.lineCap = 'round';
    ctx.lineTo(p.x, p.y); ctx.stroke();
  };
  const end = () => { down = false; if (key.startsWith('stage1_')) validateCheckForm(); };
  canvas.onmousedown = start; canvas.onmousemove = move; window.addEventListener('mouseup', end);
  canvas.ontouchstart = start; canvas.ontouchmove = move; canvas.ontouchend = end;
  pads[key] = {
    canvas, ctx,
    isEmpty: () => !inked,
    mark: () => { inked = true; },
    clear: () => { ctx.clearRect(0, 0, canvas.width, canvas.height); inked = false; if (key.startsWith('stage1_')) validateCheckForm(); },
    toDataURL: () => canvas.toDataURL('image/png')
  };
}

function clearSig(key) { if (pads[key]) pads[key].clear(); }
function drawDemoSig(key, label = '示範簽名') {
  const pad = pads[key]; if (!pad) return;
  pad.clear();
  const img = new Image();
  img.onload = () => {
    pad.ctx.drawImage(img, 10, 5, pad.canvas.width - 20, pad.canvas.height - 10);
    pad.mark();
    if (key.startsWith('stage1_')) validateCheckForm();
  };
  img.src = makeDemoSig(label);
}

// 放大手寫簽名板 Modal
let activeSigModal = null;

function openSigModal(opts) {
  activeSigModal = opts;
  const titleEl = document.getElementById('sig-modal-title');
  const saveVaultBtn = document.getElementById('sig-modal-save-vault-btn');
  const confirmBtn = document.getElementById('sig-modal-confirm-btn');
  const modal = document.getElementById('sig-modal');
  if (!modal) return;

  if (titleEl) titleEl.textContent = `✍️ ${opts.label || '人員'} — 放大手寫簽名`;
  if (saveVaultBtn) saveVaultBtn.classList.toggle('hidden', !(opts.mode === 'review' && opts.vaultKey));
  if (confirmBtn) confirmBtn.textContent = opts.mode === 'review' ? '✅ 確認並完成簽核' : '✅ 套用簽名';

  modal.classList.remove('hidden');
  initPad('modal_sig', 'sig-modal-canvas');
  pads['modal_sig'].clear();

  // 若原小畫布已有筆跡，帶入放大畫布供檢視或續簽
  const srcPad = opts.padKey && pads[opts.padKey];
  if (srcPad && !srcPad.isEmpty()) {
    const img = new Image();
    img.onload = () => {
      pads['modal_sig'].ctx.drawImage(img, 0, 0, pads['modal_sig'].canvas.width, pads['modal_sig'].canvas.height);
      pads['modal_sig'].mark();
    };
    img.src = srcPad.toDataURL();
  }
}

function closeSigModal() {
  const modal = document.getElementById('sig-modal');
  if (modal) modal.classList.add('hidden');
  activeSigModal = null;
}

function clearSigModal() {
  clearSig('modal_sig');
}

function saveSigModalToVault() {
  if (!activeSigModal || !activeSigModal.vaultKey) return;
  const pad = pads['modal_sig'];
  if (!pad || pad.isEmpty()) return showToast('請先在畫布手寫再存入', '⚠️');
  const role = activeSigModal.vaultKey;
  if (!savedSigs[role]) return;
  savedSigs[role].dataUrl = pad.toDataURL();
  savedSigs[role].updatedAt = nowTaipei();
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    apiFetch('/api/signatures', { method: 'POST', body: JSON.stringify({ role, ...savedSigs[role] }) }).catch(() => {});
  }
  renderSigVault();
  showToast(`已存成「${savedSigs[role].name}」常用簽名檔`, '💾');
}

function confirmSigModal() {
  if (!activeSigModal) return;
  const pad = pads['modal_sig'];
  if (!pad || pad.isEmpty()) return showToast('請先在畫布手寫簽名', '⚠️');
  const dataUrl = pad.toDataURL();
  const { mode, padKey, label, recId, signerKey } = activeSigModal;

  if (mode === 'stage1') {
    const targetPad = pads[padKey];
    if (targetPad) {
      const img = new Image();
      img.onload = () => {
        targetPad.clear();
        targetPad.ctx.drawImage(img, 0, 0, targetPad.canvas.width, targetPad.canvas.height);
        targetPad.mark();
        validateCheckForm();
      };
      img.src = dataUrl;
    }
    closeSigModal();
    showToast(`已套用「${label}」簽名`, '✍️');
  } else if (mode === 'review') {
    closeSigModal();
    commitSignature(recId, signerKey, label, dataUrl);
  }
}

// -------------------- ROLE AUTH GATE (保護 Tab 2 主管頁 & Tab 3 模板頁) --------------------
function hasAccess(tab) {
  if (tab === 'review') return unlockedRole === 'supervisor' || unlockedRole === 'admin';
  if (tab === 'template') return unlockedRole === 'admin';
  return true;
}

function openAuthModal(tab, tplId = null) {
  pendingAuthTarget = { tab, tplId };
  const isTpl = tab === 'template';
  document.getElementById('auth-modal-title').textContent = isTpl ? '🔒 模板管理員 / DCC 權限驗證' : '🔒 主管簽核權限驗證';
  document.getElementById('auth-modal-desc').textContent = isTpl
    ? '「模板編輯與改版」僅限管理員 / DCC 進入，請輸入管理員密碼（預設 9999）：'
    : '「主管補簽與簽名庫」僅限組長／課(副)長進入，請輸入主管密碼（預設 8888，管理員 9999 亦可）：';
  const input = document.getElementById('auth-pin-input');
  input.value = '';
  document.getElementById('auth-error-msg').classList.add('hidden');
  document.getElementById('auth-modal').classList.remove('hidden');
  setTimeout(() => input.focus(), 50);
}

function closeAuthModal() {
  document.getElementById('auth-modal').classList.add('hidden');
  pendingAuthTarget = null;
}

function submitAuthPin() {
  const pin = document.getElementById('auth-pin-input').value.trim();
  const errEl = document.getElementById('auth-error-msg');
  if (!pendingAuthTarget) return;
  const { tab, tplId } = pendingAuthTarget;

  if (tab === 'template') {
    if (pin !== ROLE_PINS.admin) {
      errEl.textContent = '❌ 管理員密碼錯誤，無權進入模板編輯頁！';
      errEl.classList.remove('hidden');
      return;
    }
    unlockedRole = 'admin';
  } else if (tab === 'review') {
    if (pin === ROLE_PINS.admin) unlockedRole = 'admin';
    else if (pin === ROLE_PINS.supervisor) unlockedRole = 'supervisor';
    else {
      errEl.textContent = '❌ 主管密碼錯誤，現場人員無法進入補簽頁！';
      errEl.classList.remove('hidden');
      return;
    }
  }

  updateRoleUI();
  const nextTab = tab;
  const nextTpl = tplId;
  closeAuthModal();
  if (nextTpl) editingTplId = nextTpl;
  showToast(unlockedRole === 'admin' ? '已驗證管理員權限（全功能解鎖）' : '已驗證主管權限（可進行補簽與管理簽名庫）', '🔓');
  switchTab(nextTab);
}

function logoutRole() {
  unlockedRole = null;
  updateRoleUI();
  showToast('已鎖定主管／管理員權限，切回一般現場檢點模式', '🔒');
  switchTab('lobby');
}

function updateRoleUI() {
  const badge = document.getElementById('role-badge');
  const btnOut = document.getElementById('btn-logout-role');
  if (!badge || !btnOut) return;
  if (unlockedRole) {
    badge.textContent = unlockedRole === 'admin' ? '🔓 管理員/DCC' : '🔓 主管';
    badge.classList.remove('hidden');
    btnOut.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
    btnOut.classList.add('hidden');
  }
}

// -------------------- HEADER COLLAPSE --------------------
let headerCollapsed = false;
const TAB_SHORT_LABELS = {
  lobby: '🏠 檢點大廳',
  check: '📋 現場檢點',
  review: '🔒 主管補簽',
  template: '🔒 模板編輯',
  export: '📄 匯出'
};

function updateCollapsedTabLabel(tab) {
  const el = document.getElementById('header-collapsed-tab');
  if (!el) return;
  el.textContent = TAB_SHORT_LABELS[tab] || '';
}

function setHeaderCollapsed(collapsed) {
  headerCollapsed = !!collapsed;
  const header = document.getElementById('app-header');
  const body = document.getElementById('header-collapsible-body');
  const subtitle = document.getElementById('header-subtitle');
  const tabPill = document.getElementById('header-collapsed-tab');
  const icon = document.getElementById('header-toggle-icon');
  const label = document.getElementById('header-toggle-label');
  if (body) body.classList.toggle('hidden', headerCollapsed);
  if (subtitle) subtitle.classList.toggle('hidden', headerCollapsed);
  if (tabPill) tabPill.classList.toggle('hidden', !headerCollapsed);
  if (icon) icon.textContent = headerCollapsed ? '▼' : '▲';
  if (label) label.textContent = headerCollapsed ? '展開選單' : '收合';
  if (header) {
    header.classList.toggle('py-2', headerCollapsed);
    header.classList.toggle('py-3', !headerCollapsed);
  }
}

function toggleHeaderCollapse() {
  setHeaderCollapsed(!headerCollapsed);
}

// -------------------- NAVIGATION --------------------
function switchTab(tab) {
  if (!hasAccess(tab)) {
    openAuthModal(tab);
    return;
  }
  activeTab = tab;
  updateCollapsedTabLabel(tab);
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  const target = document.getElementById('tab-' + tab);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('.tab-btn').forEach(b => {
    const act = b.dataset.tab === tab;
    b.className = act
      ? 'tab-btn px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 bg-[var(--primary)] text-[var(--primary-foreground)]'
      : 'tab-btn px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 bg-[var(--background)] text-[var(--muted-foreground)] border border-[var(--border)]';
  });
  if (window.innerWidth < 768 && (tab === 'check' || tab === 'review')) {
    setHeaderCollapsed(true);
  }
  if (tab === 'lobby') renderLobby();
  if (tab === 'check') renderCheckTab();
  if (tab === 'review') { renderReviewTab(); loadTeamsConfigUI(); }
  if (tab === 'template') renderTemplateTab();
  if (tab === 'export') renderExportTab();
  if (tab === 'lobby' || tab === 'review' || tab === 'export') {
    syncCloudData(true, false);
  }
}

// -------------------- TEAMS PENDING REMINDER CONFIG --------------------
async function loadTeamsConfigUI() {
  const badge = document.getElementById('teams-status-badge');
  const statusEl = document.getElementById('teams-status-text');
  const chk = document.getElementById('teams-enabled');
  if (!badge) return;
  if (!isCloudEnabled()) {
    badge.textContent = '僅雲端版可用';
    if (statusEl) statusEl.textContent = '本機離線版不支援雲端 Teams 推播，請使用線上 Cloudflare 版設定。';
    return;
  }
  try {
    const res = await apiFetch('/api/teams-config');
    if (chk) chk.checked = res.enabled !== false;
    if (res.hasWebhook) {
      badge.textContent = res.enabled !== false ? '✅ 已啟用' : '⏸️ 已停用';
      badge.className = 'px-2 py-0.5 rounded-full text-[11px] ' + (res.enabled !== false
        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        : 'bg-slate-500/15 text-[var(--muted-foreground)]');
      const lastStr = res.lastNotifiedDate ? `｜上次推播：${res.lastNotifiedDate}` : '';
      if (statusEl) statusEl.textContent = `已設定 Webhook（${res.webhookPreview}）${lastStr}`;
    } else {
      badge.textContent = '尚未設定 Webhook';
      badge.className = 'px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-500';
      if (statusEl) statusEl.textContent = '請貼上 Teams Webhook 網址並點「儲存設定」。';
    }
  } catch (e) {
    badge.textContent = '讀取失敗';
  }
}

async function saveTeamsConfig() {
  if (!isCloudEnabled()) { showToast('請於線上 Cloudflare 版設定 Teams 推播', '⚠️'); return; }
  const urlInput = document.getElementById('teams-webhook-url');
  const chk = document.getElementById('teams-enabled');
  const rawUrl = urlInput ? urlInput.value.trim() : '';
  try {
    await apiFetch('/api/teams-config', {
      method: 'POST',
      body: JSON.stringify({
        webhookUrl: rawUrl || '__KEEP__',
        enabled: chk ? chk.checked : true
      })
    });
    if (urlInput) urlInput.value = '';
    await loadTeamsConfigUI();
    showToast('已儲存 Teams 待簽提醒設定', '✅');
  } catch (e) {
    showToast('儲存失敗：' + (e.message || e), '❌');
  }
}

async function triggerTeamsNotify(isTest) {
  if (!isCloudEnabled()) { showToast('請於線上 Cloudflare 版使用 Teams 推播', '⚠️'); return; }
  try {
    const res = await apiFetch('/api/notify-pending', {
      method: 'POST',
      body: JSON.stringify(isTest ? { test: true } : { force: true })
    });
    if (res.skipped) {
      const map = {
        weekend: '今日為週末（六／日），依規則不派送 Teams 通知',
        no_pending: '目前沒有待主管補簽表單，略過推播',
        disabled: 'Teams 自動推播已停用',
        already_notified_today: '今日已推播過提醒'
      };
      showToast(map[res.reason] || `已略過推播（${res.reason}）`, 'ℹ️');
    } else if (res.sent) {
      showToast(isTest
        ? `已發送測試卡片至 Teams（目前待簽 ${res.count} 筆）`
        : `已推播待主管補簽提醒至 Teams（共 ${res.count} 筆）`, '📢');
      await loadTeamsConfigUI();
    }
  } catch (e) {
    showToast('Teams 推播失敗：' + (e.message || e), '❌');
  }
}

// -------------------- TAB 0: LOBBY (表單選擇大廳 + 共享作業中暫存區) --------------------
async function refreshCloudDrafts() {
  if (isCloudEnabled() && isOnline) {
    try {
      const dRes = await apiFetch('/api/drafts');
      if (dRes && Array.isArray(dRes.drafts)) {
        drafts = dRes.drafts;
        saveLocal();
        renderLobby();
        showToast(`已同步雲端共享暫存區（共 ${drafts.length} 筆作業中）`, '🔄');
        return;
      }
    } catch (e) {}
  }
  renderLobby();
  showToast('已更新暫存清單（本機模式）', '🔄');
}

function renderLobby() {
  // 1. Render In-Progress Drafts with Plant Filter
  const dPanel = document.getElementById('lobby-drafts-panel');
  const dGrid = document.getElementById('lobby-drafts-grid');
  const dBadge = document.getElementById('drafts-count-badge');
  const plantFilterEl = document.getElementById('draft-plant-filter');
  if (dPanel && dGrid) {
    dPanel.classList.toggle('hidden', drafts.length === 0);
    // Collect unique plants from templates + drafts
    const plantSet = new Set();
    templates.forEach(t => (t.plants || []).forEach(p => plantSet.add(p)));
    drafts.forEach(d => { if (d.meta && d.meta.plant) plantSet.add(d.meta.plant); });
    if (plantFilterEl) {
      plantFilterEl.innerHTML = `<option value="ALL" ${draftPlantFilter === 'ALL' ? 'selected' : ''}>全部廠區 (${drafts.length})</option>` +
        Array.from(plantSet).map(p => {
          const cnt = drafts.filter(d => d.meta && d.meta.plant === p).length;
          return `<option value="${p}" ${draftPlantFilter === p ? 'selected' : ''}>${p} (${cnt})</option>`;
        }).join('');
    }
    const visibleDrafts = draftPlantFilter === 'ALL' ? drafts : drafts.filter(d => d.meta && d.meta.plant === draftPlantFilter);
    if (dBadge) dBadge.textContent = `${visibleDrafts.length} 筆作業中`;
    dGrid.innerHTML = visibleDrafts.length === 0
      ? '<div class="col-span-full text-xs text-[var(--muted-foreground)] py-2">此廠區目前無作業中暫存單</div>'
      : visibleDrafts.map(d => {
        const m = d.meta || {};
        const tag = m.plateNo ? `車牌 ${m.plateNo}` : m.isoNo ? `ISO ${m.isoNo}` : m.tankNo ? `儲槽 ${m.tankNo}` : '未填編號';
        const sigCnt = Object.keys(d.stage1Sigs || {}).length;
        return `
          <div class="rounded-lg border border-amber-500/40 bg-[var(--card)] p-3 flex flex-col justify-between gap-2 text-xs">
            <div>
              <div class="flex items-center justify-between gap-1">
                <span class="font-mono font-bold text-amber-400">${d.shortCode} · ${tag}</span>
                <span class="text-[11px] text-[var(--muted-foreground)]">${d.savedAt}</span>
              </div>
              <div class="font-semibold mt-0.5">${d.title}</div>
              <div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                ${m.plant || ''} ${m.material ? '· ' + m.material : ''} ｜ 已簽 ${sigCnt}/${d.totalStage1Sigs || 1} 人
              </div>
            </div>
            <div class="flex items-center justify-end gap-1.5 pt-1.5 border-t border-[var(--border)]">
              <button onclick="requestDeleteDraft('${d.id}')" class="px-2 py-1 rounded text-red-400 hover:bg-red-500/10 text-[11px]">刪除</button>
              <button onclick="resumeDraft('${d.id}')" class="px-3 py-1 rounded bg-amber-500 text-slate-950 font-bold text-xs hover:opacity-90">▶ 繼續檢點</button>
            </div>
          </div>
        `;
      }).join('');
  }

  // 2. Render 5 Form Cards
  const latestList = getAllLatestTemplates();
  const grid = document.getElementById('lobby-grid');
  const layoutLabels = {
    single_stage: '單欄分階段＋容積試算',
    dual_compare: '雙欄比對（運輸公司 vs 現場）',
    before_after: '前後對照（接合前 vs 拆卸後）'
  };

  grid.innerHTML = latestList.map(t => {
    const recCount = records.filter(r => r.templateSnapshot.groupKey === t.groupKey).length;
    const pendingCnt = records.filter(r => r.templateSnapshot.groupKey === t.groupKey && r.status !== 'approved').length;
    return `
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-3 hover:border-[var(--primary)] transition">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="px-2 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] font-mono text-xs font-bold">${t.shortCode} · ${t.category}</span>
            <span class="text-[11px] font-mono text-[var(--muted-foreground)]">${t.formCode}</span>
          </div>
          <h3 class="text-base font-bold leading-snug">${t.title}</h3>
          <div class="text-xs text-[var(--muted-foreground)] space-y-0.5">
            <div>版型：${layoutLabels[t.layoutType] || t.layoutType}（共 ${t.items.length} 項）</div>
            <div>簽核：${t.signers.map(s => s.label).join(' → ')}</div>
          </div>
        </div>
        <div class="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <div class="text-[11px] text-[var(--muted-foreground)]">
            已填 ${recCount} 筆 ${pendingCnt > 0 ? `<span class="text-amber-500 font-bold">(${pendingCnt} 待簽)</span>` : ''}
          </div>
          <div class="flex gap-1.5">
            <button onclick="openTemplateEditor('${t.id}')" class="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] text-xs hover:opacity-80">🔒 改模板</button>
            <button onclick="startChecklist('${t.groupKey}')" class="px-3 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold hover:opacity-90">開始檢點 →</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function initMetaForTemplate(tpl) {
  activeDraftId = null;
  currentMeta = {
    plant: (tpl.plants && tpl.plants[0]) || '彰濱1廠(線西)',
    date: todayIso(),
    tankNo: '',
    pumpNo: '',
    material: '',
    volA: '', volB: '', volC: '', sg: '', mtAvail: '', trucks: '', mtPlan: '',
    carrier: '', plateNo: '', shipNotice: '', isoNo: '',
    opType: (tpl.opTypeOptions && tpl.opTypeOptions[0]) || '',
    remark: ''
  };
  currentAnswers = {};
  currentStage1Sigs = {};
}

function captureCurrentStage1Sigs(tpl) {
  const stage1Signers = tpl.signers.filter(s => s.role === 'operator' || s.role === 'qc');
  const out = {};
  stage1Signers.forEach(s => {
    const pad = pads['stage1_' + s.key];
    if (pad && !pad.isEmpty()) {
      out[s.key] = pad.toDataURL();
    } else if (currentStage1Sigs[s.key]) {
      out[s.key] = currentStage1Sigs[s.key];
    }
  });
  return out;
}

async function saveAsDraft() {
  const tpl = getLatestTemplate(activeGroupKey);
  const stage1Signers = tpl.signers.filter(s => s.role === 'operator' || s.role === 'qc');
  const sigs = captureCurrentStage1Sigs(tpl);
  const draftObj = {
    id: activeDraftId || ('DRAFT-' + Date.now().toString().slice(-6)),
    groupKey: tpl.groupKey,
    shortCode: tpl.shortCode,
    title: tpl.title,
    savedAt: nowTaipei(),
    meta: JSON.parse(JSON.stringify(currentMeta)),
    answers: JSON.parse(JSON.stringify(currentAnswers)),
    stage1Sigs: sigs,
    totalStage1Sigs: stage1Signers.length
  };
  const idx = drafts.findIndex(d => d.id === draftObj.id);
  if (idx >= 0) drafts[idx] = draftObj;
  else drafts.unshift(draftObj);
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    apiFetch('/api/drafts', { method: 'POST', body: JSON.stringify(draftObj) }).catch(() => {});
  }
  showToast(`已暫存「${tpl.shortCode} ${tpl.title}」進度！可先去開別台檢點表`, '💾');
  switchTab('lobby');
}

function resumeDraft(draftId) {
  const d = drafts.find(x => x.id === draftId);
  if (!d) return;
  activeGroupKey = d.groupKey;
  activeDraftId = d.id;
  currentMeta = JSON.parse(JSON.stringify(d.meta || {}));
  currentAnswers = JSON.parse(JSON.stringify(d.answers || {}));
  currentStage1Sigs = JSON.parse(JSON.stringify(d.stage1Sigs || {}));
  switchTab('check');
  showToast(`已還原暫存單「${d.shortCode} ${d.title}」，可接著完成剩餘項目與簽名`, '▶');
}

function requestDeleteDraft(draftId) {
  const d = drafts.find(x => x.id === draftId);
  if (!d) return;
  pendingDeleteDraftId = draftId;
  const m = d.meta || {};
  const tag = m.plateNo ? `車牌 ${m.plateNo}` : m.isoNo ? `ISO ${m.isoNo}` : m.tankNo ? `儲槽 ${m.tankNo}` : '未填編號';
  const sigCnt = Object.keys(d.stage1Sigs || {}).length;
  document.getElementById('delete-draft-desc').innerHTML =
    `確定要刪除以下作業中暫存單嗎？刪除後<strong>無法復原</strong>：<br/><br/>` +
    `• 表單：<strong>${d.shortCode} ${d.title}</strong><br/>` +
    `• 對象：<strong>${m.plant || ''} · ${tag} ${m.material ? '(' + m.material + ')' : ''}</strong><br/>` +
    `• 已簽人數：<strong>${sigCnt}/${d.totalStage1Sigs || 1} 人</strong>（暫存於 ${d.savedAt}）`;
  document.getElementById('delete-draft-modal').classList.remove('hidden');
}

function closeDeleteDraftModal() {
  document.getElementById('delete-draft-modal').classList.add('hidden');
  pendingDeleteDraftId = null;
}

async function confirmDeleteDraft() {
  if (!pendingDeleteDraftId) return;
  const delId = pendingDeleteDraftId;
  drafts = drafts.filter(d => d.id !== delId);
  if (activeDraftId === delId) activeDraftId = null;
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    apiFetch(`/api/drafts/${encodeURIComponent(delId)}`, { method: 'DELETE' }).catch(() => {});
  }
  closeDeleteDraftModal();
  renderLobby();
  showToast('已確認刪除該筆暫存檢點單', '🗑️');
}

function startChecklist(groupKey) {
  activeGroupKey = groupKey;
  initMetaForTemplate(getLatestTemplate(groupKey));
  switchTab('check');
}

function openTemplateEditor(tplId) {
  if (!hasAccess('template')) {
    openAuthModal('template', tplId);
    return;
  }
  editingTplId = tplId;
  switchTab('template');
}

// -------------------- TAB 1: DYNAMIC CHECKLIST ENGINE --------------------
function isNumericItemMode(it) {
  return it && (it.mode === 'yn_num' || it.mode === 'num_only' || it.mode === 'num');
}

function isPumpPressureItem(it) {
  if (!it || !isNumericItemMode(it)) return false;
  if (it.pumpRelated) return true;
  const n = String(it.name || '');
  return /pump|泵浦|馬達/i.test(n) && n.includes('壓力');
}

function toOptionalNum(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

function getEffectiveNumericLimit(it, pumpNo) {
  const targetPump = String(pumpNo !== undefined ? pumpNo : (currentMeta.pumpNo || '')).trim();
  if (isPumpPressureItem(it) && targetPump && targetPump !== '＼') {
    const list = masterOptions.pumpLimits || [];
    const key = targetPump.toLowerCase();
    const matched = list.find(p => p && String(p.code || '').trim().toLowerCase() === key);
    if (matched) {
      const min = toOptionalNum(matched.min);
      const max = toOptionalNum(matched.max);
      if (min !== null || max !== null) {
        return { min, max, isCustom: true, sourceLabel: `${matched.code} 專屬` };
      }
    }
  }
  return {
    min: toOptionalNum(it?.minOk),
    max: toOptionalNum(it?.maxOk),
    isCustom: false,
    sourceLabel: ''
  };
}

function isNumericOutOfRange(val, lim) {
  if (val === '' || val === null || val === undefined || val === '＼') return false;
  const n = parseFloat(val);
  if (isNaN(n)) return false;
  if (lim.min !== null && n < lim.min) return true;
  if (lim.max !== null && n > lim.max) return true;
  return false;
}

function formatLimitRangeText(lim, unit) {
  const u = unit ? ` ${unit}` : '';
  if (lim.min !== null && lim.max !== null) return `${lim.min} ~ ${lim.max}${u}`;
  if (lim.max !== null) return `≤ ${lim.max}${u}`;
  if (lim.min !== null) return `≥ ${lim.min}${u}`;
  return '';
}

function formatLimitBadgeHtml(it, pumpNo) {
  if (!isNumericItemMode(it)) return '';
  const lim = getEffectiveNumericLimit(it, pumpNo);
  const rangeText = formatLimitRangeText(lim, it.unit || '');
  if (!rangeText) return `<span id="limit-badge-${it.id}" class="hidden print:hidden"></span>`;
  const cls = lim.isCustom
    ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
    : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]';
  const prefix = lim.isCustom ? `${lim.sourceLabel}・` : '標準：';
  return `<span id="limit-badge-${it.id}" class="print:hidden inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums whitespace-nowrap ${cls}" title="僅供現場填寫輔助，列印與匯出表單時不會顯示">${prefix}${rangeText}</span>`;
}

function onPumpNoInput(val) {
  currentMeta.pumpNo = val;
  const tpl = getLatestTemplate(activeGroupKey);
  if (!tpl) return;
  (tpl.items || []).filter(isPumpPressureItem).forEach(it => {
    const badge = document.getElementById('limit-badge-' + it.id);
    if (badge) {
      badge.outerHTML = formatLimitBadgeHtml(it, val);
    }
    const a = currentAnswers[it.id];
    if (a && a.num !== '' && a.num !== undefined && a.num !== '＼') {
      const lim = getEffectiveNumericLimit(it, val);
      if (lim.min !== null || lim.max !== null) {
        const out = isNumericOutOfRange(a.num, lim);
        if (tpl.layoutType === 'single_stage' && it.mode === 'yn_num') {
          currentAnswers[it.id].choice = out ? '否' : '是';
        } else if (tpl.layoutType === 'dual_compare' && it.mode === 'yn_num') {
          currentAnswers[it.id].right = out ? '否' : '是';
        }
      }
    }
    syncRowState(it.id);
  });
}

function isItemFail(tpl, it, a) {
  if (!a) return false;
  const lim = getEffectiveNumericLimit(it);
  if (tpl.layoutType === 'single_stage') {
    if (a.choice === '＼') return false;
    const normal = it.normalChoice || '是';
    const abnormal = normal === '是' ? '否' : '是';
    if (it.mode !== 'num_only' && a.choice === abnormal) return true;
    if (isNumericOutOfRange(a.num, lim)) return true;
    return false;
  }
  if (tpl.layoutType === 'dual_compare') {
    const normal = it.normalChoice || '是';
    const abnormal = normal === '是' ? '否' : '是';
    if (it.mode === 'yn' || it.mode === 'yn_num') {
      if (!it.leftDisabled && a.left === abnormal) return true;
      if (a.right === abnormal) return true;
    }
    if (isNumericOutOfRange(a.num, lim)) return true;
    return false;
  }
  if (tpl.layoutType === 'before_after') {
    if (a.before === 'X' || a.after === 'X') return true;
    if (it.mode === 'num') {
      if (!it.beforeDisabled && isNumericOutOfRange(a.before, lim)) return true;
      if (isNumericOutOfRange(a.after, lim)) return true;
    }
    return false;
  }
  return false;
}

function setPumpNA() {
  const el = document.getElementById('m-pump');
  if (el) el.value = '＼ (無此項)';
  currentMeta.pumpNo = '＼';
  const tpl = getLatestTemplate(activeGroupKey);
  tpl.items.filter(it => it.pumpRelated).forEach(it => {
    currentAnswers[it.id] = { choice: '＼', num: '', note: '' };
  });
  renderCheckTab();
  showToast('已標記泵浦為「＼ 無此項」，並自動帶入泵浦相關項為「不適用」', '＼');
}

function findMatchedMaterial(val) {
  const q = (val || '').trim().toLowerCase();
  if (!q) return null;
  const list = masterOptions.materials || [];
  const exact = list.find(m => (m.name || '').trim().toLowerCase() === q);
  if (exact) return exact;
  if (q.length >= 2) {
    const partials = list.filter(m => (m.name || '').toLowerCase().includes(q));
    if (partials.length === 1) return partials[0];
  }
  return null;
}

function onMaterialInput(val) {
  currentMeta.material = val;
  const match = findMatchedMaterial(val);
  const sgEl = document.getElementById('m-sg');
  const hintEl = document.getElementById('sg-auto-hint');
  if (match && match.sg !== undefined && String(match.sg).trim() !== '') {
    currentMeta.sg = String(match.sg).trim();
    if (sgEl) {
      sgEl.value = currentMeta.sg;
      recalcVolume();
    }
    if (hintEl) {
      hintEl.textContent = `✨ 已自動帶入「${match.name}」比重：${currentMeta.sg}`;
      hintEl.classList.remove('hidden');
    }
  } else if (hintEl) {
    hintEl.classList.add('hidden');
  }
}

function recalcVolume() {
  const rawA = document.getElementById('m-volA')?.value ?? '';
  const rawB = document.getElementById('m-volB')?.value ?? '';
  const rawSg = document.getElementById('m-sg')?.value ?? '';
  const rawPlan = document.getElementById('m-mtPlan')?.value ?? '';
  const a = parseFloat(rawA);
  const b = parseFloat(rawB);
  const sg = parseFloat(rawSg);
  const plan = parseFloat(rawPlan);

  const hasVol = !isNaN(a) && !isNaN(b);
  const c = hasVol ? Math.max(0, +(a - b).toFixed(1)) : '';
  const hasMt = hasVol && !isNaN(sg) && sg > 0;
  const mt = hasMt ? +(c * sg).toFixed(1) : '';
  const trucks = hasMt ? +(mt / 25).toFixed(1) : '';

  Object.assign(currentMeta, {
    volA: rawA === '' ? '' : a,
    volB: rawB === '' ? '' : b,
    volC: c,
    sg: rawSg === '' ? '' : sg,
    mtAvail: mt,
    trucks,
    mtPlan: rawPlan === '' ? '' : plan
  });
  if (document.getElementById('m-volC')) document.getElementById('m-volC').value = c;
  if (document.getElementById('m-mtAvail')) document.getElementById('m-mtAvail').value = hasMt ? `${mt} (約${trucks}車)` : '';
  const warn = document.getElementById('vol-warning');
  if (warn) {
    if (hasMt && !isNaN(plan) && plan > mt) {
      warn.textContent = `⚠️ 警告：預定入槽量 (${plan} M/T) 超過可存數量 (${mt} M/T)，有溢槽風險！`;
      warn.classList.remove('hidden');
    } else warn.classList.add('hidden');
  }
}

function renderCheckTab() {
  const tpl = getLatestTemplate(activeGroupKey);
  // Top switcher
  document.getElementById('check-form-switcher').innerHTML = getAllLatestTemplates().map(t =>
    `<option value="${t.groupKey}" ${t.groupKey === activeGroupKey ? 'selected' : ''}>${t.shortCode} ${t.title} (${t.formCode})</option>`
  ).join('');
  document.getElementById('chk-form-code').textContent = tpl.formCode;
  document.getElementById('chk-wi-ver').textContent = tpl.wiVersion + '（最新生效）';
  document.getElementById('chk-title').textContent = `${tpl.company} — ${tpl.title}`;

  // Dynamic header fields based on layoutType
  const plants = (tpl.plants && tpl.plants.length) ? tpl.plants : ['彰濱1廠(線西)', '彰濱2廠(崙尾)'];
  if (!plants.includes(currentMeta.plant)) currentMeta.plant = plants[0];

  let metaHtml = `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">廠區選擇</span>
        <select onchange="currentMeta.plant=this.value" class="w-full px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)]">
          ${plants.map(p => `<option value="${p}" ${p === currentMeta.plant ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
      </label>
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">檢查日期</span>
        <input type="date" value="${currentMeta.date}" onchange="currentMeta.date=this.value" class="w-full px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono" />
      </label>
  `;

  if (tpl.opTypeOptions && tpl.opTypeOptions.length) {
    metaHtml += `
      <div class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">作業別</span>
        <div class="flex gap-2">
          ${tpl.opTypeOptions.map(op => `
            <label class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] cursor-pointer">
              <input type="radio" name="opType" value="${op}" ${currentMeta.opType === op ? 'checked' : ''} onchange="currentMeta.opType=this.value" />
              <span>${op}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `;
  } else {
    metaHtml += `<div></div>`;
  }

  const dlTanks = `<datalist id="dl-tanks">${(masterOptions.tanks || []).map(v => `<option value="${v.replace(/"/g, '&quot;')}"></option>`).join('')}</datalist>`;
  const pumpCodeSet = new Set([...(masterOptions.pumps || []), ...(masterOptions.pumpLimits || []).map(p => p.code).filter(Boolean)]);
  const dlPumps = `<datalist id="dl-pumps">${Array.from(pumpCodeSet).map(v => {
    const pl = (masterOptions.pumpLimits || []).find(p => p && String(p.code || '').trim().toLowerCase() === String(v).trim().toLowerCase());
    const label = pl ? `${pl.name ? pl.name + ' ' : ''}${formatLimitRangeText({ min: toOptionalNum(pl.min), max: toOptionalNum(pl.max) }, 'Kg/cm²')}`.trim() : '';
    return `<option value="${String(v).replace(/"/g, '&quot;')}">${label.replace(/"/g, '&quot;')}</option>`;
  }).join('')}</datalist>`;
  const dlMaterials = `<datalist id="dl-materials">${(masterOptions.materials || []).map(m => `<option value="${(m.name || '').replace(/"/g, '&quot;')}">${m.sg ? '比重 ' + m.sg : ''}</option>`).join('')}</datalist>`;

  if (tpl.layoutType === 'single_stage') {
    metaHtml += `
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">儲槽編號</span>
        <input list="dl-tanks" value="${currentMeta.tankNo || ''}" placeholder="點選或輸入儲槽編號" oninput="currentMeta.tankNo=this.value" class="w-full px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono" />
      </label>
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">卸貨泵浦編號</span>
        <div class="flex gap-1.5">
          <input id="m-pump" list="dl-pumps" value="${currentMeta.pumpNo || ''}" placeholder="點選或輸入泵浦編號" oninput="onPumpNoInput(this.value)" onchange="onPumpNoInput(this.value)" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono" />
          <button type="button" onclick="setPumpNA()" class="shrink-0 px-2 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] hover:opacity-80 font-semibold text-[11px]">＼ 無此項</button>
        </div>
      </label>
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">儲存料品名稱 <span class="text-[10px] font-normal text-[var(--primary)]">(符合自動帶比重)</span></span>
        <input list="dl-materials" value="${currentMeta.material || ''}" placeholder="點選或輸入料品名稱" oninput="onMaterialInput(this.value)" onchange="onMaterialInput(this.value)" class="w-full px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)]" />
      </label>
    </div>
    ${dlTanks}${dlPumps}${dlMaterials}
    <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 space-y-2 text-xs mt-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="font-bold text-[var(--primary)]">🧮 儲槽容積自動試算（防溢槽防呆）</div>
        <div id="sg-auto-hint" class="hidden text-[11px] font-semibold text-emerald-600"></div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
        <label class="space-y-1"><span class="text-[11px] text-[var(--muted-foreground)] block">(A) 最大容積 KL</span><input id="m-volA" type="number" step="0.1" placeholder="輸入" value="${currentMeta.volA}" oninput="recalcVolume()" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono" /></label>
        <label class="space-y-1"><span class="text-[11px] text-[var(--muted-foreground)] block">(B) 目前容積 KL</span><input id="m-volB" type="number" step="0.1" placeholder="輸入" value="${currentMeta.volB}" oninput="recalcVolume()" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono" /></label>
        <label class="space-y-1"><span class="text-[11px] text-emerald-600 font-bold block">(C) 可存容積 KL</span><input id="m-volC" readonly placeholder="自動計算" class="w-full px-2 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 font-mono font-bold text-emerald-600" /></label>
        <label class="space-y-1"><span class="text-[11px] text-[var(--muted-foreground)] block">比重 (自動帶入)</span><input id="m-sg" type="number" step="0.01" placeholder="選料品自動帶" value="${currentMeta.sg}" oninput="recalcVolume()" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono" /></label>
        <label class="space-y-1"><span class="text-[11px] text-emerald-600 font-bold block">可存數量 M/T</span><input id="m-mtAvail" readonly placeholder="自動計算" class="w-full px-2 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 font-mono font-bold text-emerald-600" /></label>
        <label class="space-y-1"><span class="text-[11px] text-[var(--muted-foreground)] block">預定入槽 M/T</span><input id="m-mtPlan" type="number" step="0.1" placeholder="輸入" value="${currentMeta.mtPlan}" oninput="recalcVolume()" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono" /></label>
      </div>
      <div id="vol-warning" class="hidden text-red-500 font-bold text-xs"></div>
    </div>`;
  } else {
    metaHtml += (tpl.extraHeaderFields || []).map(f => {
      const listAttr = f.key === 'tankNo' ? 'list="dl-tanks"' : f.key === 'material' ? 'list="dl-materials"' : '';
      return `
      <label class="space-y-1">
        <span class="text-[var(--muted-foreground)] block font-semibold">${f.label}</span>
        <input ${listAttr} value="${currentMeta[f.key] || ''}" placeholder="${f.placeholder || ''}" oninput="currentMeta['${f.key}']=this.value" class="w-full px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--background)]" />
      </label>
    `;
    }).join('') + `</div>${dlTanks}${dlMaterials}`;
  }
  document.getElementById('dynamic-meta-box').innerHTML = metaHtml;
  if (tpl.layoutType === 'single_stage') recalcVolume();

  // Render items according to layoutType
  const secBox = document.getElementById('checklist-sections');
  if (tpl.layoutType === 'single_stage') {
    const groups = {};
    tpl.items.forEach(it => { (groups[it.section] = groups[it.section] || []).push(it); });
    secBox.innerHTML = Object.entries(groups).map(([sec, list]) => `
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
        <h3 class="text-xs font-bold text-[var(--primary)] border-b border-[var(--border)] pb-1.5">■ ${sec}（${list.length} 項）</h3>
        ${list.map((it, idx) => renderSingleRow(tpl, it, idx)).join('')}
      </div>
    `).join('');
  } else if (tpl.layoutType === 'dual_compare') {
    const groups = {};
    tpl.items.forEach(it => { (groups[it.section] = groups[it.section] || []).push(it); });
    secBox.innerHTML = Object.entries(groups).map(([sec, list]) => `
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
        <div class="flex items-center justify-between border-b border-[var(--border)] pb-1.5 text-xs font-bold">
          <span class="text-[var(--primary)]">■ ${sec}</span>
          <span class="text-[var(--muted-foreground)] hidden sm:inline">${tpl.colLeftLabel} ｜ ${tpl.colRightLabel}</span>
        </div>
        ${list.map(it => renderDualRow(tpl, it)).join('')}
      </div>
    `).join('');
  } else {
    secBox.innerHTML = `
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
        <div class="flex items-center justify-between border-b border-[var(--border)] pb-1.5 text-xs font-bold">
          <span class="text-[var(--primary)]">■ ISO TANK 檢點項目（V 正常 / X 異常）</span>
          <span class="text-[var(--muted-foreground)]">接合前 ｜ 拆卸後</span>
        </div>
        ${tpl.items.map(it => renderBeforeAfterRow(tpl, it)).join('')}
      </div>
    `;
  }

  // 僅模擬模式顯示一鍵帶入按鈕，正式版嚴禁顯示！
  const demoBtn = document.getElementById('btn-demo-autofill');
  if (demoBtn) demoBtn.classList.toggle('hidden', !CONFIG.demoMode);

  // 現場第一階段簽核：包含操作人員 (operator) 與現場品管人員 (qc)
  const stage1Signers = tpl.signers.filter(s => s.role === 'operator' || s.role === 'qc');

  document.getElementById('stage1-sigs-box').innerHTML = stage1Signers.map(s => `
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold">✍️ ${s.label}手寫簽名</span>
        <div class="flex gap-1.5">
          ${CONFIG.demoMode ? `<button type="button" onclick="drawDemoSig('stage1_${s.key}','${s.label.slice(0,3)}')" class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[11px]">✨ 示範簽名</button>` : ''}
          <button type="button" onclick="openSigModal({ mode:'stage1', padKey:'stage1_${s.key}', label:'${s.label}' })" class="px-2.5 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold text-[11px] hover:opacity-90">🔍 放大簽名</button>
          <button type="button" onclick="clearSig('stage1_${s.key}')" class="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[11px]">清除</button>
        </div>
      </div>
      <div class="relative rounded-lg border border-[var(--border)] bg-white p-1.5 max-w-md">
        <canvas id="canvas-stage1-${s.key}" width="400" height="100" class="sig-canvas w-full h-[90px] rounded border border-dashed border-gray-300"></canvas>
      </div>
    </div>
  `).join('');
  stage1Signers.forEach(s => {
    const padKey = 'stage1_' + s.key;
    initPad(padKey, 'canvas-stage1-' + s.key);
    // 若是從暫存還原，直接把之前已簽好的簽名畫回畫布！
    if (currentStage1Sigs[s.key]) {
      const img = new Image();
      img.onload = () => {
        pads[padKey].ctx.drawImage(img, 0, 0, pads[padKey].canvas.width, pads[padKey].canvas.height);
        pads[padKey].mark();
        validateCheckForm();
      };
      img.src = currentStage1Sigs[s.key];
    }
  });

  validateCheckForm();
}

// -------------------- PHOTO CAPTURE, COMPRESSION & LIGHTBOX --------------------
function compressPhotoFile(file, maxDim = 800, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取照片'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式不支援'));
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
          else { w = Math.round(w * (maxDim / h)); h = maxDim; }
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function recompressDataUrl(dataUrl, maxDim = 640, quality = 0.52) {
  return new Promise(resolve => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return resolve(dataUrl);
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
        else { w = Math.round(w * (maxDim / h)); h = maxDim; }
      }
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(cv.toDataURL('image/jpeg', quality));
    };
    img.src = dataUrl;
  });
}

async function ensureRecordFitsD1(rec) {
  if (!rec || !rec.answers) return rec;
  if (JSON.stringify(rec).length <= 750000) return rec;
  const entries = Object.values(rec.answers);
  for (const ans of entries) {
    if (ans && ans.photo) ans.photo = await recompressDataUrl(ans.photo, 640, 0.52);
  }
  if (JSON.stringify(rec).length > 850000) {
    for (const ans of entries) {
      if (ans && ans.photo) ans.photo = await recompressDataUrl(ans.photo, 480, 0.42);
    }
  }
  return rec;
}

function renderPhotoControlInner(it, a) {
  const hasPhoto = Boolean(a && a.photo);
  return `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-[11px]">
        <span class="px-1.5 py-0.5 rounded font-bold ${hasPhoto ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'}">
          ${hasPhoto ? '✅ 已拍照存證' : '📷 必拍佐證（送出前卡控）'}
        </span>
        ${hasPhoto && a.photoAt ? `<span class="font-mono text-[var(--muted-foreground)]">🕒 ${a.photoAt}</span>` : ''}
      </div>
      <div class="flex items-center gap-1.5">
        <input id="photo-input-${it.id}" type="file" accept="image/*" capture="environment" class="hidden" onchange="onItemPhotoCapture(event,'${it.id}')" />
        <label for="photo-input-${it.id}" class="cursor-pointer px-2.5 py-1 rounded border text-[11px] font-bold transition ${hasPhoto ? 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:opacity-85' : 'border-amber-500/60 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'}">
          ${hasPhoto ? '🔄 重新拍照' : '📷 開啟相機拍照'}
        </label>
        ${hasPhoto ? `<button type="button" onclick="clearItemPhoto('${it.id}')" class="px-2 py-1 rounded border border-red-500/40 bg-red-500/10 text-red-400 text-[11px] font-bold">🗑️ 清除</button>` : ''}
      </div>
    </div>
    ${hasPhoto ? `
      <div class="mt-2 flex items-center gap-2.5">
        <img src="${a.photo}" onclick="openCurrentItemPhoto('${it.id}')" title="點擊放大檢視" class="w-24 h-18 max-h-20 object-cover rounded-md border border-[var(--border)] cursor-zoom-in bg-black" />
        <div class="text-[11px] text-[var(--muted-foreground)] leading-snug">
          <div>點擊縮圖可放大確認清晰度</div>
          <div>原圖不壓死浮水印，拍攝時間另存紀錄</div>
        </div>
      </div>
    ` : ''}
  `;
}

function renderPhotoControl(it, a) {
  if (!it.requirePhoto && !(a && a.photo)) return '';
  const hasPhoto = Boolean(a && a.photo);
  return `
    <div id="photobox-${it.id}" class="mt-2 pt-2 border-t ${hasPhoto ? 'border-emerald-500/30' : 'border-amber-500/30'}">
      ${renderPhotoControlInner(it, a)}
    </div>
  `;
}

async function onItemPhotoCapture(e, itemId) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const dataUrl = await compressPhotoFile(file);
    if (!currentAnswers[itemId]) currentAnswers[itemId] = {};
    currentAnswers[itemId].photo = dataUrl;
    currentAnswers[itemId].photoAt = nowTaipei();
    const tpl = getLatestTemplate(activeGroupKey);
    const it = tpl.items.find(x => x.id === itemId);
    const box = document.getElementById('photobox-' + itemId);
    if (box && it) {
      box.className = 'mt-2 pt-2 border-t border-emerald-500/30';
      box.innerHTML = renderPhotoControlInner(it, currentAnswers[itemId]);
    }
    validateCheckForm();
    showToast('已完成現場拍照存證（已自動壓縮）', '📷');
  } catch (err) {
    showToast('照片處理失敗：' + (err.message || err), '⚠️');
  }
}

function clearItemPhoto(itemId) {
  if (!currentAnswers[itemId]) return;
  delete currentAnswers[itemId].photo;
  delete currentAnswers[itemId].photoAt;
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === itemId);
  const box = document.getElementById('photobox-' + itemId);
  if (box && it) {
    box.className = 'mt-2 pt-2 border-t border-amber-500/30';
    box.innerHTML = renderPhotoControlInner(it, currentAnswers[itemId]);
  }
  validateCheckForm();
}

function openPhotoLightbox(src, title, timeStr) {
  if (!src) return;
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox-title').textContent = title || '現場佐證照片';
  document.getElementById('lightbox-time').textContent = timeStr ? `拍攝／紀錄時間：${timeStr}` : '（未顯示時間標籤）';
  document.getElementById('photo-lightbox').classList.remove('hidden');
}

function closePhotoLightbox() {
  document.getElementById('photo-lightbox').classList.add('hidden');
  document.getElementById('lightbox-img').src = '';
}

function openCurrentItemPhoto(itemId) {
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === itemId);
  const a = currentAnswers[itemId];
  if (a && a.photo) openPhotoLightbox(a.photo, it ? it.name : itemId, a.photoAt || '');
}

function openRecordItemPhoto(recId, itemId) {
  const rec = records.find(r => r.id === recId);
  if (!rec) return;
  const it = (rec.templateSnapshot.items || []).find(x => x.id === itemId);
  const a = rec.answers && rec.answers[itemId];
  if (a && a.photo) openPhotoLightbox(a.photo, it ? it.name : itemId, a.photoAt || '');
}

function renderSingleRow(tpl, it, idx) {
  if (!currentAnswers[it.id]) currentAnswers[it.id] = { choice: '', num: '', note: '' };
  const a = currentAnswers[it.id];
  const normal = it.normalChoice || '是';
  const abnormal = normal === '是' ? '否' : '是';
  const fail = isItemFail(tpl, it, a);
  const isNA = a.choice === '＼';
  const isNumNA = a.num === '＼';
  const numDisabled = (it.mode === 'num_only' && isNA) || (it.mode === 'yn_num' && isNumNA);
  const numHtml = (it.mode === 'yn_num' || it.mode === 'num_only') ? `
    <div class="flex flex-wrap items-center gap-1.5">
      <input id="num-${it.id}" type="number" step="0.1" value="${isNumNA ? '' : a.num}" placeholder="${isNumNA ? '不適用' : '實測值'}"
        ${numDisabled ? 'disabled' : ''}
        oninput="onSingleNum('${it.id}', this.value)"
        class="w-20 px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] font-mono text-xs ${numDisabled ? 'opacity-50 cursor-not-allowed' : ''}" />
      <span class="text-[11px] text-[var(--muted-foreground)]">${it.unit || ''}</span>
      ${formatLimitBadgeHtml(it)}
      ${it.mode === 'yn_num' ? `<button id="numna-${it.id}" type="button" onclick="onToggleNumNA('${it.id}')" title="如使用接地系統無法測量數值，可點此標記數值不適用（不影響右側是/否判定）" class="print:hidden px-2 py-1 rounded border text-[11px] font-bold ${isNumNA ? 'border-slate-500 bg-slate-600 text-white' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]'}">數值不適用</button>` : ''}
    </div>` : '';
  const singleOpts = it.mode === 'num_only'
    ? (it.allowNA ? ['＼'] : [])
    : (it.allowNA ? ['是', '否', '＼'] : ['是', '否']);
  const btnHtml = singleOpts.length > 0 ? `
    <div id="btns-${it.id}" class="flex gap-1">
      ${singleOpts.map(opt => {
        const act = a.choice === opt;
        let cls = 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]';
        if (act && opt === normal) cls = 'border-emerald-500 bg-emerald-600 text-white';
        if (act && opt === abnormal) cls = 'border-red-500 bg-red-600 text-white';
        if (act && opt === '＼') cls = 'border-slate-500 bg-slate-600 text-white';
        return `<button type="button" data-opt="${opt}" onclick="onSingleChoice('${it.id}','${opt}')" class="px-2.5 py-1 rounded border text-xs font-bold ${cls}">${opt === '＼' ? '不適用' : opt}</button>`;
      }).join('')}
    </div>` : '';
  return `
    <div id="row-${it.id}" class="p-2.5 rounded-lg border transition ${fail ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--border)] bg-[var(--background)]'}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-medium">
          <span class="font-mono text-[var(--muted-foreground)] mr-1">${idx + 1}.</span>${it.name}
          ${it.normalChoice === '否' ? '<span class="text-[11px] text-[var(--muted-foreground)]">（正常為「否」）</span>' : ''}
          <span id="warn-${it.id}" class="ml-1.5 text-red-500 font-bold ${fail ? '' : 'hidden'}">⚠️ 異常，請備註原因</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">${numHtml}${btnHtml}</div>
      </div>
      <div id="notebox-${it.id}" class="mt-2 pt-2 border-t border-red-500/30 ${fail ? '' : 'hidden'}">
        <input value="${a.note || ''}" placeholder="⚠️ 請填寫異常原因或立即處置（必填）..." oninput="currentAnswers['${it.id}'].note=this.value; validateCheckForm();" class="w-full px-2.5 py-1 rounded border border-red-500/50 bg-[var(--card)] text-xs" />
      </div>
      ${renderPhotoControl(it, a)}
    </div>
  `;
}

function renderDualRow(tpl, it) {
  if (!currentAnswers[it.id]) currentAnswers[it.id] = { left: '', right: '', num: '', note: '' };
  const a = currentAnswers[it.id];
  const fail = isItemFail(tpl, it, a);
  const opts = it.mode === 'single_double'
    ? ['單槽', '雙槽']
    : it.mode === 'yn_na'
      ? ['是', '無此項']
      : (it.allowNA ? ['是', '否', '無此項'] : ['是', '否']);

  const mkSide = (side, disabled) => {
    if (disabled) return '<span class="text-xs text-[var(--muted-foreground)] font-mono">＼ (不適用)</span>';
    if (it.mode === 'num_only') {
      return `<input type="number" value="${a[side] || ''}" placeholder="填數字" oninput="currentAnswers['${it.id}']['${side}']=this.value; syncRowState('${it.id}');" class="w-16 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" /> <span class="text-[11px]">${it.unit || ''}</span>`;
    }
    const normal = it.normalChoice || '是';
    const abnormal = normal === '是' ? '否' : '是';
    return `<div id="btns-${it.id}-${side}" class="flex gap-1">
      ${opts.map(o => {
        const act = a[side] === o;
        let cls = 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]';
        if (act && (o === normal || o === '單槽' || o === '雙槽')) cls = 'border-emerald-500 bg-emerald-600 text-white';
        if (act && o === abnormal) cls = 'border-red-500 bg-red-600 text-white';
        if (act && o === '無此項') cls = 'border-slate-500 bg-slate-600 text-white';
        return `<button type="button" data-opt="${o}" onclick="onDualChoice('${it.id}','${side}','${o}')" class="px-2 py-1 rounded border text-[11px] font-bold ${cls}">${o}</button>`;
      }).join('')}
      ${side === 'right' && it.mode === 'yn_num' ? `<input id="num-${it.id}" type="number" step="0.1" value="${a.num === '＼' ? '' : (a.num || '')}" placeholder="${a.num === '＼' ? '不適用' : it.unit}" ${a.num === '＼' ? 'disabled' : ''} oninput="onDualNum('${it.id}', this.value)" class="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs ${a.num === '＼' ? 'opacity-50 cursor-not-allowed' : ''}" />${formatLimitBadgeHtml(it)}<button id="numna-${it.id}" type="button" onclick="onToggleNumNA('${it.id}')" class="print:hidden px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${a.num === '＼' ? 'border-slate-500 bg-slate-600 text-white' : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]'}">數值不適用</button>` : ''}
    </div>`;
  };

  return `
    <div id="row-${it.id}" class="p-2.5 rounded-lg border transition ${fail ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--border)] bg-[var(--background)]'}">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
        <div class="sm:col-span-6 font-medium">${it.name}${it.normalChoice === '否' ? ' <span class="text-[11px] text-[var(--muted-foreground)]">(正常=否)</span>' : ''}</div>
        <div class="sm:col-span-3 flex items-center gap-1"><span class="sm:hidden text-[11px] text-[var(--muted-foreground)]">運輸:</span>${mkSide('left', it.leftDisabled)}</div>
        <div class="sm:col-span-3 flex items-center gap-1"><span class="sm:hidden text-[11px] text-[var(--muted-foreground)]">現場:</span>${mkSide('right', false)}</div>
      </div>
      <div id="notebox-${it.id}" class="mt-2 pt-2 border-t border-red-500/30 ${fail ? '' : 'hidden'}">
        <input value="${a.note || ''}" placeholder="⚠️ 異常原因或處置備註（必填）..." oninput="currentAnswers['${it.id}'].note=this.value; validateCheckForm();" class="w-full px-2.5 py-1 rounded border border-red-500/50 bg-[var(--card)] text-xs" />
      </div>
      ${renderPhotoControl(it, a)}
    </div>
  `;
}

function renderBeforeAfterRow(tpl, it) {
  if (!currentAnswers[it.id]) currentAnswers[it.id] = { before: '', after: '', note: '' };
  const a = currentAnswers[it.id];
  const fail = isItemFail(tpl, it, a);
  const mkPhase = (phase, disabled) => {
    if (disabled) return '<span class="text-xs text-[var(--muted-foreground)] font-mono">＼</span>';
    if (it.mode === 'vx') {
      return `<div id="btns-${it.id}-${phase}" class="flex gap-1">
        ${['V', 'X'].map(o => {
          const act = a[phase] === o;
          const cls = act ? (o === 'V' ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-red-500 bg-red-600 text-white') : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]';
          return `<button type="button" data-opt="${o}" onclick="onBeforeAfter('${it.id}','${phase}','${o}')" class="px-2.5 py-1 rounded border text-xs font-bold ${cls}">${o}</button>`;
        }).join('')}
      </div>`;
    }
    return `<input type="${it.mode === 'num' ? 'number' : 'text'}" step="0.1" value="${a[phase] || ''}" placeholder="${it.unit || '輸入紀錄'}" oninput="currentAnswers['${it.id}']['${phase}']=this.value; syncRowState('${it.id}');" class="w-24 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" />`;
  };
  return `
    <div id="row-${it.id}" class="p-2.5 rounded-lg border transition ${fail ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--border)] bg-[var(--background)]'}">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
        <div class="sm:col-span-5 font-medium flex flex-wrap items-center gap-1.5"><span>${it.name} <span class="text-[11px] text-[var(--muted-foreground)]">[${it.stateLabel}]</span></span>${it.mode === 'num' ? formatLimitBadgeHtml(it) : ''}</div>
        <div class="sm:col-span-2 flex items-center gap-1"><span class="sm:hidden text-[11px]">前:</span>${mkPhase('before', it.beforeDisabled)}</div>
        <div class="sm:col-span-2 flex items-center gap-1"><span class="sm:hidden text-[11px]">後:</span>${mkPhase('after', false)}</div>
        <div class="sm:col-span-3"><input value="${a.note || ''}" placeholder="備註" oninput="currentAnswers['${it.id}'].note=this.value; validateCheckForm();" class="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs" /></div>
      </div>
      ${renderPhotoControl(it, a)}
    </div>
  `;
}

// In-place UI sync (NEVER rebuilds inputs, so cursor never jumps!)
function syncRowState(id) {
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === id);
  if (!it) return;
  const a = currentAnswers[id] || {};
  const fail = isItemFail(tpl, it, a);
  const row = document.getElementById('row-' + id);
  if (row) row.className = `p-2.5 rounded-lg border transition ${fail ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--border)] bg-[var(--background)]'}`;
  const warn = document.getElementById('warn-' + id);
  if (warn) warn.classList.toggle('hidden', !fail);
  const notebox = document.getElementById('notebox-' + id);
  if (notebox) notebox.classList.toggle('hidden', !fail);

  // Sync button active styles
  const normal = it.normalChoice || '是';
  const abnormal = normal === '是' ? '否' : '是';
  const singleBtns = document.getElementById('btns-' + id);
  if (singleBtns) {
    singleBtns.querySelectorAll('button').forEach(b => {
      const o = b.dataset.opt, act = a.choice === o;
      let cls = 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]';
      if (act && o === normal) cls = 'border-emerald-500 bg-emerald-600 text-white';
      if (act && o === abnormal) cls = 'border-red-500 bg-red-600 text-white';
      if (act && o === '＼') cls = 'border-slate-500 bg-slate-600 text-white';
      b.className = `px-2.5 py-1 rounded border text-xs font-bold ${cls}`;
    });
  }
  const numInput = document.getElementById('num-' + id);
  if (numInput && it.mode === 'num_only') {
    const isNA = a.choice === '＼';
    numInput.disabled = isNA;
    numInput.classList.toggle('opacity-50', isNA);
    numInput.classList.toggle('cursor-not-allowed', isNA);
    if (isNA) numInput.value = '';
  }
  if (numInput && it.mode === 'yn_num') {
    const isNumNA = a.num === '＼';
    numInput.disabled = isNumNA;
    numInput.placeholder = isNumNA ? '不適用' : (tpl.layoutType === 'dual_compare' ? (it.unit || '') : '實測值');
    numInput.classList.toggle('opacity-50', isNumNA);
    numInput.classList.toggle('cursor-not-allowed', isNumNA);
    if (isNumNA) numInput.value = '';
  }
  const numNaBtn = document.getElementById('numna-' + id);
  if (numNaBtn) {
    const isNumNA = a.num === '＼';
    const isDual = tpl.layoutType === 'dual_compare';
    numNaBtn.className = isDual
      ? `px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${isNumNA ? 'border-slate-500 bg-slate-600 text-white' : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]'}`
      : `px-2 py-1 rounded border text-[11px] font-bold ${isNumNA ? 'border-slate-500 bg-slate-600 text-white' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]'}`;
  }
  ['left', 'right', 'before', 'after'].forEach(side => {
    const grp = document.getElementById(`btns-${id}-${side}`);
    if (!grp) return;
    grp.querySelectorAll('button').forEach(b => {
      const o = b.dataset.opt, act = a[side] === o;
      let cls = 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]';
      if (act && (o === normal || o === 'V' || o === '單槽' || o === '雙槽')) cls = 'border-emerald-500 bg-emerald-600 text-white';
      if (act && (o === abnormal || o === 'X')) cls = 'border-red-500 bg-red-600 text-white';
      if (act && o === '無此項') cls = 'border-slate-500 bg-slate-600 text-white';
      b.className = `px-2 py-1 rounded border text-[11px] font-bold ${cls}`;
    });
  });
  validateCheckForm();
}

function onToggleNumNA(id) {
  if (!currentAnswers[id]) currentAnswers[id] = { choice: '', left: '', right: '', num: '', note: '' };
  currentAnswers[id].num = currentAnswers[id].num === '＼' ? '' : '＼';
  syncRowState(id);
}
function onSingleChoice(id, opt) {
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === id);
  if (it && it.mode === 'num_only' && opt === '＼') {
    if (currentAnswers[id].choice === '＼') {
      currentAnswers[id].choice = '';
    } else {
      currentAnswers[id].choice = '＼';
      currentAnswers[id].num = '';
    }
  } else {
    currentAnswers[id].choice = opt;
  }
  syncRowState(id);
}
function onSingleNum(id, val) {
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === id);
  if (val !== '' && currentAnswers[id].choice === '＼') {
    currentAnswers[id].choice = '';
  }
  currentAnswers[id].num = val;
  const lim = getEffectiveNumericLimit(it);
  if (val !== '' && (lim.min !== null || lim.max !== null)) {
    const n = parseFloat(val);
    if (!isNaN(n)) currentAnswers[id].choice = isNumericOutOfRange(n, lim) ? '否' : '是';
  }
  syncRowState(id);
}
function onDualChoice(id, side, opt) { currentAnswers[id][side] = opt; syncRowState(id); }
function onDualNum(id, val) {
  const tpl = getLatestTemplate(activeGroupKey);
  const it = tpl.items.find(x => x.id === id);
  currentAnswers[id].num = val;
  const lim = getEffectiveNumericLimit(it);
  if (val !== '' && (lim.min !== null || lim.max !== null)) {
    const n = parseFloat(val);
    if (!isNaN(n)) currentAnswers[id].right = isNumericOutOfRange(n, lim) ? '否' : '是';
  }
  syncRowState(id);
}
function onBeforeAfter(id, phase, opt) { currentAnswers[id][phase] = opt; syncRowState(id); }

function quickFillNormal() {
  const tpl = getLatestTemplate(activeGroupKey);
  tpl.items.forEach(it => {
    if (tpl.layoutType === 'single_stage') {
      const n = it.normalChoice || '是';
      currentAnswers[it.id] = { choice: n, num: it.maxOk ? String(+(it.maxOk * 0.5).toFixed(1)) : '', note: '' };
    } else if (tpl.layoutType === 'dual_compare') {
      const n = it.mode === 'single_double' ? '單槽' : it.mode === 'num_only' ? '2' : (it.normalChoice || '是');
      currentAnswers[it.id] = { left: it.leftDisabled ? '' : n, right: n, num: it.maxOk ? String(+(it.maxOk * 0.5).toFixed(1)) : '', note: '' };
    } else {
      const val = it.mode === 'vx' ? 'V' : it.mode === 'num' ? String(it.minOk ? 0.8 : 4.2) : '0';
      currentAnswers[it.id] = { before: it.beforeDisabled ? '' : val, after: val, note: '' };
    }
  });
  renderCheckTab();
  showToast(`已一鍵帶入「${tpl.shortCode} ${tpl.title}」全部示範正常值`, '⚡');
}

function isItemAnswered(tpl, it, a) {
  const ans = a || {};
  if (tpl.layoutType === 'single_stage') {
    if (it.mode === 'num_only') {
      return ans.choice === '＼' || String(ans.num ?? '').trim() !== '';
    }
    return String(ans.choice ?? '').trim() !== '';
  }
  if (tpl.layoutType === 'dual_compare') {
    const rightOk = String(ans.right ?? '').trim() !== '';
    if (it.leftDisabled) return rightOk;
    return String(ans.left ?? '').trim() !== '' && rightOk;
  }
  // before_after (6.3, 6.4)
  const afterOk = String(ans.after ?? '').trim() !== '';
  if (it.beforeDisabled) return afterOk;
  return String(ans.before ?? '').trim() !== '' && afterOk;
}

function validateCheckForm() {
  const tpl = getLatestTemplate(activeGroupKey);
  let ng = 0, missingNote = 0, reqPhotoTotal = 0, reqPhotoDone = 0, answeredCount = 0;
  const missingPhotos = [];
  const missingItems = [];
  tpl.items.forEach((it, idx) => {
    const a = currentAnswers[it.id] || {};
    if (isItemAnswered(tpl, it, a)) answeredCount++;
    else missingItems.push(idx + 1);
    if (isItemFail(tpl, it, a)) {
      ng++;
      if (!a.note || !a.note.trim()) missingNote++;
    }
    if (it.requirePhoto) {
      const isNA = (tpl.layoutType === 'single_stage' && a.choice === '＼')
        || (tpl.layoutType === 'dual_compare' && (a.right === '無此項' || a.right === '＼'));
      if (!isNA) {
        reqPhotoTotal++;
        if (a.photo) reqPhotoDone++;
        else missingPhotos.push(it.name.replace(/^\d+\./, '').slice(0, 12));
      }
    }
  });
  const stage1Signers = tpl.signers.filter(s => s.role === 'operator' || s.role === 'qc');
  const missingSigners = stage1Signers.filter(s => !pads['stage1_' + s.key] || pads['stage1_' + s.key].isEmpty());

  const guard = document.getElementById('submit-guard');
  const btn = document.getElementById('btn-submit');
  const errs = [];
  if (missingItems.length > 0) {
    errs.push(`尚有 ${missingItems.length} 項檢點項目尚未勾選／填寫（第 ${missingItems.slice(0, 6).join('、')} 項${missingItems.length > 6 ? '…' : ''}）`);
  }
  if (missingNote > 0) errs.push(`有 ${missingNote} 項異常尚未填寫備註原因`);
  if (missingPhotos.length > 0) errs.push(`尚缺 ${missingPhotos.length} 項必拍照片（${missingPhotos.join('、')}）`);
  if (missingSigners.length > 0) errs.push(`尚缺 ${missingSigners.map(s => s.label).join('、')} 手寫簽名（可先按「💾 暫存進度」稍後補簽）`);
  const photoStat = reqPhotoTotal > 0 ? `｜必拍照片：${reqPhotoDone}/${reqPhotoTotal}` : '';
  document.getElementById('progress-text').textContent = `表單：${tpl.shortCode}（已完成 ${answeredCount}/${tpl.items.length} 項）｜異常項：${ng}${photoStat}`;
  if (errs.length) {
    guard.textContent = '送出前防呆檢查：' + errs.join('；');
    guard.classList.remove('hidden');
    btn.disabled = true;
  } else {
    guard.classList.add('hidden');
    btn.disabled = false;
  }
}

async function submitChecklist() {
  const tpl = getLatestTemplate(activeGroupKey);
  const hasMissingItems = tpl.items.some(it => !isItemAnswered(tpl, it, currentAnswers[it.id]));
  if (hasMissingItems) {
    validateCheckForm();
    showToast('尚有檢點項目未勾選／填寫，請完成後再送出', '⚠️');
    return;
  }
  const now = nowTaipei();
  const stage1Signers = tpl.signers.filter(s => s.role === 'operator' || s.role === 'qc');
  const signatures = {};
  stage1Signers.forEach(s => {
    signatures[s.key] = { name: s.label, dataUrl: pads['stage1_' + s.key].toDataURL(), signedAt: now };
  });

  const rec = {
    id: `CHK-${tpl.shortCode.replace('.', '')}-${Date.now().toString().slice(-5)}`,
    createdAt: now,
    status: 'pending',
    templateSnapshot: JSON.parse(JSON.stringify(tpl)),
    meta: JSON.parse(JSON.stringify(currentMeta)),
    answers: JSON.parse(JSON.stringify(currentAnswers)),
    signatures
  };

  // 若此單來自暫存區，正式送出後自動移除該筆暫存（同步清除雲端 D1 暫存）
  const finishedDraftId = activeDraftId;
  if (finishedDraftId) {
    drafts = drafts.filter(d => d.id !== finishedDraftId);
    activeDraftId = null;
    if (isCloudEnabled() && isOnline) {
      apiFetch(`/api/drafts/${encodeURIComponent(finishedDraftId)}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  initMetaForTemplate(tpl);
  if (isOnline) {
    await ensureRecordFitsD1(rec);
    records.unshift(rec);
    if (isCloudEnabled()) {
      try { await apiFetch('/api/records', { method: 'POST', body: JSON.stringify(rec) }); }
      catch (e) { offlineQueue.push(rec); }
    }
    saveLocal();
    selectedReviewId = rec.id;
    updateBadges();
    showToast(`已送出 ${rec.id}（鎖定版面 ${tpl.formCode}），已通知主管補簽`, '✅');
    selectedExportId = rec.id;
    // 現場人員無權進主管頁，送出後直接返回檢點大廳（方便接續檢點，不跳去匯出頁）
    if (hasAccess('review')) switchTab('review');
    else switchTab('lobby');
  } else {
    offlineQueue.push(rec);
    saveLocal();
    updateBadges();
    renderCheckTab();
    showToast(`目前離線：已暫存至本機佇列 (${rec.id})`, '📦');
  }
}

// -------------------- TAB 2: MULTI-TIER REVIEW & SAVED SIG VAULT --------------------
function renderReviewInspectionHtml(rec) {
  const tpl = rec.templateSnapshot || {};
  const items = tpl.items || [];
  const meta = rec.meta || {};
  const metaLabels = {
    plant: '廠區', date: '日期', time: '時間', tankNo: '儲槽編號', pumpNo: '泵浦編號',
    material: '料品名稱', sg: '比重', volA: '最大容積(A)', volB: '目前容積(B)', volC: '可存容積(C)',
    mtAvail: '可存重量(MT)', trucks: '可入車數', mtPlan: '預計入料(MT)',
    truckNo: '槽車車號', plateNo: '車號', driver: '司機', carrier: '運輸公司', shipNotice: '出貨通知單號',
    orderNo: '單號', lotNo: '批號',
    batchNo: '批號', weight: '重量', qty: '數量', customer: '客戶', supplier: '廠商',
    isoNo: '櫃號', containerNo: '櫃號', note: '備註', remark: '備註'
  };
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const metaEntries = Object.entries(meta)
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([k, v]) => `
      <div class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)]">
        <span class="text-[10px] text-[var(--muted-foreground)]">${esc(metaLabels[k] || k)}：</span>
        <span class="font-semibold font-mono">${esc(v)}</span>
      </div>
    `).join('');

  let failCount = 0;
  let naCount = 0;
  const rowsHtml = items.map((it, idx) => {
    const a = (rec.answers && rec.answers[it.id]) || {};
    const fail = isItemFail(tpl, it, a);
    if (fail) failCount++;

    let resultHtml = '';
    if (tpl.layoutType === 'single_stage') {
      if (it.mode === 'num_only') {
        if (a.choice === '＼') {
          naCount++;
          resultHtml = '<span class="px-2 py-0.5 rounded bg-slate-500/20 text-slate-400 font-bold">＼ 不適用</span>';
        } else {
          const valStr = a.num !== '' && a.num !== undefined ? `${esc(a.num)} ${esc(it.unit || '')}` : '未填';
          const badgeCls = fail ? 'bg-red-500/20 text-red-500' : (a.num !== '' && a.num !== undefined ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-500');
          resultHtml = `<span class="px-2 py-0.5 rounded font-mono font-bold ${badgeCls}">${valStr}</span>`;
        }
      } else {
        const ch = a.choice || '';
        const isNA = ch === '＼';
        if (isNA) naCount++;
        const label = isNA ? '＼ 不適用' : (ch || '未選');
        const badgeCls = fail ? 'bg-red-500/20 text-red-500'
          : isNA ? 'bg-slate-500/20 text-slate-400'
          : ch ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          : 'bg-amber-500/15 text-amber-500';
        const numPart = (it.mode === 'yn_num' && a.num !== '' && a.num !== undefined)
          ? (a.num === '＼'
            ? ' <span class="font-mono text-[11px] text-slate-400">(數值：＼ 不適用)</span>'
            : ` <span class="font-mono text-[11px] text-[var(--muted-foreground)]">(${esc(a.num)} ${esc(it.unit || '')})</span>`)
          : '';
        resultHtml = `<span class="px-2 py-0.5 rounded font-bold ${badgeCls}">${esc(label)}</span>${numPart}`;
      }
    } else if (tpl.layoutType === 'dual_compare') {
      const leftStr = it.leftDisabled ? '＼' : (a.left || '—');
      const rightStr = a.right || '—';
      if (rightStr === '無此項' || rightStr === '＼') naCount++;
      const numPart = (it.mode === 'yn_num' && a.num !== '' && a.num !== undefined)
        ? (a.num === '＼' ? ' <span class="font-mono text-slate-400">(數值：＼ 不適用)</span>' : ` <span class="font-mono">(${esc(a.num)} ${esc(it.unit || '')})</span>`) : '';
      const badgeCls = fail ? 'bg-red-500/20 text-red-500'
        : (rightStr === '無此項' || rightStr === '＼') ? 'bg-slate-500/20 text-slate-400'
        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
      resultHtml = `<span class="px-2 py-0.5 rounded font-bold ${badgeCls}">左:${esc(leftStr)} ｜ 右:${esc(rightStr)}</span>${numPart}`;
    } else {
      const bStr = it.beforeDisabled ? '＼' : (a.before || '—');
      const aStr = a.after || '—';
      const badgeCls = fail ? 'bg-red-500/20 text-red-500' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
      resultHtml = `<span class="px-2 py-0.5 rounded font-bold ${badgeCls}">前:${esc(bStr)} ｜ 後:${esc(aStr)}</span>`;
    }

    const secTag = it.section || it.stateLabel || '';
    const noteHtml = a.note ? `<div class="mt-1 text-[11px] text-red-500 font-medium">📝 異常備註：${esc(a.note)}</div>` : '';
    return `
      <div class="p-2 rounded border ${fail ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--border)] bg-[var(--card)]'}">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            ${secTag ? `<span class="inline-block px-1.5 py-0.5 mr-1 rounded bg-[var(--background)] border border-[var(--border)] text-[10px] text-[var(--muted-foreground)]">${esc(secTag)}</span>` : ''}
            <span class="font-mono text-[var(--muted-foreground)] mr-1">${idx + 1}.</span>
            <span class="font-medium">${esc(it.name)}</span>
            ${fail ? '<span class="ml-1.5 text-red-500 font-bold">⚠️ 異常</span>' : ''}
          </div>
          <div class="shrink-0">${resultHtml}</div>
        </div>
        ${noteHtml}
      </div>
    `;
  }).join('');

  return `
    <details open class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
      <summary class="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--primary)]">
        <span>📋 人員檢點內容核對（共 ${items.length} 項｜${failCount > 0 ? `<span class="text-red-500">異常 ${failCount} 項</span>` : '<span class="text-emerald-500">無異常</span>'}${naCount > 0 ? `｜不適用 ${naCount} 項` : ''}）</span>
        <span class="text-[11px] font-normal text-[var(--muted-foreground)]">點擊可收合／展開</span>
      </summary>
      <div class="mt-2.5 pt-2.5 border-t border-[var(--border)] space-y-2.5">
        ${metaEntries ? `
          <div>
            <div class="text-[11px] font-bold text-[var(--muted-foreground)] mb-1.5">基本資料</div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">${metaEntries}</div>
          </div>
        ` : ''}
        <div>
          <div class="text-[11px] font-bold text-[var(--muted-foreground)] mb-1.5">檢點項目明細（共 ${items.length} 項）</div>
          <div class="space-y-1.5 max-h-80 overflow-y-auto pr-1">${rowsHtml}</div>
        </div>
      </div>
    </details>
  `;
}

let reviewFilterTab = 'pending';
let reviewDateInited = false;
let reviewDateFrom = '';
let reviewDateTo = '';

function getTaipeiDateOffsetIso(daysOffset) {
  const [y, m, d] = todayIso().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysOffset));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getRecordIsoDate(r) {
  if (r && r.meta && r.meta.date && /^\d{4}-\d{2}-\d{2}/.test(r.meta.date)) {
    return r.meta.date.slice(0, 10);
  }
  const m = String((r && r.createdAt) || '').match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return '';
}

function setReviewFilterTab(tab) {
  reviewFilterTab = tab;
  renderReviewTab();
}

function setReviewDateRange(fromVal, toVal) {
  reviewDateInited = true;
  if (fromVal !== undefined) reviewDateFrom = fromVal;
  if (toVal !== undefined) reviewDateTo = toVal;
  renderReviewTab();
}

function resetReviewDateLast7Days() {
  reviewDateInited = true;
  reviewDateFrom = getTaipeiDateOffsetIso(-6);
  reviewDateTo = todayIso();
  renderReviewTab();
}

function clearReviewDateRange() {
  reviewDateInited = true;
  reviewDateFrom = '';
  reviewDateTo = '';
  renderReviewTab();
}

function renderReviewTab() {
  if (!reviewDateInited) {
    reviewDateInited = true;
    reviewDateFrom = getTaipeiDateOffsetIso(-6);
    reviewDateTo = todayIso();
  }
  const pendingList = records.filter(r => r.status !== 'approved');
  const approvedAll = records.filter(r => r.status === 'approved');
  const approvedFiltered = approvedAll.filter(r => {
    const d = getRecordIsoDate(r);
    if (reviewDateFrom && (!d || d < reviewDateFrom)) return false;
    if (reviewDateTo && (!d || d > reviewDateTo)) return false;
    return true;
  });

  const visibleList = reviewFilterTab === 'approved' ? approvedFiltered : pendingList;

  const tabsHtml = `
    <div class="grid grid-cols-2 gap-1.5 mb-2">
      <button type="button" onclick="setReviewFilterTab('pending')"
        class="px-2 py-1.5 rounded-md border text-xs font-bold transition ${reviewFilterTab === 'pending' ? 'border-amber-500 bg-amber-500 text-white' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:opacity-85'}">
        ⏳ 待主管補簽 (${pendingList.length})
      </button>
      <button type="button" onclick="setReviewFilterTab('approved')"
        class="px-2 py-1.5 rounded-md border text-xs font-bold transition ${reviewFilterTab === 'approved' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:opacity-85'}">
        ✅ 已完成簽核 (${approvedFiltered.length})
      </button>
    </div>
  `;

  const dateFilterHtml = reviewFilterTab === 'approved' ? `
    <div class="p-2 mb-2 rounded-lg border border-[var(--border)] bg-[var(--background)] space-y-1.5 text-[11px]">
      <div class="flex items-center justify-between gap-1">
        <span class="font-bold text-[var(--muted-foreground)]">📅 查詢日期（預設近7天）</span>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="resetReviewDateLast7Days()" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] font-bold hover:opacity-85">近7天</button>
          <button type="button" onclick="clearReviewDateRange()" class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] font-bold hover:opacity-85">全部</button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <label class="block">
          <span class="text-[10px] text-[var(--muted-foreground)]">起日</span>
          <input type="date" value="${reviewDateFrom}" onchange="setReviewDateRange(this.value, undefined)"
            class="w-full mt-0.5 px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-[11px]" />
        </label>
        <label class="block">
          <span class="text-[10px] text-[var(--muted-foreground)]">迄日</span>
          <input type="date" value="${reviewDateTo}" onchange="setReviewDateRange(undefined, this.value)"
            class="w-full mt-0.5 px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-[11px]" />
        </label>
      </div>
      <div class="text-[10px] text-[var(--muted-foreground)]">顯示：${approvedFiltered.length} / 總計 ${approvedAll.length} 筆</div>
    </div>
  ` : '';

  let rec = visibleList.find(r => r.id === selectedReviewId) || visibleList[0] || null;
  if (rec) selectedReviewId = rec.id;

  const listCardsHtml = visibleList.length ? visibleList.map(r => {
    const act = rec && r.id === rec.id;
    const done = r.status === 'approved';
    const badge = done
      ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[11px] font-bold">簽核完成鎖定</span>'
      : '<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[11px] font-bold">待主管補簽</span>';
    return `
      <button onclick="selectedReviewId='${r.id}'; renderReviewTab();" class="w-full text-left p-3 rounded-lg border transition ${act ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--background)]'}">
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono text-xs font-bold">${r.id}</span>
          ${badge}
        </div>
        <div class="text-xs font-semibold mt-1">${r.templateSnapshot.shortCode} ${r.templateSnapshot.title}</div>
        <div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">${r.templateSnapshot.formCode} ｜ ${r.createdAt}</div>
      </button>
    `;
  }).join('') : `
    <div class="p-4 rounded-lg border border-dashed border-[var(--border)] text-center text-xs text-[var(--muted-foreground)]">
      ${reviewFilterTab === 'approved'
        ? ((reviewDateFrom || reviewDateTo) ? '此日期區間無已完成簽核紀錄' : '尚無已完成簽核紀錄')
        : '目前沒有待主管補簽的紀錄 🎉'}
    </div>
  `;

  document.getElementById('review-list').innerHTML = tabsHtml + dateFilterHtml + listCardsHtml;

  const pane = document.getElementById('review-detail');
  if (!rec) {
    pane.innerHTML = `
      <div class="py-12 text-center text-xs text-[var(--muted-foreground)]">
        ${reviewFilterTab === 'approved'
          ? '請調整查詢日期區間，或切換至「⏳ 待主管補簽」查看待簽核紀錄。'
          : '目前所有檢點表皆已簽核完成！可點左側「✅ 已完成簽核」依日期查詢歷史紀錄。'}
      </div>
    `;
    renderSigVault();
    return;
  }

  const signers = rec.templateSnapshot.signers || [];
  const photoItems = (rec.templateSnapshot.items || []).filter(it => it.requirePhoto || (rec.answers && rec.answers[it.id] && rec.answers[it.id].photo));
  const photoSectionHtml = photoItems.length ? `
    <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 space-y-2.5 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
        <span class="font-bold text-[var(--primary)]">📸 現場佐證照片檢視（可點擊放大／補傳照片／調整顯示時間）</span>
        <span class="text-[11px] text-[var(--muted-foreground)]">原圖無壓死浮水印，時間標籤留空即不顯示</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        ${photoItems.map(it => {
          const a = (rec.answers && rec.answers[it.id]) || {};
          const hasPhoto = Boolean(a.photo);
          return `
            <div class="rounded-lg border ${hasPhoto ? 'border-emerald-500/40' : 'border-amber-500/40'} bg-[var(--card)] p-2.5 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="font-semibold leading-snug">${it.name}</div>
                <span class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${hasPhoto ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}">${hasPhoto ? '已存證' : '缺照片'}</span>
              </div>
              ${hasPhoto ? `
                <img src="${a.photo}" onclick="openRecordItemPhoto('${rec.id}','${it.id}')" title="點擊放大" class="w-full h-32 object-cover rounded border border-[var(--border)] cursor-zoom-in bg-black" />
              ` : `
                <div class="w-full h-24 rounded border border-dashed border-[var(--border)] flex items-center justify-center text-[11px] text-[var(--muted-foreground)]">尚未上傳現場照片</div>
              `}
              <div class="flex items-center gap-1.5">
                <span class="text-[11px] text-[var(--muted-foreground)] shrink-0">🕒 時間:</span>
                <input value="${(a.photoAt || '').replace(/"/g, '&quot;')}" placeholder="例：2026/12/08 12:30（留空不顯示）"
                  onchange="updateRecordPhotoTime('${rec.id}','${it.id}',this.value)"
                  class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] font-mono text-[11px]" />
              </div>
              <div class="flex items-center justify-between gap-1.5">
                <label class="cursor-pointer px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] hover:opacity-85 text-[11px] font-semibold">
                  📎 ${hasPhoto ? '更換照片' : '補傳照片'}
                  <input type="file" accept="image/*" class="hidden" onchange="uploadRecordPhoto(event,'${rec.id}','${it.id}')" />
                </label>
                ${hasPhoto ? `<button type="button" onclick="clearRecordPhoto('${rec.id}','${it.id}')" class="px-2 py-1 rounded border border-red-500/40 bg-red-500/10 text-red-400 text-[11px]">🗑️ 移除</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  pane.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
      <div>
        <div class="text-xs font-mono text-[var(--muted-foreground)]">${rec.id} ｜ 鎖定版次：${rec.templateSnapshot.formCode}</div>
        <h3 class="text-sm font-bold">${rec.templateSnapshot.title}（${rec.meta.plant || ''}）</h3>
      </div>
      <button onclick="openExport('${rec.id}')" class="px-2.5 py-1.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-bold hover:opacity-90">
        📄 預覽 / 匯出 PDF & .xlsx
      </button>
    </div>

    ${renderReviewInspectionHtml(rec)}

    ${photoSectionHtml}

    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
      ${signers.map(s => {
        const sig = rec.signatures && rec.signatures[s.key];
        const vaultKey = savedSigs[s.role] ? s.role : (s.role === 'manager' ? 'manager' : s.role === 'leader' ? 'leader' : s.role === 'qc' ? 'qc' : null);
        const hasVault = vaultKey && savedSigs[vaultKey] && savedSigs[vaultKey].dataUrl;
        return `
          <div class="rounded-lg border ${sig ? 'border-emerald-500/40' : 'border-amber-500/50'} bg-[var(--background)] p-3 space-y-1.5">
            <div class="font-bold ${sig ? 'text-emerald-500' : 'text-amber-500'}">${s.label}${sig ? '（已簽）' : '（待簽）'}</div>
            ${sig ? `
              <div class="bg-white rounded p-1 border border-gray-200"><img src="${sig.dataUrl}" class="h-10 mx-auto object-contain" /></div>
              <div class="text-[11px] text-[var(--muted-foreground)]">${sig.name || ''}<br/>${sig.signedAt || ''}</div>
            ` : `
              ${hasVault ? `<button type="button" onclick="applyVaultSig('${rec.id}','${s.key}','${vaultKey}')" class="w-full py-1.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-bold text-xs hover:opacity-90">📌 一鍵呼叫「${savedSigs[vaultKey].name}」簽名</button>` : ''}
              <div class="flex justify-between text-[11px] pt-0.5">
                ${CONFIG.demoMode ? `<button type="button" onclick="drawDemoSig('rev_${s.key}','${s.label.slice(0,3)}')" class="underline text-[var(--primary)]">示範手寫</button>` : '<span></span>'}
                ${vaultKey ? `<button type="button" onclick="savePadToVault('rev_${s.key}','${vaultKey}')" class="underline text-emerald-500">💾 存入常用</button>` : ''}
                <button type="button" onclick="clearSig('rev_${s.key}')" class="underline text-[var(--muted-foreground)]">清除</button>
              </div>
              <div class="bg-white rounded p-1 border border-gray-300 relative cursor-pointer group hover:border-blue-400 transition" title="點擊開啟放大簽名板" onclick="openSigModal({ mode:'review', padKey:'rev_${s.key}', label:'${s.label}', recId:'${rec.id}', signerKey:'${s.key}', vaultKey:'${vaultKey || ''}' })">
                <canvas id="sig-rev-${s.key}" width="220" height="68" class="sig-canvas w-full h-[58px] pointer-events-none"></canvas>
                <span class="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-slate-400 group-hover:text-blue-500 pointer-events-none select-none">🔍 點此放大手寫簽名</span>
              </div>
              <button type="button" onclick="signReviewPad('${rec.id}','${s.key}','${s.label}','${vaultKey || ''}')" class="w-full py-1.5 rounded bg-emerald-600 text-white font-bold text-xs hover:opacity-90">✍️ 放大手寫並確認簽核</button>
            `}
          </div>
        `;
      }).join('')}
    </div>
  `;

  signers.forEach(s => {
    if (!(rec.signatures && rec.signatures[s.key])) initPad('rev_' + s.key, 'sig-rev-' + s.key);
  });
  renderSigVault();
}

async function syncRecordAnswers(rec) {
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    try {
      await apiFetch(`/api/records/${encodeURIComponent(rec.id)}/answers`, {
        method: 'POST',
        body: JSON.stringify({ answers: rec.answers })
      });
    } catch (e) {
      console.warn('Cloud photo sync failed:', e);
    }
  }
}

async function uploadRecordPhoto(e, recId, itemId) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const rec = records.find(r => r.id === recId);
  if (!rec) return;
  try {
    const dataUrl = await compressPhotoFile(file);
    rec.answers = rec.answers || {};
    rec.answers[itemId] = rec.answers[itemId] || {};
    rec.answers[itemId].photo = dataUrl;
    if (!rec.answers[itemId].photoAt) rec.answers[itemId].photoAt = nowTaipei();
    await syncRecordAnswers(rec);
    renderReviewTab();
    showToast('已補傳／更新現場佐證照片', '📸');
  } catch (err) {
    showToast('照片處理失敗：' + (err.message || err), '⚠️');
  }
}

async function updateRecordPhotoTime(recId, itemId, val) {
  const rec = records.find(r => r.id === recId);
  if (!rec) return;
  rec.answers = rec.answers || {};
  rec.answers[itemId] = rec.answers[itemId] || {};
  rec.answers[itemId].photoAt = val.trim();
  await syncRecordAnswers(rec);
  showToast(val.trim() ? '已更新照片顯示時間' : '已清除時間標籤（報表將不顯示時間）', '🕒');
}

async function clearRecordPhoto(recId, itemId) {
  const rec = records.find(r => r.id === recId);
  if (!rec || !rec.answers || !rec.answers[itemId]) return;
  delete rec.answers[itemId].photo;
  delete rec.answers[itemId].photoAt;
  await syncRecordAnswers(rec);
  renderReviewTab();
  showToast('已移除該項照片', '🗑️');
}

function renderSigVault() {
  const grid = document.getElementById('sig-vault-grid');
  if (!grid) return;
  grid.innerHTML = ['leader', 'manager'].map(role => {
    const s = savedSigs[role];
    return `
      <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-bold">${s.roleLabel}</span>
          <span class="text-[11px] text-[var(--muted-foreground)]">${s.updatedAt || ''}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <input value="${s.name}" onchange="savedSigs['${role}'].name=this.value; saveLocal(); renderReviewTab();" class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs" />
          <label class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] cursor-pointer font-semibold text-[11px]">📎 上傳<input type="file" accept="image/*" class="hidden" onchange="uploadVaultSig(event,'${role}')" /></label>
          <button onclick="savedSigs['${role}'].dataUrl=''; saveLocal(); renderReviewTab();" class="px-1.5 py-1 text-red-500 text-[11px]">清</button>
        </div>
        <div class="bg-white rounded border border-gray-200 p-1.5 h-[56px] flex items-center justify-center">
          ${s.dataUrl ? `<img src="${s.dataUrl}" class="max-h-[44px] object-contain" />` : '<span class="text-gray-400 text-[11px]">尚未存入簽名</span>'}
        </div>
      </div>
    `;
  }).join('');
}

function uploadVaultSig(e, role) {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    savedSigs[role].dataUrl = r.result;
    savedSigs[role].updatedAt = nowTaipei();
    saveLocal();
    if (isCloudEnabled() && isOnline) apiFetch('/api/signatures', { method: 'POST', body: JSON.stringify({ role, ...savedSigs[role] }) }).catch(() => {});
    renderReviewTab();
    showToast(`已儲存 ${savedSigs[role].roleLabel} 常用簽名圖檔`, '📎');
  };
  r.readAsDataURL(f);
}

function savePadToVault(padKey, role) {
  if (!pads[padKey] || pads[padKey].isEmpty()) return showToast('請先在畫布手寫再存入', '⚠️');
  savedSigs[role].dataUrl = pads[padKey].toDataURL();
  savedSigs[role].updatedAt = nowTaipei();
  saveLocal();
  if (isCloudEnabled() && isOnline) apiFetch('/api/signatures', { method: 'POST', body: JSON.stringify({ role, ...savedSigs[role] }) }).catch(() => {});
  renderReviewTab();
  showToast(`已存成「${savedSigs[role].name}」常用簽名檔`, '💾');
}

async function commitSignature(recId, signerKey, name, dataUrl) {
  const rec = records.find(r => r.id === recId);
  if (!rec) return;
  rec.signatures = rec.signatures || {};
  rec.signatures[signerKey] = { name, dataUrl, signedAt: nowTaipei() };
  const allSigned = (rec.templateSnapshot.signers || []).every(s => rec.signatures[s.key]);
  if (allSigned) rec.status = 'approved';
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    apiFetch(`/api/records/${encodeURIComponent(recId)}/sign`, {
      method: 'POST',
      body: JSON.stringify({ signerKey, name, dataUrl, status: rec.status })
    }).catch(() => {});
  }
  updateBadges();
  renderReviewTab();
  showToast(allSigned ? `全部簽核完成並鎖定 (${recId})！` : `已完成「${name}」簽核`, allSigned ? '🔒' : '✍️');
}

function applyVaultSig(recId, signerKey, vaultKey) {
  const s = savedSigs[vaultKey];
  if (!s || !s.dataUrl) return;
  if (requirePin) {
    const p = prompt(`請輸入 ${s.name} 的簽核 PIN 碼（預設 1234）：`);
    if (p === null) return;
    if (p.trim() !== s.pin) return showToast('PIN 碼錯誤！', '🚫');
  }
  commitSignature(recId, signerKey, s.name, s.dataUrl);
}

function signReviewPad(recId, signerKey, label, vaultKey = '') {
  const pad = pads['rev_' + signerKey];
  if (!pad || pad.isEmpty()) {
    openSigModal({ mode: 'review', padKey: 'rev_' + signerKey, label, recId, signerKey, vaultKey });
    return;
  }
  commitSignature(recId, signerKey, label, pad.toDataURL());
}

// -------------------- TAB 3: MASTER OPTIONS + TEMPLATE EDITOR & REV UPGRADE --------------------
function renderMasterOptionsEditor() {
  const tEl = document.getElementById('opt-tanks');
  const pEl = document.getElementById('opt-pumps');
  const mBox = document.getElementById('opt-materials-list');
  const plBox = document.getElementById('opt-pump-limits-list');
  if (!tEl || !pEl || !mBox) return;
  tEl.value = (masterOptions.tanks || []).join(', ');
  pEl.value = (masterOptions.pumps || []).join(', ');
  mBox.innerHTML = (masterOptions.materials || []).map((m, idx) => `
    <div class="flex items-center gap-1.5 p-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
      <input value="${(m.name || '').replace(/"/g, '&quot;')}" placeholder="料品名稱（例：異丙醇 (IPA)）"
        onchange="masterOptions.materials[${idx}].name=this.value.trim()"
        class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs" />
      <input type="number" step="0.01" value="${m.sg || ''}" placeholder="比重"
        onchange="masterOptions.materials[${idx}].sg=this.value.trim()"
        class="w-20 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" />
      <button type="button" onclick="removeMasterMaterialRow(${idx})" class="px-1.5 py-1 text-red-500 font-bold">✕</button>
    </div>
  `).join('');

  if (plBox) {
    const list = masterOptions.pumpLimits || [];
    plBox.innerHTML = list.length ? list.map((p, idx) => `
      <div class="grid grid-cols-12 items-center gap-1.5 p-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
        <input value="${String(p.code || '').replace(/"/g, '&quot;')}" placeholder="編號 (如 P-101A)"
          onchange="updateMasterPumpLimit(${idx}, 'code', this.value)"
          class="col-span-3 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" />
        <input value="${String(p.name || '').replace(/"/g, '&quot;')}" placeholder="設備名稱（選填）"
          onchange="updateMasterPumpLimit(${idx}, 'name', this.value)"
          class="col-span-4 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs" />
        <input type="number" step="0.1" value="${p.min ?? ''}" placeholder="下限"
          onchange="updateMasterPumpLimit(${idx}, 'min', this.value)"
          class="col-span-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" />
        <input type="number" step="0.1" value="${p.max ?? ''}" placeholder="上限"
          onchange="updateMasterPumpLimit(${idx}, 'max', this.value)"
          class="col-span-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-xs" />
        <button type="button" onclick="removeMasterPumpLimitRow(${idx})" class="col-span-1 px-1 py-1 text-red-500 font-bold text-center">✕</button>
      </div>
    `).join('') : `<div class="text-[11px] text-[var(--muted-foreground)] p-2 rounded border border-dashed border-[var(--border)]">尚未設定個別泵浦／馬達作業壓力上下限，點擊右上角「+ 新增泵浦上下限」開始建立。</div>`;
  }
}

function addMasterPumpLimitRow() {
  masterOptions.pumpLimits = masterOptions.pumpLimits || [];
  masterOptions.pumpLimits.push({ code: '', name: '', min: '', max: '' });
  renderMasterOptionsEditor();
}

function removeMasterPumpLimitRow(idx) {
  masterOptions.pumpLimits = masterOptions.pumpLimits || [];
  masterOptions.pumpLimits.splice(idx, 1);
  renderMasterOptionsEditor();
}

function updateMasterPumpLimit(idx, field, val) {
  masterOptions.pumpLimits = masterOptions.pumpLimits || [];
  if (!masterOptions.pumpLimits[idx]) return;
  if (field === 'min' || field === 'max') {
    masterOptions.pumpLimits[idx][field] = val === '' ? '' : parseFloat(val);
  } else {
    masterOptions.pumpLimits[idx][field] = String(val || '').trim();
  }
}

function addMasterMaterialRow() {
  masterOptions.materials = masterOptions.materials || [];
  masterOptions.materials.push({ name: '', sg: '' });
  renderMasterOptionsEditor();
}

function removeMasterMaterialRow(idx) {
  masterOptions.materials.splice(idx, 1);
  renderMasterOptionsEditor();
}

async function saveMasterOptions() {
  const splitList = s => (s || '').split(/[,，\n\r]+/).map(x => x.trim()).filter(Boolean);
  masterOptions.tanks = splitList(document.getElementById('opt-tanks')?.value);
  const rawPumps = splitList(document.getElementById('opt-pumps')?.value);
  masterOptions.pumpLimits = (masterOptions.pumpLimits || [])
    .filter(p => p && p.code && String(p.code).trim())
    .map(p => ({
      code: String(p.code).trim(),
      name: String(p.name || '').trim(),
      min: toOptionalNum(p.min),
      max: toOptionalNum(p.max)
    }));
  const mergedPumps = Array.from(new Set([...rawPumps, ...masterOptions.pumpLimits.map(p => p.code)]));
  masterOptions.pumps = mergedPumps;
  masterOptions.materials = (masterOptions.materials || []).filter(m => m && m.name && m.name.trim());
  saveLocal();
  if (isCloudEnabled() && isOnline) {
    try {
      await apiFetch('/api/options', { method: 'POST', body: JSON.stringify(masterOptions) });
    } catch (e) {
      console.warn('Cloud options sync failed:', e);
    }
  }
  renderMasterOptionsEditor();
  showToast('已儲存常用儲槽、泵浦上下限與料品比重設定！（全裝置同步）', '💾');
}

function renderTemplateTab() {
  renderMasterOptionsEditor();
  const sel = document.getElementById('tpl-select');
  const latestTpls = getAllLatestTemplates();
  const tpl = latestTpls.find(t => t.id === editingTplId) || latestTpls[0] || templates[0];
  editingTplId = tpl.id;
  sel.innerHTML = latestTpls.map(t => `<option value="${t.id}" ${t.id === editingTplId ? 'selected' : ''}>${t.shortCode} ${t.formCode} (最新正式版)</option>`).join('');

  document.getElementById('ed-company').value = tpl.company;
  document.getElementById('ed-title').value = tpl.title;
  document.getElementById('ed-formcode').value = tpl.formCode;
  document.getElementById('ed-wiver').value = tpl.wiVersion;
  document.getElementById('ed-plants').value = (tpl.plants || []).join(', ');
  document.getElementById('ed-plantmode').value = tpl.plantDisplayMode || 'checkbox';

  document.getElementById('ed-items').innerHTML = tpl.items.map((it, idx) => {
    const naChecked = Boolean(it.allowNA || it.mode === 'yn_na');
    const isNum = isNumericItemMode(it);
    return `
    <div class="p-2 rounded border border-[var(--border)] bg-[var(--background)] text-xs space-y-1.5">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input value="${it.section || it.stateLabel || ''}" onchange="updateTplField(${idx},'${it.section !== undefined ? 'section' : 'stateLabel'}',this.value)" class="sm:col-span-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)]" placeholder="分類/狀態" />
        <input value="${it.name}" onchange="updateTplField(${idx},'name',this.value)" class="sm:col-span-4 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)]" />
        <select onchange="updateTplField(${idx},'normalChoice',this.value)" class="sm:col-span-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)]">
          <option value="是" ${(it.normalChoice || '是') === '是' ? 'selected' : ''}>正常=是 / V</option>
          <option value="否" ${it.normalChoice === '否' ? 'selected' : ''}>正常=否 (反向)</option>
        </select>
        <div class="sm:col-span-3 flex items-center gap-1.5">
          <label class="flex-1 flex items-center gap-1 cursor-pointer select-none justify-center px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--card)] whitespace-nowrap">
            <input type="checkbox" ${it.requirePhoto ? 'checked' : ''} onchange="updateTplField(${idx},'requirePhoto',this.checked)" />
            <span>📷 必拍</span>
          </label>
          <label class="flex-1 flex items-center gap-1 cursor-pointer select-none justify-center px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--card)] whitespace-nowrap" title="勾選後此檢點項會顯示「不適用」按鈕">
            <input type="checkbox" ${naChecked ? 'checked' : ''} onchange="updateTplField(${idx},'allowNA',this.checked)" />
            <span>＼ 不適用</span>
          </label>
        </div>
        <button onclick="removeTplItem(${idx})" class="sm:col-span-1 text-red-500 font-bold">✕</button>
      </div>
      ${isNum ? `
      <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-dashed border-[var(--border)] text-[11px] text-[var(--muted-foreground)]">
        <span class="font-semibold text-[var(--primary)]">📏 數值預設上下限：</span>
        <label class="flex items-center gap-1">下限 <input type="number" step="0.1" value="${it.minOk ?? ''}" placeholder="無" onchange="updateTplNumField(${idx},'minOk',this.value)" class="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-[var(--foreground)]" /></label>
        <label class="flex items-center gap-1">上限 <input type="number" step="0.1" value="${it.maxOk ?? ''}" placeholder="無" onchange="updateTplNumField(${idx},'maxOk',this.value)" class="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-[var(--foreground)]" /></label>
        <label class="flex items-center gap-1">單位 <input type="text" value="${it.unit || ''}" placeholder="例 Kg/cm²" onchange="updateTplField(${idx},'unit',this.value.trim())" class="w-20 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] font-mono text-[var(--foreground)]" /></label>
        ${isPumpPressureItem(it) ? '<span class="text-blue-500">（若表頭有選泵浦且已設專屬上下限，會優先套用個別泵浦標準）</span>' : ''}
      </div>` : ''}
    </div>
  `;
  }).join('');

  // 歷史版次備份歸檔區（獨立於主下拉選單，僅供後續唯讀查閱）
  const itemsEl = document.getElementById('ed-items');
  if (itemsEl && itemsEl.parentElement) {
    let archBox = document.getElementById('tpl-archive-box');
    if (!archBox) {
      archBox = document.createElement('div');
      archBox.id = 'tpl-archive-box';
      archBox.className = 'mt-4 pt-3 border-t border-[var(--border)]';
      itemsEl.parentElement.appendChild(archBox);
    }
    const archivedList = templates.filter(t => !t.isLatest);
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    archBox.innerHTML = `
      <details class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
        <summary class="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--muted-foreground)]">
          <span>🗄️ 歷史版次備份歸檔區（共 ${archivedList.length} 筆舊版｜改版前自動備份，唯讀查閱）</span>
          <span class="text-[11px] font-normal">點擊展開查看</span>
        </summary>
        <div class="mt-2.5 space-y-2">
          ${archivedList.length ? archivedList.map(at => `
            <details class="rounded border border-[var(--border)] bg-[var(--card)] p-2.5">
              <summary class="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span class="font-mono font-bold">${esc(at.shortCode)} ${esc(at.formCode)}</span>
                  <span class="ml-1.5 text-[var(--muted-foreground)]">${esc(at.title)}</span>
                  <span class="ml-1.5 px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-400 text-[10px]">${esc(at.wiVersion || '舊版')}</span>
                </div>
                <span class="text-[11px] text-[var(--muted-foreground)]">共 ${(at.items || []).length} 項（點擊展開明細）</span>
              </summary>
              <div class="mt-2 pt-2 border-t border-[var(--border)] space-y-1 max-h-56 overflow-y-auto text-[11px]">
                ${(at.items || []).map((it, i) => `
                  <div class="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--background)]">
                    <span><span class="font-mono text-[var(--muted-foreground)] mr-1">${i + 1}.</span>${it.section ? `[${esc(it.section)}] ` : ''}${esc(it.name)}</span>
                    <span class="shrink-0 text-[10px] text-[var(--muted-foreground)]">${it.requirePhoto ? '📷必拍 ' : ''}${it.allowNA ? '＼可不適用' : ''}</span>
                  </div>
                `).join('')}
              </div>
            </details>
          `).join('') : `
            <div class="p-3 rounded border border-dashed border-[var(--border)] text-center text-[11px] text-[var(--muted-foreground)]">
              尚無歷史舊版備份（未來執行「一鍵改版升版」時，舊版會自動歸檔於此供後續查閱，不影響上方正式版下拉選單）
            </div>
          `}
        </div>
      </details>
    `;
  }
}

function updateTplField(idx, field, val) {
  const tpl = templates.find(t => t.id === editingTplId);
  if (tpl && tpl.items[idx]) tpl.items[idx][field] = val;
}
function updateTplNumField(idx, field, val) {
  const tpl = templates.find(t => t.id === editingTplId);
  if (!tpl || !tpl.items[idx]) return;
  if (val === '' || val === null || val === undefined) {
    delete tpl.items[idx][field];
  } else {
    const n = parseFloat(val);
    if (!isNaN(n)) tpl.items[idx][field] = n;
  }
}
function addTplItem() {
  const tpl = templates.find(t => t.id === editingTplId);
  const sample = tpl.layoutType === 'before_after'
    ? { id: 'n_' + Date.now(), name: '新增檢點項目', stateLabel: '檢查', mode: 'vx' }
    : { id: 'n_' + Date.now(), section: tpl.items[0]?.section || '檢查項目', name: '新增檢點項目', mode: 'yn', normalChoice: '是' };
  tpl.items.push(sample);
  renderTemplateTab();
}
function removeTplItem(idx) {
  const tpl = templates.find(t => t.id === editingTplId);
  if (tpl.items.length <= 1) return;
  tpl.items.splice(idx, 1);
  renderTemplateTab();
}
async function saveTpl() {
  const tpl = templates.find(t => t.id === editingTplId);
  tpl.company = document.getElementById('ed-company').value.trim();
  tpl.title = document.getElementById('ed-title').value.trim();
  tpl.formCode = document.getElementById('ed-formcode').value.trim();
  tpl.wiVersion = document.getElementById('ed-wiver').value.trim();
  tpl.plants = document.getElementById('ed-plants').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
  tpl.plantDisplayMode = document.getElementById('ed-plantmode').value;
  saveLocal();
  if (isCloudEnabled() && isOnline) apiFetch('/api/templates', { method: 'POST', body: JSON.stringify(tpl) }).catch(() => {});
  showToast(`已儲存 ${tpl.formCode} 模板設定！可切 Tab 4 即時預覽版面`, '💾');
  renderTemplateTab();
}
async function upgradeVersion() {
  const cur = templates.find(t => t.id === editingTplId);
  if (!cur) return;
  const nextFormCode = cur.formCode.replace(/\((\d+)\)/, (_, n) => `(${String(parseInt(n, 10) + 1).padStart(2, '0')})`);
  const nextWiVer = (cur.wiVersion || '').replace(/(\d+)\.(\d+)/, (_, a, b) => `${a}.${parseInt(b, 10) + 1}`);
  const ok1 = confirm(
    `⚠️ 確定要將「${cur.shortCode} ${cur.title}」執行升版嗎？\n\n` +
    `表單編號：${cur.formCode} → ${nextFormCode}\n` +
    `WI 版別：${cur.wiVersion || '—'} → ${nextWiVer || '—'}\n\n` +
    `提醒：若只是修改檢點項目，請按「儲存」即可，不需要升版！`
  );
  if (!ok1) return showToast('已取消升版操作', '🔒');
  const confirmWord = prompt('🔒 防誤觸安全鎖定：請輸入「升版」兩個字以確認建立全新版次：', '');
  if (!confirmWord || confirmWord.trim() !== '升版') {
    return showToast('輸入不符，已取消升版操作', '🔒');
  }
  templates.forEach(t => { if (t.groupKey === cur.groupKey) t.isLatest = false; });
  const next = JSON.parse(JSON.stringify(cur));
  next.id = 'tpl-' + Date.now();
  next.isLatest = true;
  next.formCode = nextFormCode;
  next.wiVersion = nextWiVer;
  templates.unshift(next);
  editingTplId = next.id;
  saveLocal();
  if (isCloudEnabled() && isOnline) apiFetch('/api/templates', { method: 'POST', body: JSON.stringify(next) }).catch(() => {});
  renderTemplateTab();
  showToast(`已升版至 ${next.formCode}！舊紀錄永久鎖定 ${cur.formCode} 原版面`, '🚀');
}

// -------------------- TAB 4: 1:1 A4 & XLSX EXPORT --------------------
let selectedExportId = null;

function openExport(recId) {
  selectedExportId = recId;
  switchTab('export');
  const sel = document.getElementById('export-select');
  if (sel && recId) sel.value = recId;
  renderExportPreview();
}

function renderExportTab() {
  const sel = document.getElementById('export-select');
  const recOpts = records.map(r =>
    `<option value="${r.id}">${r.id} ｜ ${r.templateSnapshot.shortCode} ${r.templateSnapshot.formCode} [實際檢點紀錄]</option>`
  ).join('');
  const latestPreviews = getAllLatestTemplates().map(t =>
    `<option value="__TPL__:${t.id}">📐 [最新模板預覽] ${t.shortCode} ${t.title} (${t.formCode})</option>`
  ).join('');
  sel.innerHTML = recOpts + latestPreviews;
  const preferred = [selectedExportId, selectedReviewId, records[0] && records[0].id].find(
    id => id && records.some(r => r.id === id)
  );
  if (preferred) {
    sel.value = preferred;
    selectedExportId = preferred;
  }
  renderExportPreview();
}

function getSelectedExportRecord() {
  const val = document.getElementById('export-select').value;
  if (val && val.startsWith('__TPL__:')) {
    const id = val.replace('__TPL__:', '');
    const tpl = templates.find(t => t.id === id) || templates[0];
    return {
      id: 'TEMPLATE-PREVIEW',
      status: 'draft',
      templateSnapshot: tpl,
      meta: { plant: (tpl.plants && tpl.plants[0]) || '', date: todayIso(), tankNo: 'T-102', pumpNo: 'P-102A', material: '醋酸 (GAA)', volA: 100, volB: 45, volC: 55, sg: 1.05, mtAvail: 57.8, trucks: 2.3, mtPlan: 25 },
      answers: {},
      signatures: {}
    };
  }
  return records.find(r => r.id === val) || records[0];
}

function renderExportPreview() {
  const rec = getSelectedExportRecord();
  if (!rec) return;
  const tpl = rec.templateSnapshot;
  const m = rec.meta || {};
  const [yy, mm, dd] = (m.date || todayIso()).split('-');
  const plantBar = tpl.plantDisplayMode === 'text'
    ? `<strong>廠區：</strong><u>&nbsp;&nbsp;${m.plant || ''}&nbsp;&nbsp;</u>`
    : (tpl.plants || []).map(p => `${m.plant === p ? '☑' : '☐'}${p}`).join('　　');

  const itemNotes = tpl.items.map(it => {
    const a = rec.answers && rec.answers[it.id];
    return a && a.note ? `【${it.name}】${a.note}` : '';
  }).filter(Boolean);
  const fullRemark = [m.remark, ...itemNotes].filter(Boolean).join('；');

  const isWi03 = tpl.formCode === 'C50110-INV-02-01(03)';
  const isWi01 = tpl.formCode === 'C50110-INV-02-01(01)';
  const isWi05 = tpl.formCode === 'C50110-INV-02-01(05)' || tpl.layoutType === 'single_stage';
  const isIso = tpl.layoutType === 'before_after';
  const renderSigCellContent = (key, maxH = 38) => {
    const d = rec.signatures && rec.signatures[key];
    return d
      ? `<img src="${d.dataUrl}" style="max-height:${maxH}px;margin:0 auto;display:block;" /><div style="font-size:9px;color:#4b5563;">${d.name || ''} ${d.signedAt || ''}</div>`
      : '<span style="color:#9ca3af;font-size:10px;">(未簽)</span>';
  };
  let tableHtml = '';
  if (isWi03) {
    const preItems = tpl.items.filter(it => it.section === '裝貨前檢查');
    const cleanItems = tpl.items.filter(it => it.section === '清潔度檢核項目');
    const midItems = tpl.items.filter(it => it.section === '裝貨中');
    const endItems = tpl.items.filter(it => it.section === '裝貨完成檢查');
    const fmtWi03 = (it, v, isLeft) => {
      if (isLeft && it.leftDisabled) return '';
      if (it.mode === 'num_only') return `<u>&nbsp;&nbsp;${v || '________'}&nbsp;&nbsp;</u> ${it.unit || ''}`;
      if (it.mode === 'single_double') return `單槽 ${v === '單槽' ? '☑' : '□'}　雙槽 ${v === '雙槽' ? '☑' : '□'}`;
      if (it.mode === 'yn_na') return `是${v === '是' ? '☑' : '□'}　無此項${v === '無此項' ? '☑' : '□'}`;
      return `是${v === '是' ? '☑' : '□'}　　否${v === '否' ? '☑' : '□'}`;
    };
    const renderWi03Row = (it, leftCellHtml, forcePressureHint) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const itemLabel = forcePressureHint && !/Kg\/cm2/i.test(it.name)
        ? `${it.name} _____Kg/cm2`
        : it.name;
      const rightExtra = it.mode === 'yn_num'
        ? (a.num === '＼'
          ? `<div style="margin-top:1px;">＼ (不適用)</div>`
          : `<div style="margin-top:1px;"><u>&nbsp;${a.num || '________'}&nbsp;</u>${it.unit === 'Kg/cm²' ? 'Kg/cm2' : (it.unit || '')}</div>`)
        : '';
      return `<tr>${leftCellHtml}<td>${itemLabel}</td><td style="width:128px;text-align:center;">${fmtWi03(it, a.left, true)}</td><td style="width:138px;text-align:center;">${fmtWi03(it, a.right, false)}${rightExtra}</td></tr>`;
    };
    const preTotalRows = 1 + preItems.length + 1 + cleanItems.length;
    const wi03Rows = [
      `<tr><td rowspan="${preTotalRows}" class="v-text" style="width:28px;letter-spacing:8px;">裝貨前檢查</td><td style="text-align:center;font-weight:700;letter-spacing:6px;">安檢項目</td><td style="width:128px;text-align:center;font-weight:700;">${tpl.colLeftLabel || '運輸公司檢點'}</td><td style="width:138px;text-align:center;font-weight:700;">${tpl.colRightLabel || '現場人員確認'}</td></tr>`,
      ...preItems.map(it => renderWi03Row(it, '', false)),
      `<tr><td style="text-align:center;font-weight:700;letter-spacing:4px;">清潔度檢核項目</td><td style="text-align:center;font-weight:700;">${tpl.colLeftLabel || '運輸公司檢點'}</td><td style="text-align:center;font-weight:700;">${tpl.colRightLabel || '現場人員確認'}</td></tr>`,
      ...cleanItems.map(it => renderWi03Row(it, '', false)),
      ...midItems.map((it, i) => renderWi03Row(it, i === 0 ? `<td rowspan="${midItems.length}" class="v-text" style="width:28px;">裝貨中</td>` : '', it.mode === 'yn_num')),
      ...endItems.map((it, i) => renderWi03Row(it, i === 0 ? `<td rowspan="${endItems.length}" class="v-text" style="width:28px;">裝貨完成檢查</td>` : '', false))
    ].join('');
    tableHtml = `
      <div style="font-size:11.5px;line-height:1.65;margin-bottom:4px;">
        <div>運輸公司名稱：<u>&nbsp;${m.carrier || '________________________'}&nbsp;</u></div>
        <div>貨車車牌號碼：<u>&nbsp;${m.plateNo || '________________________'}&nbsp;</u></div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <div>料品名稱：<u>&nbsp;${m.material || '________________________'}&nbsp;</u></div>
          <div>檢點日期：<u>&nbsp;${yy}&nbsp;</u> 年 <u>&nbsp;${mm}&nbsp;</u> 月 <u>&nbsp;${dd}&nbsp;</u> 日</div>
        </div>
      </div>
      <table class="wi-outer-table">
        ${wi03Rows}
      </table>`;
  } else if (isWi01) {
    const preItems = tpl.items.filter(it => it.section === '充填/洩料前檢查');
    const cleanItems = tpl.items.filter(it => it.section === '充填清潔度檢核項目');
    const fmtWi01 = (it, v) => {
      if (it.mode === 'num_only') return `<u>&nbsp;&nbsp;${v || '________'}&nbsp;&nbsp;</u> ${it.unit || ''}`;
      if (it.mode === 'single_double') return `單槽 ${v === '單槽' ? '☑' : '□'}　雙槽 ${v === '雙槽' ? '☑' : '□'}`;
      return `是${v === '是' ? '☑' : '□'}　　否${v === '否' ? '☑' : '□'}`;
    };
    const renderWi01Row = (it) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const rightExtra = it.mode === 'yn_num'
        ? `<div style="margin-top:2px;"><u>&nbsp;${a.num || '________'}&nbsp;</u>${it.unit || '歐姆'}</div>`
        : '';
      return `<tr><td>${it.name}</td><td style="width:128px;text-align:center;">${fmtWi01(it, a.left)}</td><td style="width:138px;text-align:center;">${fmtWi01(it, a.right)}${rightExtra}</td></tr>`;
    };
    const totalRows = 1 + preItems.length + 1 + cleanItems.length;
    const opOpts = (tpl.opTypeOptions || ['充填作業', '卸料作業']).map(o => `${m.opType === o ? '☑' : '□'} ${o}`).join('　　');
    const wi01Rows = [
      `<tr><td rowspan="${totalRows}" class="v-text" style="width:28px;letter-spacing:5px;">充填/洩料前檢查</td><td style="text-align:center;font-weight:700;letter-spacing:6px;">安檢項目</td><td style="width:128px;text-align:center;font-weight:700;">${tpl.colLeftLabel || '運輸公司檢點'}</td><td style="width:138px;text-align:center;font-weight:700;">${tpl.colRightLabel || '現場人員確認'}</td></tr>`,
      ...preItems.map(it => renderWi01Row(it)),
      `<tr><td style="text-align:center;font-weight:700;letter-spacing:3px;">充填清潔度檢核項目</td><td style="text-align:center;font-weight:700;">${tpl.colLeftLabel || '運輸公司檢點'}</td><td style="text-align:center;font-weight:700;">${tpl.colRightLabel || '現場人員確認'}</td></tr>`,
      ...cleanItems.map(it => renderWi01Row(it))
    ].join('');
    tableHtml = `
      <div style="font-size:11.5px;line-height:1.65;margin-bottom:4px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <div>運輸公司名稱：<u>&nbsp;${m.carrier || '________________________'}&nbsp;</u></div>
          <div>${opOpts}</div>
        </div>
        <div>尾車車牌號碼：<u>&nbsp;${m.plateNo || '________________________'}&nbsp;</u></div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <div>料品名稱：<u>&nbsp;${m.material || '________________________'}&nbsp;</u></div>
          <div>日期：<u>&nbsp;${yy}&nbsp;</u> 年 <u>&nbsp;${mm}&nbsp;</u> 月 <u>&nbsp;${dd}&nbsp;</u> 日</div>
        </div>
      </div>
      <table class="wi-outer-table">
        ${wi01Rows}
      </table>`;
  } else if (tpl.layoutType === 'single_stage') {
    const secs = {};
    tpl.items.forEach(it => { (secs[it.section] = secs[it.section] || []).push(it); });
    const bodyRows = Object.entries(secs).map(([sec, list]) => list.map((it, i) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const normal = it.normalChoice || '是';
      let res = '';
      if (it.mode === 'num_only') res = a.choice === '＼' ? '<div style="text-align:right;font-family:monospace;">＼ (不適用)</div>' : `<div style="text-align:right;font-family:monospace;"><u>&nbsp;${a.num || '____'}&nbsp;</u> ${it.unit || ''}</div>`;
      else {
        const y = a.choice === '是' ? (normal === '否' ? '<strong style="color:#dc2626">☑是</strong>' : '☑是') : '☐是';
        const n = a.choice === '否' ? (normal === '是' ? '<strong style="color:#dc2626">☑否</strong>' : '☑否') : '☐否';
        res = `<div>${y}　${n}${a.choice === '＼' ? ' (＼)' : ''}</div>` + (it.mode === 'yn_num' ? (a.num === '＼' ? `<div style="text-align:right;font-family:monospace;">＼ (不適用)</div>` : `<div style="text-align:right;font-family:monospace;"><u>&nbsp;${a.num || '____'}&nbsp;</u> ${it.unit || ''}</div>`) : '');
      }
      return `<tr>${i === 0 ? `<td rowspan="${list.length}" class="v-text" style="width:28px;">${sec}</td>` : ''}<td colspan="4">${it.name}</td><td style="width:130px;text-align:center;">${res}</td></tr>`;
    }).join('')).join('');

    tableHtml = `
      <table class="wi-outer-table">
        <tr><td colspan="6" style="line-height:1.75;">
          <div>儲槽編號：<u>&nbsp;${m.tankNo || ''}&nbsp;</u>　卸貨泵浦編號：<u>&nbsp;${m.pumpNo || ''}&nbsp;</u>　儲存料品名稱：<u>&nbsp;${m.material || ''}&nbsp;</u></div>
          <div>(A)儲槽最大容積：<u>&nbsp;${m.volA || ''}&nbsp;</u> KL － (B)目前容積：<u>&nbsp;${m.volB || ''}&nbsp;</u> KL ＝ (C)目前可存容積：<u>&nbsp;${m.volC || ''}&nbsp;</u> KL</div>
          <div>目前可存數量：<u>&nbsp;${m.mtAvail || ''}&nbsp;</u> M/T 約 <u>&nbsp;${m.trucks || ''}&nbsp;</u> 台車，本日預定入槽量：<u>&nbsp;${m.mtPlan || ''}&nbsp;</u> M/T [(C)×比重]</div>
        </td></tr>
        <tr style="text-align:center;font-weight:700;background:#f9fafb;"><td colspan="5" style="letter-spacing:10px;">檢查項目</td><td>檢查結果</td></tr>
        ${bodyRows}
        <tr><td class="v-text">備註</td><td colspan="5" style="height:40px;vertical-align:top;"><div>${tpl.footerNote || ''}</div>${fullRemark ? `<div style="color:#b91c1c;margin-top:2px;"><strong>備註：</strong>${fullRemark}</div>` : ''}</td></tr>
      </table>`;
  } else if (tpl.layoutType === 'dual_compare') {
    const infoLine = (tpl.extraHeaderFields || []).map(f => `${f.label}：<u>&nbsp;${m[f.key] || '________'}&nbsp;</u>`).join('　');
    const opLine = tpl.opTypeOptions ? `　${tpl.opTypeOptions.map(o => `${m.opType === o ? '☑' : '☐'}${o}`).join(' ')}` : '';
    const secs = {};
    tpl.items.forEach(it => { (secs[it.section] = secs[it.section] || []).push(it); });
    const bodyRows = Object.entries(secs).map(([sec, list]) => list.map((it, i) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      const fmt = (v, dis) => {
        if (dis) return '＼';
        if (it.mode === 'num_only') return `<u>&nbsp;${v || '___'}&nbsp;</u> ${it.unit || ''}`;
        if (it.mode === 'single_double') return `${v === '單槽' ? '☑' : '☐'}單槽　${v === '雙槽' ? '☑' : '☐'}雙槽`;
        if (it.mode === 'yn_na') return `${v === '是' ? '☑' : '☐'}是　${v === '無此項' ? '☑' : '☐'}無此項`;
        return `${v === '是' ? '☑' : '☐'}是　${v === '否' ? '☑' : '☐'}否`;
      };
      return `<tr>${i === 0 ? `<td rowspan="${list.length}" class="v-text" style="width:26px;">${sec}</td>` : ''}<td>${it.name}</td><td style="width:120px;text-align:center;">${fmt(a.left, it.leftDisabled)}</td><td style="width:130px;text-align:center;">${fmt(a.right, false)}${a.num ? ` (${a.num}${it.unit || ''})` : ''}</td></tr>`;
    }).join('')).join('');
    tableHtml = `
      <div style="font-size:11px;margin-bottom:4px;">${infoLine}${opLine}</div>
      <table class="wi-outer-table">
        <tr style="text-align:center;font-weight:700;background:#f9fafb;"><td colspan="2">安檢 / 清潔度檢核項目</td><td>${tpl.colLeftLabel}</td><td>${tpl.colRightLabel}</td></tr>
        ${bodyRows}
      </table>`;
  } else {
    const hasTankNo = (tpl.extraHeaderFields || []).some(f => f.key === 'tankNo');
    const hdrSpan = hasTankNo ? 5 : 4;
    const isoHeaderRows = hasTankNo ? `
      <tr>
        <td rowspan="${hdrSpan}" style="width:52px;text-align:center;font-weight:700;">設備名稱</td>
        <td rowspan="${hdrSpan}" style="text-align:center;font-weight:700;letter-spacing:4px;">檢 查 項 目</td>
        <td rowspan="${hdrSpan}" style="width:48px;text-align:center;font-weight:700;">狀 態</td>
        <td style="width:74px;text-align:center;font-weight:700;">槽　　別</td>
        <td colspan="2" style="text-align:center;">${m.tankNo || ''}</td>
      </tr>
      <tr>
        <td style="text-align:center;font-weight:700;">品　　名</td>
        <td colspan="2" style="text-align:center;">${m.material || ''}</td>
      </tr>
      <tr>
        <td rowspan="2" style="text-align:center;font-weight:700;line-height:1.25;">ISO TANK<br/>號　　碼</td>
        <td rowspan="2" colspan="2" style="text-align:center;">${m.isoNo || ''}</td>
      </tr>
      <tr></tr>
      <tr style="text-align:center;font-weight:700;">
        <td>接合前</td><td style="width:74px;">拆卸後</td><td style="width:92px;">備 註</td>
      </tr>
    ` : `
      <tr>
        <td rowspan="${hdrSpan}" style="width:52px;text-align:center;font-weight:700;">設備名稱</td>
        <td rowspan="${hdrSpan}" style="text-align:center;font-weight:700;letter-spacing:4px;">檢 查 項 目</td>
        <td rowspan="${hdrSpan}" style="width:48px;text-align:center;font-weight:700;">狀 態</td>
        <td style="width:74px;text-align:center;font-weight:700;">品　　名</td>
        <td colspan="2" style="text-align:center;">${m.material || ''}</td>
      </tr>
      <tr>
        <td rowspan="2" style="text-align:center;font-weight:700;line-height:1.25;">ISO TANK<br/>號　　碼</td>
        <td rowspan="2" colspan="2" style="text-align:center;">${m.isoNo || ''}</td>
      </tr>
      <tr></tr>
      <tr style="text-align:center;font-weight:700;">
        <td>接合前</td><td style="width:74px;">拆卸後</td><td style="width:92px;">備 註</td>
      </tr>
    `;
    const bodyRows = tpl.items.map((it, i) => {
      const a = (rec.answers && rec.answers[it.id]) || {};
      return `<tr>${i === 0 ? `<td rowspan="${tpl.items.length}" style="width:52px;text-align:center;font-weight:700;">ISO<br/>TANK</td>` : ''}<td>${it.name}</td><td style="width:48px;text-align:center;">${it.stateLabel}</td><td style="width:74px;text-align:center;">${it.beforeDisabled ? '＼' : (a.before || '')}</td><td style="width:74px;text-align:center;">${a.after || ''}</td><td style="width:92px;">${a.note || ''}</td></tr>`;
    }).join('');
    tableHtml = `
      <div style="text-align:right;font-size:11.5px;margin-bottom:4px;">檢查日期：<u>&nbsp;${yy}&nbsp;</u> 年 <u>&nbsp;${mm}&nbsp;</u> 月 <u>&nbsp;${dd}&nbsp;</u> 日</div>
      <table class="wi-outer-table">
        ${isoHeaderRows}
        ${bodyRows}
        <tr>
          <td colspan="2" style="text-align:center;font-weight:700;">實施者(簽名)</td>
          <td style="text-align:center;font-weight:700;">接合前</td>
          <td colspan="3" style="height:44px;text-align:center;">${renderSigCellContent('opBefore', 34)}</td>
        </tr>
        <tr>
          <td colspan="3" style="text-align:center;font-weight:700;">ISO TANK內部判定合格(附註3)</td>
          <td style="text-align:center;font-weight:700;line-height:1.25;">品管人員<br/>簽　　章</td>
          <td colspan="2" style="height:44px;text-align:center;">${renderSigCellContent('qc', 34)}</td>
        </tr>
        <tr>
          <td colspan="2" style="text-align:center;font-weight:700;">實施者(簽名)</td>
          <td style="text-align:center;font-weight:700;">拆卸後</td>
          <td colspan="3" style="height:44px;text-align:center;">${renderSigCellContent('opAfter', 34)}</td>
        </tr>
        <tr>
          <td style="text-align:center;font-weight:700;">課(副)長</td>
          <td style="height:44px;text-align:center;">${renderSigCellContent('manager', 34)}</td>
          <td style="text-align:center;font-weight:700;">組長確認</td>
          <td colspan="3" style="height:44px;text-align:center;">${renderSigCellContent('leader', 34)}</td>
        </tr>
        <tr>
          <td style="text-align:center;font-weight:700;">備註</td>
          <td colspan="5" style="min-height:28px;color:#b91c1c;">${fullRemark || ''}</td>
        </tr>
        ${tpl.footnotes ? `<tr><td style="text-align:center;font-weight:700;">附註</td><td colspan="5" style="font-size:10px;line-height:1.45;">${tpl.footnotes.join('<br/>')}</td></tr>` : ''}
      </table>`;
  }

  // Unified Signature Table (per-WI official layout)
  const sigs = tpl.signers || [];
  const sigInlineWi = (key, label) => {
    const d = rec.signatures && rec.signatures[key];
    return `<div style="display:flex;align-items:center;min-height:40px;gap:6px;">
      <span style="white-space:nowrap;">${label}</span>
      ${d
        ? `<span style="display:inline-flex;align-items:center;gap:4px;border-bottom:1px solid #000;padding:0 6px 2px;min-width:130px;"><img src="${d.dataUrl}" style="max-height:34px;display:inline-block;" /><span style="font-size:9px;color:#4b5563;">${d.name || ''} ${d.signedAt || ''}</span></span>`
        : `<span style="display:inline-block;border-bottom:1px solid #000;min-width:130px;height:18px;">&nbsp;</span>`}
    </div>`;
  };
  let sigRowHtml = '';
  if (isWi03) {
    sigRowHtml = `
      <div style="text-align:right;font-size:12px;font-family:monospace;margin:4px 2px 6px;font-weight:700;">${tpl.formCode}</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:2px;">
        <tr>
          <td style="width:50%;padding:4px 8px 4px 28px;vertical-align:middle;">出貨通知單號：<u>&nbsp;${m.shipNotice || '________________'}&nbsp;</u></td>
          <td style="width:50%;padding:4px 8px;vertical-align:middle;">${sigInlineWi('driver', '駕駛員簽名：')}</td>
        </tr>
        <tr>
          <td style="width:50%;padding:4px 8px 4px 28px;vertical-align:middle;">${sigInlineWi('qc', '品管人員　　：')}</td>
          <td style="width:50%;padding:4px 8px;vertical-align:middle;">${sigInlineWi('operator', '現場人員　：')}</td>
        </tr>
        <tr>
          <td style="width:50%;padding:4px 8px 4px 28px;vertical-align:middle;">${sigInlineWi('manager', '課(副)長　　：')}</td>
          <td style="width:50%;padding:4px 8px;vertical-align:middle;">${sigInlineWi('leader', '組　　長　：')}</td>
        </tr>
      </table>`;
  } else if (isWi01) {
    sigRowHtml = `
      <div style="text-align:right;font-size:12px;font-family:monospace;margin:4px 2px 6px;font-weight:700;">${tpl.formCode}</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:2px;">
        <tr>
          <td style="width:50%;padding:4px 8px 4px 28px;vertical-align:middle;">${sigInlineWi('driver', '駕駛員簽名：')}</td>
          <td style="width:50%;padding:4px 8px;vertical-align:middle;">${sigInlineWi('operator', '現場人員　：')}</td>
        </tr>
        <tr>
          <td style="width:50%;padding:4px 8px 4px 28px;vertical-align:middle;"></td>
          <td style="width:50%;padding:4px 8px;vertical-align:middle;">${sigInlineWi('manager', '主　　管　：')}</td>
        </tr>
      </table>`;
  } else if (isWi05) {
    sigRowHtml = `
      <table class="wi-outer-table" style="margin-top:-1px;">
        <tr>
          <td class="v-text" style="width:30px;height:66px;background:#f9fafb;">課(副)長</td>
          <td style="width:28%;height:66px;text-align:center;">${renderSigCellContent('manager', 44)}</td>
          <td class="v-text" style="width:30px;height:66px;background:#f9fafb;">組長</td>
          <td style="width:28%;height:66px;text-align:center;">${renderSigCellContent('leader', 44)}</td>
          <td class="v-text" style="width:30px;height:66px;background:#f9fafb;">檢查員</td>
          <td style="width:28%;height:66px;text-align:center;">${renderSigCellContent('inspector', 44)}</td>
        </tr>
      </table>`;
  } else if (isIso) {
    sigRowHtml = '';
  } else {
    sigRowHtml = `
      <table class="wi-outer-table" style="margin-top:-1px;">
        <tr style="background:#f9fafb;text-align:center;font-weight:700;">
          ${sigs.map(s => `<td>${s.label}</td>`).join('')}
        </tr>
        <tr>
          ${sigs.map(s => `<td style="height:64px;text-align:center;position:relative;">${renderSigCellContent(s.key, 46)}</td>`).join('')}
        </tr>
      </table>`;
  }

  // Photo Evidence Grid (attached below signature table when photos exist)
  const photoEvidenceList = (tpl.items || []).map(it => {
    const a = rec.answers && rec.answers[it.id];
    return a && a.photo ? { name: it.name, photo: a.photo, photoAt: a.photoAt || '' } : null;
  }).filter(Boolean);
  const photoGridHtml = photoEvidenceList.length ? `
    <div style="margin-top:10px;page-break-inside:avoid;">
      <div style="font-size:12px;font-weight:700;border-bottom:1.5px solid #000;padding-bottom:2px;margin-bottom:6px;">現場安全確認佐證照片（共 ${photoEvidenceList.length} 張）</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
        ${photoEvidenceList.map(p => `
          <div style="border:1px solid #000;padding:4px;text-align:center;break-inside:avoid;">
            <img src="${p.photo}" style="width:100%;height:140px;object-fit:contain;background:#f8fafc;display:block;margin:0 auto;" />
            <div style="font-size:10.5px;font-weight:700;margin-top:3px;line-height:1.3;">${p.name}</div>
            ${p.photoAt ? `<div style="font-size:9.5px;color:#374151;font-family:monospace;">拍攝時間：${p.photoAt}</div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  const hideTopPlantBar = isWi03 || isWi01 || isIso;
  const hideBottomCode = isWi03 || isWi01;
  document.getElementById('a4-print-area').innerHTML = `
    <div style="text-align:center;font-size:14px;font-weight:700;letter-spacing:2px;">${tpl.company}</div>
    <div style="text-align:center;font-size:16px;font-weight:800;text-decoration:underline;letter-spacing:3px;margin:2px 0 6px;">${tpl.title}</div>
    ${hideTopPlantBar ? '' : `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:11px;margin-bottom:4px;">
      <div>${plantBar}</div>
      <div>${yy} 年 ${mm} 月 ${dd} 日</div>
    </div>`}
    ${tableHtml}
    ${sigRowHtml}
    ${hideBottomCode ? '' : `<div style="text-align:right;font-size:12px;font-family:monospace;margin-top:4px;font-weight:700;">${tpl.formCode}</div>`}
    ${photoGridHtml}
  `;
}

async function handleExportXlsx() {
  const rec = getSelectedExportRecord();
  if (!rec) return;
  const res = await window.exportRecordToXlsx(rec);
  showToast(`已匯出 ${res.fileName} (${res.mode === 'xlsx' ? '原生 .xlsx 含簽名圖' : 'Excel 表格'})`, '📥');
}

// -------------------- BOOT --------------------
window.addEventListener('online', () => { isOnline = true; syncNetworkBadge(); flushOfflineQueue(); });
window.addEventListener('offline', () => { isOnline = false; syncNetworkBadge(); });
window.addEventListener('DOMContentLoaded', () => { initTheme(); bootData(); });
