/* 資材 OCAP 異常通報與常態化分析系統 v1.0.0 */
const APP_VERSION = 'v1.3.0';
const QUEUE_KEY = 'ocap_offline_queue_v1';
const LOCAL_CACHE_KEY = 'ocap_records_cache_v1';
const LOCAL_OPT_KEY = 'ocap_options_cache_v1';
const LOCAL_FLOWS_KEY = 'ocap_custom_flows_v1';

const DEFAULT_OPTIONS = {
  areas: ['IPA 卸料區', '回收液區', '倉庫', '68區入料', 'F02CCB'],
  materials: ['IPA', 'HF (桶裝氫氟酸)', '回收液', '包材/容器', '其他'],
  sops: [
    'WI-6.1 槽車/儲槽入料作業',
    'WI-6.2 成品/回收液出貨作業',
    'SOP-HF 桶裝氫氟酸收料/搬運/換桶與急救作業',
    'SOP-儲槽液位與閥門切換作業',
    'SOP-原料倉儲與先進先出管理',
    'SOP-68區入料與接地防靜電作業',
    'SOP-F02CCB 化學品分裝與移槽作業',
    '未歸類 / 尚無對應 SOP',
  ],
  phenomena: [
    '閥門誤開關',
    '接管未鎖緊/墊片洩漏',
    '滿槽溢流/液位誤判',
    '錯接管線/混料風險',
    'HF 桶搬運撞擊/傾倒破損',
    'HF 開蓋/換桶正壓噴濺或白煙',
    'HF 桶鼓脹/滲漏/防溢棧板積液',
    'HF 空桶殘液未封蓋/誤置',
    'PPE 穿戴不全/未雙人作業(HF)',
    '急救設備異常(洗眼器/葡萄糖酸鈣)',
    '容器破損/傾倒',
    '漏接靜電接地線',
    '跳過檢點/未雙人覆核',
    '儲位/標籤錯置',
    '其他異常',
  ],
  owners: ['資材課長', '現場領班', '倉管人員', '工安環保', '設備工程'],
};

const CONTAINMENT_ITEMS = [
  '停泵/關閥',
  '吸液棉圍堵',
  '隔離異常物料',
  '通報工安環保',
  '通知主管',
  '清洗/現場復原',
  '啟動洗眼沖淋/塗抹葡萄糖酸鈣',
  '碳酸鈣/耐酸棉中和圍堵',
];

const HF_OCAP_MATRIX = [
  {
    code: 'HF-OCAP-01',
    severity: 'L0',
    stage: '搬運/換桶前防呆',
    phenomenon: 'PPE 穿戴不全/未雙人作業(HF)',
    trigger: '單人執行桶裝 HF 開蓋／換桶／插抽酸管，或未穿耐 HF 防酸衣/圍裙、全面罩、雙層手套；或急救凝膠過期／洗眼器受阻',
    containment: ['停泵/關閥', '通知主管'],
    action: '立即中止作業（Stop Work）→ 補齊雙人 Buddy、全套耐 HF PPE、確認效期內 2.5% 葡萄糖酸鈣與洗眼器水壓後始可作業',
    pokaTarget: 'L2/L3：換桶前 WI 雙人簽核＋必拍 PPE 與急救紅櫃效期卡，未完成禁止領桶／開鎖',
    forbidden: '嚴禁以「只是搬一桶、開個蓋子 10 秒鐘」為由省掉全面罩或單人作業',
  },
  {
    code: 'HF-OCAP-02',
    severity: 'L3',
    stage: '收料/堆高機搬運',
    phenomenon: 'HF 桶搬運撞擊/傾倒破損',
    trigger: '堆高機牙叉碰撞／刺破 HF PE 桶、油壓車急煞傾倒、或棧板未綁固定帶導致桶身滑落滲漏',
    containment: ['隔離異常物料', '通報工安環保', '通知主管', '碳酸鈣/耐酸棉中和圍堵'],
    action: '人員退至「上風處」拉警戒線 → 著全套耐 HF 防護將破桶移入「耐酸緊急套桶 (Overpack Drum)」→ 以耐酸棉＋碳酸鈣中和地面殘液',
    pokaTarget: 'L4：強制使用附防溢盆＋防滑束帶的專用耐酸推車／夾桶器（禁止牙叉直接接觸無棧板桶身），倉庫動線限速與防撞護欄',
    forbidden: '嚴禁使用一般砂土／矽藻土吸附（會與 HF 反應產生劇毒 SiF₄ 氣體！）；嚴禁徒手扶正漏液桶',
  },
  {
    code: 'HF-OCAP-03',
    severity: 'L2',
    stage: '開蓋/換桶插管',
    phenomenon: 'HF 開蓋/換桶正壓噴濺或白煙',
    trigger: '旋開桶蓋瞬間桶內正壓冒白煙或液滴噴濺、插拔抽酸管殘液滴漏、或換桶時接錯快速接頭',
    containment: ['停泵/關閥', '通報工安環保', '通知主管', '碳酸鈣/耐酸棉中和圍堵'],
    action: '立即蓋回／鎖緊桶蓋或關斷抽酸泵 → 確認抽氣罩全開 → 檢查外層手套與面罩是否沾染（沾染即沖淋更換）→ 耐酸棉擦拭集液盤',
    pokaTarget: 'L4：全面改用「密閉式防滴漏快速接頭 (Dry-Break / Key-Code 專用牙規)」，免開放式倒料，並加裝局部排氣抽風罩',
    forbidden: '嚴禁臉部正對桶口旋開桶蓋；嚴禁將 HF 抽酸管與 IPA／其他化學品混用',
  },
  {
    code: 'HF-OCAP-04',
    severity: 'L2',
    stage: '倉儲/防溢棧板存放',
    phenomenon: 'HF 桶鼓脹/滲漏/防溢棧板積液',
    trigger: '巡檢發現 HF 桶身異常鼓脹變形、桶口結晶滲液、耐酸防溢棧板內積液、或誤與鹼液／IPA 放同區',
    containment: ['隔離異常物料', '通報工安環保', '通知主管', '碳酸鈣/耐酸棉中和圍堵'],
    action: '拉設警戒線禁止人員靠近 → 鼓脹桶嚴禁敲擊或強行開蓋，立即通報工安以遠距／排氣櫃洩壓 → 移離不相容化學品',
    pokaTarget: 'L3/L4：HF 專屬陰涼通風區（禁日曬）＋專屬耐酸 PE 防溢棧板（顯眼紅黃標示「HF 專用禁混放」）＋每日溫濕度與外觀巡檢',
    forbidden: '嚴禁將 HF 桶直曬太陽、堆疊過高（限單層或專用防傾架），或與強鹼／氨水／氧化劑／玻璃容器混放',
  },
  {
    code: 'HF-OCAP-05',
    severity: 'L1',
    stage: '空桶/殘液回收',
    phenomenon: 'HF 空桶殘液未封蓋/誤置',
    trigger: '用畢之 HF 空桶未鎖緊密封蓋、未貼「HF 殘液危險」標示、或誤丟至一般空桶回收區',
    containment: ['隔離異常物料', '通知主管'],
    action: '著耐 HF 手套與面罩鎖緊原桶蓋並擦拭桶身 → 移回「HF 專用空桶防溢棧板」上鎖列管，嚴禁混入一般包材區',
    pokaTarget: 'L3：實施「以空換滿」逐桶編號登記（出 1 桶必回 1 封蓋空桶），空桶區獨立上鎖與紅字警示',
    forbidden: '嚴禁徒手搬運 HF 空桶或直接以自來水隨意沖洗空桶排入一般排水溝',
  },
  {
    code: 'HF-OCAP-06',
    severity: 'L3',
    stage: '人員緊急暴露',
    phenomenon: 'HF 開蓋/換桶正壓噴濺或白煙',
    trigger: '任何濃度 HF 噴濺接觸皮膚、眼睛、衣物，或手套滲漏／吸入酸霧',
    containment: ['啟動洗眼沖淋/塗抹葡萄糖酸鈣', '通報工安環保', '通知主管'],
    action: '10 秒內沖身洗眼器大量沖水 ≥15 分鐘（邊沖邊脫污染衣物）→ 戴手套立即塗抹 2.5% 葡萄糖酸鈣凝膠 → 強制送醫並隨附 SDS',
    pokaTarget: 'L4：作業點 10 秒內必設沖身洗眼器＋急救紅櫃（含 2.5% 葡萄糖酸鈣凝膠、備用衣物、SDS 影本）',
    forbidden: '嚴禁因「當下完全不痛」延誤送醫（低濃度 HF 常 6~24 小時後才劇痛並引發致命低血鈣心律不整）',
  },
];

const HF_PRE_CHECKLIST = [
  { item: '專屬防溢棧板與獨立儲區 (L4)', desc: '於倉庫／F02CCB 劃設陰涼通風「HF 桶裝專區」（含滿桶區＋空桶區），全數放置於耐酸 PE 防溢棧板，與鹼液／IPA 實體隔離、禁日曬。', target: '進料前必完成' },
  { item: '搬運與防破桶治具 (L4)', desc: '配置桶裝 HF 專用耐酸推車（含防溢托盤＋固定束帶）或夾桶器，現場備妥至少 1 只「耐酸緊急套桶 (Overpack Drum)」以應對破桶。', target: '進料前必完成' },
  { item: '密閉式防呆換桶接頭 (L4)', desc: 'HF 抽酸／分裝改用專用防滴漏快速接頭（Key-Code / 專屬牙規），與 IPA／其他化學品物理不相容；全程僅限 PTFE/PFA/PE/PVDF 材質（撤除玻璃器皿）。', target: '進料前必完成' },
  { item: '10 秒急救與中和紅櫃 (L3)', desc: '於收料、存放與換桶點 10 秒可及處備齊：沖身洗眼器、效期內 2.5% 葡萄糖酸鈣凝膠、耐 HF 全套 PPE、碳酸鈣中和劑與耐酸吸液棉（紅字標示「禁砂土」）。', target: '進料前必完成' },
  { item: '「以空換滿」與演練立單 (L2)', desc: '建立 HF 空桶逐桶回收上鎖機制（視同滿桶管制），並於進料前用本系統完成 1 次破桶／換桶噴濺 OCAP 演練。', target: '進料前必完成' },
];

const ROOT_CAUSE_ITEMS = [
  '抄近路/趕工催料',
  '現場無防呆/閥門接頭易誤認',
  '交接班資訊斷層',
  'SOP與現場實況脫節',
  '新人/代班操作不熟練',
  '設備/工具異常被迫繞道',
  '供應商/外部因素',
];

const SEV_LABELS = {
  L0: 'L0 虛驚/SOP偏離',
  L1: 'L1 微量滲漏',
  L2: 'L2 中度洩漏',
  L3: 'L3 重大洩漏',
};

const POKA_LABELS = {
  L1: 'L1 軟對策(宣導/再教育)',
  L2: 'L2 管理防呆(檢點/覆核)',
  L3: 'L3 視覺/系統防呆',
  L4: 'L4 物理防呆(接頭/聯鎖)',
};

const state = {
  options: JSON.parse(JSON.stringify(DEFAULT_OPTIONS)),
  records: [],
  mode: 'CLOUDFLARE_D1',
  isOnline: navigator.onLine,
  selectedSeverity: 'L0',
  selectedArea: 'IPA 卸料區',
  selectedMaterial: 'IPA',
  selectedContainment: new Set(),
  selectedReportRoots: new Set(),
  formPhotos: [],
  editingRecord: null,
  modalRoots: new Set(),
  modalClosePhoto: '',
  customFlows: [],
  editingFlowId: null,
  fbSteps: [],
  charts: {},
  deferredPrompt: null,
};

// ===== 台灣時區工具 (Asia/Taipei, UTC+8) =====
function getTaiwanNowParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}`,
    inputVal: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`,
    full: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`,
  };
}

function parseTaipeiMs(str) {
  if (!str) return NaN;
  const s = String(str).trim().replace(' ', 'T');
  const iso = s.length === 10 ? `${s}T00:00:00+08:00` : (s.length === 16 ? `${s}:00+08:00` : `${s}+08:00`);
  return Date.parse(iso);
}

function calcMinutesDiff(startStr, endStr) {
  const a = parseTaipeiMs(startStr);
  const b = parseTaipeiMs(endStr);
  if (isNaN(a) || isNaN(b) || b < a) return null;
  return Math.round((b - a) / 60000);
}

function formatDuration(mins) {
  if (mins === null || mins === undefined) return '—';
  if (mins < 60) return `${mins} 分`;
  const h = (mins / 60).toFixed(1);
  if (mins < 1440) return `${h} 小時`;
  return `${(mins / 1440).toFixed(1)} 天`;
}

function showToast(msg, bg = '#16a34a') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.background = bg;
  t.style.display = 'block';
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => { t.style.display = 'none'; }, 3000);
}

function uid() {
  return `ocap-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

// ===== 圖片自動壓縮 (<= 1024px JPEG) =====
function compressImage(file, maxEdge = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          if (width >= height) { height = Math.round((height * maxEdge) / width); width = maxEdge; }
          else { width = Math.round((width * maxEdge) / height); height = maxEdge; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ===== 離線佇列管理 =====
function getQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch { return []; }
}
function setQueue(q) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  renderQueueBadge();
}
function renderQueueBadge() {
  const q = getQueue();
  const el = document.getElementById('queueBadge');
  if (q.length > 0) {
    el.style.display = 'inline-block';
    el.textContent = `⏳ 離線待補傳 ${q.length} 筆`;
  } else {
    el.style.display = 'none';
  }
}

async function flushOfflineQueue() {
  const q = getQueue();
  if (!q.length || !navigator.onLine) return;
  const remain = [];
  let synced = 0;
  for (const item of q) {
    try {
      const resp = await fetch('/api/records', {
        method: item.method || 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        synced++;
      } else {
        remain.push(item);
      }
    } catch {
      remain.push(item);
    }
  }
  setQueue(remain);
  if (synced > 0) {
    showToast(`✅ 網路恢復，已自動補傳 ${synced} 筆離線紀錄！`);
    await loadRecords();
  }
}

// ===== API 串接（含純前端 Web 備援） =====
async function checkHealth() {
  const badge = document.getElementById('envBadge');
  const footer = document.getElementById('footerSig');
  try {
    const resp = await fetch('/api/health', { cache: 'no-store' });
    if (!resp.ok) throw new Error('no api');
    const data = await resp.json();
    state.mode = data.mode || 'CLOUDFLARE_D1';
    const modeLabel = state.mode === 'LOCAL_PWA_SQLITE' ? 'PWA 本機測試版 (HTTPS/SQLite)' : 'Cloudflare D1 雲端正式版';
    badge.textContent = `🟢 ${state.mode === 'LOCAL_PWA_SQLITE' ? '本機伺服器已連線' : '雲端 D1 已連線'}`;
    badge.className = 'pill online';
    footer.textContent = `${APP_VERSION} ｜ 製作人 shihwei0809 ｜ ${modeLabel}`;
    return true;
  } catch {
    state.mode = 'LOCAL_STORAGE_ONLY';
    badge.textContent = navigator.onLine ? '🟡 離線／純網頁模式' : '🟠 離線暫存模式';
    badge.className = 'pill offline';
    footer.textContent = `${APP_VERSION} ｜ 製作人 shihwei0809 ｜ 網頁離線模式`;
    return false;
  }
}

async function loadOptions() {
  try {
    const cached = localStorage.getItem(LOCAL_OPT_KEY);
    if (cached) state.options = { ...DEFAULT_OPTIONS, ...JSON.parse(cached) };
  } catch {}

  try {
    const resp = await fetch('/api/options', { cache: 'no-store' });
    if (resp.ok) {
      const data = await resp.json();
      if (data.ok && data.options) {
        state.options = { ...DEFAULT_OPTIONS, ...data.options };
        localStorage.setItem(LOCAL_OPT_KEY, JSON.stringify(state.options));
      }
    }
  } catch {}

  if (!state.options.areas.includes(state.selectedArea)) state.selectedArea = state.options.areas[0] || '';
  if (!state.options.materials.includes(state.selectedMaterial)) state.selectedMaterial = state.options.materials[0] || '';
  renderOptionBindings();
}

async function saveOptionGroup(groupKey, items) {
  const clean = [...new Set(items.map((x) => String(x || '').trim()).filter(Boolean))];
  if (!clean.length) return showToast('選項不可清空', '#dc2626');
  state.options[groupKey] = clean;
  localStorage.setItem(LOCAL_OPT_KEY, JSON.stringify(state.options));
  renderOptionBindings();
  try {
    const resp = await fetch('/api/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group_key: groupKey, items: clean }),
    });
    if (resp.ok) showToast('✅ 選項已同步至雲端');
  } catch {
    showToast('已儲存至本機（待連網後同步）', '#b45309');
  }
}

async function loadRecords() {
  try {
    const cached = localStorage.getItem(LOCAL_CACHE_KEY);
    if (cached) state.records = JSON.parse(cached);
  } catch {}

  try {
    const resp = await fetch('/api/records?limit=1000', { cache: 'no-store' });
    if (resp.ok) {
      const data = await resp.json();
      if (data.ok && Array.isArray(data.records)) {
        state.records = data.records;
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state.records));
      }
    }
  } catch {}

  annotateRecurrence(state.records);
  renderRecordsList();
  renderDashboard();
}

