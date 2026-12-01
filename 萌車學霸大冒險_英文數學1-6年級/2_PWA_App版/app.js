// 萌車學霸大冒險主控台 (1–6年級 英文×數學 + 雙人PK + AI出題 + Cloudflare D1)
(() => {
  'use strict';

  const LS = {
    stars: 'chibi_stars',
    car: 'chibi_car',
    theme: 'chibi_theme',
    nitro: 'chibi_nitro',
    unlocked: 'chibi_unlocked',
    fontSize: 'chibi_fontsize',
    studentName: 'chibi_student_name',
    className: 'chibi_class_name',
    mistakes: 'chibi_mistakes_v1',
    profiles: 'chibi_profiles_v1',
    activeProfile: 'chibi_active_profile_v1',
    customCars: 'chibi_custom_cars_v1'
  };

  const state = {
    subject: 'en',
    grade: 3,
    semester: 1,
    unitId: 'unit3_stationery',
    stars: Number(localStorage.getItem(LS.stars) || 20),
    carId: localStorage.getItem(LS.car) || 'orange-turbo',
    themeId: localStorage.getItem(LS.theme) || 'meadow',
    nitroId: localStorage.getItem(LS.nitro) || 'fire',
    unlocked: JSON.parse(localStorage.getItem(LS.unlocked) || '["orange-turbo","meadow","fire"]'),
    customCars: JSON.parse(localStorage.getItem(LS.customCars) || '[]'),
    speechSlow: false,
    sfxOn: true,
    voices: [],
    currentStudyItems: [],
    // 賽車狀態
    raceQuestions: [],
    raceIdx: 0,
    raceCorrect: 0,
    raceStreak: 0,
    raceDiff: 'normal', // easy | normal | hard
    raceLocked: false,
    // 模擬考狀態
    examQuestions: [],
    examIdx: 0,
    examScore: 0,
    examActive: false,
    // 雙人 PK 狀態
    pkQuestions: [],
    pkIdx: 0,
    pkP1: 0,
    pkP2: 0,
    pkLocked: false,
    pkTarget: 8,
    pkFlipped: true
  };

  const $ = id => document.getElementById(id);
  const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }
  window.showChibiToast = showToast;

  function showStreakBanner(streak) {
    const el = $('streak-toast-banner');
    if (streak < 3) { el.classList.add('hidden'); return; }
    el.textContent = `🔥 連勝 ${streak} 題！萌車氮氣全開！`;
    el.classList.remove('hidden');
    clearTimeout(showStreakBanner._t);
    showStreakBanner._t = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function playSfx(type) {
    if (!state.sfxOn) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'ok') {
        osc.frequency.setValueAtTime(523, ctx.currentTime);
        osc.frequency.setValueAtTime(784, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(210, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      }
    } catch {}
  }

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    state.voices = window.speechSynthesis.getVoices();
  }

  function speak(text, lang = 'en-US') {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    if (!state.voices || state.voices.length === 0) {
      state.voices = window.speechSynthesis.getVoices();
    }
    const u = new SpeechSynthesisUtterance(text);
    const targetLang = String(lang).toLowerCase().startsWith('zh') ? 'zh-TW' : 'en-US';
    u.lang = targetLang;
    u.rate = state.speechSlow ? 0.72 : 0.98;

    if (state.voices.length > 0) {
      let match = null;
      if (targetLang === 'zh-TW') {
        // 嚴格鎖定台灣國語 (zh-TW)，排除 zh-CN / zh-HK / 普通話
        const twVoices = state.voices.filter(v => {
          const l = (v.lang || '').toLowerCase().replace('_', '-');
          const n = v.name || '';
          if (l.includes('zh-cn') || l.includes('zh-hk') || /普通话|普通話|cantonese|huihui|kangkang|yaoyao/i.test(n)) {
            return false;
          }
          return l === 'zh-tw' || l.startsWith('zh-tw-') || /taiwan|臺灣|台灣|國語|hsiaochen|yunjhe|meijia|hanhan|zhiwei/i.test(n);
        });
        match = twVoices.find(v => /hsiaochen|yunjhe|google 國語|meijia|natural/i.test(v.name || '')) || twVoices[0] || null;
      } else {
        // 嚴格優先美式自然英語 (en-US)
        const usVoices = state.voices.filter(v => {
          const l = (v.lang || '').toLowerCase().replace('_', '-');
          return l === 'en-us' || l.startsWith('en-us-');
        });
        match = usVoices.find(v => /google us|aria|jenny|samantha|natural|zira|david/i.test(v.name || ''))
          || usVoices[0]
          || state.voices.find(v => (v.lang || '').toLowerCase().startsWith('en'));
      }
      if (match) u.voice = match;
    }
    if (window.BGMEngine) {
      window.BGMEngine.duck(true);
      u.onend = () => window.BGMEngine.duck(false);
      u.onerror = () => window.BGMEngine.duck(false);
    }
    window.speechSynthesis.speak(u);
  }

  function addStars(n) {
    state.stars = Math.max(0, state.stars + n);
    localStorage.setItem(LS.stars, String(state.stars));
    $('starCount').textContent = state.stars;
    saveActiveProfileSnapshot();
  }

  // ===== 多學生報到與帳號切換系統 =====
  function loadProfiles() {
    try { return JSON.parse(localStorage.getItem(LS.profiles) || '{}'); } catch { return {}; }
  }

  function saveProfiles(map) {
    localStorage.setItem(LS.profiles, JSON.stringify(map));
  }

  function getActiveProfileKey() {
    return localStorage.getItem(LS.activeProfile) || '';
  }

  function saveActiveProfileSnapshot() {
    const name = (localStorage.getItem(LS.studentName) || '').trim();
    if (!name) return;
    const cls = (localStorage.getItem(LS.className) || '').trim();
    const key = `${cls}|${name}`;
    const map = loadProfiles();
    map[key] = {
      key,
      name,
      className: cls,
      stars: state.stars,
      carId: state.carId,
      themeId: state.themeId,
      nitroId: state.nitroId,
      unlocked: state.unlocked,
      customCars: state.customCars,
      mistakes: loadMistakes(),
      updatedAt: Date.now()
    };
    saveProfiles(map);
    localStorage.setItem(LS.activeProfile, key);
  }

  function switchToProfile(name, className) {
    const cleanName = (name || '').trim();
    const cleanCls = (className || '').trim();
    if (!cleanName) return;

    saveActiveProfileSnapshot();
    const key = `${cleanCls}|${cleanName}`;
    const map = loadProfiles();
    const existing = map[key];

    localStorage.setItem(LS.studentName, cleanName);
    localStorage.setItem(LS.className, cleanCls);
    localStorage.setItem(LS.activeProfile, key);

    if (existing) {
      state.stars = Number(existing.stars ?? 20);
      state.carId = existing.carId || 'orange-turbo';
      state.themeId = existing.themeId || 'meadow';
      state.nitroId = existing.nitroId || 'fire';
      state.unlocked = Array.isArray(existing.unlocked) ? existing.unlocked : ['orange-turbo', 'meadow', 'fire'];
      state.customCars = Array.isArray(existing.customCars) ? existing.customCars : [];
      localStorage.setItem(LS.mistakes, JSON.stringify(existing.mistakes || []));
    } else {
      state.stars = 20;
      state.carId = 'orange-turbo';
      state.themeId = 'meadow';
      state.nitroId = 'fire';
      state.unlocked = ['orange-turbo', 'meadow', 'fire'];
      state.customCars = [];
      localStorage.setItem(LS.mistakes, '[]');
    }

    localStorage.setItem(LS.stars, String(state.stars));
    localStorage.setItem(LS.car, state.carId);
    localStorage.setItem(LS.theme, state.themeId);
    localStorage.setItem(LS.nitro, state.nitroId);
    localStorage.setItem(LS.unlocked, JSON.stringify(state.unlocked));
    localStorage.setItem(LS.customCars, JSON.stringify(state.customCars));

    $('starCount').textContent = state.stars;
    if ($('studentNameInput')) $('studentNameInput').value = cleanName;
    if ($('classNameInput')) $('classNameInput').value = cleanCls;
    window.Race3D.setCustomCars(state.customCars);
    window.Race3D.setCar(state.carId);
    window.Race3D.setTheme(state.themeId);
    window.Race3D.setNitro(state.nitroId);
    renderShop();
    renderMistakes();
    drawCertificate();
    saveActiveProfileSnapshot();
    syncProfileHeader();
  }

  function syncProfileHeader() {
    const name = (localStorage.getItem(LS.studentName) || '').trim();
    const cls = (localStorage.getItem(LS.className) || '').trim();
    $('profileLabel').textContent = name ? (cls ? `${cls} ${name}` : name) : '點此報到';
  }

  function openProfileModal() {
    $('profileClassInput').value = localStorage.getItem(LS.className) || '';
    $('profileNameInput').value = localStorage.getItem(LS.studentName) || '';
    const map = loadProfiles();
    const list = Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const activeKey = getActiveProfileKey();
    if (list.length > 0) {
      $('savedProfilesWrap').classList.remove('hidden');
      $('savedProfilesList').innerHTML = list.map(p => `
        <button type="button" class="shop-pill ${p.key === activeKey ? 'active' : ''}" data-switch-key="${p.key.replace(/"/g, '&quot;')}">
          ${p.className ? p.className + ' ' : ''}${p.name} (${p.stars || 0}⭐)
        </button>`).join('');
      document.querySelectorAll('[data-switch-key]').forEach(btn => {
        btn.onclick = () => {
          const target = map[btn.dataset.switchKey];
          if (!target) return;
          switchToProfile(target.name, target.className);
          $('profileModal').classList.add('hidden');
          showToast(`👋 歡迎回來，${target.className ? target.className + ' ' : ''}${target.name}！`);
        };
      });
    } else {
      $('savedProfilesWrap').classList.add('hidden');
    }
    $('profileModal').classList.remove('hidden');
    setTimeout(() => $('profileNameInput').focus(), 50);
  }

  // ===== 課程清單與自訂模組整合 =====
  function getAllUnitsFor(subject, grade, semester) {
    const builtIn = subject === 'math'
      ? window.MATH_CURRICULUM.getUnitsByGrade(grade, semester)
      : window.EN_CURRICULUM.getUnitsByGrade(grade, semester);
    const custom = window.AIModuleGen.loadCustomPacks()
      .filter(p => p.subject === subject && Number(p.grade) === Number(grade));
    return [...custom, ...builtIn];
  }

  function getUnitById(unitId, subject = state.subject) {
    const custom = window.AIModuleGen.loadCustomPacks().find(p => p.id === unitId && (!subject || p.subject === subject));
    if (custom) return custom;
    const pool = subject === 'math' ? window.MATH_CURRICULUM.UNITS : window.EN_CURRICULUM.UNITS;
    return pool.find(u => u.id === unitId) || getAllUnitsFor(subject, state.grade, state.semester)[0];
  }

  function generateUnitQuestions(unitId, count = 10, diff = 'normal', excludePrompts = new Set()) {
    const unit = getUnitById(unitId);
    if (unit && unit.isCustom) {
      const pool = [...unit.questions];
      const out = [];
      for (let i = 0; i < count; i++) {
        out.push({ ...pool[i % pool.length] });
      }
      return out.sort(() => Math.random() - 0.5);
    }
    if (unit.subject === 'math') return window.MATH_CURRICULUM.generateQuestions(unit.id, count, diff, excludePrompts);
    return window.EN_CURRICULUM.generateQuestions(unit.id, count, diff, excludePrompts);
  }

  function syncCurriculumBar() {
    document.querySelectorAll('.subj-btn').forEach(b => b.classList.toggle('active', b.dataset.subject === state.subject));
    document.querySelectorAll('.grade-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.grade) === Number(state.grade)));
    document.querySelectorAll('.sem-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.sem) === Number(state.semester)));

    const units = getAllUnitsFor(state.subject, state.grade, state.semester);
    const sel = $('unitSelect');
    sel.innerHTML = units.map(u => `<option value="${u.id}">${u.isCustom ? '✨ [自訂] ' : ''}${u.title}</option>`).join('');
    if (!units.some(u => u.id === state.unitId)) {
      state.unitId = units[0]?.id || '';
    }
    sel.value = state.unitId;

    const subjName = state.subject === 'math' ? '數學' : '英文';
    const zhGrade = ['', '小一', '小二', '小三', '小四', '小五', '小六'][state.grade];
    const semName = state.semester === 2 ? '下' : '上';
    $('activeScopePill').textContent = `${zhGrade}${semName}${subjName} (${units.length}單元)`;

    const curUnit = getUnitById(state.unitId);
    if (curUnit) {
      $('raceUnitTitle').textContent = curUnit.title;
      $('raceUnitSub').textContent = curUnit.subtitle || `${zhGrade}${subjName}賽道`;
      $('cardsUnitTitle').textContent = `${curUnit.title} — 重點學習卡`;
    }
    renderCardsTab();
    renderMistakes();
    drawCertificate();
  }

  // ===== 3D 賽車競速 =====
  function startRace() {
    state.raceIdx = 0;
    state.raceCorrect = 0;
    state.raceStreak = 0;
    state.raceDiff = 'normal';
    state.raceLocked = false;
    state.raceQuestions = generateUnitQuestions(state.unitId, 10, state.raceDiff);
    window.Race3D.resetRace();
    updateRaceHud();
    renderRaceQuestion();
  }

  function updateRaceHud() {
    const total = state.raceQuestions.length || 10;
    $('raceStepText').textContent = `${state.raceIdx} / ${total}`;
    $('raceStreakText').textContent = String(state.raceStreak);
    const diffMap = { easy: '🌱 難度：基礎護航', normal: '⚡ 難度：標準', hard: '🔥 難度：學霸衝刺' };
    $('adaptiveBadge').textContent = diffMap[state.raceDiff];

    const pProg = state.raceIdx / total;
    const rProg = Math.min(0.95, Math.max(0, (state.raceIdx - 0.5) / total));
    window.Race3D.setProgress(pProg, rProg);
    $('p2dBar').style.width = `${Math.round(pProg * 100)}%`;
    $('r2dBar').style.width = `${Math.round(rProg * 100)}%`;
  }

  function renderRaceQuestion() {
    const panel = $('raceQuestionPanel');
    const total = state.raceQuestions.length;
    if (state.raceIdx >= total) {
      window.Race3D.setVictory(true);
      const acc = Math.round((state.raceCorrect / total) * 100);
      addStars(10);
      uploadRecordToCloud('race', state.raceCorrect, total);
      panel.innerHTML = `
        <div style="text-align:center; padding: 12px;">
          <h3>🏆 衝線成功！答對 ${state.raceCorrect} / ${total} 題（正確率 ${acc}%）</h3>
          <p>獲得完賽獎勵 <strong>+10 ⭐</strong>！成績已同步至班級排行榜。</p>
          <button type="button" class="btn btn-primary" onclick="document.getElementById('raceRestartBtn').click()">再飆一場 🏎️</button>
        </div>`;
      drawCertificate(acc);
      return;
    }

    const q = state.raceQuestions[state.raceIdx];
    state.raceLocked = false;
    panel.innerHTML = `
      <div class="q-prompt-row">
        <p class="q-prompt">Q${state.raceIdx + 1}. ${q.prompt}</p>
        <div class="exam-btn-group">
          <button type="button" class="btn btn-ghost btn-sm" id="qSpeakBtn">🔊 朗讀題目</button>
          ${state.subject === 'en' ? '<button type="button" class="btn btn-accent btn-sm" id="qMicBtn">🎤 口說加速</button>' : ''}
        </div>
      </div>
      ${q.visualSvg || ''}
      <div class="choices-grid" id="raceChoices">
        ${q.choices.map((c, idx) => `<button type="button" class="choice-btn" data-idx="${idx}">${c}</button>`).join('')}
      </div>
      <div id="raceExplainBox" class="explain-box hidden"></div>`;

    $('qSpeakBtn').onclick = () => speak(q.speakText || q.prompt, q.speakLang || (state.subject === 'math' ? 'zh-TW' : 'en-US'));
    if ($('qMicBtn')) {
      $('qMicBtn').onclick = () => startVoiceBoost(q.answer);
    }

    document.querySelectorAll('#raceChoices .choice-btn').forEach(btn => {
      btn.onclick = () => handleRaceAnswer(btn, q);
    });
  }

  function handleRaceAnswer(btn, q) {
    if (state.raceLocked) return;
    state.raceLocked = true;
    const picked = btn.textContent;
    const isCorrect = picked === String(q.answer);

    document.querySelectorAll('#raceChoices .choice-btn').forEach(b => {
      if (b.textContent === String(q.answer)) b.classList.add('correct');
      else if (b === btn && !isCorrect) b.classList.add('wrong');
    });

    const exp = $('raceExplainBox');
    exp.textContent = (isCorrect ? '✅ 答對衝刺！' : '❌ 差一點！') + (q.explain || '');
    exp.classList.remove('hidden');

    if (isCorrect) {
      playSfx('ok');
      state.raceCorrect++;
      state.raceStreak++;
      addStars(2);
      window.Race3D.triggerBoost();
      showStreakBanner(state.raceStreak);
      if (state.raceStreak >= 3 && state.raceDiff !== 'hard') {
        state.raceDiff = 'hard';
        const usedPrompts = new Set(state.raceQuestions.slice(0, state.raceIdx + 1).map(x => x.prompt));
        state.raceQuestions = [
          ...state.raceQuestions.slice(0, state.raceIdx + 1),
          ...generateUnitQuestions(state.unitId, state.raceQuestions.length - state.raceIdx - 1, 'hard', usedPrompts)
        ];
      }
    } else {
      playSfx('err');
      state.raceStreak = 0;
      window.Race3D.triggerWobble();
      saveMistake(q);
      if (state.raceDiff === 'hard') state.raceDiff = 'normal';
    }

    setTimeout(() => {
      state.raceIdx++;
      updateRaceHud();
      renderRaceQuestion();
    }, isCorrect ? 850 : 1750);
  }

  function startVoiceBoost(expected) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast('此瀏覽器不支援麥克風辨識，建議改用 Chrome');
      return;
    }
    const rec = new SR();
    rec.lang = 'en-US';
    showToast('🎤 請大聲唸出英文單字或答案...');
    rec.onresult = e => {
      const said = (e.results[0][0].transcript || '').toLowerCase();
      if (said.includes(String(expected).toLowerCase())) {
        addStars(3);
        window.Race3D.triggerBoost();
        showToast(`🌟 口說超讚！「${said}」額外 +3 ⭐`);
      } else {
        showToast(`聽到「${said}」，再試一次或直接點選項喔！`);
      }
    };
    rec.start();
  }

  // ===== 車庫商店 & DIY 造車工坊 =====
  let studioDraft = null;
  let studioEditId = null;

  function saveCustomCarsToStorage() {
    localStorage.setItem(LS.customCars, JSON.stringify(state.customCars));
    window.Race3D.setCustomCars(state.customCars);
    saveActiveProfileSnapshot();
  }

  function renderShop() {
    const builtInHtml = window.Race3D.CARS.map(c => {
      const owned = state.unlocked.includes(c.id);
      const active = state.carId === c.id;
      return `<button type="button" class="shop-pill ${active ? 'active' : ''}" data-buy-car="${c.id}">
        ${c.emoji} ${c.name} ${owned ? (active ? '✓' : '') : `(${c.cost}⭐)`}
      </button>`;
    }).join('');

    const customHtml = state.customCars.map(c => {
      const active = state.carId === c.id;
      return `<div class="custom-car-pill-wrap">
        <button type="button" class="shop-pill ${active ? 'active' : ''}" data-equip-custom="${c.id}">
          🎨 ${escapeHtml(c.name)} ${active ? '✓' : ''}
        </button>
        <button type="button" class="custom-car-action-btn" data-edit-custom="${c.id}" title="重新改裝">✏️</button>
        <button type="button" class="custom-car-action-btn" data-del-custom="${c.id}" title="刪除">🗑️</button>
      </div>`;
    }).join('');

    const addBtnHtml = `<button type="button" class="shop-pill" id="quickCreateCarBtn">＋ 創造新車車</button>`;
    $('garageGrid').innerHTML = builtInHtml + customHtml + addBtnHtml;

    $('themeShopPills').innerHTML = window.Race3D.THEMES.map(t => {
      const owned = state.unlocked.includes(t.id);
      const active = state.themeId === t.id;
      return `<button type="button" class="shop-pill ${active ? 'active' : ''}" data-buy-theme="${t.id}">
        ${t.name} ${owned ? (active ? '✓' : '') : `(${t.cost}⭐)`}
      </button>`;
    }).join('');

    $('nitroShopPills').innerHTML = window.Race3D.NITROS.map(n => {
      const owned = state.unlocked.includes(n.id);
      const active = state.nitroId === n.id;
      return `<button type="button" class="shop-pill ${active ? 'active' : ''}" data-buy-nitro="${n.id}">
        ${n.name} ${owned ? (active ? '✓' : '') : `(${n.cost}⭐)`}
      </button>`;
    }).join('');

    document.querySelectorAll('[data-buy-car]').forEach(btn => btn.onclick = () => buyOrEquip('car', btn.dataset.buyCar, window.Race3D.CARS));
    document.querySelectorAll('[data-equip-custom]').forEach(btn => btn.onclick = () => {
      const cid = btn.dataset.equipCustom;
      state.carId = cid;
      localStorage.setItem(LS.car, cid);
      window.Race3D.setCar(cid);
      saveActiveProfileSnapshot();
      renderShop();
    });
    document.querySelectorAll('[data-edit-custom]').forEach(btn => btn.onclick = () => openCarStudio(btn.dataset.editCustom));
    document.querySelectorAll('[data-del-custom]').forEach(btn => btn.onclick = () => {
      const cid = btn.dataset.delCustom;
      state.customCars = state.customCars.filter(x => x.id !== cid);
      if (state.carId === cid) {
        state.carId = 'orange-turbo';
        localStorage.setItem(LS.car, state.carId);
        window.Race3D.setCar(state.carId);
      }
      saveCustomCarsToStorage();
      renderShop();
      showToast('已刪除自創車車');
    });
    if ($('quickCreateCarBtn')) $('quickCreateCarBtn').onclick = () => openCarStudio(null);
    document.querySelectorAll('[data-buy-theme]').forEach(btn => btn.onclick = () => buyOrEquip('theme', btn.dataset.buyTheme, window.Race3D.THEMES));
    document.querySelectorAll('[data-buy-nitro]').forEach(btn => btn.onclick = () => buyOrEquip('nitro', btn.dataset.buyNitro, window.Race3D.NITROS));
  }

  let selectedBlockIdx = 0;
  let drawStep = 'outline'; // 'outline' | 'paint'
  let brushColor = '#ffd43b';
  let brushSize = 10;
  let brushEraser = false;
  let paintCanvasEl = null;
  let paintHistory = [];

  const STUDIO_CW = 360;
  const STUDIO_CH = 220;
  const x2c = x => ((x + 1.7) / 3.4) * STUDIO_CW;
  const c2x = cx => Math.max(-1.68, Math.min(1.68, (cx / STUDIO_CW) * 3.4 - 1.7));
  const y2c = y => STUDIO_CH - ((y - 0.25) / 1.9) * STUDIO_CH;
  const c2y = cy => Math.max(0.28, Math.min(2.12, 0.25 + ((STUDIO_CH - cy) / STUDIO_CH) * 1.9));

  const BLOCK_PRESETS = {
    sport: [
      { shape: 'box', x: 0, y: 0.66, w: 2.8, h: 0.42, depth: 1.65, sym: 'center', rot: 0, color: '#ff6b2b' },
      { shape: 'wedge', x: 0.12, y: 1.08, w: 1.55, h: 0.44, depth: 1.38, sym: 'center', rot: 0, color: '#ffd166' },
      { shape: 'window', x: 0.2, y: 1.08, w: 0.85, h: 0.3, depth: 1.44, sym: 'center', rot: 0, color: '#1e293b' },
      { shape: 'wing', x: -1.32, y: 1.15, w: 0.48, h: 0.2, depth: 1.8, sym: 'center', rot: -0.15, color: '#1e293b' }
    ],
    rocket: [
      { shape: 'capsule', x: -0.1, y: 0.85, w: 2.4, h: 0.68, depth: 1.3, sym: 'center', rot: 0, color: '#7c5cff' },
      { shape: 'triangle', x: 1.35, y: 0.85, w: 0.85, h: 0.65, depth: 1.0, sym: 'center', rot: -Math.PI / 2, color: '#ffd43b' },
      { shape: 'thruster', x: -1.35, y: 0.78, w: 0.65, h: 0.42, depth: 0.42, sym: 'both', rot: 0, color: '#38bdf8' },
      { shape: 'star', x: 0, y: 1.4, w: 0.55, h: 0.55, depth: 0.4, sym: 'center', rot: 0, color: '#ff6fa5' }
    ]
  };

  const DRAW_TEMPLATES = [
    {
      name: '流線跑車',
      pts: [
        { x: -1.5, y: 0.4 }, { x: 1.5, y: 0.4 }, { x: 1.62, y: 0.68 },
        { x: 0.8, y: 0.92 }, { x: 0.25, y: 1.35 }, { x: -0.7, y: 1.35 }, { x: -1.4, y: 0.92 }
      ]
    },
    {
      name: '恐龍戰車',
      pts: [
        { x: -1.5, y: 0.42 }, { x: 1.45, y: 0.42 }, { x: 1.6, y: 0.9 },
        { x: 1.15, y: 1.48 }, { x: 0.65, y: 1.52 }, { x: 0.35, y: 1.12 },
        { x: -0.2, y: 1.55 }, { x: -0.65, y: 1.2 }, { x: -1.05, y: 1.55 }, { x: -1.52, y: 0.88 }
      ]
    },
    {
      name: '星際飛碟',
      pts: [
        { x: -1.55, y: 0.65 }, { x: 0, y: 0.42 }, { x: 1.55, y: 0.65 },
        { x: 0.85, y: 1.05 }, { x: 0.35, y: 1.55 }, { x: -0.35, y: 1.55 }, { x: -0.85, y: 1.05 }
      ]
    },
    {
      name: '香蕉飛車',
      pts: [
        { x: -1.45, y: 0.95 }, { x: -0.65, y: 0.42 }, { x: 0.65, y: 0.42 },
        { x: 1.52, y: 1.12 }, { x: 1.22, y: 1.32 }, { x: 0.45, y: 0.86 },
        { x: -0.45, y: 0.86 }, { x: -1.25, y: 1.25 }
      ]
    }
  ];

  function syncStudioModeTabs() {
    document.querySelectorAll('[data-studio-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.studioMode === (studioDraft.mode || 'preset'));
    });
  }

  function renderStudioControls() {
    syncStudioModeTabs();
    const mode = studioDraft.mode || 'preset';
    if (mode === 'blocks') { renderBlocksEditor(); return; }
    if (mode === 'draw') { renderDrawEditor(); return; }

    const opts = window.Race3D.CUSTOM_OPTIONS;
    const sw = opts.swatches;
    const renderOptGroup = (title, key, items) => `
      <div class="studio-group">
        <div class="studio-group-title">${title}</div>
        <div class="studio-opt-grid">
          ${items.map(it => `<button type="button" class="studio-opt-btn ${studioDraft[key] === it.id ? 'active' : ''}" data-studio-key="${key}" data-studio-val="${it.id}">${it.emoji ? it.emoji + ' ' : ''}${it.name}</button>`).join('')}
        </div>
      </div>`;

    const renderColorGroup = (title, key) => `
      <div class="studio-group">
        <div class="studio-group-title">${title}</div>
        <div class="color-swatch-row">
          ${sw.map(hex => `<button type="button" class="color-swatch ${(studioDraft[key] || '').toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}" data-studio-key="${key}" data-studio-val="${hex}" title="${hex}"></button>`).join('')}
          <input type="color" class="color-picker-input" value="${studioDraft[key] || '#ff6b2b'}" data-studio-color="${key}" title="自由調色盤" />
        </div>
      </div>`;

    $('carStudioControls').innerHTML =
      renderOptGroup('1. 選擇車型結構', 'body', opts.bodies) +
      renderColorGroup('2. 主車身烤漆顏色', 'primary') +
      renderColorGroup('3. 飾條與輪框配色', 'secondary') +
      renderOptGroup('4. 車身彩繪塗裝', 'decal', opts.decals) +
      renderOptGroup('5. 車頭表情 / 頭燈', 'face', opts.faces) +
      renderOptGroup('6. 車頂 / 尾翼配件', 'topper', opts.toppers) +
      renderOptGroup('7. 輪胎與輪框造型', 'wheelStyle', opts.wheelStyles);

    document.querySelectorAll('[data-studio-key]').forEach(btn => {
      btn.onclick = () => {
        studioDraft[btn.dataset.studioKey] = btn.dataset.studioVal;
        renderStudioControls();
        window.Race3D.updatePreview(studioDraft);
      };
    });
    document.querySelectorAll('[data-studio-color]').forEach(inp => {
      inp.oninput = () => {
        studioDraft[inp.dataset.studioColor] = inp.value;
        window.Race3D.updatePreview(studioDraft);
      };
      inp.onchange = () => renderStudioControls();
    });
  }

  // ===== 🧱 積木幾何拼裝編輯器 =====
  function renderBlockInspector() {
    const wrap = $('blockInspectorWrap');
    if (!wrap) return;
    const opts = window.Race3D.CUSTOM_OPTIONS;
    const sel = studioDraft.blocks[selectedBlockIdx];
    if (!sel) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = `
      <div class="studio-group block-inspector">
        <div class="studio-group-title">2. 調整選中積木（#${selectedBlockIdx + 1}）</div>
        <div class="color-swatch-row">
          ${opts.swatches.map(hex => `<button type="button" class="color-swatch ${sel.color.toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}" data-blk-color="${hex}"></button>`).join('')}
          <input type="color" class="color-picker-input" value="${sel.color}" id="blkColorPicker" />
        </div>
        <div class="studio-slider-row"><span>寬度</span><input type="range" id="blkW" min="0.25" max="3.0" step="0.05" value="${sel.w}" /></div>
        <div class="studio-slider-row"><span>高度</span><input type="range" id="blkH" min="0.2" max="1.6" step="0.05" value="${sel.h}" /></div>
        <div class="studio-slider-row"><span>旋轉</span><input type="range" id="blkRot" min="-3.14" max="3.14" step="0.08" value="${sel.rot || 0}" /></div>
        <div class="studio-opt-grid">
          <button type="button" class="studio-opt-btn ${sel.sym !== 'both' && sel.depth >= 1.3 ? 'active' : ''}" data-blk-sym="wide">全車寬</button>
          <button type="button" class="studio-opt-btn ${sel.sym !== 'both' && sel.depth < 1.3 ? 'active' : ''}" data-blk-sym="narrow">中間窄版</button>
          <button type="button" class="studio-opt-btn ${sel.sym === 'both' ? 'active' : ''}" data-blk-sym="both">左右成對</button>
          <button type="button" class="studio-opt-btn" id="blkDupBtn">📄 複製</button>
          <button type="button" class="studio-opt-btn" id="blkDelBtn">🗑️ 刪除</button>
        </div>
      </div>`;

    document.querySelectorAll('[data-blk-color]').forEach(btn => {
      btn.onclick = () => { sel.color = btn.dataset.blkColor; drawBlocks2D(); renderBlockInspector(); window.Race3D.updatePreview(studioDraft); };
    });
    $('blkColorPicker').oninput = e => { sel.color = e.target.value; drawBlocks2D(); window.Race3D.updatePreview(studioDraft); };
    $('blkW').oninput = e => { sel.w = Number(e.target.value); drawBlocks2D(); window.Race3D.updatePreview(studioDraft); };
    $('blkH').oninput = e => { sel.h = Number(e.target.value); drawBlocks2D(); window.Race3D.updatePreview(studioDraft); };
    $('blkRot').oninput = e => { sel.rot = Number(e.target.value); drawBlocks2D(); window.Race3D.updatePreview(studioDraft); };
    document.querySelectorAll('[data-blk-sym]').forEach(btn => {
      btn.onclick = () => {
        const m = btn.dataset.blkSym;
        if (m === 'wide') { sel.sym = 'center'; sel.depth = 1.65; }
        else if (m === 'narrow') { sel.sym = 'center'; sel.depth = 0.72; }
        else { sel.sym = 'both'; sel.depth = 0.42; }
        renderBlockInspector();
        window.Race3D.updatePreview(studioDraft);
      };
    });
    $('blkDupBtn').onclick = () => {
      studioDraft.blocks.push({ ...sel, x: Math.min(1.4, sel.x + 0.22), y: Math.min(1.9, sel.y + 0.2) });
      selectedBlockIdx = studioDraft.blocks.length - 1;
      drawBlocks2D();
      renderBlockInspector();
      window.Race3D.updatePreview(studioDraft);
    };
    $('blkDelBtn').onclick = () => {
      if (studioDraft.blocks.length <= 1) { showToast('至少要保留 1 塊積木喔！'); return; }
      studioDraft.blocks.splice(selectedBlockIdx, 1);
      selectedBlockIdx = Math.max(0, selectedBlockIdx - 1);
      drawBlocks2D();
      renderBlockInspector();
      window.Race3D.updatePreview(studioDraft);
    };
  }

  function renderBlocksEditor() {
    const opts = window.Race3D.CUSTOM_OPTIONS;
    if (!Array.isArray(studioDraft.blocks) || studioDraft.blocks.length === 0) {
      studioDraft.blocks = BLOCK_PRESETS.sport.map(b => ({ ...b }));
    }
    if (selectedBlockIdx >= studioDraft.blocks.length) selectedBlockIdx = studioDraft.blocks.length - 1;

    $('carStudioControls').innerHTML = `
      <div class="studio-group">
        <div class="studio-group-title">1. 點選積木加入車身（可直接拖曳移動）</div>
        <div class="studio-opt-grid" style="margin-bottom:6px;">
          ${opts.blockShapes.map(sh => `<button type="button" class="studio-opt-btn" data-add-block="${sh.id}">${sh.emoji} ${sh.name}</button>`).join('')}
        </div>
        <div class="studio-opt-grid">
          <button type="button" class="studio-opt-btn" id="blkPresetSport">🏎️ 範本：積木跑車</button>
          <button type="button" class="studio-opt-btn" id="blkPresetRocket">🚀 範本：積木火箭</button>
          <button type="button" class="studio-opt-btn" id="blkClearAll">🗑️ 清空重來</button>
        </div>
      </div>
      <div class="builder-canvas-wrap">
        <canvas id="blocksCanvas" class="builder-canvas" width="${STUDIO_CW}" height="${STUDIO_CH}"></canvas>
      </div>
      <div id="blockInspectorWrap"></div>
      <div class="studio-group">
        <div class="studio-group-title">3. 輪胎大小與輪框</div>
        <div class="studio-opt-grid">
          ${opts.wheelSizes.map(ws => `<button type="button" class="studio-opt-btn ${(Number(studioDraft.wheelScale) || 1) === ws.id ? 'active' : ''}" data-blk-wscale="${ws.id}">${ws.name}</button>`).join('')}
          ${opts.wheelStyles.map(st => `<button type="button" class="studio-opt-btn ${(studioDraft.wheelStyle || 'sport') === st.id ? 'active' : ''}" data-blk-wstyle="${st.id}">${st.name}</button>`).join('')}
        </div>
      </div>`;

    drawBlocks2D();
    renderBlockInspector();
    bindBlocksCanvasEvents();

    document.querySelectorAll('[data-add-block]').forEach(btn => {
      btn.onclick = () => {
        const sh = btn.dataset.addBlock;
        studioDraft.blocks.push({
          shape: sh,
          x: 0,
          y: 1.1,
          w: sh === 'wing' || sh === 'thruster' ? 0.65 : 0.85,
          h: sh === 'wing' ? 0.22 : 0.55,
          depth: sh === 'thruster' ? 0.4 : 1.45,
          sym: sh === 'thruster' ? 'both' : 'center',
          rot: 0,
          color: studioDraft.primary || '#ff6b2b'
        });
        selectedBlockIdx = studioDraft.blocks.length - 1;
        drawBlocks2D();
        renderBlockInspector();
        window.Race3D.updatePreview(studioDraft);
      };
    });
    $('blkPresetSport').onclick = () => {
      studioDraft.blocks = BLOCK_PRESETS.sport.map(b => ({ ...b }));
      selectedBlockIdx = 0;
      drawBlocks2D();
      renderBlockInspector();
      window.Race3D.updatePreview(studioDraft);
    };
    $('blkPresetRocket').onclick = () => {
      studioDraft.blocks = BLOCK_PRESETS.rocket.map(b => ({ ...b }));
      selectedBlockIdx = 0;
      drawBlocks2D();
      renderBlockInspector();
      window.Race3D.updatePreview(studioDraft);
    };
    $('blkClearAll').onclick = () => {
      studioDraft.blocks = [{ shape: 'box', x: 0, y: 0.65, w: 2.2, h: 0.35, depth: 1.5, sym: 'center', rot: 0, color: '#ff6b2b' }];
      selectedBlockIdx = 0;
      drawBlocks2D();
      renderBlockInspector();
      window.Race3D.updatePreview(studioDraft);
    };
    document.querySelectorAll('[data-blk-wscale]').forEach(btn => {
      btn.onclick = () => { studioDraft.wheelScale = Number(btn.dataset.blkWscale); renderBlocksEditor(); window.Race3D.updatePreview(studioDraft); };
    });
    document.querySelectorAll('[data-blk-wstyle]').forEach(btn => {
      btn.onclick = () => { studioDraft.wheelStyle = btn.dataset.blkWstyle; renderBlocksEditor(); window.Race3D.updatePreview(studioDraft); };
    });
  }

  function drawBlocks2D() {
    const cv = $('blocksCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, STUDIO_CW, STUDIO_CH);

    // 背景格線與車頭方向提示
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= STUDIO_CW; gx += 30) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, STUDIO_CH); ctx.stroke(); }
    for (let gy = 0; gy <= STUDIO_CH; gy += 28) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(STUDIO_CW, gy); ctx.stroke(); }

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('← 車尾', 8, 16);
    ctx.fillText('車頭 →', STUDIO_CW - 48, 16);

    // 底部輪胎參考虛線
    const wR = 24 * (Number(studioDraft.wheelScale) || 1);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    [-0.96, 0.96].forEach(wx => {
      ctx.beginPath();
      ctx.arc(x2c(wx), y2c(0.42 * (Number(studioDraft.wheelScale) || 1)), wR, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    const pxPerUnitX = STUDIO_CW / 3.4;
    const pxPerUnitY = STUDIO_CH / 1.9;

    studioDraft.blocks.forEach((b, idx) => {
      const cx = x2c(b.x);
      const cy = y2c(b.y);
      const pw = b.w * pxPerUnitX;
      const ph = b.h * pxPerUnitY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(b.rot || 0);
      ctx.fillStyle = b.shape === 'window' ? 'rgba(30,41,59,0.82)' : b.color;
      ctx.strokeStyle = idx === selectedBlockIdx ? '#f59f00' : '#334155';
      ctx.lineWidth = idx === selectedBlockIdx ? 3 : 1.2;

      ctx.beginPath();
      if (b.shape === 'circle') {
        ctx.ellipse(0, 0, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      } else if (b.shape === 'triangle') {
        ctx.moveTo(0, -ph / 2); ctx.lineTo(pw / 2, ph / 2); ctx.lineTo(-pw / 2, ph / 2); ctx.closePath();
      } else if (b.shape === 'wedge') {
        ctx.moveTo(-pw / 2, -ph / 2); ctx.lineTo(pw / 2, ph / 2); ctx.lineTo(-pw / 2, ph / 2); ctx.closePath();
      } else if (b.shape === 'star') {
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 === 0 ? 1 : 0.44;
          const px = Math.cos(ang) * (pw / 2) * r;
          const py = Math.sin(ang) * (ph / 2) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.rect(-pw / 2, -ph / 2, pw, ph);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }

  function bindBlocksCanvasEvents() {
    const cv = $('blocksCanvas');
    if (!cv) return;
    let dragging = false;
    let dragOffX = 0;
    let dragOffY = 0;
    const getPos = e => {
      const r = cv.getBoundingClientRect();
      return { cx: ((e.clientX - r.left) / r.width) * STUDIO_CW, cy: ((e.clientY - r.top) / r.height) * STUDIO_CH };
    };
    cv.onpointerdown = e => {
      const { cx, cy } = getPos(e);
      const ux = c2x(cx), uy = c2y(cy);
      let hit = -1;
      for (let i = studioDraft.blocks.length - 1; i >= 0; i--) {
        const b = studioDraft.blocks[i];
        if (Math.abs(ux - b.x) <= b.w * 0.55 && Math.abs(uy - b.y) <= b.h * 0.65) { hit = i; break; }
      }
      if (hit >= 0) {
        selectedBlockIdx = hit;
        const b = studioDraft.blocks[hit];
        dragOffX = ux - b.x;
        dragOffY = uy - b.y;
        dragging = true;
        if (cv.setPointerCapture) cv.setPointerCapture(e.pointerId);
        drawBlocks2D();
        renderBlockInspector();
      }
    };
    cv.onpointermove = e => {
      if (!dragging) return;
      const { cx, cy } = getPos(e);
      const sel = studioDraft.blocks[selectedBlockIdx];
      if (!sel) return;
      sel.x = Math.max(-1.68, Math.min(1.68, Number((c2x(cx) - dragOffX).toFixed(2))));
      sel.y = Math.max(0.28, Math.min(2.12, Number((c2y(cy) - dragOffY).toFixed(2))));
      drawBlocks2D();
      window.Race3D.updatePreview(studioDraft);
    };
    cv.onpointerup = () => { dragging = false; };
    cv.onpointercancel = () => { dragging = false; };
  }

  // ===== ✏️ 自由手繪變 3D 畫板（多筆畫 + 填色桶 + 自動外輪廓萃取） =====
  let drawTool = 'brush'; // 'brush' | 'fill' | 'eraser'
  let paintLayerHasInk = false;

  function ensurePaintLayer() {
    if (!paintCanvasEl) {
      paintCanvasEl = document.createElement('canvas');
      paintCanvasEl.width = STUDIO_CW;
      paintCanvasEl.height = STUDIO_CH;
    }
    return paintCanvasEl;
  }

  function exportCompositePaint() {
    const comp = document.createElement('canvas');
    comp.width = STUDIO_CW;
    comp.height = STUDIO_CH;
    const ctx = comp.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, STUDIO_CW, STUDIO_CH);
    ctx.drawImage(ensurePaintLayer(), 0, 0);
    return comp.toDataURL('image/png');
  }

  function extractOutlineFromCanvas(canvasEl) {
    const MW = 90, MH = 55;
    const mask = document.createElement('canvas');
    mask.width = MW;
    mask.height = MH;
    const mCtx = mask.getContext('2d');
    mCtx.drawImage(canvasEl, 0, 0, MW, MH);
    const data = mCtx.getImageData(0, 0, MW, MH).data;

    const total = MW * MH;
    const solid = new Uint8Array(total);
    let anySolid = 0;
    for (let i = 0; i < total; i++) {
      if (data[i * 4 + 3] > 20) { solid[i] = 1; anySolid++; }
    }
    if (anySolid < 6) return null;

    // 1 格 3x3 膨脹，自然接合細筆或微小縫隙
    const dilated = new Uint8Array(total);
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        if (!solid[y * MW + x]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= MH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx >= 0 && nx < MW) dilated[ny * MW + nx] = 1;
          }
        }
      }
    }

    // 從四邊做 BFS 外部泛洪，封閉區域內部自動實心化
    const outside = new Uint8Array(total);
    const q = new Int32Array(total);
    let head = 0, tail = 0;
    const pushIfEmpty = idx => {
      if (!dilated[idx] && !outside[idx]) { outside[idx] = 1; q[tail++] = idx; }
    };
    for (let x = 0; x < MW; x++) { pushIfEmpty(x); pushIfEmpty((MH - 1) * MW + x); }
    for (let y = 0; y < MH; y++) { pushIfEmpty(y * MW); pushIfEmpty(y * MW + MW - 1); }
    while (head < tail) {
      const idx = q[head++];
      const x = idx % MW, y = (idx / MW) | 0;
      if (x > 0) pushIfEmpty(idx - 1);
      if (x < MW - 1) pushIfEmpty(idx + 1);
      if (y > 0) pushIfEmpty(idx - MW);
      if (y < MH - 1) pushIfEmpty(idx + MW);
    }

    const filled = new Uint8Array(total);
    for (let i = 0; i < total; i++) filled[i] = outside[i] ? 0 : 1;

    // 找出面積最大的 4 連通區塊
    const compId = new Int32Array(total);
    let bestId = 0, bestArea = 0, curId = 0;
    for (let i = 0; i < total; i++) {
      if (!filled[i] || compId[i]) continue;
      curId++;
      let area = 0;
      head = 0; tail = 0;
      compId[i] = curId; q[tail++] = i;
      while (head < tail) {
        const idx = q[head++];
        area++;
        const x = idx % MW, y = (idx / MW) | 0;
        const nbs = [x > 0 ? idx - 1 : -1, x < MW - 1 ? idx + 1 : -1, y > 0 ? idx - MW : -1, y < MH - 1 ? idx + MW : -1];
        for (const n of nbs) {
          if (n >= 0 && filled[n] && !compId[n]) { compId[n] = curId; q[tail++] = n; }
        }
      }
      if (area > bestArea) { bestArea = area; bestId = curId; }
    }
    if (bestArea < 8) return null;

    const comp = new Uint8Array(total);
    for (let i = 0; i < total; i++) if (compId[i] === bestId) comp[i] = 1;

    // Moore-Neighbor 順時針外輪廓追蹤
    let sx = -1, sy = -1;
    outer: for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        if (comp[y * MW + x]) { sx = x; sy = y; break outer; }
      }
    }
    if (sx < 0) return null;

    const dx8 = [1, 1, 0, -1, -1, -1, 0, 1];
    const dy8 = [0, 1, 1, 1, 0, -1, -1, -1];
    const raw = [];
    let cx = sx, cy = sy, backDir = 4;
    const maxSteps = total * 4;
    for (let step = 0; step < maxSteps; step++) {
      raw.push({ x: cx, y: cy });
      let found = false;
      for (let k = 1; k <= 8; k++) {
        const dir = (backDir + k) % 8;
        const nx = cx + dx8[dir], ny = cy + dy8[dir];
        if (nx >= 0 && nx < MW && ny >= 0 && ny < MH && comp[ny * MW + nx]) {
          cx = nx; cy = ny;
          backDir = (dir + 4) % 8;
          found = true;
          break;
        }
      }
      if (!found || (cx === sx && cy === sy && raw.length > 4)) break;
    }
    if (raw.length < 4) return null;

    // 3 點平滑平均減少鋸齒後再做 Ramer-Douglas-Peucker 簡化
    const smoothed = raw.map((p, i) => {
      const prev = raw[(i - 1 + raw.length) % raw.length];
      const next = raw[(i + 1) % raw.length];
      return { x: prev.x * 0.25 + p.x * 0.5 + next.x * 0.25, y: prev.y * 0.25 + p.y * 0.5 + next.y * 0.25 };
    });
    const rdp = (pts, eps) => {
      if (pts.length < 3) return pts;
      let dmax = 0, idx = 0;
      const a = pts[0], b = pts[pts.length - 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      for (let i = 1; i < pts.length - 1; i++) {
        const d = Math.abs((b.y - a.y) * pts[i].x - (b.x - a.x) * pts[i].y + b.x * a.y - b.y * a.x) / len;
        if (d > dmax) { dmax = d; idx = i; }
      }
      if (dmax > eps) {
        return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
      }
      return [a, b];
    };
    const mid = (smoothed.length / 2) | 0;
    const simp = [...rdp(smoothed.slice(0, mid + 1), 0.75).slice(0, -1), ...rdp(smoothed.slice(mid), 0.75)];
    if (simp.length < 3) return null;

    return simp.map(p => ({
      x: Number((((p.x + 0.5) / MW) * 3.4 - 1.7).toFixed(2)),
      y: Number((0.25 + ((MH - (p.y + 0.5)) / MH) * 1.9).toFixed(2))
    }));
  }

  function floodFillPaintLayer(startX, startY, fillHex) {
    const pCtx = ensurePaintLayer().getContext('2d');
    const sx = Math.max(0, Math.min(STUDIO_CW - 1, Math.round(startX)));
    const sy = Math.max(0, Math.min(STUDIO_CH - 1, Math.round(startY)));
    const img = pCtx.getImageData(0, 0, STUDIO_CW, STUDIO_CH);
    const d = img.data;
    const idx0 = (sy * STUDIO_CW + sx) * 4;
    const tr = d[idx0], tg = d[idx0 + 1], tb = d[idx0 + 2], ta = d[idx0 + 3];

    const tmp = document.createElement('canvas');
    tmp.width = 1; tmp.height = 1;
    const tCtx = tmp.getContext('2d');
    tCtx.fillStyle = fillHex;
    tCtx.fillRect(0, 0, 1, 1);
    const fc = tCtx.getImageData(0, 0, 1, 1).data;
    const fr = fc[0], fg = fc[1], fb = fc[2], fa = 255;

    if (Math.abs(tr - fr) < 12 && Math.abs(tg - fg) < 12 && Math.abs(tb - fb) < 12 && Math.abs(ta - fa) < 12) return;

    paintHistory.push(pCtx.getImageData(0, 0, STUDIO_CW, STUDIO_CH));
    if (paintHistory.length > 15) paintHistory.shift();

    const visited = new Uint8Array(STUDIO_CW * STUDIO_CH);
    const stack = [sx, sy];
    const match = idx => {
      const dr = d[idx] - tr, dg = d[idx + 1] - tg, db = d[idx + 2] - tb, da = d[idx + 3] - ta;
      return (dr * dr + dg * dg + db * db + da * da) <= 2200;
    };
    while (stack.length > 0) {
      const y = stack.pop();
      const x = stack.pop();
      const pIdx = y * STUDIO_CW + x;
      if (visited[pIdx]) continue;
      const off = pIdx * 4;
      if (!match(off)) continue;
      visited[pIdx] = 1;
      d[off] = fr; d[off + 1] = fg; d[off + 2] = fb; d[off + 3] = fa;
      if (x > 0) stack.push(x - 1, y);
      if (x < STUDIO_CW - 1) stack.push(x + 1, y);
      if (y > 0) stack.push(x, y - 1);
      if (y < STUDIO_CH - 1) stack.push(x, y + 1);
    }
    pCtx.putImageData(img, 0, 0);
    paintLayerHasInk = true;
  }

  function paintTemplateOnLayer(tpl) {
    const pCtx = ensurePaintLayer().getContext('2d');
    paintHistory.push(pCtx.getImageData(0, 0, STUDIO_CW, STUDIO_CH));
    if (paintHistory.length > 15) paintHistory.shift();
    pCtx.clearRect(0, 0, STUDIO_CW, STUDIO_CH);
    const pts = tpl.pts;
    pCtx.save();
    pCtx.beginPath();
    pCtx.moveTo(x2c(pts[0].x), y2c(pts[0].y));
    for (let i = 1; i < pts.length; i++) pCtx.lineTo(x2c(pts[i].x), y2c(pts[i].y));
    pCtx.closePath();
    pCtx.fillStyle = studioDraft.primary || '#ff6b2b';
    pCtx.fill();
    pCtx.strokeStyle = '#334155';
    pCtx.lineWidth = 4;
    pCtx.lineJoin = 'round';
    pCtx.stroke();
    pCtx.restore();
    paintLayerHasInk = true;
  }

  function syncDrawnCarTo3D() {
    const extracted = extractOutlineFromCanvas(ensurePaintLayer());
    if (extracted) {
      studioDraft.outlinePoints = extracted;
      studioDraft.primary = brushColor;
      studioDraft.paintDataUrl = exportCompositePaint();
    } else {
      studioDraft.outlinePoints = [];
      studioDraft.paintDataUrl = '';
    }
    window.Race3D.updatePreview(studioDraft);
  }

  function renderDrawEditor() {
    const opts = window.Race3D.CUSTOM_OPTIONS;
    $('carStudioControls').innerHTML = `
      <div class="studio-group">
        <div class="studio-group-title">1. 自由畫圖板（可分多筆畫、停頓、填色，會自動變 3D！）</div>
        <div class="studio-opt-grid" style="margin-bottom:6px;">
          <button type="button" class="studio-opt-btn ${drawTool === 'brush' ? 'active' : ''}" id="drawToolBrush">✏️ 畫筆</button>
          <button type="button" class="studio-opt-btn ${drawTool === 'fill' ? 'active' : ''}" id="drawToolFill">🪣 填色桶</button>
          <button type="button" class="studio-opt-btn ${drawTool === 'eraser' ? 'active' : ''}" id="drawToolEraser">🧽 橡皮擦</button>
          <button type="button" class="studio-opt-btn" id="drawUndoBtn">↩️ 復原</button>
          <button type="button" class="studio-opt-btn" id="drawClearPaintBtn">🗑️ 清空畫布</button>
        </div>
        <div class="studio-opt-grid">
          ${DRAW_TEMPLATES.map((t, idx) => `<button type="button" class="studio-opt-btn" data-draw-tpl="${idx}">範本：${t.name}</button>`).join('')}
        </div>
      </div>
      <div class="builder-canvas-wrap">
        <canvas id="drawCanvas" class="builder-canvas" width="${STUDIO_CW}" height="${STUDIO_CH}"></canvas>
      </div>
      <div class="studio-group draw-toolbar">
        <div class="studio-group-title">2. 畫筆顏色與粗細</div>
        <div class="color-swatch-row">
          ${opts.swatches.map(hex => `<button type="button" class="color-swatch ${drawTool !== 'eraser' && brushColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}" data-brush-col="${hex}"></button>`).join('')}
          <input type="color" class="color-picker-input" value="${brushColor}" id="brushColorPicker" />
        </div>
        <div class="studio-opt-grid">
          <button type="button" class="studio-opt-btn ${brushSize === 5 ? 'active' : ''}" data-brush-size="5">細筆</button>
          <button type="button" class="studio-opt-btn ${brushSize === 12 ? 'active' : ''}" data-brush-size="12">中筆</button>
          <button type="button" class="studio-opt-btn ${brushSize === 24 ? 'active' : ''}" data-brush-size="24">粗筆</button>
        </div>
      </div>
      <div class="studio-group">
        <div class="studio-group-title">3. 車身厚度與輪胎</div>
        <div class="studio-opt-grid">
          ${opts.bodyWidths.map(bw => `<button type="button" class="studio-opt-btn ${(Number(studioDraft.bodyWidth) || 1.65) === bw.id ? 'active' : ''}" data-draw-bw="${bw.id}">${bw.name}</button>`).join('')}
          ${opts.wheelSizes.map(ws => `<button type="button" class="studio-opt-btn ${(Number(studioDraft.wheelScale) || 1) === ws.id ? 'active' : ''}" data-draw-ws="${ws.id}">${ws.name}</button>`).join('')}
        </div>
      </div>`;

    drawCanvas2D();
    bindDrawCanvasEvents();

    $('drawToolBrush').onclick = () => { drawTool = 'brush'; renderDrawEditor(); };
    $('drawToolFill').onclick = () => { drawTool = 'fill'; renderDrawEditor(); };
    $('drawToolEraser').onclick = () => { drawTool = 'eraser'; renderDrawEditor(); };
    document.querySelectorAll('[data-draw-tpl]').forEach(btn => {
      btn.onclick = () => {
        const tpl = DRAW_TEMPLATES[Number(btn.dataset.drawTpl)];
        paintTemplateOnLayer(tpl);
        drawCanvas2D();
        syncDrawnCarTo3D();
      };
    });
    document.querySelectorAll('[data-brush-col]').forEach(btn => {
      btn.onclick = () => { brushColor = btn.dataset.brushCol; if (drawTool === 'eraser') drawTool = 'brush'; renderDrawEditor(); };
    });
    $('brushColorPicker').oninput = e => { brushColor = e.target.value; if (drawTool === 'eraser') drawTool = 'brush'; };
    document.querySelectorAll('[data-brush-size]').forEach(btn => {
      btn.onclick = () => { brushSize = Number(btn.dataset.brushSize); renderDrawEditor(); };
    });
    $('drawUndoBtn').onclick = () => {
      if (paintHistory.length > 0) {
        const pCtx = ensurePaintLayer().getContext('2d');
        pCtx.putImageData(paintHistory.pop(), 0, 0);
        drawCanvas2D();
        syncDrawnCarTo3D();
      }
    };
    $('drawClearPaintBtn').onclick = () => {
      const pCtx = ensurePaintLayer().getContext('2d');
      paintHistory.push(pCtx.getImageData(0, 0, STUDIO_CW, STUDIO_CH));
      if (paintHistory.length > 15) paintHistory.shift();
      pCtx.clearRect(0, 0, STUDIO_CW, STUDIO_CH);
      paintLayerHasInk = false;
      studioDraft.outlinePoints = [];
      studioDraft.paintDataUrl = '';
      drawCanvas2D();
      window.Race3D.updatePreview(studioDraft);
    };
    document.querySelectorAll('[data-draw-bw]').forEach(btn => {
      btn.onclick = () => { studioDraft.bodyWidth = Number(btn.dataset.drawBw); renderDrawEditor(); window.Race3D.updatePreview(studioDraft); };
    });
    document.querySelectorAll('[data-draw-ws]').forEach(btn => {
      btn.onclick = () => { studioDraft.wheelScale = Number(btn.dataset.drawWs); renderDrawEditor(); window.Race3D.updatePreview(studioDraft); };
    });
  }

  function drawCanvas2D() {
    const cv = $('drawCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, STUDIO_CW, STUDIO_CH);

    // 淡格線與輪胎參考位置
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= STUDIO_CW; gx += 30) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, STUDIO_CH); ctx.stroke(); }
    for (let gy = 0; gy <= STUDIO_CH; gy += 28) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(STUDIO_CW, gy); ctx.stroke(); }

    const wR = 24 * (Number(studioDraft.wheelScale) || 1);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    [-0.94, 0.94].forEach(wx => {
      ctx.beginPath();
      ctx.arc(x2c(wx), y2c(0.42 * (Number(studioDraft.wheelScale) || 1)), wR, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('← 車尾', 8, 16);
    ctx.fillText('車頭 →', STUDIO_CW - 48, 16);

    ctx.drawImage(ensurePaintLayer(), 0, 0);
  }

  function bindDrawCanvasEvents() {
    const cv = $('drawCanvas');
    if (!cv) return;
    let drawing = false;
    const getPos = e => {
      const r = cv.getBoundingClientRect();
      return { cx: ((e.clientX - r.left) / r.width) * STUDIO_CW, cy: ((e.clientY - r.top) / r.height) * STUDIO_CH };
    };
    cv.onpointerdown = e => {
      const pt = getPos(e);
      if (drawTool === 'fill') {
        floodFillPaintLayer(pt.cx, pt.cy, brushColor);
        drawCanvas2D();
        syncDrawnCarTo3D();
        return;
      }
      drawing = true;
      if (cv.setPointerCapture) cv.setPointerCapture(e.pointerId);
      const pCtx = ensurePaintLayer().getContext('2d');
      paintHistory.push(pCtx.getImageData(0, 0, STUDIO_CW, STUDIO_CH));
      if (paintHistory.length > 15) paintHistory.shift();
      pCtx.save();
      pCtx.globalCompositeOperation = drawTool === 'eraser' ? 'destination-out' : 'source-over';
      pCtx.strokeStyle = brushColor;
      pCtx.lineWidth = brushSize;
      pCtx.lineCap = 'round';
      pCtx.lineJoin = 'round';
      pCtx.beginPath();
      pCtx.moveTo(pt.cx, pt.cy);
      pCtx.lineTo(pt.cx + 0.1, pt.cy + 0.1);
      pCtx.stroke();
      pCtx.restore();
      paintLayerHasInk = true;
      drawCanvas2D();
    };
    cv.onpointermove = e => {
      if (!drawing) return;
      const pt = getPos(e);
      const pCtx = ensurePaintLayer().getContext('2d');
      pCtx.save();
      pCtx.globalCompositeOperation = drawTool === 'eraser' ? 'destination-out' : 'source-over';
      pCtx.strokeStyle = brushColor;
      pCtx.lineWidth = brushSize;
      pCtx.lineCap = 'round';
      pCtx.lineJoin = 'round';
      pCtx.lineTo(pt.cx, pt.cy);
      pCtx.stroke();
      pCtx.restore();
      drawCanvas2D();
    };
    const finishStroke = () => {
      if (!drawing) return;
      drawing = false;
      syncDrawnCarTo3D();
    };
    cv.onpointerup = finishStroke;
    cv.onpointercancel = finishStroke;
  }

  function openCarStudio(editCarId = null) {
    studioEditId = editCarId;
    selectedBlockIdx = 0;
    drawTool = 'brush';
    brushSize = 12;
    paintHistory = [];
    paintLayerHasInk = false;
    const pCtx = ensurePaintLayer().getContext('2d');
    pCtx.clearRect(0, 0, STUDIO_CW, STUDIO_CH);

    const existing = editCarId ? state.customCars.find(c => c.id === editCarId) : null;
    if (existing) {
      studioDraft = JSON.parse(JSON.stringify(existing));
      if (!studioDraft.mode) studioDraft.mode = 'preset';
      if (studioDraft.mode === 'draw' && studioDraft.paintDataUrl) {
        paintLayerHasInk = true;
        const img = new Image();
        img.onload = () => { pCtx.drawImage(img, 0, 0); drawCanvas2D(); };
        img.src = studioDraft.paintDataUrl;
      }
    } else {
      const base = window.Race3D.getCarMeta(state.carId);
      studioDraft = {
        mode: 'preset',
        name: `我的戰車 ${state.customCars.length + 1}`,
        body: base.body || 'supercar',
        primary: base.primary || '#ff6b2b',
        secondary: base.secondary || '#ffd166',
        decal: base.decal || 'stripes',
        face: base.face || 'cool-led',
        topper: base.topper || 'gt-wing',
        wheelStyle: base.wheelStyle || 'sport',
        wheelScale: 1.0,
        bodyWidth: 1.65,
        blocks: BLOCK_PRESETS.sport.map(b => ({ ...b })),
        outlinePoints: DRAW_TEMPLATES[0].pts.map(p => ({ ...p })),
        paintDataUrl: ''
      };
    }
    $('customCarNameInput').value = studioDraft.name || '';
    $('carStudioModal').classList.remove('hidden');
    renderStudioControls();
    requestAnimationFrame(() => {
      window.Race3D.mountPreview($('carStudioPreview'), studioDraft);
    });
  }

  function closeCarStudio() {
    window.Race3D.unmountPreview();
    $('carStudioModal').classList.add('hidden');
  }

  function randomizeStudioDraft() {
    const opts = window.Race3D.CUSTOM_OPTIONS;
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const mode = studioDraft.mode || 'preset';
    if (mode === 'blocks') {
      const shapes = opts.blockShapes.map(s => s.id);
      studioDraft.blocks = [
        { shape: 'box', x: 0, y: 0.66, w: 2.6, h: 0.42, depth: 1.6, sym: 'center', rot: 0, color: pick(opts.swatches) },
        { shape: pick(shapes), x: 0.1, y: 1.12, w: 1.2, h: 0.55, depth: 1.3, sym: 'center', rot: 0, color: pick(opts.swatches) },
        { shape: pick(shapes), x: -1.1, y: 1.15, w: 0.6, h: 0.45, depth: 0.45, sym: 'both', rot: 0, color: pick(opts.swatches) }
      ];
      selectedBlockIdx = 0;
    } else if (mode === 'draw') {
      const tpl = pick(DRAW_TEMPLATES);
      studioDraft.primary = pick(opts.swatches);
      paintTemplateOnLayer(tpl);
      syncDrawnCarTo3D();
    } else {
      studioDraft.body = pick(opts.bodies).id;
      studioDraft.primary = pick(opts.swatches);
      studioDraft.secondary = pick(opts.swatches);
      studioDraft.decal = pick(opts.decals).id;
      studioDraft.face = pick(opts.faces).id;
      studioDraft.topper = pick(opts.toppers).id;
      studioDraft.wheelStyle = pick(opts.wheelStyles).id;
    }
    renderStudioControls();
    window.Race3D.updatePreview(studioDraft);
  }

  function saveCustomCar() {
    const cleanName = ($('customCarNameInput').value || '').trim() || `我的戰車 ${state.customCars.length + 1}`;
    const mode = studioDraft.mode || 'preset';
    if (mode === 'draw') {
      studioDraft.paintDataUrl = exportCompositePaint();
    }
    const bodyMeta = window.Race3D.CUSTOM_OPTIONS.bodies.find(b => b.id === studioDraft.body);
    const emoji = mode === 'blocks' ? '🧱' : mode === 'draw' ? '✏️' : (bodyMeta ? bodyMeta.emoji : '🏎️');
    const carObj = {
      ...studioDraft,
      id: studioEditId || `custom-${Date.now().toString(36)}`,
      name: cleanName,
      emoji
    };
    if (studioEditId) {
      const idx = state.customCars.findIndex(c => c.id === studioEditId);
      if (idx >= 0) state.customCars[idx] = carObj;
      else state.customCars.push(carObj);
    } else {
      state.customCars.push(carObj);
    }
    state.carId = carObj.id;
    localStorage.setItem(LS.car, carObj.id);
    saveCustomCarsToStorage();
    window.Race3D.setCar(carObj.id);
    renderShop();
    closeCarStudio();
    showToast(`🎉 「${carObj.name}」造好並開上賽道囉！`);
  }

  function buyOrEquip(kind, id, list) {
    const item = list.find(x => x.id === id);
    if (!item) return;
    if (!state.unlocked.includes(id)) {
      if (state.stars < item.cost) {
        showToast(`星星不夠喔！還差 ${item.cost - state.stars} ⭐，多答題就能解鎖！`);
        return;
      }
      addStars(-item.cost);
      state.unlocked.push(id);
      localStorage.setItem(LS.unlocked, JSON.stringify(state.unlocked));
      showToast(`🎉 解鎖成功：${item.name}！`);
    }
    if (kind === 'car') { state.carId = id; localStorage.setItem(LS.car, id); window.Race3D.setCar(id); }
    if (kind === 'theme') { state.themeId = id; localStorage.setItem(LS.theme, id); window.Race3D.setTheme(id); }
    if (kind === 'nitro') { state.nitroId = id; localStorage.setItem(LS.nitro, id); window.Race3D.setNitro(id); }
    renderShop();
  }

  // ===== 互動學習卡 =====
  function renderCardsTab() {
    const unit = getUnitById(state.unitId);
    const grid = $('cardsGrid');
    const tipsBox = $('grammarTipsBox');
    if (!unit) return;

    state.currentStudyItems = [];
    const lang = unit.subject === 'math' ? 'zh-TW' : 'en-US';

    if (unit.words && unit.words.length > 0) {
      state.currentStudyItems = unit.words.map(w => ({
        text: `${w.en}. ${w.example || ''}`.trim(),
        lang
      }));
      grid.innerHTML = unit.words.map((w, i) => `
        <div class="study-card" data-card-idx="${i}" title="點擊發音">
          <div class="study-emoji">${w.emoji || '📘'}</div>
          <div class="study-en">${w.en}</div>
          <div class="study-zh">${w.zh} ${w.phonetic || ''}</div>
          <div class="study-ex">${w.example || ''}</div>
        </div>`).join('');
    } else {
      const sample = generateUnitQuestions(unit.id, 3, 'normal');
      state.currentStudyItems = sample.map(s => ({
        text: `${s.speakText || s.prompt}。答案是 ${s.answer}。${s.explain || ''}`,
        lang: 'zh-TW'
      }));
      grid.innerHTML = sample.map((s, i) => `
        <div class="study-card" data-card-idx="${i}" title="點擊朗讀題目與解析">
          <div class="study-emoji">🧮</div>
          <div class="study-en">${s.prompt}</div>
          ${s.visualSvg || ''}
          <div class="study-zh">答案：${s.answer}</div>
          <div class="study-ex">${s.explain}</div>
        </div>`).join('');
    }

    document.querySelectorAll('.study-card').forEach(el => {
      el.onclick = () => {
        const item = state.currentStudyItems[Number(el.dataset.cardIdx)];
        if (item) {
          speak(item.text, item.lang);
          showToast('🔊 正在朗讀學習卡...');
        }
      };
    });

    const tips = unit.grammarTips || unit.concepts || [];
    tipsBox.innerHTML = tips.map((t, i) => `<div class="tip-item" data-tip-idx="${i}" style="cursor:pointer;" title="點擊朗讀重點">💡 <strong>${t.title}</strong>：${t.desc} 🔊</div>`).join('');
    document.querySelectorAll('.tip-item').forEach(el => {
      el.onclick = () => {
        const t = tips[Number(el.dataset.tipIdx)];
        if (t) speak(`${t.title}：${t.desc}`, 'zh-TW');
      };
    });
  }

  // ===== 平板雙人同機 PK =====
  function startPk() {
    state.pkP1 = 0;
    state.pkP2 = 0;
    state.pkIdx = 0;
    state.pkLocked = false;
    state.pkQuestions = generateUnitQuestions(state.unitId, 20, 'normal');
    updatePkBars();
    renderPkQuestion();
  }

  function updatePkBars() {
    const p1w = Math.round((state.pkP1 / state.pkTarget) * 100);
    const p2w = Math.round((state.pkP2 / state.pkTarget) * 100);
    $('pkP1Bar').style.width = `${p1w}%`;
    $('pkP1Bar').textContent = `${state.pkP1} / ${state.pkTarget}`;
    $('pkP2Bar').style.width = `${p2w}%`;
    $('pkP2Bar').textContent = `${state.pkP2} / ${state.pkTarget}`;
  }

  function renderPkQuestion() {
    if (state.pkP1 >= state.pkTarget || state.pkP2 >= state.pkTarget) {
      const winner = state.pkP1 >= state.pkTarget ? '🏎️ P1 紅車獲勝！' : '🚙 P2 藍車獲勝！';
      $('pkStatusBadge').textContent = `🏆 ${winner}`;
      $('pkP1Prompt').textContent = winner;
      $('pkP2Prompt').textContent = winner;
      $('pkP1Choices').innerHTML = '';
      $('pkP2Choices').innerHTML = '';
      addStars(5);
      playSfx('ok');
      return;
    }

    const q = state.pkQuestions[state.pkIdx % state.pkQuestions.length];
    state.pkLocked = false;
    $('pkStatusBadge').textContent = `⚡ 第 ${state.pkIdx + 1} 題搶答中`;
    $('pkP1Prompt').textContent = q.prompt;
    $('pkP2Prompt').textContent = q.prompt;

    const mkBtns = (player) => q.choices.map(c =>
      `<button type="button" class="pk-choice-btn" data-pk-p="${player}" data-val="${String(c).replace(/"/g, '&quot;')}">${c}</button>`
    ).join('');

    $('pkP1Choices').innerHTML = mkBtns(1);
    $('pkP2Choices').innerHTML = mkBtns(2);

    document.querySelectorAll('.pk-choice-btn').forEach(btn => {
      btn.onclick = () => {
        if (state.pkLocked) return;
        state.pkLocked = true;
        const p = Number(btn.dataset.pkP);
        const val = btn.dataset.val;
        if (val === String(q.answer)) {
          playSfx('ok');
          if (p === 1) state.pkP1++; else state.pkP2++;
          $('pkStatusBadge').textContent = `✅ P${p} 搶答成功！`;
        } else {
          playSfx('err');
          if (p === 1) state.pkP2++; else state.pkP1++;
          $('pkStatusBadge').textContent = `❌ P${p} 答錯，對手 +1 分！`;
        }
        updatePkBars();
        setTimeout(() => {
          state.pkIdx++;
          renderPkQuestion();
        }, 700);
      };
    });
  }

  // ===== 模擬考、錯題本、冠軍獎狀 =====
  function loadMistakes() {
    try { return JSON.parse(localStorage.getItem(LS.mistakes) || '[]'); } catch { return []; }
  }

  function saveMistake(q) {
    const list = loadMistakes();
    if (!list.some(m => m.prompt === q.prompt && m.unitId === state.unitId)) {
      list.unshift({
        unitId: state.unitId,
        subject: state.subject,
        grade: state.grade,
        prompt: q.prompt,
        answer: q.answer,
        explain: q.explain,
        choices: q.choices
      });
      localStorage.setItem(LS.mistakes, JSON.stringify(list.slice(0, 120)));
      renderMistakes();
    }
    window.OfflineSync.postOrQueue('/api/mistakes', {
      subject: state.subject,
      grade: state.grade,
      unitId: state.unitId,
      prompt: q.prompt,
      answer: String(q.answer)
    });
  }

  function renderMistakes() {
    const list = loadMistakes().filter(m => m.unitId === state.unitId);
    const wrap = $('mistakeList');
    if (list.length === 0) {
      wrap.innerHTML = '<p class="muted">🎉 本單元目前沒有錯題！繼續保持喔！</p>';
      return;
    }
    wrap.innerHTML = list.map(m => `
      <div class="mistake-item">
        <div>
          <strong>${m.prompt}</strong>
          <div class="muted">正解：${m.answer} ｜ ${m.explain || ''}</div>
        </div>
      </div>`).join('');
  }

  function startExam(count, useMistakes = false) {
    if (useMistakes) {
      const mList = loadMistakes().filter(m => m.unitId === state.unitId);
      if (mList.length === 0) {
        showToast('本單元沒有錯題可以復仇喔！');
        return;
      }
      state.examQuestions = mList;
    } else {
      state.examQuestions = generateUnitQuestions(state.unitId, count, 'normal');
    }
    state.examIdx = 0;
    state.examScore = 0;
    state.examActive = true;
    renderExamStep();
  }

  function renderExamStep() {
    const stage = $('examStage');
    if (state.examIdx >= state.examQuestions.length) {
      const total = state.examQuestions.length;
      const pct = Math.round((state.examScore / total) * 100);
      addStars(Math.max(3, Math.round(pct / 10)));
      uploadRecordToCloud('exam', state.examScore, total);
      drawCertificate(pct);
      stage.innerHTML = `
        <div class="question-panel" style="text-align:center;">
          <h3>🎓 測驗完成！得分：${pct} 分（答對 ${state.examScore} / ${total} 題）</h3>
          <p>下方冠軍獎狀已自動更新，可以按「下載獎狀圖」保存喔！</p>
        </div>`;
      return;
    }
    const q = state.examQuestions[state.examIdx];
    stage.innerHTML = `
      <div class="question-panel">
        <p class="q-prompt">第 ${state.examIdx + 1} / ${state.examQuestions.length} 題：${q.prompt}</p>
        ${q.visualSvg || ''}
        <div class="choices-grid">
          ${q.choices.map(c => `<button type="button" class="choice-btn exam-opt">${c}</button>`).join('')}
        </div>
      </div>`;
    document.querySelectorAll('.exam-opt').forEach(btn => {
      btn.onclick = () => {
        if (btn.textContent === String(q.answer)) {
          state.examScore++;
          playSfx('ok');
        } else {
          playSfx('err');
          saveMistake(q);
        }
        state.examIdx++;
        renderExamStep();
      };
    });
  }

  function drawCertificate(score = 100) {
    const canvas = $('certCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const name = ($('studentNameInput')?.value || '小小學霸').trim();
    const cls = ($('classNameInput')?.value || '').trim();
    const unit = getUnitById(state.unitId);

    ctx.fillStyle = '#fffdf5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#f59f00';
    ctx.lineWidth = 14;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64);

    ctx.fillStyle = '#d9480f';
    ctx.textAlign = 'center';
    ctx.font = 'bold 38px "Noto Sans TC", sans-serif';
    ctx.fillText('🏆 萌車學霸大冒險 冠軍獎狀', canvas.width / 2, 105);

    ctx.fillStyle = '#2b2d42';
    ctx.font = 'bold 30px "Noto Sans TC", sans-serif';
    ctx.fillText(`${cls ? cls + ' ' : ''}${name} 同學`, canvas.width / 2, 190);

    ctx.font = '24px "Noto Sans TC", sans-serif';
    ctx.fillText(`完成「${unit ? unit.title : '賽車挑戰'}」`, canvas.width / 2, 260);
    ctx.fillStyle = '#2b8a3e';
    ctx.font = 'bold 34px "Noto Sans TC", sans-serif';
    ctx.fillText(`榮獲 ${score} 分 優良成績！`, canvas.width / 2, 330);

    ctx.fillStyle = '#6c757d';
    ctx.font = '18px "Noto Sans TC", sans-serif';
    ctx.fillText(`累計學霸星星：${state.stars} ⭐ ｜ 日期：${new Date().toLocaleDateString('zh-TW')}`, canvas.width / 2, 420);
  }

  // ===== 老師題庫與線上 AI 生成 =====
  function renderCustomPacks() {
    const packs = window.AIModuleGen.loadCustomPacks();
    const wrap = $('customPacksList');
    if (packs.length === 0) {
      wrap.innerHTML = '<p class="muted">目前尚未建立自訂模組，請使用上方「AI 一鍵生成」或「貼上單字表」建立！</p>';
      return;
    }
    wrap.innerHTML = packs.map(p => `
      <div class="pack-item">
        <div>
          <strong>${p.title}</strong>（小${p.grade}${p.subject === 'math' ? '數學' : '英文'}・${p.questions.length}題）
          ${p.packCode ? `<span class="badge-pill">雲端碼: ${p.packCode}</span>` : ''}
        </div>
        <div class="exam-btn-group">
          <button type="button" class="btn btn-primary btn-sm" data-play-pack="${p.id}">🏁 立即開賽</button>
          <button type="button" class="btn btn-accent btn-sm" data-share-pack="${p.id}">☁️ 上傳並複製 LINE 連結</button>
          <button type="button" class="btn btn-ghost btn-sm" data-export-pack="${p.id}">⬇️ 匯出 JSON</button>
          <button type="button" class="btn btn-ghost btn-sm" data-del-pack="${p.id}">🗑️</button>
        </div>
      </div>`).join('');

    document.querySelectorAll('[data-play-pack]').forEach(b => b.onclick = () => {
      const p = packs.find(x => x.id === b.dataset.playPack);
      if (!p) return;
      state.subject = p.subject;
      state.grade = Number(p.grade);
      state.unitId = p.id;
      syncCurriculumBar();
      switchTab('race');
      startRace();
    });

    document.querySelectorAll('[data-share-pack]').forEach(b => b.onclick = async () => {
      const p = packs.find(x => x.id === b.dataset.sharePack);
      if (!p) return;
      try {
        const res = await fetch('/api/packs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(p)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '上傳失敗');
        p.packCode = data.packCode;
        window.AIModuleGen.upsertPack(p);
        renderCustomPacks();
        const url = `${location.origin}${location.pathname}?pack=${encodeURIComponent(data.packCode)}`;
        await navigator.clipboard?.writeText(url).catch(() => {});
        showToast(`✅ 已上傳雲端並複製 LINE 連結！代碼：${data.packCode}`);
      } catch (err) {
        showToast(`⚠️ 雲端上傳失敗（純靜態版僅支援本機或匯出 JSON）：${err.message}`);
      }
    });

    document.querySelectorAll('[data-export-pack]').forEach(b => b.onclick = () => {
      const p = packs.find(x => x.id === b.dataset.exportPack);
      if (!p) return;
      const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${p.title}.json`;
      a.click();
    });

    document.querySelectorAll('[data-del-pack]').forEach(b => b.onclick = () => {
      window.AIModuleGen.deleteLocalPack(b.dataset.delPack);
      renderCustomPacks();
      syncCurriculumBar();
    });
  }

  // ===== 雲端紀錄與排行榜 =====
  function uploadRecordToCloud(mode, correct, total) {
    const name = ($('studentNameInput')?.value || '小小學霸').trim();
    const className = ($('classNameInput')?.value || '未填班級').trim();
    const unit = getUnitById(state.unitId);
    window.OfflineSync.postOrQueue('/api/records', {
      studentName: name,
      className,
      subject: state.subject,
      grade: state.grade,
      unitId: state.unitId,
      unitTitle: unit ? unit.title : state.unitId,
      mode,
      correctCount: correct,
      totalCount: total,
      score: Math.round((correct / Math.max(1, total)) * 100),
      stars: state.stars
    });
  }

  async function refreshBoard() {
    try {
      const [lbRes, anRes] = await Promise.all([
        fetch('/api/leaderboard'),
        fetch('/api/analytics')
      ]);
      const lb = await lbRes.json();
      const an = await anRes.json();
      if (!lb.ok) throw new Error('API Error');

      $('boardSummary').innerHTML = `
        <div class="kpi-card"><span>總作答次數</span><strong>${an.totalPlays || 0}</strong></div>
        <div class="kpi-card"><span>平均正確率</span><strong>${an.avgScore || 0}%</strong></div>
        <div class="kpi-card"><span>累計錯題紀錄</span><strong>${an.totalMistakes || 0}</strong></div>`;

      $('leaderboardTableWrap').innerHTML = lb.rows.length
        ? `<table class="data-table"><thead><tr><th>名次</th><th>學生</th><th>班級</th><th>單元</th><th>分數</th></tr></thead><tbody>
            ${lb.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.student_name}</td><td>${r.class_name}</td><td>${r.unit_title}</td><td><strong>${r.score}%</strong></td></tr>`).join('')}
           </tbody></table>`
        : '<p class="muted">目前尚無雲端成績紀錄，快去跑一場賽車吧！</p>';

      $('mistakeHotspotWrap').innerHTML = an.hotspots.length
        ? `<table class="data-table"><thead><tr><th>錯題內容</th><th>正解</th><th>錯誤次數</th></tr></thead><tbody>
            ${an.hotspots.map(h => `<tr><td>${h.prompt}</td><td>${h.answer}</td><td><strong>${h.wrong_count}</strong></td></tr>`).join('')}
           </tbody></table>`
        : '<p class="muted">目前尚無錯題熱區統計。</p>';
    } catch {
      $('boardSummary').innerHTML = '<p class="muted">💡 目前為離線或純靜態模式，連線至 Cloudflare D1 雲端版即可查看全班即時排行。</p>';
    }
  }

  function switchTab(tab) {
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `panel-${tab}`));
    if (tab === 'board') refreshBoard();
  }

  // ===== URL 參數一鍵鎖定單元 / 雲端題包 =====
  async function applyUrlParams() {
    const params = new URLSearchParams(location.search);
    const packCode = params.get('pack');
    if (packCode) {
      try {
        const res = await fetch(`/api/packs/${encodeURIComponent(packCode)}`);
        const data = await res.json();
        if (data.ok && data.pack) {
          const norm = window.AIModuleGen.normalizePack(data.pack, data.pack.subject, data.pack.grade);
          norm.packCode = packCode;
          window.AIModuleGen.upsertPack(norm);
          state.subject = norm.subject;
          state.grade = Number(norm.grade);
          state.unitId = norm.id;
          showToast(`🎯 已自動載入老師分享的專屬賽道：${norm.title}`);
          return;
        }
      } catch {}
    }

    const subj = params.get('subject');
    const grade = Number(params.get('grade'));
    const sem = Number(params.get('sem'));
    const unit = params.get('unit');
    if (subj === 'en' || subj === 'math') state.subject = subj;
    if (grade >= 1 && grade <= 6) state.grade = grade;
    if (sem === 1 || sem === 2) state.semester = sem;
    if (unit) {
      state.unitId = unit;
      const found = getUnitById(unit);
      if (found && found.semester) state.semester = Number(found.semester);
      if (found && found.grade) state.grade = Number(found.grade);
    }
  }

  // ===== PWA 安裝與更新橫幅 =====
  function setupPwa() {
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      if (!sessionStorage.getItem('chibi_pwa_dismissed')) {
        $('pwa-install-banner').classList.remove('hidden');
      }
    });

    $('pwaInstallBtn').onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      $('pwa-install-banner').classList.add('hidden');
    };

    $('pwaDismissBtn').onclick = () => {
      sessionStorage.setItem('chibi_pwa_dismissed', '1');
      $('pwa-install-banner').classList.add('hidden');
    };

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').then(reg => {
        reg.update().catch(() => {});
        reg.onupdatefound = () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.onstatechange = () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              $('updateBanner').classList.remove('hidden');
            }
          };
        };
      }).catch(() => {});
    }

    $('updateBanner').onclick = () => window.location.reload(true);
  }

  // ===== 初始化 =====
  async function boot() {
    loadVoices();
    if ('speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = loadVoices;

    // LINE / FB 內建瀏覽器偵測
    if (/Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent)) {
      $('inapp-browser-banner').classList.remove('hidden');
    }
    $('closeInappBannerBtn').onclick = () => $('inapp-browser-banner').classList.add('hidden');

    // 字體大小
    const savedFs = localStorage.getItem(LS.fontSize) || 'md';
    document.documentElement.dataset.fontSize = savedFs;
    document.querySelectorAll('.fs-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.fs === savedFs);
      b.onclick = () => {
        document.documentElement.dataset.fontSize = b.dataset.fs;
        localStorage.setItem(LS.fontSize, b.dataset.fs);
        document.querySelectorAll('.fs-btn').forEach(x => x.classList.toggle('active', x === b));
      };
    });

    $('starCount').textContent = state.stars;
    $('studentNameInput').value = localStorage.getItem(LS.studentName) || '';
    $('classNameInput').value = localStorage.getItem(LS.className) || '';
    $('studentNameInput').onchange = e => { switchToProfile(e.target.value, $('classNameInput').value); };
    $('classNameInput').onchange = e => { switchToProfile($('studentNameInput').value, e.target.value); };
    $('profileBtn').onclick = openProfileModal;
    $('profileSaveBtn').onclick = () => {
      const name = $('profileNameInput').value.trim();
      const cls = $('profileClassInput').value.trim();
      if (!name) {
        showToast('請輸入學生姓名喔！');
        $('profileNameInput').focus();
        return;
      }
      switchToProfile(name, cls);
      $('profileModal').classList.add('hidden');
      showToast(`🏎️ 報到成功！${cls ? cls + ' ' : ''}${name}，出發囉！`);
    };
    $('profileGuestBtn').onclick = () => {
      $('profileModal').classList.add('hidden');
      showToast('已進入訪客模式，隨時可點右上角「點此報到」輸入姓名！');
    };
    syncProfileHeader();
    $('geminiKeyInput').value = window.AIModuleGen.getApiKey();
    $('geminiKeyInput').onchange = e => window.AIModuleGen.setApiKey(e.target.value);

    // 導覽與切換
    document.querySelectorAll('.nav-tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
    document.querySelectorAll('.subj-btn').forEach(b => b.onclick = () => {
      state.subject = b.dataset.subject;
      syncCurriculumBar();
      startRace();
    });
    document.querySelectorAll('.grade-btn').forEach(b => b.onclick = () => {
      state.grade = Number(b.dataset.grade);
      syncCurriculumBar();
      startRace();
    });
    document.querySelectorAll('.sem-btn').forEach(b => b.onclick = () => {
      state.semester = Number(b.dataset.sem);
      syncCurriculumBar();
      startRace();
    });
    $('unitSelect').onchange = e => {
      state.unitId = e.target.value;
      syncCurriculumBar();
      startRace();
    };

    $('copyLineLinkBtn').onclick = async () => {
      const url = `${location.origin}${location.pathname}?subject=${state.subject}&grade=${state.grade}&sem=${state.semester}&unit=${encodeURIComponent(state.unitId)}`;
      await navigator.clipboard?.writeText(url).catch(() => {});
      showToast('🔗 已複製 LINE 單元專屬連結！貼給學生點開直達本單元');
    };

    $('speedToggleBtn').onclick = () => {
      state.speechSlow = !state.speechSlow;
      $('speedIcon').textContent = state.speechSlow ? '🐢' : '🐇';
      $('speedLabel').textContent = state.speechSlow ? '慢速學習' : '正常語速';
    };
    $('sfxToggleBtn').onclick = () => {
      state.sfxOn = !state.sfxOn;
      $('sfxToggleBtn').textContent = state.sfxOn ? '🔊 音效開' : '🔇 音效關';
    };

    const syncBgmBtn = () => {
      const on = window.BGMEngine.isPlaying();
      $('bgmToggleBtn').textContent = on ? '🎵 音樂開' : '🎵 音樂關';
      $('bgmToggleBtn').classList.toggle('active', on);
    };
    $('bgmToggleBtn').onclick = () => {
      window.BGMEngine.toggle();
      syncBgmBtn();
    };
    $('bgmTrackSelect').onchange = e => {
      window.BGMEngine.setTrack(e.target.value);
      if (!window.BGMEngine.isPlaying()) window.BGMEngine.start();
      syncBgmBtn();
    };
    $('bgmUploadBtn').onclick = () => $('bgmFileInput').click();
    $('bgmFileInput').onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const label = window.BGMEngine.loadCustomFile(file);
      let opt = $('bgmTrackSelect').querySelector('option[value="custom"]');
      if (!opt) {
        opt = document.createElement('option');
        opt.value = 'custom';
        $('bgmTrackSelect').appendChild(opt);
      }
      opt.textContent = `🎧 自選：${label}`;
      $('bgmTrackSelect').value = 'custom';
      syncBgmBtn();
      showToast(`🎵 已載入並播放自選音樂：${label}`);
    };

    $('raceCamBtn').onclick = () => showToast(`🎥 切換至：${window.Race3D.cycleCam()}`);
    $('raceRestartBtn').onclick = startRace;
    $('playAllCardsBtn').onclick = () => {
      if (state.currentStudyItems.length > 0) {
        const allText = state.currentStudyItems.map(x => x.text).join('。 ');
        speak(allText, state.currentStudyItems[0].lang);
        showToast('🔊 正在全部朗讀一次...');
      }
    };

    // PK
    $('pkFlipBtn').onclick = () => {
      state.pkFlipped = !state.pkFlipped;
      $('pkP2Half').classList.toggle('flipped', state.pkFlipped);
    };
    $('pkStartBtn').onclick = startPk;

    // 模擬考與獎狀
    document.querySelectorAll('[data-exam-count]').forEach(b => b.onclick = () => startExam(Number(b.dataset.examCount), false));
    $('revengeQuizBtn').onclick = () => startExam(10, true);
    $('clearMistakesBtn').onclick = () => {
      const remain = loadMistakes().filter(m => m.unitId !== state.unitId);
      localStorage.setItem(LS.mistakes, JSON.stringify(remain));
      renderMistakes();
      showToast('已清空本單元錯題！');
    };
    $('downloadCertBtn').onclick = () => {
      const a = document.createElement('a');
      a.download = '萌車學霸冠軍獎狀.png';
      a.href = $('certCanvas').toDataURL('image/png');
      a.click();
    };

    // 線上 AI 出題 & 快速貼上
    $('aiGenerateBtn').onclick = async () => {
      const topic = $('aiTopicInput').value.trim();
      if (!topic) { showToast('請先輸入主題描述喔！'); return; }
      const statusEl = $('aiGenStatus');
      statusEl.classList.remove('hidden');
      statusEl.textContent = '⏳ 啟動 AI 動態生成中...';
      try {
        const res = await window.AIModuleGen.generateWithAI({
          topic,
          subject: $('aiSubjectSelect').value,
          grade: Number($('aiGradeSelect').value),
          count: Number($('aiCountSelect').value),
          onProgress: msg => { statusEl.textContent = `⏳ ${msg}`; }
        });
        const pack = res.pack || res;
        window.AIModuleGen.upsertPack(pack);
        statusEl.textContent = `✅ 生成成功！${res.usedModel ? `(使用模型: ${res.usedModel})` : ''}\n已加入「${pack.title}」共 ${pack.questions.length} 題！`;
        renderCustomPacks();
        state.subject = pack.subject;
        state.grade = Number(pack.grade);
        state.unitId = pack.id;
        syncCurriculumBar();
        startRace();
      } catch (err) {
        statusEl.textContent = `❌ ${err.message}`;
      }
    };

    $('quickParseBtn').onclick = () => {
      try {
        const pack = window.AIModuleGen.parseQuickText({
          title: $('quickPackTitle').value.trim() || '老師快速題庫',
          subject: $('quickPackSubject').value,
          grade: Number($('quickPackGrade').value),
          text: $('quickPackTextarea').value
        });
        window.AIModuleGen.upsertPack(pack);
        renderCustomPacks();
        state.subject = pack.subject;
        state.grade = Number(pack.grade);
        state.unitId = pack.id;
        syncCurriculumBar();
        startRace();
        showToast(`⚡ 已建立「${pack.title}」(${pack.questions.length} 題)！`);
      } catch (err) {
        showToast(`⚠️ ${err.message}`);
      }
    };

    $('importJsonBtn').onclick = () => $('importJsonFile').click();
    $('importJsonFile').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const json = JSON.parse(await file.text());
        const pack = window.AIModuleGen.normalizePack(json, json.subject, json.grade);
        window.AIModuleGen.upsertPack(pack);
        renderCustomPacks();
        syncCurriculumBar();
        showToast(`📥 已匯入「${pack.title}」！`);
      } catch (err) {
        showToast(`JSON 格式錯誤：${err.message}`);
      }
    };

    $('refreshBoardBtn').onclick = refreshBoard;

    // DIY 造車工坊事件
    if ($('openCarStudioBtn')) $('openCarStudioBtn').onclick = () => openCarStudio(null);
    if ($('carStudioCloseX')) $('carStudioCloseX').onclick = closeCarStudio;
    if ($('carStudioCancelBtn')) $('carStudioCancelBtn').onclick = closeCarStudio;
    if ($('randomCarBtn')) $('randomCarBtn').onclick = randomizeStudioDraft;
    if ($('carStudioSaveBtn')) $('carStudioSaveBtn').onclick = saveCustomCar;
    document.querySelectorAll('[data-studio-mode]').forEach(btn => {
      btn.onclick = () => {
        studioDraft.mode = btn.dataset.studioMode;
        if (studioDraft.mode === 'draw' && !paintLayerHasInk) {
          paintTemplateOnLayer(DRAW_TEMPLATES[0]);
          syncDrawnCarTo3D();
        }
        renderStudioControls();
        window.Race3D.updatePreview(studioDraft);
      };
    });

    // 20 分鐘護眼提醒
    setTimeout(() => $('eyecareModal').classList.remove('hidden'), 20 * 60 * 1000);
    $('eyecareCloseBtn').onclick = () => $('eyecareModal').classList.add('hidden');

    // 初始化 3D、離線佇列、URL 參數、PWA
    await applyUrlParams();
    window.Race3D.setCustomCars(state.customCars);
    window.Race3D.init($('race3DContainer'));
    if (window.Race3D.isFallback2D()) {
      $('race3DContainer').classList.add('hidden');
      $('race2DFallback').classList.remove('hidden');
    }
    window.Race3D.setCar(state.carId);
    window.Race3D.setTheme(state.themeId);
    window.Race3D.setNitro(state.nitroId);

    window.OfflineSync.init(cnt => {
      $('offlineCount').textContent = String(cnt);
      $('offlineQueuePill').classList.toggle('hidden', cnt === 0);
    });

    renderShop();
    renderCustomPacks();
    syncCurriculumBar();
    startRace();
    setupPwa();

    if (!(localStorage.getItem(LS.studentName) || '').trim()) {
      openProfileModal();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