// ===== 90 天同類再發自動計算 =====
function annotateRecurrence(records) {
  const sorted = [...records].sort((a, b) => parseTaipeiMs(a.occurred_at_tw) - parseTaipeiMs(b.occurred_at_tw));
  const ninetyDaysMs = 90 * 24 * 3600 * 1000;
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const curMs = parseTaipeiMs(cur.occurred_at_tw);
    let repeatCount = 0;
    for (let j = 0; j < i; j++) {
      const prev = sorted[j];
      const prevMs = parseTaipeiMs(prev.occurred_at_tw);
      if (isNaN(curMs) || isNaN(prevMs)) continue;
      if (curMs - prevMs <= ninetyDaysMs && prev.area === cur.area && (prev.phenomenon === cur.phenomenon || (cur.sop_ref && prev.sop_ref === cur.sop_ref))) {
        repeatCount++;
      }
    }
    cur._isRepeat90 = repeatCount > 0;
    cur._repeatCount90 = repeatCount;
  }
}

// ===== UI 渲染：選項與表單 =====
function renderOptionBindings() {
  // Areas chips
  const areaBox = document.getElementById('areaChips');
  areaBox.innerHTML = '';
  state.options.areas.forEach((a) => {
    const el = document.createElement('span');
    el.className = `chip ${state.selectedArea === a ? 'selected' : ''}`;
    el.textContent = a;
    el.onclick = () => { state.selectedArea = a; renderOptionBindings(); };
    areaBox.appendChild(el);
  });
  const addArea = document.createElement('span');
  addArea.className = 'chip add-chip';
  addArea.textContent = '＋ 新增區域';
  addArea.onclick = () => promptAddOption('areas', '新區域名稱');
  areaBox.appendChild(addArea);

  // Materials chips
  const matBox = document.getElementById('materialChips');
  matBox.innerHTML = '';
  state.options.materials.forEach((m) => {
    const el = document.createElement('span');
    el.className = `chip ${state.selectedMaterial === m ? 'selected' : ''}`;
    el.textContent = m;
    el.onclick = () => { state.selectedMaterial = m; renderOptionBindings(); };
    matBox.appendChild(el);
  });
  const addMat = document.createElement('span');
  addMat.className = 'chip add-chip';
  addMat.textContent = '＋ 新增物料';
  addMat.onclick = () => promptAddOption('materials', '新物料/化學品名稱');
  matBox.appendChild(addMat);

  // Selects
  fillSelect('sopSelect', state.options.sops);
  fillSelect('phenomenonSelect', state.options.phenomena);
  fillSelect('reportOwnerSelect', [''].concat(state.options.owners), '（稍後指派）');
  fillSelect('mOwner', [''].concat(state.options.owners), '（未指派）');
  fillSelect('filterArea', [''].concat(state.options.areas), '全部區域');
  fillSelect('dashArea', [''].concat(state.options.areas), '全部區域');

  // Containment chips
  const contBox = document.getElementById('containmentChips');
  contBox.innerHTML = '';
  CONTAINMENT_ITEMS.forEach((c) => {
    const el = document.createElement('span');
    el.className = `chip ${state.selectedContainment.has(c) ? 'selected' : ''}`;
    el.textContent = c;
    el.onclick = () => {
      if (state.selectedContainment.has(c)) state.selectedContainment.delete(c);
      else state.selectedContainment.add(c);
      renderOptionBindings();
    };
    contBox.appendChild(el);
  });

  // Report optional root causes
  const rcBox = document.getElementById('reportRootCauseChips');
  rcBox.innerHTML = '';
  ROOT_CAUSE_ITEMS.forEach((r) => {
    const el = document.createElement('span');
    el.className = `chip danger-chip ${state.selectedReportRoots.has(r) ? 'selected' : ''}`;
    el.textContent = r;
    el.onclick = () => {
      if (state.selectedReportRoots.has(r)) state.selectedReportRoots.delete(r);
      else state.selectedReportRoots.add(r);
      renderOptionBindings();
    };
    rcBox.appendChild(el);
  });

  // HF 動態高危橫幅顯示
  const hfBanner = document.getElementById('hfAlertBanner');
  if (hfBanner) {
    const isHf = /hf|氫氟酸/i.test(state.selectedMaterial || '');
    hfBanner.style.display = isHf ? 'block' : 'none';
  }

  renderOptionsManager();
}

function renderHfMatrix() {
  const box = document.getElementById('hfMatrixContainer');
  if (!box) return;
  let html = `<table><thead><tr>
    <th>編號</th><th>等級</th><th>階段 / 異常觸發條件 (Trigger)</th><th>立即圍堵行動 (Action)</th><th>防呆升級目標 (L3/L4)</th><th>絕對禁忌</th><th>操作</th>
  </tr></thead><tbody>`;
  HF_OCAP_MATRIX.forEach((m, idx) => {
    html += `<tr>
      <td><strong>${m.code}</strong></td>
      <td><span class="badge b-${m.severity}">${m.severity}</span></td>
      <td><strong style="color:#7dd3fc;">${m.stage}</strong><br/>${escapeHtml(m.trigger)}</td>
      <td>${escapeHtml(m.action)}</td>
      <td style="color:#86efac;">${escapeHtml(m.pokaTarget)}</td>
      <td style="color:#fca5a5;">${escapeHtml(m.forbidden)}</td>
      <td><button type="button" class="btn btn-primary btn-sm" onclick="applyHfPreset(${idx})">⚡ 依此立單</button></td>
    </tr>`;
  });
  html += '</tbody></table>';
  box.innerHTML = html;

  const pre = document.getElementById('hfPreCheckContainer');
  if (pre) {
    pre.innerHTML = `<table><thead><tr><th>防呆項目</th><th>導入前落實標準</th><th>目標時點</th></tr></thead><tbody>` +
      HF_PRE_CHECKLIST.map((p) => `<tr><td><strong>${p.item}</strong></td><td>${p.desc}</td><td><span class="badge b-open">${p.target}</span></td></tr>`).join('') +
      `</tbody></table>`;
  }
}

// ===== 品保 OCAP 標準向量流程圖（離線 100% 清晰、可點選 SLA、可匯出白底 PNG & A4 簽核列印） =====
const FLOW_META = {
  general: {
    docNo: 'QP-MAT-OCAP-01',
    title: '資材課 異常通報與 OCAP 防呆閉環作業流程圖',
    nodes: {
      g1: { title: '1. 異常發現與立即停機/止漏', owner: '現場作業員 / 倉管', sla: '即時（< 3 分鐘）', record: '現場照片 1~4 張、發生時間', desc: '發現未照 SOP 偏離（L0 虛驚）、微滲漏（L1）或洩漏（L2/L3），優先確保人員安全並停泵／關閥。' },
      g2: { title: '判斷：是否涉及 HF（桶裝氫氟酸）？', owner: '現場作業員 / 領班', sla: '即時判斷', record: 'SDS 安全資料表', desc: '若涉及 HF，立即切換至《QP-MAT-OCAP-02 桶裝 HF 專屬應變流程》，啟動雙人防護、葡萄糖酸鈣與禁砂土管制。' },
      g3: { title: '2. 緊急圍堵（Containment）與 30 秒快報', owner: '現場人員 / 領班', sla: '發現後 15 分鐘內立單', record: 'OCAP 電子快報單（自動配號）', desc: '執行吸液棉圍堵、隔離異常物料、通知主管／工安；以手機 PWA 30 秒立單（斷網自動暫存補傳）。' },
      g4: { title: '判斷：嚴重度分級（L0/L1 vs L2/L3）', owner: '資材領班 / 資材課長', sla: '30 分鐘內確認等級', record: 'OCAP 嚴重度分級欄', desc: 'L0 虛驚／L1 微滲漏由資材內部主導改善；L2 中度／L3 重大洩漏須強制會同工安環保與品保召開異常檢討會。' },
      g5: { title: '3A. 跨部門通報（工安／品保／廠務）與物料隔離 Hold', owner: '資材課長 / 工安 / 品保', sla: '1 小時內完成隔離與初報', record: '異常隔離標示、工安通報紀錄', desc: '對受影響批次／儲槽貼紅單隔離（Hold），禁止放行至產線；評估環境與品質衝擊。' },
      g6: { title: '4. 偏離 SOP 現場真因拆解（5-Why）', owner: '改善負責人 / 領班', sla: 'L2/L3 48 小時內；L0/L1 7 天內', record: 'OCAP 系統真因欄位（必填）', desc: '系統強制禁止只填「人員疏忽」，必須拆解為 6 大現場真因（抄近路、無防呆、交接斷層、SOP 脫節、不熟練、設備異常）。' },
      g7: { title: '判斷：永久對策防呆等級是否達 L2~L4？', owner: '資材課長 / 品保稽核', sla: '結案審查時把關', record: '防呆等級欄（L1~L4）', desc: '若僅採 L1 軟對策（口頭宣導／再教育），系統自動標示紅燈高再發風險，品保得要求退回升級至 L2 檢點、L3 視覺系統防呆或 L4 物理防呆。' },
      g8: { title: '5. 改善實施、佐證拍照與 90 天再發追蹤', owner: '改善負責人 / 課長', sla: '依預計完成日結案＋追蹤 90 天', record: '改善前後照片、WI 修訂版次', desc: '上傳改善後佐證照片結案；系統自動監控同區域×同現象 90 天內再發率，納入常態儀表板與季年報。' },
    },
    svg: `<svg id="ocapFlowSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 640" width="1060" height="640" style="font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;">
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#334155"/>
        </marker>
        <marker id="arrRed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#dc2626"/>
        </marker>
      </defs>
      <rect width="1060" height="640" fill="#ffffff"/>
      <text x="530" y="30" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">資材課 異常通報與 OCAP 防呆閉環作業流程圖 (QP-MAT-OCAP-01)</text>
      <text x="530" y="50" text-anchor="middle" font-size="12" fill="#475569">適用範圍：IPA 卸料區 · 回收液區 · 倉庫 · 68區入料 · F02CCB ｜ 記錄系統：資材 OCAP 異常分析系統 v1.2.0</text>

      <!-- Swimlane hints -->
      <rect x="20" y="65" width="1020" height="175" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
      <text x="34" y="86" font-size="12" font-weight="700" fill="#0369a1">【階段一】發現與即時圍堵（現場人員 / 領班）</text>
      <rect x="20" y="252" width="1020" height="170" rx="8" fill="#fffbeb" stroke="#fcd34d"/>
      <text x="34" y="273" font-size="12" font-weight="700" fill="#b45309">【階段二】分級通報、隔離與真因拆解（領班 / 課長 / 工安 / 品保）</text>
      <rect x="20" y="434" width="1020" height="186" rx="8" fill="#f0fdf4" stroke="#86efac"/>
      <text x="34" y="455" font-size="12" font-weight="700" fill="#15803d">【階段三】防呆等級把關、結案與 90 天常態追蹤（課長 / 品保稽核）</text>

      <!-- Node g1 -->
      <g class="flow-node" data-node="g1" style="cursor:pointer;">
        <rect x="45" y="105" width="210" height="72" rx="36" fill="#0284c7" stroke="#0369a1" stroke-width="2"/>
        <text x="150" y="136" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">1. 發現異常 / 虛驚</text>
        <text x="150" y="156" text-anchor="middle" font-size="11" fill="#e0f2fe">停泵關閥 · 拍照留存 (&lt;3分)</text>
      </g>

      <!-- Arrow g1 -> g2 -->
      <line x1="255" y1="141" x2="325" y2="141" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>

      <!-- Node g2 (Diamond: HF?) -->
      <g class="flow-node" data-node="g2" style="cursor:pointer;">
        <polygon points="420,93 515,141 420,189 325,141" fill="#fef2f2" stroke="#dc2626" stroke-width="2.5"/>
        <text x="420" y="137" text-anchor="middle" font-size="13" font-weight="800" fill="#991b1b">涉及桶裝 HF</text>
        <text x="420" y="155" text-anchor="middle" font-size="12" font-weight="700" fill="#b91c1c">氫氟酸？</text>
      </g>

      <!-- HF Yes branch -->
      <line x1="515" y1="141" x2="605" y2="141" stroke="#dc2626" stroke-width="2.5" marker-end="url(#arrRed)"/>
      <text x="558" y="133" text-anchor="middle" font-size="12" font-weight="800" fill="#dc2626">是</text>
      <g class="flow-node" data-node="g2" style="cursor:pointer;">
        <rect x="605" y="105" width="200" height="72" rx="10" fill="#dc2626" stroke="#991b1b" stroke-width="2"/>
        <text x="705" y="134" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">☢️ 切換 HF 專屬 OCAP</text>
        <text x="705" y="155" text-anchor="middle" font-size="11" fill="#fee2e2">QP-MAT-OCAP-02 應變</text>
      </g>
      <line x1="805" y1="141" x2="855" y2="141" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>

      <!-- Node g3 -->
      <g class="flow-node" data-node="g3" style="cursor:pointer;">
        <rect x="855" y="105" width="165" height="72" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
        <text x="937" y="135" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">2. 圍堵＋30秒快報</text>
        <text x="937" y="155" text-anchor="middle" font-size="11" fill="#cbd5e1">15分內立單 (含離線)</text>
      </g>

      <!-- HF No branch down then right to g3 -->
      <path d="M 420 189 L 420 220 L 937 220 L 937 177" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>
      <text x="436" y="210" font-size="12" font-weight="700" fill="#334155">否（IPA / 回收液 / 包材等）</text>

      <!-- Arrow g3 -> g4 -->
      <path d="M 937 220 L 937 285 L 245 285 L 245 295" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>

      <!-- Node g4 (Diamond: Severity L2/L3?) -->
      <g class="flow-node" data-node="g4" style="cursor:pointer;">
        <polygon points="245,295 350,348 245,401 140,348" fill="#fff7ed" stroke="#ea580c" stroke-width="2.5"/>
        <text x="245" y="343" text-anchor="middle" font-size="13" font-weight="800" fill="#9a3412">屬 L2 / L3</text>
        <text x="245" y="361" text-anchor="middle" font-size="11" font-weight="700" fill="#c2410c">中重大洩漏？</text>
      </g>

      <!-- L2/L3 Yes -> g5 -->
      <line x1="350" y1="348" x2="435" y2="348" stroke="#dc2626" stroke-width="2" marker-end="url(#arrRed)"/>
      <text x="392" y="340" text-anchor="middle" font-size="12" font-weight="800" fill="#dc2626">是 (L2/L3)</text>
      <g class="flow-node" data-node="g5" style="cursor:pointer;">
        <rect x="435" y="310" width="235" height="76" rx="10" fill="#ea580c" stroke="#9a3412" stroke-width="2"/>
        <text x="552" y="340" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">3A. 通報工安/品保＋隔離 Hold</text>
        <text x="552" y="360" text-anchor="middle" font-size="11" fill="#ffedd5">1小時內初報 · 禁止放行產線</text>
      </g>
      <line x1="670" y1="348" x2="735" y2="348" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>

      <!-- L0/L1 No -> straight to g6 -->
      <path d="M 140 348 L 62 348 L 62 414 L 870 414 L 870 386" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>
      <text x="72" y="407" font-size="11" font-weight="700" fill="#334155">否（L0 虛驚 / L1 微滲漏）</text>

      <!-- Node g6 (Root Cause) -->
      <g class="flow-node" data-node="g6" style="cursor:pointer;">
        <rect x="735" y="310" width="270" height="76" rx="10" fill="#0f172a" stroke="#334155" stroke-width="2"/>
        <text x="870" y="340" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">4. 偏離 SOP 真因拆解 (5-Why)</text>
        <text x="870" y="360" text-anchor="middle" font-size="11" fill="#fde68a">強制選 6 大現場真因 · 禁只填人員疏忽</text>
      </g>

      <!-- Arrow g6 -> g7 -->
      <path d="M 870 386 L 870 468 L 285 468 L 285 478" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>

      <!-- Node g7 (Diamond: Poka-Yoke L2~L4?) -->
      <g class="flow-node" data-node="g7" style="cursor:pointer;">
        <polygon points="285,478 395,535 285,592 175,535" fill="#ecfdf5" stroke="#16a34a" stroke-width="2.5"/>
        <text x="285" y="530" text-anchor="middle" font-size="13" font-weight="800" fill="#166534">對策達 L2~L4</text>
        <text x="285" y="548" text-anchor="middle" font-size="11" font-weight="700" fill="#15803d">有效防呆？</text>
      </g>

      <!-- L1 Soft warning loop -->
      <path d="M 175 535 L 55 535 L 55 588 L 155 588" fill="none" stroke="#dc2626" stroke-width="2"/>
      <text x="115" y="527" text-anchor="middle" font-size="11" font-weight="800" fill="#dc2626">僅 L1 宣導</text>
      <text x="115" y="576" text-anchor="middle" font-size="11" font-weight="700" fill="#dc2626">紅燈預警/退回升級</text>

      <!-- Yes -> g8 -->
      <line x1="395" y1="535" x2="500" y2="535" stroke="#16a34a" stroke-width="2.5" marker-end="url(#arr)"/>
      <text x="446" y="526" text-anchor="middle" font-size="12" font-weight="800" fill="#15803d">是 (L2~L4)</text>

      <!-- Node g8 (Close & 90d monitor) -->
      <g class="flow-node" data-node="g8" style="cursor:pointer;">
        <rect x="500" y="495" width="275" height="80" rx="10" fill="#15803d" stroke="#14532d" stroke-width="2"/>
        <text x="637" y="527" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">5. 改善佐證拍照＋結案</text>
        <text x="637" y="548" text-anchor="middle" font-size="11" fill="#dcfce7">系統自動啟動「90天同類再發監控」</text>
        <text x="637" y="564" text-anchor="middle" font-size="11" fill="#bbf7d0">同步納入常態儀表板 &amp; 季年報 KPI</text>
      </g>

      <line x1="775" y1="535" x2="845" y2="535" stroke="#334155" stroke-width="2" marker-end="url(#arr)"/>
      <rect x="845" y="503" width="160" height="64" rx="32" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="925" y="531" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">OCAP 結案歸檔</text>
      <text x="925" y="550" text-anchor="middle" font-size="11" fill="#94a3b8">若 90 天再發自動標記</text>
    </svg>`,
  },
  hf: {
    docNo: 'QP-MAT-OCAP-02',
    title: '桶裝 HF（氫氟酸）專屬預防與緊急應變 OCAP 流程圖',
    nodes: {
      h1: { title: '1. 作業前紅線檢核（搬運/開蓋/換桶/空桶）', owner: '現場雙人作業員 (Buddy)', sla: '作業前 100% 檢核', record: 'WI 班前必拍檢點紀錄', desc: '確認雙人作業、全套耐 HF PPE（防酸衣/全面罩/雙層手套）、2.5% 葡萄糖酸鈣凝膠效期內、沖身洗眼器水壓正常；缺一立即 Stop Work 立 L0 單。' },
      h2: { title: '判斷：是否發生人員皮膚/眼睛/吸入暴露？', owner: '現場雙人夥伴', sla: '立即（< 10 秒反應）', record: '工安急救通報單', desc: '任何濃度 HF 噴濺或手套滲漏，不論當下有無痛感，皆視同最高緊急暴露處理。' },
      h3: { title: '2A. 黃金 10 秒急救＋強制送醫', owner: '現場夥伴 / 工安 / 醫護', sla: '10 秒內沖淋 ≥15 分鐘', record: '急救紀錄＋隨附 HF SDS', desc: '沖身洗眼器大量沖水 ≥15 分鐘（邊沖邊脫污染衣物）→ 戴手套塗抹 2.5% 葡萄糖酸鈣凝膠 → 強制送醫防延遲性低血鈣致死。' },
      h4: { title: '判斷：破桶漏液 / 桶身鼓脹 / 開蓋白煙？', owner: '領班 / 工安環保', sla: '即時警戒隔離', record: 'OCAP 快報單 (L2/L3)', desc: '區分「破桶/白煙/鼓脹（高危緊急圍堵）」與「空桶殘液未封蓋/防溢棧板異常（即時修正列管）」。' },
      h5: { title: '2B. 上風處撤離 → 耐酸套桶＋碳酸鈣中和（嚴禁砂土！）', owner: '全套防護應變員 / 工安', sla: '立即圍堵隔離', record: '廢液/中和物清運單', desc: '人員退至上風處拉警戒線 → 破桶移入耐酸緊急套桶 (Overpack Drum) → 專用耐酸棉＋碳酸鈣中和；鼓脹桶嚴禁敲擊強開。絕對禁止使用一般砂土（防劇毒 SiF₄）！' },
      h6: { title: '2C. 空桶殘液鎖蓋上鎖（視同滿桶管制）', owner: '倉管 / 領班', sla: '30 分鐘內復歸', record: '以空換滿逐桶登記表', desc: '著耐 HF 手套與面罩鎖緊空桶蓋、貼「HF 殘液危險」標示並移回上鎖空桶防溢棧板。' },
      h7: { title: '3. 強制升級 L3/L4 物理防呆與品保驗證結案', owner: '資材課長 / 工安 / 品保', sla: '48 小時提對策', record: 'OCAP 系統結案紀錄＋演練紀錄', desc: '針對破桶/噴濺/空桶漏洞強制升級防呆（防溢推車＋束帶、Dry-Break 專用牙規接頭、10 秒急救紅櫃、以空換滿上鎖），由品保與工安會簽結案。' },
    },
    svg: `<svg id="ocapFlowSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 620" width="1060" height="620" style="font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;">
      <defs>
        <marker id="arrH" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#334155"/>
        </marker>
        <marker id="arrHRed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#dc2626"/>
        </marker>
      </defs>
      <rect width="1060" height="620" fill="#ffffff"/>
      <text x="530" y="30" text-anchor="middle" font-size="18" font-weight="800" fill="#991b1b">☢️ 桶裝 HF（氫氟酸）專屬預防與緊急應變 OCAP 流程圖 (QP-MAT-OCAP-02)</text>
      <text x="530" y="50" text-anchor="middle" font-size="12" fill="#7f1d1d">核心禁忌：嚴禁單人操作 · 嚴禁無痛延誤送醫 · 嚴禁使用一般砂土吸附（會產生劇毒 SiF₄）· 空桶視同滿桶</text>

      <!-- Top Pre-Check Gate -->
      <g class="flow-node" data-node="h1" style="cursor:pointer;">
        <rect x="40" y="80" width="260" height="84" rx="12" fill="#0369a1" stroke="#0c4a6e" stroke-width="2"/>
        <text x="170" y="108" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">1. 桶裝 HF 作業前紅線檢核</text>
        <text x="170" y="128" text-anchor="middle" font-size="11" fill="#e0f2fe">雙人 Buddy · 全套耐 HF PPE · 綁帶</text>
        <text x="170" y="146" text-anchor="middle" font-size="11" fill="#fde68a">葡萄糖酸鈣未過期 · 洗眼器正常 (缺即停工)</text>
      </g>

      <line x1="300" y1="122" x2="375" y2="122" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>

      <!-- Diamond: Human Exposure? -->
      <g class="flow-node" data-node="h2" style="cursor:pointer;">
        <polygon points="480,72 585,122 480,172 375,122" fill="#fef2f2" stroke="#dc2626" stroke-width="3"/>
        <text x="480" y="118" text-anchor="middle" font-size="13" font-weight="800" fill="#991b1b">人員接觸 / 噴濺</text>
        <text x="480" y="136" text-anchor="middle" font-size="12" font-weight="700" fill="#b91c1c">或吸入酸霧？</text>
      </g>

      <!-- Exposure YES -->
      <line x1="585" y1="122" x2="665" y2="122" stroke="#dc2626" stroke-width="3" marker-end="url(#arrHRed)"/>
      <text x="625" y="113" text-anchor="middle" font-size="12" font-weight="800" fill="#dc2626">是（最高緊急）</text>

      <g class="flow-node" data-node="h3" style="cursor:pointer;">
        <rect x="665" y="76" width="355" height="92" rx="10" fill="#b91c1c" stroke="#7f1d1d" stroke-width="2.5"/>
        <text x="842" y="104" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">2A. 黃金 10 秒沖淋 ≥15 分鐘</text>
        <text x="842" y="126" text-anchor="middle" font-size="12" font-weight="700" fill="#fef08a">戴手套塗抹 2.5% 葡萄糖酸鈣凝膠</text>
        <text x="842" y="148" text-anchor="middle" font-size="11" fill="#fee2e2">立即送醫並隨附 SDS（無痛仍強制送醫防致命！）</text>
      </g>

      <!-- Exposure NO -> Down to Leak/Swelling Diamond -->
      <line x1="480" y1="172" x2="480" y2="232" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>
      <text x="495" y="206" font-size="12" font-weight="700" fill="#334155">否（無人員暴露）</text>

      <g class="flow-node" data-node="h4" style="cursor:pointer;">
        <polygon points="480,232 605,292 480,352 355,292" fill="#fff7ed" stroke="#ea580c" stroke-width="2.5"/>
        <text x="480" y="286" text-anchor="middle" font-size="13" font-weight="800" fill="#9a3412">破桶漏液 / 鼓脹</text>
        <text x="480" y="306" text-anchor="middle" font-size="12" font-weight="700" fill="#c2410c">或開蓋白煙？</text>
      </g>

      <!-- Leak YES -> Right -->
      <line x1="605" y1="292" x2="675" y2="292" stroke="#dc2626" stroke-width="2.5" marker-end="url(#arrHRed)"/>
      <text x="640" y="282" text-anchor="middle" font-size="12" font-weight="800" fill="#dc2626">是 (L2/L3)</text>

      <g class="flow-node" data-node="h5" style="cursor:pointer;">
        <rect x="675" y="242" width="345" height="100" rx="10" fill="#ea580c" stroke="#9a3412" stroke-width="2"/>
        <text x="847" y="270" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">2B. 上風處警戒 → 耐酸套桶＋中和</text>
        <text x="847" y="292" text-anchor="middle" font-size="11" fill="#ffedd5">破桶移入 Overpack 套桶 · 耐酸棉＋碳酸鈣中和</text>
        <text x="847" y="312" text-anchor="middle" font-size="11" font-weight="800" fill="#fef08a">🚫 嚴禁砂土吸附(防 SiF₄) · 鼓脹桶禁敲擊強開</text>
        <text x="847" y="330" text-anchor="middle" font-size="11" fill="#ffedd5">同步通報工安環保與品保隔離物料</text>
      </g>

      <!-- Leak NO -> Left (Empty Drum / Pallet) -->
      <line x1="355" y1="292" x2="295" y2="292" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>
      <text x="325" y="282" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">否 (L0/L1)</text>

      <g class="flow-node" data-node="h6" style="cursor:pointer;">
        <rect x="40" y="248" width="255" height="88" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
        <text x="167" y="277" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">2C. 空桶殘液 / 防溢棧板異常</text>
        <text x="167" y="298" text-anchor="middle" font-size="11" fill="#cbd5e1">著耐 HF PPE 鎖緊桶蓋 · 貼殘液警示</text>
        <text x="167" y="318" text-anchor="middle" font-size="11" fill="#fde68a">移回上鎖空桶防溢棧板（以空換滿）</text>
      </g>

      <!-- Converge to Bottom Closeout -->
      <path d="M 167 336 L 167 430 L 340 430" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>
      <path d="M 847 342 L 847 430 L 720 430" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>
      <path d="M 842 168 L 842 206 L 1038 206 L 1038 430 L 720 430" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="6,4" marker-end="url(#arrHRed)"/>

      <g class="flow-node" data-node="h7" style="cursor:pointer;">
        <rect x="340" y="388" width="380" height="92" rx="12" fill="#15803d" stroke="#14532d" stroke-width="2.5"/>
        <text x="530" y="418" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">3. 立單拆解真因 → 強制升級 L3/L4 防呆</text>
        <text x="530" y="440" text-anchor="middle" font-size="11" fill="#dcfce7">防溢推車＋束帶 · Dry-Break 專用牙規 · 10 秒急救紅櫃</text>
        <text x="530" y="460" text-anchor="middle" font-size="11" fill="#bbf7d0">品保 / 工安會簽結案 ＋ 90 天零再發監控</text>
      </g>

      <line x1="530" y1="480" x2="530" y2="528" stroke="#334155" stroke-width="2" marker-end="url(#arrH)"/>
      <rect x="380" y="528" width="300" height="58" rx="29" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="530" y="554" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">HF OCAP 結案歸檔 &amp; 修訂 WI</text>
      <text x="530" y="573" text-anchor="middle" font-size="11" fill="#94a3b8">同步更新現場防呆檢核表與演練紀錄</text>
    </svg>`,
  },
};

let currentFlowKey = 'general';

function getCurrentFlowObj() {
  if (currentFlowKey === 'general' || currentFlowKey === 'hf') {
    return { builtin: true, key: currentFlowKey, ...FLOW_META[currentFlowKey] };
  }
  const found = state.customFlows.find((f) => f.id === currentFlowKey);
  if (found) return { builtin: false, ...found };
  currentFlowKey = 'general';
  return { builtin: true, key: 'general', ...FLOW_META.general };
}

function buildCustomFlowSvg(flow) {
  const steps = flow.steps || [];
  const rowH = 128;
  const topPad = 95;
  const totalH = Math.max(420, topPad + steps.length * rowH + 35);
  const cx = 360;
  const sideX = 760;
  let els = '';

  steps.forEach((st, i) => {
    const cy = topPad + i * rowH + 42;
    const nodeId = `c_${i}`;
    if (st.type === 'start' || st.type === 'end') {
      const fill = st.type === 'start' ? '#0284c7' : '#0f172a';
      const stroke = st.type === 'start' ? '#0369a1' : '#334155';
      els += `<g class="flow-node" data-node="${nodeId}" style="cursor:pointer;">
        <rect x="${cx - 175}" y="${cy - 34}" width="350" height="68" rx="34" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">${escapeHtml(st.title)}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" fill="#e2e8f0">${escapeHtml((st.detail || '').slice(0, 34))}</text>
      </g>`;
    } else if (st.type === 'decision') {
      els += `<g class="flow-node" data-node="${nodeId}" style="cursor:pointer;">
        <polygon points="${cx},${cy - 46} ${cx + 150},${cy} ${cx},${cy + 46} ${cx - 150},${cy}" fill="#fff7ed" stroke="#ea580c" stroke-width="2.5"/>
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="13" font-weight="800" fill="#9a3412">${escapeHtml(st.title)}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="11" fill="#c2410c">${escapeHtml((st.detail || '').slice(0, 22))}</text>
      </g>`;
      // 右側「是」異常處置分支框
      const yesTitle = st.yesBranch || '立即圍堵並通報主管/工安';
      els += `<line x1="${cx + 150}" y1="${cy}" x2="${sideX - 150}" y2="${cy}" stroke="#dc2626" stroke-width="2.5" marker-end="url(#arrRedC)"/>
        <text x="${(cx + 150 + sideX - 150) / 2}" y="${cy - 8}" text-anchor="middle" font-size="12" font-weight="800" fill="#dc2626">是</text>
        <g class="flow-node" data-node="${nodeId}" style="cursor:pointer;">
          <rect x="${sideX - 150}" y="${cy - 36}" width="300" height="72" rx="10" fill="#dc2626" stroke="#991b1b" stroke-width="2"/>
          <text x="${sideX}" y="${cy - 5}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${escapeHtml(yesTitle.slice(0, 22))}</text>
          <text x="${sideX}" y="${cy + 16}" text-anchor="middle" font-size="11" fill="#fee2e2">${escapeHtml(yesTitle.slice(22, 46) || `權責：${st.owner || '現場人員'}`)}</text>
        </g>`;
      if (i < steps.length - 1) {
        const nextY = topPad + (i + 1) * rowH + 42;
        els += `<path d="M ${sideX} ${cy + 36} L ${sideX} ${nextY} L ${cx + 175} ${nextY}" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="6,4" marker-end="url(#arrRedC)"/>`;
      }
    } else {
      els += `<g class="flow-node" data-node="${nodeId}" style="cursor:pointer;">
        <rect x="${cx - 175}" y="${cy - 36}" width="350" height="72" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
        <text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${escapeHtml(st.title)}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" fill="#cbd5e1">${escapeHtml((st.detail || '').slice(0, 34))}</text>
      </g>`;
    }
    // 往下主線箭頭
    if (i < steps.length - 1) {
      const yStart = st.type === 'decision' ? cy + 46 : cy + 36;
      const nextSt = steps[i + 1];
      const nextCy = topPad + (i + 1) * rowH + 42;
      const yEnd = nextSt.type === 'decision' ? nextCy - 46 : nextCy - 36;
      els += `<line x1="${cx}" y1="${yStart}" x2="${cx}" y2="${yEnd}" stroke="#334155" stroke-width="2" marker-end="url(#arrC)"/>`;
      if (st.type === 'decision') {
        els += `<text x="${cx + 14}" y="${(yStart + yEnd) / 2 + 4}" font-size="12" font-weight="700" fill="#334155">否（繼續）</text>`;
      }
    }
  });

  return `<svg id="ocapFlowSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1020 ${totalH}" width="1020" height="${totalH}" style="font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;">
    <defs>
      <marker id="arrC" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#334155"/></marker>
      <marker id="arrRedC" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#dc2626"/></marker>
    </defs>
    <rect width="1020" height="${totalH}" fill="#ffffff"/>
    <text x="510" y="32" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${escapeHtml(flow.title)} (${escapeHtml(flow.docNo)})</text>
    <text x="510" y="54" text-anchor="middle" font-size="12" fill="#475569">適用範圍：${escapeHtml(flow.scope || '資材課全區')}${flow.note ? ` ｜ 重點提醒：${escapeHtml(flow.note)}` : ''}</text>
    ${els}
  </svg>`;
}

function renderFlowTabsBar() {
  const bar = document.getElementById('flowTabsBar');
  if (!bar) return;
  bar.innerHTML = '';
  const items = [
    { key: 'general', label: '📘 QP-MAT-OCAP-01 通用 OCAP', cls: 'btn-primary' },
    { key: 'hf', label: '☢️ QP-MAT-OCAP-02 桶裝 HF', cls: 'btn-danger' },
    ...state.customFlows.map((f) => ({ key: f.id, label: `📄 ${f.docNo} ${f.title}`, cls: 'btn-ok' })),
  ];
  items.forEach((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${currentFlowKey === it.key ? it.cls : 'btn-ghost'}`;
    b.textContent = it.label;
    b.onclick = () => renderFlowchart(it.key);
    bar.appendChild(b);
  });
  const actBox = document.getElementById('customFlowActions');
  if (actBox) {
    actBox.style.display = (currentFlowKey !== 'general' && currentFlowKey !== 'hf') ? 'flex' : 'none';
  }
}

function renderFlowchart(key = 'general') {
  currentFlowKey = key;
  const flowObj = getCurrentFlowObj();
  renderFlowTabsBar();

  const wrap = document.getElementById('flowSvgWrap');
  const metaEl = document.getElementById('flowDocMeta');
  if (!wrap) return;

  let nodesMap = {};
  if (flowObj.builtin) {
    wrap.innerHTML = flowObj.svg;
    nodesMap = flowObj.nodes;
    if (metaEl) metaEl.textContent = `文件編號：${flowObj.docNo} ｜ 版次：${APP_VERSION} ｜ 適用區域：${state.options.areas.join('、')}`;
  } else {
    wrap.innerHTML = buildCustomFlowSvg(flowObj);
    (flowObj.steps || []).forEach((st, i) => {
      nodesMap[`c_${i}`] = {
        title: st.title,
        owner: st.owner || '現場人員 / 領班',
        sla: st.sla || '依 SOP 規定',
        record: st.record || 'OCAP 系統紀錄',
        desc: st.type === 'decision' ? `${st.detail || ''} 【若「是」】：${st.yesBranch || '立即圍堵通報'}` : (st.detail || '依標準步驟執行'),
      };
    });
    if (metaEl) metaEl.textContent = `文件編號：${flowObj.docNo} ｜ 版次：${APP_VERSION} ｜ 適用範圍：${flowObj.scope || '資材課'}`;
  }

  document.getElementById('flowNodeDetail').innerHTML = `<strong style="color:#7dd3fc;">📌 點擊上方流程圖任一節點檢視品保稽核規範（權責 / 時限 SLA / 紀錄表單）</strong>`;

  wrap.querySelectorAll('.flow-node').forEach((g) => {
    g.onclick = () => {
      const info = nodesMap[g.dataset.node];
      if (!info) return;
      document.getElementById('flowNodeDetail').innerHTML = `
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
          <strong style="color:#7dd3fc;font-size:15px;">${escapeHtml(info.title)}</strong>
          <span class="badge b-L0">權責：${escapeHtml(info.owner)}</span>
          <span class="badge b-L1">時限 SLA：${escapeHtml(info.sla)}</span>
        </div>
        <div style="color:#e2e8f0;margin-bottom:4px;">${escapeHtml(info.desc)}</div>
        <div style="color:#86efac;font-size:12px;">📑 品保應留存紀錄：${escapeHtml(info.record)}</div>
      `;
    };
  });
}

// ===== 雲端自訂流程圖載入與儲存 (/api/flows) =====
async function loadCustomFlows() {
  try {
    const cached = localStorage.getItem(LOCAL_FLOWS_KEY);
    if (cached) state.customFlows = JSON.parse(cached);
  } catch {}
  try {
    const resp = await fetch('/api/flows', { cache: 'no-store' });
    if (resp.ok) {
      const data = await resp.json();
      if (data.ok && Array.isArray(data.flows)) {
        state.customFlows = data.flows;
        localStorage.setItem(LOCAL_FLOWS_KEY, JSON.stringify(state.customFlows));
      }
    }
  } catch {}
  renderFlowchart(currentFlowKey);
}

async function saveCustomFlowsToCloud() {
  localStorage.setItem(LOCAL_FLOWS_KEY, JSON.stringify(state.customFlows));
  try {
    const resp = await fetch('/api/flows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flows: state.customFlows }),
    });
    if (resp.ok) showToast('✅ 自訂 OCAP 流程圖已同步雲端 D1');
  } catch {
    showToast('已儲存至本機（連網後自動同步）', '#b45309');
  }
}

function getDefaultNewFlowSteps() {
  return [
    { type: 'start', title: '1. 異常發現與立即停機/止漏', detail: '優先確保人員安全、停泵關閥並拍照', owner: '現場作業員', sla: '< 3 分鐘', record: '現場照片 1~4 張' },
    { type: 'decision', title: '是否屬嚴重洩漏或安環風險？', detail: '評估影響範圍與人員安全', yesBranch: '立即拉警戒線、圍堵並通報工安/品保隔離 Hold', owner: '領班 / 課長', sla: '15 分鐘內判斷', record: '工安/品保通報單' },
    { type: 'action', title: '2. 手機 30 秒快報與緊急圍堵', detail: '完成吸液棉圍堵與 OCAP 電子立單', owner: '現場人員', sla: '15 分鐘內立單', record: 'OCAP 電子單號' },
    { type: 'action', title: '3. 拆解未照 SOP 真因與防呆升級', detail: '強制升級 L2~L4 防呆，禁止僅宣導結案', owner: '資材課長 / 品保', sla: '48 小時內提對策', record: '5-Why 與防呆佐證' },
    { type: 'end', title: '4. 改善驗證結案與 90 天追蹤', detail: '修訂 WI 並納入常態儀表板監控', owner: '品保 / 資材課長', sla: '依期限結案', record: '結案照片與 WI 版次' },
  ];
}

function openFlowBuilder(flowToEdit = null) {
  state.editingFlowId = flowToEdit ? flowToEdit.id : null;
  document.getElementById('fbModalTitle').textContent = flowToEdit ? `✏️ 編輯流程圖：${flowToEdit.docNo}` : '＋ 新增自訂 OCAP 流程圖（品保導入）';
  const nextNo = String(state.customFlows.length + 3).padStart(2, '0');
  document.getElementById('fbDocNo').value = flowToEdit ? flowToEdit.docNo : `QP-MAT-OCAP-${nextNo}`;
  document.getElementById('fbTitle').value = flowToEdit ? flowToEdit.title : '';
  document.getElementById('fbScope').value = flowToEdit ? (flowToEdit.scope || '') : '';
  document.getElementById('fbNote').value = flowToEdit ? (flowToEdit.note || '') : '';
  state.fbSteps = flowToEdit ? JSON.parse(JSON.stringify(flowToEdit.steps || [])) : getDefaultNewFlowSteps();
  renderFbSteps();
  document.getElementById('flowBuilderModal').classList.add('open');
}

function renderFbSteps() {
  const box = document.getElementById('fbStepsContainer');
  box.innerHTML = '';
  state.fbSteps.forEach((st, idx) => {
    const row = document.createElement('div');
    row.style.cssText = 'background:#0d1629;border:1px solid var(--border);border-radius:10px;padding:10px;';
    const badgeColor = st.type === 'decision' ? '#ea580c' : (st.type === 'start' ? '#0284c7' : (st.type === 'end' ? '#15803d' : '#475569'));
    const typeLabel = st.type === 'decision' ? '◆ 判斷菱形' : (st.type === 'start' ? '▶ 起點' : (st.type === 'end' ? '■ 結案終點' : '▢ 執行步驟'));
    row.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
        <span class="badge" style="background:${badgeColor};color:#fff;">步驟 ${idx + 1} · ${typeLabel}</span>
        <div style="display:flex;gap:4px;">
          <button type="button" class="btn btn-ghost btn-sm" data-act="up">↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="down">↓</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="del">刪</button>
        </div>
      </div>
      <div class="grid-2" style="gap:8px;">
        <input type="text" data-f="title" placeholder="步驟標題（例如：1. 發現異常停機）" value="${escapeHtml(st.title || '')}" />
        <input type="text" data-f="detail" placeholder="步驟補充說明" value="${escapeHtml(st.detail || '')}" />
      </div>
      ${st.type === 'decision' ? `<div style="margin-top:6px;"><input type="text" data-f="yesBranch" placeholder="當判斷為【是】時的緊急處置內容..." value="${escapeHtml(st.yesBranch || '')}" style="border-color:#ef4444;" /></div>` : ''}
      <div class="grid-3" style="gap:6px;margin-top:6px;">
        <input type="text" data-f="owner" placeholder="權責單位" value="${escapeHtml(st.owner || '')}" />
        <input type="text" data-f="sla" placeholder="時限 SLA" value="${escapeHtml(st.sla || '')}" />
        <input type="text" data-f="record" placeholder="品保應留存紀錄" value="${escapeHtml(st.record || '')}" />
      </div>
    `;
    row.querySelectorAll('input').forEach((inp) => {
      inp.oninput = () => { state.fbSteps[idx][inp.dataset.f] = inp.value; };
    });
    row.querySelector('[data-act="up"]').onclick = () => {
      if (idx === 0) return;
      [state.fbSteps[idx - 1], state.fbSteps[idx]] = [state.fbSteps[idx], state.fbSteps[idx - 1]];
      renderFbSteps();
    };
    row.querySelector('[data-act="down"]').onclick = () => {
      if (idx === state.fbSteps.length - 1) return;
      [state.fbSteps[idx + 1], state.fbSteps[idx]] = [state.fbSteps[idx], state.fbSteps[idx + 1]];
      renderFbSteps();
    };
    row.querySelector('[data-act="del"]').onclick = () => {
      if (state.fbSteps.length <= 2) return showToast('至少需保留 2 個步驟', '#dc2626');
      state.fbSteps.splice(idx, 1);
      renderFbSteps();
    };
    box.appendChild(row);
  });
}

function triggerDownload(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = filename;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function xmlEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildDrawioXml(key) {
  const flowObj = getCurrentFlowObj();
  if (!flowObj.builtin) {
    const cells = [];
    const addBox = (id, label, x, y, w, h, style) => {
      cells.push(`<mxCell id="${id}" value="${xmlEsc(label)}" style="${style}" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`);
    };
    const addEdge = (id, src, tgt, label = '', color = '#334155') => {
      const st = `edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=${color};strokeWidth=2;fontSize=12;fontStyle=1;fontColor=${color};`;
      cells.push(`<mxCell id="${id}" value="${xmlEsc(label)}" style="${st}" edge="1" parent="1" source="${src}" target="${tgt}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
    };
    addBox('t0', `${flowObj.title} (${flowObj.docNo} ${APP_VERSION})`, 40, 15, 880, 36, 'text;html=1;align=center;verticalAlign=middle;fontSize=16;fontStyle=1;fontColor=#0f172a;');
    (flowObj.steps || []).forEach((st, i) => {
      const y = 70 + i * 125;
      const nid = `s_${i}`;
      if (st.type === 'decision') {
        addBox(nid, `${st.title}\n${st.detail || ''}`, 180, y, 240, 88, 'rhombus;whiteSpace=wrap;html=1;fillColor=#fff7ed;strokeColor=#ea580c;strokeWidth=2;fontColor=#9a3412;fontStyle=1;');
        addBox(`${nid}_y`, st.yesBranch || '緊急圍堵通報', 520, y + 8, 280, 72, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#dc2626;strokeColor=#991b1b;fontColor=#ffffff;fontStyle=1;');
        addEdge(`ey_${i}`, nid, `${nid}_y`, '是', '#dc2626');
        if (i < flowObj.steps.length - 1) addEdge(`eyn_${i}`, `${nid}_y`, `s_${i + 1}`, '', '#dc2626');
      } else {
        const fill = st.type === 'start' ? '#0284c7' : (st.type === 'end' ? '#0f172a' : '#1e293b');
        const arc = (st.type === 'start' || st.type === 'end') ? 'arcSize=50;' : '';
        addBox(nid, `${st.title}\n${st.detail || ''}`, 140, y + 8, 320, 72, `rounded=1;${arc}whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=#334155;fontColor=#ffffff;fontStyle=1;`);
      }
      if (i < flowObj.steps.length - 1) {
        addEdge(`em_${i}`, nid, `s_${i + 1}`, st.type === 'decision' ? '否' : '');
      }
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="app.diagrams.net" modified="${new Date().toISOString()}" agent="Material-OCAP-PWA ${APP_VERSION}" version="24.0.0"><diagram id="${xmlEsc(flowObj.docNo)}" name="${xmlEsc(flowObj.docNo)}"><mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`;
  }
  const meta = FLOW_META[key] || FLOW_META.general;
  const cells = [];
  const addBox = (id, label, x, y, w, h, style) => {
    cells.push(`<mxCell id="${id}" value="${xmlEsc(label)}" style="${style}" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`);
  };
  const addEdge = (id, src, tgt, label = '', color = '#334155') => {
    const st = `edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=${color};strokeWidth=2;fontSize=12;fontStyle=1;fontColor=${color};`;
    cells.push(`<mxCell id="${id}" value="${xmlEsc(label)}" style="${st}" edge="1" parent="1" source="${src}" target="${tgt}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  };

  if (key === 'general') {
    addBox('t0', `${meta.title} (${meta.docNo} ${APP_VERSION})`, 40, 15, 980, 36, 'text;html=1;align=center;verticalAlign=middle;fontSize=16;fontStyle=1;fontColor=#0f172a;');
    addBox('g1', '1. 發現異常 / 虛驚\n停泵關閥 · 拍照留存 (<3分)', 40, 80, 200, 70, 'rounded=1;arcSize=50;whiteSpace=wrap;html=1;fillColor=#0284c7;strokeColor=#0369a1;fontColor=#ffffff;fontStyle=1;');
    addBox('g2', '涉及桶裝 HF\n氫氟酸？', 310, 70, 160, 90, 'rhombus;whiteSpace=wrap;html=1;fillColor=#fef2f2;strokeColor=#dc2626;strokeWidth=2;fontColor=#991b1b;fontStyle=1;');
    addBox('g2y', '☢️ 切換 HF 專屬 OCAP\n(QP-MAT-OCAP-02 應變)', 550, 80, 200, 70, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#dc2626;strokeColor=#991b1b;fontColor=#ffffff;fontStyle=1;');
    addBox('g3', '2. 圍堵＋30秒快報\n15分內立單 (含離線)', 820, 80, 190, 70, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#1e293b;strokeColor=#0f172a;fontColor=#ffffff;fontStyle=1;');
    addBox('g4', '屬 L2 / L3\n中重大洩漏？', 130, 250, 170, 95, 'rhombus;whiteSpace=wrap;html=1;fillColor=#fff7ed;strokeColor=#ea580c;strokeWidth=2;fontColor=#9a3412;fontStyle=1;');
    addBox('g5', '3A. 通報工安/品保＋隔離 Hold\n1小時內初報 · 禁止放行產線', 390, 260, 240, 75, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#9a3412;fontColor=#ffffff;fontStyle=1;');
    addBox('g6', '4. 偏離 SOP 真因拆解 (5-Why)\n強制選 6 大現場真因 · 禁只填人員疏忽', 720, 260, 270, 75, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#0f172a;strokeColor=#334155;fontColor=#ffffff;fontStyle=1;');
    addBox('g7', '對策達 L2~L4\n有效防呆？', 160, 440, 180, 100, 'rhombus;whiteSpace=wrap;html=1;fillColor=#ecfdf5;strokeColor=#16a34a;strokeWidth=2;fontColor=#166534;fontStyle=1;');
    addBox('g7n', '⚠️ L1 軟對策紅燈預警\n品保退回要求升級防呆', 160, 580, 180, 60, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#fef2f2;strokeColor=#dc2626;fontColor=#991b1b;fontStyle=1;');
    addBox('g8', '5. 改善佐證拍照＋結案\n系統啟動 90 天同類再發監控', 460, 450, 260, 80, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#15803d;strokeColor=#14532d;fontColor=#ffffff;fontStyle=1;');
    addBox('g9', 'OCAP 結案歸檔\n納入常態儀表板與季年報', 800, 458, 190, 64, 'rounded=1;arcSize=50;whiteSpace=wrap;html=1;fillColor=#0f172a;strokeColor=#334155;fontColor=#ffffff;fontStyle=1;');

    addEdge('e1', 'g1', 'g2');
    addEdge('e2', 'g2', 'g2y', '是', '#dc2626');
    addEdge('e3', 'g2y', 'g3');
    addEdge('e4', 'g2', 'g3', '否 (IPA/回收液等)');
    addEdge('e5', 'g3', 'g4');
    addEdge('e6', 'g4', 'g5', '是 (L2/L3)', '#dc2626');
    addEdge('e7', 'g5', 'g6');
    addEdge('e8', 'g4', 'g6', '否 (L0/L1)');
    addEdge('e9', 'g6', 'g7');
    addEdge('e10', 'g7', 'g7n', '僅 L1 宣導', '#dc2626');
    addEdge('e11', 'g7n', 'g6', '重新補強對策', '#dc2626');
    addEdge('e12', 'g7', 'g8', '是 (L2~L4)', '#15803d');
    addEdge('e13', 'g8', 'g9');
  } else {
    addBox('t0', `${meta.title} (${meta.docNo} ${APP_VERSION})`, 40, 15, 980, 36, 'text;html=1;align=center;verticalAlign=middle;fontSize=16;fontStyle=1;fontColor=#991b1b;');
    addBox('h1', '1. 桶裝 HF 作業前紅線檢核\n雙人 Buddy · 全套耐 HF PPE · 綁帶\n葡萄糖酸鈣未過期 · 洗眼器正常', 40, 75, 250, 85, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#0369a1;strokeColor=#0c4a6e;fontColor=#ffffff;fontStyle=1;');
    addBox('h2', '人員接觸 / 噴濺\n或吸入酸霧？', 370, 68, 180, 100, 'rhombus;whiteSpace=wrap;html=1;fillColor=#fef2f2;strokeColor=#dc2626;strokeWidth=3;fontColor=#991b1b;fontStyle=1;');
    addBox('h3', '2A. 黃金 10 秒沖淋 ≥15 分鐘\n戴手套塗抹 2.5% 葡萄糖酸鈣凝膠\n立即強制送醫＋隨附 SDS（無痛必送）', 650, 72, 340, 92, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#b91c1c;strokeColor=#7f1d1d;fontColor=#ffffff;fontStyle=1;');
    addBox('h4', '破桶漏液 / 鼓脹\n或開蓋白煙？', 360, 230, 200, 110, 'rhombus;whiteSpace=wrap;html=1;fillColor=#fff7ed;strokeColor=#ea580c;strokeWidth=2;fontColor=#9a3412;fontStyle=1;');
    addBox('h5', '2B. 上風處警戒 → 耐酸套桶＋中和\n破桶移入 Overpack 套桶 · 耐酸棉＋碳酸鈣\n🚫 嚴禁砂土吸附(防 SiF4) · 鼓脹桶禁敲擊', 660, 235, 330, 100, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#ea580c;strokeColor=#9a3412;fontColor=#ffffff;fontStyle=1;');
    addBox('h6', '2C. 空桶殘液 / 防溢棧板異常\n著耐 HF PPE 鎖緊桶蓋 · 貼殘液警示\n移回上鎖空桶防溢棧板（以空換滿）', 40, 240, 250, 90, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#1e293b;strokeColor=#0f172a;fontColor=#ffffff;fontStyle=1;');
    addBox('h7', '3. 立單拆解真因 → 強制升級 L3/L4 防呆\n防溢推車＋束帶 · Dry-Break 專用牙規 · 10秒紅櫃\n品保 / 工安會簽結案 ＋ 90 天零再發監控', 300, 410, 380, 90, 'rounded=1;whiteSpace=wrap;html=1;fillColor=#15803d;strokeColor=#14532d;fontColor=#ffffff;fontStyle=1;');
    addBox('h8', 'HF OCAP 結案歸檔 & 修訂 WI\n同步更新現場防呆檢核表與演練紀錄', 340, 540, 300, 60, 'rounded=1;arcSize=50;whiteSpace=wrap;html=1;fillColor=#0f172a;strokeColor=#334155;fontColor=#ffffff;fontStyle=1;');

    addEdge('he1', 'h1', 'h2');
    addEdge('he2', 'h2', 'h3', '是 (最高緊急)', '#dc2626');
    addEdge('he3', 'h2', 'h4', '否');
    addEdge('he4', 'h4', 'h5', '是 (L2/L3)', '#dc2626');
    addEdge('he5', 'h4', 'h6', '否 (L0/L1)');
    addEdge('he6', 'h3', 'h7', '事後檢討', '#dc2626');
    addEdge('he7', 'h5', 'h7');
    addEdge('he8', 'h6', 'h7');
    addEdge('he9', 'h7', 'h8');
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="app.diagrams.net" modified="${new Date().toISOString()}" agent="Material-OCAP-PWA ${APP_VERSION}" version="24.0.0">
  <diagram id="${meta.docNo}" name="${meta.docNo}">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        ${cells.join('\n        ')}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;
}

function buildMermaidSource(key) {
  const flowObj = getCurrentFlowObj();
  if (!flowObj.builtin) {
    const lines = ['flowchart TD'];
    (flowObj.steps || []).forEach((st, i) => {
      const id = `S${i}`;
      const lbl = `${st.title}${st.detail ? `<br/>${st.detail}` : ''}`;
      if (st.type === 'start' || st.type === 'end') lines.push(`    ${id}([${lbl}])`);
      else if (st.type === 'decision') {
        lines.push(`    ${id}{${lbl}}`);
        lines.push(`    ${id} -- 是 --> ${id}Y[${st.yesBranch || '緊急處置'}]`);
        if (i < flowObj.steps.length - 1) lines.push(`    ${id}Y --> S${i + 1}`);
      } else lines.push(`    ${id}[${lbl}]`);
      if (i < flowObj.steps.length - 1) {
        lines.push(`    ${id}${st.type === 'decision' ? ' -- 否 --> ' : ' --> '}S${i + 1}`);
      }
    });
    return lines.join('\n');
  }
  if (key === 'general') {
    return `flowchart TD
    G1([1. 發現異常 / 虛驚<br/>停泵關閥 · 拍照留存 <3分]) --> G2{涉及桶裝 HF 氫氟酸？}
    G2 -- 是 --> G2Y[☢️ 切換桶裝 HF 專屬 OCAP<br/>QP-MAT-OCAP-02]
    G2 -- 否 --> G3[2. 緊急圍堵＋30秒快報<br/>15分內立單]
    G2Y --> G3
    G3 --> G4{屬 L2 / L3 中重大洩漏？}
    G4 -- 是 --> G5[3A. 通報工安/品保＋隔離 Hold<br/>1小時內初報 · 禁止放行]
    G4 -- 否 L0/L1 --> G6[4. 偏離 SOP 真因拆解 5-Why<br/>強制選 6 大現場真因 · 禁只填人員疏忽]
    G5 --> G6
    G6 --> G7{對策達 L2~L4 有效防呆？}
    G7 -- 僅 L1 宣導 --> G7N[⚠️ L1 軟對策紅燈預警<br/>品保退回升級] --> G6
    G7 -- 是 L2~L4 --> G8[5. 改善佐證拍照＋結案<br/>啟動 90 天再發監控]
    G8 --> G9([OCAP 結案歸檔])`;
  }
  return `flowchart TD
    H1[1. 桶裝 HF 作業前紅線檢核<br/>雙人 Buddy · 全套耐 HF PPE · 葡萄糖酸鈣未過期 · 洗眼器正常] --> H2{人員接觸/噴濺或吸入酸霧？}
    H2 -- 是 最高緊急 --> H3[2A. 黃金 10 秒沖淋 >=15 分<br/>塗抹 2.5% 葡萄糖酸鈣凝膠<br/>強制送醫＋隨附 SDS]
    H2 -- 否 --> H4{破桶漏液 / 鼓脹 / 開蓋白煙？}
    H4 -- 是 L2/L3 --> H5[2B. 上風處警戒 → 耐酸套桶＋碳酸鈣中和<br/>嚴禁砂土吸附防 SiF4 · 鼓脹桶禁敲擊]
    H4 -- 否 L0/L1 --> H6[2C. 空桶殘液 / 防溢棧板異常<br/>著耐 HF PPE 鎖蓋上鎖 · 以空換滿]
    H3 --> H7[3. 立單拆解真因 → 強制升級 L3/L4 防呆<br/>品保/工安會簽＋90天零再發監控]
    H5 --> H7
    H6 --> H7
    H7 --> H8([HF OCAP 結案歸檔 & 修訂 WI])`;
}

function exportFlowDrawio() {
  const meta = getCurrentFlowObj();
  const xml = buildDrawioXml(currentFlowKey);
  const name = `${meta.docNo}_${meta.title.slice(0, 18)}_${getTaiwanNowParts().date}.drawio`;
  triggerDownload(name, xml, 'application/xml;charset=utf-8');
  showToast('📐 已下載 .drawio 檔！直接拖進 app.diagrams.net 即可修改');
}

function exportFlowSvg() {
  const svgEl = document.getElementById('ocapFlowSvg');
  if (!svgEl) return;
  const meta = getCurrentFlowObj();
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svgEl);
  const name = `${meta.docNo}_${meta.title.slice(0, 18)}_${getTaiwanNowParts().date}.svg`;
  triggerDownload(name, xml, 'image/svg+xml;charset=utf-8');
  showToast('🧩 已下載 .svg 向量檔！插入 PPT 點「轉換為圖形」即可改字');
}

function exportFlowMmd() {
  const meta = getCurrentFlowObj();
  const src = buildMermaidSource(currentFlowKey);
  const name = `${meta.docNo}_${meta.title.slice(0, 18)}_${getTaiwanNowParts().date}.mmd`;
  triggerDownload(name, src, 'text/plain;charset=utf-8');
  showToast('📝 已下載 Mermaid (.mmd) 原始碼');
}

async function exportFlowPptx() {
  if (typeof PptxGenJS === 'undefined') {
    return showToast('離線狀態無法載入 PowerPoint 產生器，請連網或改下載 .drawio / .svg', '#dc2626');
  }
  const flowObj = getCurrentFlowObj();
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  pptx.author = 'shihwei0809';
  pptx.title = `${flowObj.title} (${APP_VERSION})`;
  const font = 'Microsoft JhengHei';
  const today = getTaiwanNowParts().date;

  const addHeader = (slide, title, docNo, sub, titleColor = '0F172A') => {
    slide.background = { color: 'FFFFFF' };
    slide.addText(title, { x: 0.35, y: 0.16, w: 7.4, h: 0.4, fontFace: font, fontSize: 17, bold: true, color: titleColor });
    slide.addText(`文件編號：${docNo} ｜ 版次：${APP_VERSION} ｜ 日期：${today}`, { x: 7.75, y: 0.18, w: 5.23, h: 0.34, fontFace: font, fontSize: 10, color: '475569', align: 'right' });
    slide.addText(sub, { x: 0.35, y: 0.54, w: 12.6, h: 0.25, fontFace: font, fontSize: 9.5, color: '64748B' });
  };

  const addSignBar = (slide) => {
    slide.addTable(
      [['製作（資材）：', '審核（課長/工安）：', '品保確認（QA）：', '核准：']],
      { x: 0.35, y: 6.95, w: 12.63, h: 0.4, fontFace: font, fontSize: 10, color: '334155', border: { pt: 1, color: '94A3B8' }, valign: 'top' }
    );
  };

  const box = (slide, x, y, w, h, text, fill, border, color = 'FFFFFF', shape = pptx.ShapeType.roundRect, fontSize = 10.5) => {
    slide.addText(text, {
      shape,
      x, y, w, h,
      fill: { color: fill },
      line: { color: border, pt: 1.5 },
      color,
      fontFace: font,
      fontSize,
      bold: true,
      align: 'center',
      valign: 'middle',
      margin: 4,
    });
  };

  // 90 度純水平/垂直正交折線（每段嚴格水平或垂直，僅最後一段帶箭頭）
  const orthoArrow = (slide, pts, color = '334155', label = '', lx = null, ly = null, lw = 2.4, dashType = null) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const isLast = i === pts.length - 2;
      const lineOpt = { color, pt: 1.8 };
      if (isLast) lineOpt.endArrowType = 'triangle';
      if (dashType) lineOpt.dashType = dashType;
      slide.addShape(pptx.ShapeType.line, {
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.abs(x2 - x1),
        h: Math.abs(y2 - y1),
        flipH: x2 < x1,
        flipV: y2 < y1,
        line: lineOpt,
      });
    }
    if (label && lx !== null && ly !== null) {
      slide.addText(label, {
        x: lx, y: ly, w: lw, h: 0.24,
        fontFace: font, fontSize: 9.5, bold: true, color, align: 'center',
      });
    }
  };

  // 若目前檢視的是「自訂 OCAP 流程圖」，直接匯出該張自訂流程圖 (Slide 1) ＋ 權責/SLA 稽核表 (Slide 2)
  if (!flowObj.builtin) {
    const sc = pptx.addSlide();
    addHeader(sc, flowObj.title, flowObj.docNo, `適用範圍：${flowObj.scope || '資材課'}${flowObj.note ? ` ｜ 重點提醒：${flowObj.note}` : ''}`);
    const steps = flowObj.steps || [];
    const usableH = 5.75;
    const stepH = Math.min(0.88, usableH / Math.max(steps.length, 1) - 0.24);
    const gap = steps.length > 1 ? (usableH - steps.length * stepH) / (steps.length - 1) : 0;
    const mainX = 1.6;
    const mainW = 4.6;
    const sideX = 7.6;
    const sideW = 4.8;

    steps.forEach((st, i) => {
      const y = 0.96 + i * (stepH + gap);
      const midY = y + stepH / 2;
      if (st.type === 'decision') {
        box(sc, mainX + 0.3, y - 0.04, mainW - 0.6, stepH + 0.08, `${st.title}\n${st.detail || ''}`, 'FFF7ED', 'EA580C', '9A3412', pptx.ShapeType.diamond, 9.5);
        box(sc, sideX, y, sideW, stepH, st.yesBranch || '立即圍堵並通報主管/工安', 'DC2626', '991B1B', 'FFFFFF', pptx.ShapeType.roundRect, 9.5);
        orthoArrow(sc, [[mainX + mainW - 0.3, midY], [sideX, midY]], 'DC2626', '是', mainX + mainW - 0.1, midY - 0.24, 0.9);
        if (i < steps.length - 1) {
          const nextMidY = 0.96 + (i + 1) * (stepH + gap) + stepH / 2;
          orthoArrow(sc, [[sideX + sideW / 2, y + stepH], [sideX + sideW / 2, nextMidY], [mainX + mainW, nextMidY]], 'DC2626', '', null, null, 1, 'dash');
        }
      } else {
        const fill = st.type === 'start' ? '0284C7' : (st.type === 'end' ? '0F172A' : '1E293B');
        box(sc, mainX, y, mainW, stepH, `${st.title}${st.detail ? `\n${st.detail}` : ''}`, fill, '334155', 'FFFFFF', pptx.ShapeType.roundRect, 9.5);
      }
      if (i < steps.length - 1) {
        const nextY = 0.96 + (i + 1) * (stepH + gap);
        orthoArrow(sc, [[mainX + mainW / 2, y + stepH + (st.type === 'decision' ? 0.04 : 0)], [mainX + mainW / 2, nextY - (steps[i + 1].type === 'decision' ? 0.04 : 0)]], '334155', st.type === 'decision' ? '否' : '', mainX + mainW / 2 + 0.08, y + stepH + 0.02, 0.5);
      }
    });
    addSignBar(sc);

    // Slide 2: 權責 / SLA / 品保留存紀錄對照表
    const sc2 = pptx.addSlide();
    addHeader(sc2, `${flowObj.title} — 權責與品保 SLA 對照表`, `${flowObj.docNo} 附表`, '可直接於 PowerPoint 修改權責單位、時限 SLA 或對應表單編號');
    const tRows = [
      [
        { text: '步驟', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
        { text: '作業內容 / 異常判斷', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
        { text: '權責單位', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
        { text: '時限 SLA', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
        { text: '品保應留存紀錄', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      ],
      ...steps.map((st, idx) => [
        { text: `${idx + 1}`, options: { align: 'center', bold: true } },
        { text: `${st.title}${st.detail ? `：${st.detail}` : ''}${st.type === 'decision' && st.yesBranch ? `【是→${st.yesBranch}】` : ''}` },
        { text: st.owner || '現場人員' },
        { text: st.sla || '即時' },
        { text: st.record || 'OCAP 紀錄' },
      ]),
    ];
    sc2.addTable(tRows, { x: 0.35, y: 0.95, w: 12.63, colW: [0.6, 5.43, 2.0, 1.8, 2.8], fontFace: font, fontSize: 9.5, color: '0F172A', border: { pt: 0.75, color: 'CBD5E1' }, valign: 'middle' });
    addSignBar(sc2);

    await pptx.writeFile({ fileName: `${flowObj.docNo}_${flowObj.title.slice(0, 18)}_${today}.pptx` });
    showToast('📊 已下載自訂流程圖可編輯 PPT (.pptx)（含 2 頁原生圖形與 SLA 表）！');
    return;
  }

  // ===== Slide 1: QP-MAT-OCAP-01 資材通用 OCAP 流程圖 =====
  const s1 = pptx.addSlide();
  addHeader(s1, '資材課 異常通報與 OCAP 防呆閉環作業流程圖', 'QP-MAT-OCAP-01', `適用區域：${state.options.areas.join(' · ')} ｜ 所有節點與折線皆為原生可編輯 PowerPoint 圖形`);

  // Swimlanes
  s1.addShape(pptx.ShapeType.roundRect, { x: 0.35, y: 0.86, w: 12.63, h: 1.86, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1', pt: 1 } });
  s1.addText('【階段一】發現與即時圍堵（現場人員 / 領班）', { x: 0.48, y: 0.91, w: 5.5, h: 0.24, fontFace: font, fontSize: 10, bold: true, color: '0369A1' });
  s1.addShape(pptx.ShapeType.roundRect, { x: 0.35, y: 2.9, w: 12.63, h: 1.84, fill: { color: 'FFFBEB' }, line: { color: 'FCD34D', pt: 1 } });
  s1.addText('【階段二】分級通報、隔離與真因拆解（領班 / 課長 / 工安 / 品保）', { x: 0.48, y: 2.95, w: 6.5, h: 0.24, fontFace: font, fontSize: 10, bold: true, color: 'B45309' });
  s1.addShape(pptx.ShapeType.roundRect, { x: 0.35, y: 4.92, w: 12.63, h: 1.9, fill: { color: 'F0FDF4' }, line: { color: '86EFAC', pt: 1 } });
  s1.addText('【階段三】防呆等級把關、結案與 90 天常態追蹤（課長 / 品保稽核）', { x: 0.48, y: 4.97, w: 6.5, h: 0.24, fontFace: font, fontSize: 10, bold: true, color: '15803D' });

  // Stage 1 nodes
  box(s1, 0.55, 1.24, 2.35, 0.92, '1. 發現異常 / 虛驚\n停泵關閥 · 拍照留存 (<3分)', '0284C7', '0369A1', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);
  box(s1, 3.65, 1.16, 2.1, 1.08, '涉及桶裝 HF\n氫氟酸？', 'FEF2F2', 'DC2626', '991B1B', pptx.ShapeType.diamond, 10.5);
  box(s1, 6.65, 1.24, 2.55, 0.92, '【HF】切換桶裝 HF 專屬 OCAP\n(QP-MAT-OCAP-02 應變)', 'DC2626', '991B1B', 'FFFFFF', pptx.ShapeType.roundRect, 10);
  box(s1, 10.05, 1.24, 2.65, 0.92, '2. 圍堵＋30 秒快報\n15 分內立單 (含離線補傳)', '1E293B', '0F172A', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);

  orthoArrow(s1, [[2.9, 1.7], [3.65, 1.7]]);
  orthoArrow(s1, [[5.75, 1.7], [6.65, 1.7]], 'DC2626', '是', 5.75, 1.44, 0.9);
  orthoArrow(s1, [[9.2, 1.7], [10.05, 1.7]]);
  // HF 否：從菱形底部往下 → 往右 → 直角往上接入「2. 圍堵＋30 秒快報」底部
  orthoArrow(s1, [[4.7, 2.24], [4.7, 2.48], [11.1, 2.48], [11.1, 2.16]], '334155', '否（IPA / 回收液 / 包材等）', 6.4, 2.49, 2.8);

  // Stage 2 nodes
  box(s1, 1.2, 3.28, 2.2, 1.1, '屬 L2 / L3\n中重大洩漏？', 'FFF7ED', 'EA580C', '9A3412', pptx.ShapeType.diamond, 10.5);
  box(s1, 4.45, 3.36, 3.15, 0.94, '3A. 通報工安/品保＋隔離 Hold\n1 小時內初報 · 禁止放行產線', 'EA580C', '9A3412', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);
  box(s1, 8.6, 3.36, 4.0, 0.94, '4. 偏離 SOP 真因拆解 (5-Why)\n強制選 6 大現場真因 · 禁只填人員疏忽', '0F172A', '334155', 'FDE68A', pptx.ShapeType.roundRect, 10);

  // 階段一 → 階段二：90° 走泳道間隙 (y=2.81) 轉入 g4 頂部
  orthoArrow(s1, [[11.9, 2.16], [11.9, 2.81], [2.3, 2.81], [2.3, 3.28]]);
  orthoArrow(s1, [[3.4, 3.83], [4.45, 3.83]], 'DC2626', '是 (L2/L3)', 3.35, 3.57, 1.15);
  orthoArrow(s1, [[7.6, 3.83], [8.6, 3.83]]);
  // L0/L1 否：從菱形底部往下 → 往右 → 直角往上接入「4. 偏離 SOP 真因拆解」底部
  orthoArrow(s1, [[2.3, 4.38], [2.3, 4.56], [10.1, 4.56], [10.1, 4.3]], '334155', '否（L0 虛驚 / L1 微滲漏）', 5.0, 4.56, 2.6);

  // Stage 3 nodes
  box(s1, 2.8, 5.28, 2.3, 1.2, '對策達 L2~L4\n有效防呆？', 'ECFDF5', '16A34A', '166534', pptx.ShapeType.diamond, 10.5);
  box(s1, 0.55, 5.42, 1.75, 0.92, '【紅燈】僅 L1 宣導\n品保退回要求升級', 'FEF2F2', 'DC2626', '991B1B', pptx.ShapeType.roundRect, 9.5);
  box(s1, 6.2, 5.36, 3.55, 1.04, '5. 改善佐證拍照＋結案\n系統自動啟動「90 天再發監控」\n同步納入常態儀表板與季年報', '15803D', '14532D', 'FFFFFF', pptx.ShapeType.roundRect, 10);
  box(s1, 10.45, 5.46, 2.25, 0.84, 'OCAP 結案歸檔\n90 天再發自動標記', '0F172A', '334155', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);

  // 階段二 → 階段三：90° 走泳道間隙 (y=4.83) 轉入 g7 頂部
  orthoArrow(s1, [[11.2, 4.3], [11.2, 4.83], [3.95, 4.83], [3.95, 5.28]]);
  orthoArrow(s1, [[2.8, 5.88], [2.3, 5.88]], 'DC2626', '否', 2.25, 5.62, 0.6);
  orthoArrow(s1, [[5.1, 5.88], [6.2, 5.88]], '15803D', '是 (L2~L4)', 5.05, 5.62, 1.2);
  orthoArrow(s1, [[9.75, 5.88], [10.45, 5.88]]);
  addSignBar(s1);

  // ===== Slide 2: QP-MAT-OCAP-02 桶裝 HF 專屬 OCAP 流程圖 =====
  const s2 = pptx.addSlide();
  addHeader(s2, '【HF 專責】桶裝氫氟酸預防與緊急應變 OCAP 流程圖', 'QP-MAT-OCAP-02', '核心禁忌：嚴禁單人操作 · 嚴禁無痛延誤送醫 · 嚴禁使用一般砂土吸附（防劇毒 SiF4）· 空桶視同滿桶', '991B1B');

  box(s2, 0.45, 1.06, 3.25, 1.15, '1. 桶裝 HF 作業前紅線檢核\n雙人 Buddy · 全套耐 HF PPE · 綁帶\n葡萄糖酸鈣未過期 · 洗眼器正常', '0369A1', '0C4A6E', 'FFFFFF', pptx.ShapeType.roundRect, 10);
  box(s2, 4.55, 0.98, 2.55, 1.32, '人員接觸 / 噴濺\n或吸入酸霧？', 'FEF2F2', 'DC2626', '991B1B', pptx.ShapeType.diamond, 10.5);
  box(s2, 8.2, 1.02, 4.55, 1.24, '2A. 黃金 10 秒沖淋 >=15 分鐘\n戴手套塗抹 2.5% 葡萄糖酸鈣凝膠\n立即強制送醫＋隨附 SDS（無痛必送防致命！）', 'B91C1C', '7F1D1D', 'FFFFFF', pptx.ShapeType.roundRect, 10);

  box(s2, 4.45, 2.84, 2.75, 1.32, '破桶漏液 / 鼓脹\n或開蓋白煙？', 'FFF7ED', 'EA580C', '9A3412', pptx.ShapeType.diamond, 10.5);
  box(s2, 8.2, 2.88, 4.55, 1.24, '2B. 上風處警戒 → 耐酸套桶＋中和\n破桶移入 Overpack 套桶 · 耐酸棉＋碳酸鈣\n【嚴禁砂土吸附(防 SiF4)】· 鼓脹桶禁敲擊強開', 'EA580C', '9A3412', 'FFFFFF', pptx.ShapeType.roundRect, 10);
  box(s2, 0.45, 2.92, 3.25, 1.16, '2C. 空桶殘液 / 防溢棧板異常\n著耐 HF PPE 鎖緊桶蓋 · 貼殘液警示\n移回上鎖空桶防溢棧板（以空換滿）', '1E293B', '0F172A', 'FFFFFF', pptx.ShapeType.roundRect, 10);

  box(s2, 3.65, 4.76, 5.9, 1.04, '3. 立單拆解真因 → 強制升級 L3/L4 物理防呆\n防溢推車＋束帶 · Dry-Break 專用牙規 · 10 秒急救紅櫃\n品保 / 工安會簽結案 ＋ 90 天零再發監控', '15803D', '14532D', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);
  box(s2, 4.45, 6.1, 4.3, 0.66, 'HF OCAP 結案歸檔 & 修訂 WI（含演練紀錄）', '0F172A', '334155', 'FFFFFF', pptx.ShapeType.roundRect, 10.5);

  orthoArrow(s2, [[3.7, 1.64], [4.55, 1.64]]);
  orthoArrow(s2, [[7.1, 1.64], [8.2, 1.64]], 'DC2626', '是 (最高緊急)', 7.02, 1.38, 1.25);
  orthoArrow(s2, [[5.82, 2.3], [5.82, 2.84]], '334155', '否', 5.88, 2.46, 0.5);
  orthoArrow(s2, [[7.2, 3.5], [8.2, 3.5]], 'DC2626', '是 (L2/L3)', 7.12, 3.24, 1.15);
  orthoArrow(s2, [[4.45, 3.5], [3.7, 3.5]], '334155', '否 (L0/L1)', 3.62, 3.24, 0.95);
  // 90° 正交匯入「3. 立單拆解真因」左右兩側
  orthoArrow(s2, [[2.08, 4.08], [2.08, 5.28], [3.65, 5.28]]);
  orthoArrow(s2, [[10.48, 4.12], [10.48, 5.28], [9.55, 5.28]]);
  orthoArrow(s2, [[12.75, 1.64], [13.05, 1.64], [13.05, 5.28], [9.55, 5.28]], 'DC2626', '', null, null, 1, 'dash');
  orthoArrow(s2, [[6.6, 5.8], [6.6, 6.1]]);
  addSignBar(s2);

  // ===== Slide 3: 桶裝 HF 預防 OCAP 矩陣表（原生可編輯表格） =====
  const s3 = pptx.addSlide();
  addHeader(s3, '桶裝 HF 預防性 OCAP 情境矩陣（可編輯對照表）', 'QP-MAT-OCAP-02 附表', '可直接修改文字、增補廠內機台編號或負責人後納入 SOP/WI 附件', '0F172A');

  const rows = [
    [
      { text: '編號', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      { text: '等級', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      { text: '作業階段 / 異常觸發條件', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      { text: '立即圍堵行動 (Action)', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      { text: '防呆升級目標 (L3/L4)', options: { bold: true, fill: '1E293B', color: 'FFFFFF' } },
      { text: '絕對禁忌', options: { bold: true, fill: '991B1B', color: 'FFFFFF' } },
    ],
    ...HF_OCAP_MATRIX.map((m) => [
      { text: m.code, options: { bold: true } },
      { text: m.severity, options: { bold: true, align: 'center' } },
      { text: `【${m.stage}】${m.trigger}` },
      { text: m.action },
      { text: m.pokaTarget, options: { color: '166534' } },
      { text: m.forbidden, options: { color: '991B1B' } },
    ]),
  ];
  s3.addTable(rows, {
    x: 0.35, y: 0.92, w: 12.63,
    colW: [1.1, 0.58, 2.85, 2.95, 2.65, 2.5],
    fontFace: font, fontSize: 8.5, color: '0F172A',
    border: { pt: 0.75, color: 'CBD5E1' },
    valign: 'middle',
    autoPage: false,
  });
  addSignBar(s3);

  const fileName = `資材課_OCAP標準流程圖與桶裝HF預防矩陣_${APP_VERSION}_${today}.pptx`;
  await pptx.writeFile({ fileName });
  showToast('📊 已下載可編輯 PowerPoint (.pptx)，共 3 頁原生圖形！');
}

function exportFlowPng() {
  const svgEl = document.getElementById('ocapFlowSvg');
  if (!svgEl) return;
  const meta = FLOW_META[currentFlowKey];
  const xml = new XMLSerializer().serializeToString(svgEl);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = 1060 * scale;
    canvas.height = (currentFlowKey === 'general' ? 640 : 620) * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const a = document.createElement('a');
    a.download = `${meta.docNo}_${currentFlowKey === 'general' ? '資材通用OCAP流程圖' : '桶裝HF專屬OCAP流程圖'}_${getTaiwanNowParts().date}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    showToast('🖼️ 已下載 2x 高解析白底 PNG，可直接交品保！');
  };
  img.src = url;
}

function printFlowQa() {
  const svgEl = document.getElementById('ocapFlowSvg');
  if (!svgEl) return;
  const meta = getCurrentFlowObj();
  const win = window.open('', '_blank');
  if (!win) return showToast('請允許彈出視窗以列印 A4 品保版', '#b45309');
  win.document.write(`<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>${meta.docNo} ${meta.title}</title>
    <style>
      @page { size: A4 landscape; margin: 10mm; }
      body { font-family: "Microsoft JhengHei", sans-serif; margin: 0; color: #0f172a; }
      table.hdr { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 12px; }
      table.hdr td, table.hdr th { border: 1px solid #334155; padding: 5px 8px; }
      .svg-box { text-align: center; }
      .svg-box svg { max-width: 100%; height: auto; }
      table.sig { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
      table.sig td { border: 1px solid #334155; padding: 6px 10px; width: 25%; height: 34px; vertical-align: top; }
    </style></head><body>
    <table class="hdr">
      <tr><th rowspan="2" style="width:22%;font-size:15px;">資材課 OCAP 管制文件</th><th rowspan="2" style="font-size:15px;">${meta.title}</th><td style="width:22%;">文件編號：<strong>${meta.docNo}</strong></td></tr>
      <tr><td>版次：${APP_VERSION} ｜ 日期：${getTaiwanNowParts().date}</td></tr>
    </table>
    <div class="svg-box">${svgEl.outerHTML}</div>
    <table class="sig">
      <tr><td>製作（資材）：</td><td>審核（課長/工安）：</td><td>品保確認（QA）：</td><td>核准：</td></tr>
    </table>
    <script>window.onload = () => setTimeout(() => window.print(), 300);<\/script>
  </body></html>`);
  win.document.close();
}

window.applyHfPreset = function applyHfPreset(idx) {
  const m = HF_OCAP_MATRIX[idx];
  if (!m) return;
  // 確保 HF 物料與對應選項存在
  const hfMat = state.options.materials.find((x) => /hf|氫氟酸/i.test(x)) || 'HF (氫氟酸)';
  state.selectedMaterial = hfMat;
  state.selectedSeverity = m.severity;
  state.selectedContainment = new Set(m.containment);

  document.querySelectorAll('.sev-card').forEach((x) => {
    x.classList.toggle('selected', x.dataset.sev === m.severity);
  });
  renderOptionBindings();

  const sopSel = document.getElementById('sopSelect');
  const hfSop = state.options.sops.find((s) => /hf|氫氟酸/i.test(s));
  if (hfSop) sopSel.value = hfSop;

  const phenSel = document.getElementById('phenomenonSelect');
  if (state.options.phenomena.includes(m.phenomenon)) phenSel.value = m.phenomenon;

  document.getElementById('descInput').value = `[${m.code} ${m.stage}] 觸發狀況：${m.trigger}\n現場處置：`;
  document.getElementById('containmentNote').value = m.action;

  // 切回現場快報頁籤
  document.querySelector('.tab-btn[data-tab="report"]').click();
  showToast(`☢️ 已帶入 ${m.code} 範本，請選擇區域並補充現場細節`, '#0284c7');
};

function exportHfOcapExcel() {
  if (typeof XLSX === 'undefined') return showToast('離線狀態無法載入 XLSX 套件', '#dc2626');
  const rows = HF_OCAP_MATRIX.map((m) => ({
    OCAP編號: m.code,
    建議等級: m.severity,
    作業階段: m.stage,
    對應現象分類: m.phenomenon,
    異常觸發條件: m.trigger,
    立即圍堵與急救行動: m.action,
    防呆升級目標: m.pokaTarget,
    絕對禁忌: m.forbidden,
  }));
  const preRows = HF_PRE_CHECKLIST.map((p) => ({
    防呆項目: p.item,
    導入前落實標準: p.desc,
    目標時點: p.target,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'HF預防性OCAP矩陣');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(preRows), '導入前防呆檢核表');
  XLSX.writeFile(wb, `HF氫氟酸_預防性OCAP標準表_${getTaiwanNowParts().date}.xlsx`);
  showToast('📥 HF 預防 OCAP 表已下載');
}

function fillSelect(id, items, emptyLabel = null) {
  const sel = document.getElementById(id);
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '';
  items.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = v === '' && emptyLabel ? emptyLabel : v;
    sel.appendChild(opt);
  });
  if (items.includes(prev)) sel.value = prev;
}

function promptAddOption(groupKey, label) {
  const val = prompt(`請輸入要新增的「${label}」：`);
  if (!val || !val.trim()) return;
  const next = [...state.options[groupKey], val.trim()];
  if (groupKey === 'areas') state.selectedArea = val.trim();
  if (groupKey === 'materials') state.selectedMaterial = val.trim();
  saveOptionGroup(groupKey, next);
}

function renderOptionsManager() {
  const groups = [
    { key: 'areas', title: '📍 區域 / 作業站清單' },
    { key: 'materials', title: '🧪 物料 / 化學品清單' },
    { key: 'sops', title: '📘 SOP / WI 編號清單' },
    { key: 'phenomena', title: '⚠️ 異常現象分類' },
    { key: 'owners', title: '👤 改善負責人清單' },
  ];
  const grid = document.getElementById('optionsManagerGrid');
  grid.innerHTML = '';
  groups.forEach((g) => {
    const box = document.createElement('div');
    box.className = 'card';
    box.style.marginBottom = '0';
    box.innerHTML = `<h3>${g.title}</h3>`;
    const list = document.createElement('div');
    list.style.display = 'flex';
    list.style.flexDirection = 'column';
    list.style.gap = '6px';

    (state.options[g.key] || []).forEach((item, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;background:#0d1629;padding:6px 10px;border-radius:8px;border:1px solid var(--border);';
      row.innerHTML = `<span style="font-size:13px;">${escapeHtml(item)}</span>`;
      const btns = document.createElement('div');
      btns.style.display = 'flex';
      btns.style.gap = '4px';
      const bRen = document.createElement('button');
      bRen.className = 'btn btn-ghost btn-sm';
      bRen.textContent = '改名';
      bRen.onclick = () => {
        const nv = prompt('修改名稱：', item);
        if (!nv || !nv.trim()) return;
        const arr = [...state.options[g.key]];
        arr[idx] = nv.trim();
        saveOptionGroup(g.key, arr);
      };
      const bDel = document.createElement('button');
      bDel.className = 'btn btn-danger btn-sm';
      bDel.textContent = '刪';
      bDel.onclick = () => {
        if (state.options[g.key].length <= 1) return showToast('至少需保留一項', '#dc2626');
        if (!confirm(`確定移除「${item}」？`)) return;
        const arr = state.options[g.key].filter((_, i) => i !== idx);
        saveOptionGroup(g.key, arr);
      };
      btns.append(bRen, bDel);
      row.appendChild(btns);
      list.appendChild(row);
    });

    const addRow = document.createElement('div');
    addRow.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = '輸入新項目...';
    const bAdd = document.createElement('button');
    bAdd.className = 'btn btn-primary btn-sm';
    bAdd.textContent = '＋新增';
    bAdd.onclick = () => {
      if (!inp.value.trim()) return;
      saveOptionGroup(g.key, [...state.options[g.key], inp.value.trim()]);
      inp.value = '';
    };
    addRow.append(inp, bAdd);
    box.append(list, addRow);
    grid.appendChild(box);
  });
}

// ===== 紀錄列表渲染 =====
function renderRecordsList() {
  const openCnt = state.records.filter((r) => r.status !== 'closed').length;
  document.getElementById('openCountBadge').textContent = openCnt;

  const st = document.getElementById('filterStatus').value;
  const ar = document.getElementById('filterArea').value;
  const sv = document.getElementById('filterSeverity').value;
  const kw = document.getElementById('filterKeyword').value.trim().toLowerCase();

  const filtered = state.records.filter((r) => {
    if (st && r.status !== st) return false;
    if (ar && r.area !== ar) return false;
    if (sv && r.severity !== sv) return false;
    if (kw) {
      const hay = `${r.ocap_no} ${r.area} ${r.material} ${r.sop_ref} ${r.phenomenon} ${r.description} ${r.owner}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const box = document.getElementById('recordsContainer');
  if (!filtered.length) {
    box.innerHTML = `<div style="text-align:center;color:var(--muted);padding:32px;">目前尚無符合條件的 OCAP 紀錄。可先從「⚡ 現場快報」建立第一筆虛驚或異常案件。</div>`;
    return;
  }

  box.innerHTML = '';
  filtered.forEach((r) => {
    const mttd = calcMinutesDiff(r.occurred_at_tw, r.detected_at_tw);
    const mttr = r.closed_at_tw ? calcMinutesDiff(r.detected_at_tw, r.closed_at_tw) : null;
    const stText = r.status === 'closed' ? '🟢 已結案' : (r.status === 'in_progress' ? '🟡 改善中' : '🔴 待處理');
    const isSoftL1 = r.status === 'closed' && r.poka_yoke_level === 'L1';

    const card = document.createElement('div');
    card.className = 'record-card';
    card.innerHTML = `
      <div class="record-top">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <strong>${escapeHtml(r.ocap_no)}</strong>
          <span class="badge b-${r.severity}">${SEV_LABELS[r.severity] || r.severity}</span>
          <span class="badge b-${r.status}">${stText}</span>
          ${r._isRepeat90 ? `<span class="badge b-repeat">🔁 90天再發 (${r._repeatCount90 + 1}次)</span>` : ''}
          ${isSoftL1 ? `<span class="badge b-warn">⚠️ L1 軟對策(易再發)</span>` : ''}
        </div>
        <button class="btn btn-primary btn-sm">✏️ 處置 / 結案</button>
      </div>
      <div class="meta-row">
        <span>📍 ${escapeHtml(r.area)}</span>
        <span>🧪 ${escapeHtml(r.material)}</span>
        <span>🕒 ${escapeHtml(r.occurred_at_tw)} (${escapeHtml(r.shift)})</span>
        <span>⏱️ MTTD: ${formatDuration(mttd)}</span>
        ${mttr !== null ? `<span>🏁 MTTR: ${formatDuration(mttr)}</span>` : ''}
        ${r.owner ? `<span>👤 ${escapeHtml(r.owner)}</span>` : ''}
        ${r.due_date ? `<span>📅 期限 ${escapeHtml(r.due_date)}</span>` : ''}
      </div>
      <div style="font-size:13px;margin:6px 0;">
        <strong style="color:#7dd3fc;">[${escapeHtml(r.phenomenon)}]</strong>
        ${r.sop_ref ? `<span style="color:#cbd5e1;">(${escapeHtml(r.sop_ref)})</span> ` : ''}
        ${escapeHtml(r.description)}
      </div>
      ${r.root_causes?.length ? `<div style="font-size:12px;color:#fca5a5;">🔎 偏離真因：${escapeHtml(r.root_causes.join('、'))}</div>` : ''}
      ${r.capa_action ? `<div style="font-size:12px;color:#86efac;margin-top:4px;">🛡️ ${escapeHtml(POKA_LABELS[r.poka_yoke_level] || '')}：${escapeHtml(r.capa_action)}</div>` : ''}
    `;
    card.querySelector('button').onclick = () => openEditModal(r);
    box.appendChild(card);
  });
}

// ===== 常態化分析儀表板 =====
function renderDashboard() {
  const rangeVal = document.getElementById('dashRange').value;
  const areaVal = document.getElementById('dashArea').value;
  const nowMs = Date.now();
  const cutoffMs = rangeVal === 'all' ? 0 : nowMs - parseInt(rangeVal, 10) * 86400000;

  const list = state.records.filter((r) => {
    if (areaVal && r.area !== areaVal) return false;
    if (cutoffMs > 0) {
      const ms = parseTaipeiMs(r.occurred_at_tw);
      if (!isNaN(ms) && ms < cutoffMs) return false;
    }
    return true;
  });

  const total = list.length;
  const highRisk = list.filter((r) => r.severity === 'L2' || r.severity === 'L3').length;
  const closed = list.filter((r) => r.status === 'closed');
  const closeRate = total ? Math.round((closed.length / total) * 100) : 0;
  const repeatCnt = list.filter((r) => r._isRepeat90).length;
  const repeatRate = total ? Math.round((repeatCnt / total) * 100) : 0;
  const softL1Cnt = closed.filter((r) => r.poka_yoke_level === 'L1').length;
  const softL1Rate = closed.length ? Math.round((softL1Cnt / closed.length) * 100) : 0;

  const mttds = list.map((r) => calcMinutesDiff(r.occurred_at_tw, r.detected_at_tw)).filter((v) => v !== null);
  const avgMttd = mttds.length ? Math.round(mttds.reduce((a, b) => a + b, 0) / mttds.length) : null;
  const mttrs = closed.map((r) => calcMinutesDiff(r.detected_at_tw, r.closed_at_tw)).filter((v) => v !== null);
  const avgMttr = mttrs.length ? Math.round(mttrs.reduce((a, b) => a + b, 0) / mttrs.length) : null;

  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi"><div class="label">期間總通報數</div><div class="val">${total}</div><div class="sub">L0 虛驚 ${list.filter((r) => r.severity === 'L0').length} 筆</div></div>
    <div class="kpi ${highRisk > 0 ? 'alert' : 'good'}"><div class="label">高風險洩漏 (L2/L3)</div><div class="val">${highRisk}</div><div class="sub">L1 微滲漏 ${list.filter((r) => r.severity === 'L1').length} 筆</div></div>
    <div class="kpi ${closeRate >= 80 ? 'good' : ''}"><div class="label">結案率</div><div class="val">${closeRate}%</div><div class="sub">已結 ${closed.length} / 總 ${total}</div></div>
    <div class="kpi"><div class="label">平均 MTTD / MTTR</div><div class="val" style="font-size:18px;">${formatDuration(avgMttd)} / ${formatDuration(avgMttr)}</div><div class="sub">發現延遲 / 處置耗時</div></div>
    <div class="kpi ${repeatRate >= 20 ? 'alert' : 'good'}"><div class="label">90 天再發率</div><div class="val">${repeatRate}%</div><div class="sub">再發案件 ${repeatCnt} 筆</div></div>
    <div class="kpi ${softL1Rate >= 30 ? 'alert' : 'good'}"><div class="label">L1 軟對策佔比</div><div class="val">${softL1Rate}%</div><div class="sub">${softL1Rate >= 30 ? '⚠️ 偏高！應升級 L2~L4 防呆' : '防呆結構健康'}</div></div>
  `;

  if (typeof Chart !== 'undefined') {
    drawIcebergChart(list);
    drawRootCauseChart(list);
    drawPokaChart(closed);
    drawAreaShiftChart(list);
  }
  drawHeatmap(list);
  drawAgingTable(list);
}

function resetChart(key) {
  if (state.charts[key]) { state.charts[key].destroy(); delete state.charts[key]; }
}

function drawIcebergChart(list) {
  resetChart('iceberg');
  const months = [...new Set(list.map((r) => (r.record_date_tw || '').slice(0, 7)).filter(Boolean))].sort();
  if (!months.length) months.push(getTaiwanNowParts().date.slice(0, 7));
  const series = (sevList) => months.map((m) => list.filter((r) => (r.record_date_tw || '').startsWith(m) && sevList.includes(r.severity)).length);

  state.charts.iceberg = new Chart(document.getElementById('chartIceberg'), {
    type: 'bar',
    data: {
      labels: months,
      datasets: [
        { label: 'L0 虛驚/SOP偏離', data: series(['L0']), backgroundColor: '#38bdf8' },
        { label: 'L1 微量滲漏', data: series(['L1']), backgroundColor: '#f59e0b' },
        { label: 'L2/L3 中重大洩漏', data: series(['L2', 'L3']), backgroundColor: '#ef4444' },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      scales: { x: { stacked: true, ticks: { color: '#94a3b8' } }, y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, color: '#94a3b8' } } },
      plugins: { legend: { labels: { color: '#e2e8f0' } } },
    },
  });
}

function drawRootCauseChart(list) {
  resetChart('root');
  const counts = {};
  ROOT_CAUSE_ITEMS.forEach((k) => { counts[k] = 0; });
  list.forEach((r) => (r.root_causes || []).forEach((c) => { counts[c] = (counts[c] || 0) + 1; }));
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  state.charts.root = new Chart(document.getElementById('chartRootCause'), {
    type: 'bar',
    data: {
      labels: entries.map((e) => e[0]),
      datasets: [{ label: '出現次數', data: entries.map((e) => e[1]), backgroundColor: '#f87171' }],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      scales: { x: { beginAtZero: true, ticks: { stepSize: 1, color: '#94a3b8' } }, y: { ticks: { color: '#e2e8f0', font: { size: 11 } } } },
      plugins: { legend: { display: false } },
    },
  });
}

function drawPokaChart(closed) {
  resetChart('poka');
  const keys = ['L1', 'L2', 'L3', 'L4'];
  const counts = keys.map((k) => closed.filter((r) => r.poka_yoke_level === k).length);
  state.charts.poka = new Chart(document.getElementById('chartPokaYoke'), {
    type: 'doughnut',
    data: {
      labels: keys.map((k) => POKA_LABELS[k]),
      datasets: [{ data: counts, backgroundColor: ['#ef4444', '#f59e0b', '#38bdf8', '#22c55e'] }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'right', labels: { color: '#e2e8f0', font: { size: 11 } } } },
    },
  });
}

function drawAreaShiftChart(list) {
  resetChart('areaShift');
  const areas = state.options.areas;
  const shifts = ['日班', '中班', '夜班', '假日班'];
  const colors = ['#38bdf8', '#a78bfa', '#f97316', '#22c55e'];
  state.charts.areaShift = new Chart(document.getElementById('chartAreaShift'), {
    type: 'bar',
    data: {
      labels: areas,
      datasets: shifts.map((s, i) => ({
        label: s,
        data: areas.map((a) => list.filter((r) => r.area === a && r.shift === s).length),
        backgroundColor: colors[i],
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      scales: { x: { stacked: true, ticks: { color: '#e2e8f0' } }, y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, color: '#94a3b8' } } },
      plugins: { legend: { labels: { color: '#e2e8f0' } } },
    },
  });
}

function drawHeatmap(list) {
  const areas = state.options.areas;
  const phens = [...new Set(list.map((r) => r.phenomenon).filter(Boolean))];
  const box = document.getElementById('heatmapContainer');
  if (!phens.length) {
    box.innerHTML = '<div style="color:var(--muted);padding:12px;">尚無資料可繪製熱點矩陣</div>';
    return;
  }
  let maxVal = 1;
  const matrix = {};
  areas.forEach((a) => {
    matrix[a] = {};
    phens.forEach((p) => {
      const c = list.filter((r) => r.area === a && r.phenomenon === p).length;
      matrix[a][p] = c;
      if (c > maxVal) maxVal = c;
    });
  });

  let html = `<table><thead><tr><th>區域 \\ 異常現象</th>${phens.map((p) => `<th>${escapeHtml(p)}</th>`).join('')}<th>合計</th></tr></thead><tbody>`;
  areas.forEach((a) => {
    let rowSum = 0;
    html += `<tr><th>${escapeHtml(a)}</th>`;
    phens.forEach((p) => {
      const c = matrix[a][p];
      rowSum += c;
      const alpha = c === 0 ? 0 : Math.min(0.18 + (c / maxVal) * 0.65, 0.85);
      html += `<td class="heat-cell" style="background:rgba(239,68,68,${alpha.toFixed(2)});">${c || '—'}</td>`;
    });
    html += `<td class="heat-cell"><strong>${rowSum}</strong></td></tr>`;
  });
  html += '</tbody></table>';
  box.innerHTML = html;
}

function drawAgingTable(list) {
  const openList = list.filter((r) => r.status !== 'closed');
  const box = document.getElementById('agingContainer');
  if (!openList.length) {
    box.innerHTML = '<div style="color:#86efac;padding:12px;">✅ 目前無未結案 OCAP！</div>';
    return;
  }
  const todayStr = getTaiwanNowParts().date;
  const todayMs = parseTaipeiMs(todayStr);
  let html = `<table><thead><tr><th>單號</th><th>等級</th><th>區域 / 現象</th><th>負責人</th><th>預計完成日</th><th>狀態 / 逾期</th></tr></thead><tbody>`;
  openList.forEach((r) => {
    const dueMs = r.due_date ? parseTaipeiMs(r.due_date) : NaN;
    const overdueDays = !isNaN(dueMs) && todayMs > dueMs ? Math.floor((todayMs - dueMs) / 86400000) : 0;
    html += `<tr>
      <td>${escapeHtml(r.ocap_no)}</td>
      <td><span class="badge b-${r.severity}">${r.severity}</span></td>
      <td>${escapeHtml(r.area)} · ${escapeHtml(r.phenomenon)}</td>
      <td>${escapeHtml(r.owner || '未指派')}</td>
      <td>${escapeHtml(r.due_date || '未定')}</td>
      <td>${overdueDays > 0 ? `<span class="badge b-warn">逾期 ${overdueDays} 天</span>` : (r.status === 'in_progress' ? '改善中' : '待處理')}</td>
    </tr>`;
  });
  html += '</tbody></table>';
  box.innerHTML = html;
}

// ===== Excel 雙分頁匯出 =====
function exportExcel() {
  if (typeof XLSX === 'undefined') return showToast('離線狀態無法載入 XLSX 套件', '#dc2626');
  const detailRows = state.records.map((r) => ({
    OCAP單號: r.ocap_no,
    發生時間: r.occurred_at_tw,
    發現時間: r.detected_at_tw,
    'MTTD(分)': calcMinutesDiff(r.occurred_at_tw, r.detected_at_tw) ?? '',
    結案時間: r.closed_at_tw,
    'MTTR(分)': r.closed_at_tw ? (calcMinutesDiff(r.detected_at_tw, r.closed_at_tw) ?? '') : '',
    等級: SEV_LABELS[r.severity] || r.severity,
    區域: r.area,
    物料: r.material,
    班別: r.shift,
    對應SOP: r.sop_ref,
    現象分類: r.phenomenon,
    事件描述: r.description,
    即時圍堵: (r.containment || []).join('、'),
    偏離SOP真因: (r.root_causes || []).join('、'),
    根因補充: r.root_cause_detail,
    防呆等級: POKA_LABELS[r.poka_yoke_level] || '',
    永久對策: r.capa_action,
    負責人: r.owner,
    期限: r.due_date,
    狀態: r.status,
    '90天再發': r._isRepeat90 ? '是' : '否',
    通報人: r.reporter,
  }));

  const summaryRows = state.options.areas.map((a) => {
    const sub = state.records.filter((r) => r.area === a);
    const closed = sub.filter((r) => r.status === 'closed');
    return {
      區域: a,
      總件數: sub.length,
      L0虛驚: sub.filter((r) => r.severity === 'L0').length,
      L1微滲漏: sub.filter((r) => r.severity === 'L1').length,
      L2中度洩漏: sub.filter((r) => r.severity === 'L2').length,
      L3重大洩漏: sub.filter((r) => r.severity === 'L3').length,
      已結案: closed.length,
      L1軟對策件數: closed.filter((r) => r.poka_yoke_level === 'L1').length,
      '90天再發件數': sub.filter((r) => r._isRepeat90).length,
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'OCAP明細');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), '區域常態彙總');
  XLSX.writeFile(wb, `資材OCAP分析報表_${getTaiwanNowParts().date}.xlsx`);
  showToast('📥 Excel 報表已下載');
}

// ===== 編輯 / 結案 Modal =====
function openEditModal(rec) {
  state.editingRecord = rec;
  state.modalRoots = new Set(rec.root_causes || []);
  state.modalClosePhoto = rec.close_photo || '';

  document.getElementById('modalTitle').textContent = `處置與結案：${rec.ocap_no}`;
  document.getElementById('modalMeta').innerHTML = `
    <span class="badge b-${rec.severity}">${SEV_LABELS[rec.severity]}</span>
    <span>📍 ${escapeHtml(rec.area)}</span>
    <span>🧪 ${escapeHtml(rec.material)}</span>
    <span>🕒 ${escapeHtml(rec.occurred_at_tw)}</span>
  `;
  document.getElementById('modalDesc').textContent = `[${rec.phenomenon}] ${rec.sop_ref ? `(${rec.sop_ref}) ` : ''}${rec.description}`;

  const pBox = document.getElementById('modalPhotos');
  pBox.innerHTML = (rec.photos || []).map((src) => `<div class="photo-item"><img src="${src}" onclick="window.open(this.src)" /></div>`).join('');

  document.getElementById('mStatus').value = rec.status;
  document.getElementById('mRootDetail').value = rec.root_cause_detail || '';
  document.getElementById('mPokaLevel').value = rec.poka_yoke_level || '';
  document.getElementById('mCapaAction').value = rec.capa_action || '';
  document.getElementById('mOwner').value = rec.owner || '';
  document.getElementById('mDueDate').value = rec.due_date || '';
  renderModalRootChips();
  renderModalClosePhoto();
  document.getElementById('editModal').classList.add('open');
}

function renderModalRootChips() {
  const box = document.getElementById('mRootCauseChips');
  box.innerHTML = '';
  ROOT_CAUSE_ITEMS.forEach((rc) => {
    const el = document.createElement('span');
    el.className = `chip danger-chip ${state.modalRoots.has(rc) ? 'selected' : ''}`;
    el.textContent = rc;
    el.onclick = () => {
      if (state.modalRoots.has(rc)) state.modalRoots.delete(rc);
      else state.modalRoots.add(rc);
      renderModalRootChips();
    };
    box.appendChild(el);
  });
}

function renderModalClosePhoto() {
  const box = document.getElementById('mClosePhotoPreview');
  box.innerHTML = state.modalClosePhoto
    ? `<div class="photo-item"><img src="${state.modalClosePhoto}" /><button type="button" class="photo-del" onclick="state.modalClosePhoto='';renderModalClosePhoto();">×</button></div>`
    : '';
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

// ===== 初始化與事件綁定 =====
function setDefaultTimes() {
  const tw = getTaiwanNowParts();
  document.getElementById('occurredAt').value = tw.inputVal;
  document.getElementById('detectedAt').value = tw.inputVal;
}

function renderFormPhotos() {
  const box = document.getElementById('photoPreview');
  box.innerHTML = '';
  state.formPhotos.forEach((src, i) => {
    const div = document.createElement('div');
    div.className = 'photo-item';
    div.innerHTML = `<img src="${src}" /><button type="button" class="photo-del">×</button>`;
    div.querySelector('button').onclick = () => { state.formPhotos.splice(i, 1); renderFormPhotos(); };
    box.appendChild(div);
  });
}

function initEvents() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      if (btn.dataset.tab === 'dashboard') renderDashboard();
    };
  });

  // Severity cards
  document.querySelectorAll('.sev-card').forEach((c) => {
    c.onclick = () => {
      document.querySelectorAll('.sev-card').forEach((x) => x.classList.remove('selected'));
      c.classList.add('selected');
      state.selectedSeverity = c.dataset.sev;
    };
  });

  document.querySelectorAll('[data-quick-add]').forEach((b) => {
    b.onclick = () => promptAddOption(b.dataset.quickAdd, b.dataset.quickAdd === 'sops' ? 'SOP/WI 編號' : '異常現象');
  });

  document.getElementById('btnFillNow').onclick = setDefaultTimes;
  document.getElementById('btnResetForm').onclick = () => {
    document.getElementById('ocapForm').reset();
    state.selectedContainment.clear();
    state.selectedReportRoots.clear();
    state.formPhotos = [];
    setDefaultTimes();
    renderOptionBindings();
    renderFormPhotos();
  };

  // Photos
  document.getElementById('photoInput').onchange = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 4 - state.formPhotos.length);
    for (const f of files) {
      state.formPhotos.push(await compressImage(f));
    }
    e.target.value = '';
    renderFormPhotos();
  };
  document.getElementById('mClosePhotoInput').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (f) state.modalClosePhoto = await compressImage(f);
    e.target.value = '';
    renderModalClosePhoto();
  };

  // Voice input (zh-TW)
  document.getElementById('btnVoiceInput').onclick = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return showToast('此瀏覽器不支援語音輸入', '#b45309');
    const rec = new SR();
    rec.lang = 'zh-TW';
    rec.onresult = (e) => {
      const txt = e.results[0][0].transcript;
      const area = document.getElementById('descInput');
      area.value = area.value ? `${area.value} ${txt}` : txt;
      showToast('🎤 語音已轉入描述');
    };
    rec.start();
    showToast('🎤 請開始說話...', '#0284c7');
  };

  // Submit OCAP
  document.getElementById('ocapForm').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      client_uid: uid(),
      reporter: document.getElementById('reporterInput').value.trim() || 'shihwei',
      occurred_at_tw: document.getElementById('occurredAt').value.replace('T', ' '),
      detected_at_tw: document.getElementById('detectedAt').value.replace('T', ' '),
      area: state.selectedArea,
      material: state.selectedMaterial,
      shift: document.getElementById('shiftSelect').value,
      severity: state.selectedSeverity,
      sop_ref: document.getElementById('sopSelect').value,
      phenomenon: document.getElementById('phenomenonSelect').value,
      description: document.getElementById('descInput').value.trim(),
      containment: Array.from(state.selectedContainment),
      containment_note: document.getElementById('containmentNote').value.trim(),
      root_causes: Array.from(state.selectedReportRoots),
      owner: document.getElementById('reportOwnerSelect').value,
      due_date: document.getElementById('reportDueDate').value,
      photos: state.formPhotos,
    };

    try {
      const resp = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || '提交失敗');
      showToast(`✅ 已立單 ${data.record.ocap_no}`);
      document.getElementById('btnResetForm').click();
      await loadRecords();
    } catch (err) {
      // 離線暫存佇列
      const q = getQueue();
      q.push({ method: 'POST', payload, queuedAt: Date.now() });
      setQueue(q);
      // 樂觀寫入本機快取讓使用者立即看到
      const localRec = {
        ...payload,
        id: -Date.now(),
        ocap_no: `OFFLINE-${String(q.length).padStart(3, '0')}`,
        status: 'open',
        record_date_tw: payload.occurred_at_tw.slice(0, 10),
      };
      state.records.unshift(localRec);
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state.records));
      renderRecordsList();
      renderDashboard();
      showToast('🟠 目前離線，已暫存至本機佇列，連網後將自動補傳', '#b45309');
      document.getElementById('btnResetForm').click();
    }
  };

  // Filters & Dashboard
  ['filterStatus', 'filterArea', 'filterSeverity'].forEach((id) => {
    document.getElementById(id).onchange = renderRecordsList;
  });
  document.getElementById('filterKeyword').oninput = renderRecordsList;
  document.getElementById('dashRange').onchange = renderDashboard;
  document.getElementById('dashArea').onchange = renderDashboard;
  document.getElementById('btnRefreshList').onclick = loadRecords;
  document.getElementById('btnExportExcel').onclick = exportExcel;
  document.getElementById('btnExportExcelTop').onclick = exportExcel;
  const btnHfExp = document.getElementById('btnExportHfOcap');
  if (btnHfExp) btnHfExp.onclick = exportHfOcapExcel;
  const btnNewFlow = document.getElementById('btnNewFlow');
  const btnEditFlow = document.getElementById('btnEditCurrentFlow');
  const btnDelFlow = document.getElementById('btnDeleteCurrentFlow');
  const btnFPptx = document.getElementById('btnExportFlowPptx');
  const btnFD = document.getElementById('btnExportFlowDrawio');
  const btnFS = document.getElementById('btnExportFlowSvg');
  const btnFM = document.getElementById('btnExportFlowMmd');
  const btnFQ = document.getElementById('btnPrintFlowQa');
  if (btnNewFlow) btnNewFlow.onclick = () => openFlowBuilder(null);
  if (btnEditFlow) btnEditFlow.onclick = () => {
    const f = state.customFlows.find((x) => x.id === currentFlowKey);
    if (f) openFlowBuilder(f);
  };
  if (btnDelFlow) btnDelFlow.onclick = async () => {
    const f = state.customFlows.find((x) => x.id === currentFlowKey);
    if (!f || !confirm(`確定刪除自訂流程圖「${f.docNo} ${f.title}」？`)) return;
    state.customFlows = state.customFlows.filter((x) => x.id !== f.id);
    currentFlowKey = 'general';
    renderFlowchart('general');
    await saveCustomFlowsToCloud();
  };
  if (btnFPptx) btnFPptx.onclick = exportFlowPptx;
  if (btnFD) btnFD.onclick = exportFlowDrawio;
  if (btnFS) btnFS.onclick = exportFlowSvg;
  if (btnFM) btnFM.onclick = exportFlowMmd;
  if (btnFQ) btnFQ.onclick = printFlowQa;

  // Flow Builder Modal events
  const closeFb = () => document.getElementById('flowBuilderModal').classList.remove('open');
  document.getElementById('btnCloseFbModal').onclick = closeFb;
  document.getElementById('btnCancelFbModal').onclick = closeFb;
  document.getElementById('btnFbAddAction').onclick = () => {
    const pos = Math.max(1, state.fbSteps.length - 1);
    state.fbSteps.splice(pos, 0, { type: 'action', title: '新執行步驟', detail: '', owner: '現場人員', sla: '15 分鐘內', record: 'OCAP 紀錄' });
    renderFbSteps();
  };
  document.getElementById('btnFbAddDecision').onclick = () => {
    const pos = Math.max(1, state.fbSteps.length - 1);
    state.fbSteps.splice(pos, 0, { type: 'decision', title: '異常判斷條件？', detail: '', yesBranch: '立即停止作業並通報主管/工安', owner: '領班 / 課長', sla: '即時判斷', record: '異常通報紀錄' });
    renderFbSteps();
  };
  document.getElementById('btnSaveFbModal').onclick = async () => {
    const docNo = document.getElementById('fbDocNo').value.trim();
    const title = document.getElementById('fbTitle').value.trim();
    if (!docNo || !title) return showToast('請填寫「文件編號」與「流程圖標題」', '#dc2626');
    const obj = {
      id: state.editingFlowId || `flow-${Date.now()}`,
      docNo,
      title,
      scope: document.getElementById('fbScope').value.trim(),
      note: document.getElementById('fbNote').value.trim(),
      steps: state.fbSteps,
      updatedAt: getTaiwanNowParts().full,
    };
    if (state.editingFlowId) {
      const idx = state.customFlows.findIndex((x) => x.id === state.editingFlowId);
      if (idx >= 0) state.customFlows[idx] = obj;
      else state.customFlows.push(obj);
    } else {
      state.customFlows.push(obj);
    }
    closeFb();
    renderFlowchart(obj.id);
    await saveCustomFlowsToCloud();
  };
  document.getElementById('queueBadge').onclick = flushOfflineQueue;

  // Modal
  const closeModal = () => document.getElementById('editModal').classList.remove('open');
  document.getElementById('btnCloseModal').onclick = closeModal;
  document.getElementById('btnCancelModal').onclick = closeModal;

  document.getElementById('btnSaveModal').onclick = async () => {
    const rec = state.editingRecord;
    if (!rec) return;
    const status = document.getElementById('mStatus').value;
    const rootCauses = Array.from(state.modalRoots);
    const poka = document.getElementById('mPokaLevel').value;
    const capa = document.getElementById('mCapaAction').value.trim();

    if (status === 'closed') {
      if (!rootCauses.length) return showToast('結案前請至少勾選一項「偏離 SOP 真因」', '#dc2626');
      if (!poka) return showToast('結案前請選擇「防呆等級 (L1~L4)」', '#dc2626');
      if (!capa) return showToast('結案前請填寫「永久改善對策」', '#dc2626');
    }

    const payload = {
      id: rec.id,
      status,
      root_causes: rootCauses,
      root_cause_detail: document.getElementById('mRootDetail').value.trim(),
      poka_yoke_level: poka,
      capa_action: capa,
      owner: document.getElementById('mOwner').value,
      due_date: document.getElementById('mDueDate').value,
      close_photo: state.modalClosePhoto,
    };

    try {
      const resp = await fetch('/api/records', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || '更新失敗');
      showToast(`✅ ${rec.ocap_no} 已更新`);
      closeModal();
      await loadRecords();
    } catch (err) {
      showToast(`更新失敗：${err.message}`, '#dc2626');
    }
  };

  document.getElementById('btnDeleteRecord').onclick = async () => {
    const rec = state.editingRecord;
    if (!rec || !confirm(`確定永久刪除 ${rec.ocap_no}？`)) return;
    try {
      const resp = await fetch(`/api/records?id=${encodeURIComponent(rec.id)}`, { method: 'DELETE' });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || '刪除失敗');
      showToast('🗑️ 已刪除紀錄');
      closeModal();
      await loadRecords();
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, '#dc2626');
    }
  };

  // Online auto sync
  window.addEventListener('online', () => { checkHealth(); flushOfflineQueue(); });
  window.addEventListener('offline', () => { checkHealth(); });
  setInterval(flushOfflineQueue, 30000);
}

// ===== PWA 安裝與新版本更新橫幅 =====
function initPwa() {
  const banner = document.getElementById('pwa-install-banner');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredPrompt = e;
    if (sessionStorage.getItem('ocap_pwa_dismissed') !== '1') {
      banner.style.display = 'flex';
    }
  });
  document.getElementById('btnPwaInstall').onclick = async () => {
    if (!state.deferredPrompt) return;
    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    banner.style.display = 'none';
  };
  document.getElementById('btnPwaDismiss').onclick = () => {
    sessionStorage.setItem('ocap_pwa_dismissed', '1');
    banner.style.display = 'none';
  };

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
      reg.onupdatefound = () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.onstatechange = () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            const ub = document.getElementById('updateBanner');
            ub.style.display = 'flex';
            ub.onclick = () => window.location.reload(true);
          }
        };
      };
    }).catch(() => {});
  }
}

// ===== 啟動 =====
(async function boot() {
  setDefaultTimes();
  setInterval(() => {
    document.getElementById('twClock').textContent = `🇹🇼 ${getTaiwanNowParts().full}`;
  }, 1000);
  document.getElementById('twClock').textContent = `🇹🇼 ${getTaiwanNowParts().full}`;

  initEvents();
  initPwa();
  renderFlowchart('general');
  renderHfMatrix();
  renderQueueBadge();
  await checkHealth();
  await loadOptions();
  await loadCustomFlows();
  await loadRecords();
  await flushOfflineQueue();
})();
