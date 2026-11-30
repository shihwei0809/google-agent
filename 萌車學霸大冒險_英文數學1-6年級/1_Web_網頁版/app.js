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
    activeProfile: 'chibi_active_profile_v1'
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
      localStorage.setItem(LS.mistakes, JSON.stringify(existing.mistakes || []));
    } else {
      state.stars = 20;
      state.carId = 'orange-turbo';
      state.themeId = 'meadow';
      state.nitroId = 'fire';
      state.unlocked = ['orange-turbo', 'meadow', 'fire'];
      localStorage.setItem(LS.mistakes, '[]');
    }

    localStorage.setItem(LS.stars, String(state.stars));
    localStorage.setItem(LS.car, state.carId);
    localStorage.setItem(LS.theme, state.themeId);
    localStorage.setItem(LS.nitro, state.nitroId);
    localStorage.setItem(LS.unlocked, JSON.stringify(state.unlocked));

    $('starCount').textContent = state.stars;
    if ($('studentNameInput')) $('studentNameInput').value = cleanName;
    if ($('classNameInput')) $('classNameInput').value = cleanCls;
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

  // ===== 車庫商店 =====
  function renderShop() {
    $('garageGrid').innerHTML = window.Race3D.CARS.map(c => {
      const owned = state.unlocked.includes(c.id);
      const active = state.carId === c.id;
      return `<button type="button" class="shop-pill ${active ? 'active' : ''}" data-buy-car="${c.id}">
        ${c.emoji} ${c.name} ${owned ? (active ? '✓' : '') : `(${c.cost}⭐)`}
      </button>`;
    }).join('');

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
    document.querySelectorAll('[data-buy-theme]').forEach(btn => btn.onclick = () => buyOrEquip('theme', btn.dataset.buyTheme, window.Race3D.THEMES));
    document.querySelectorAll('[data-buy-nitro]').forEach(btn => btn.onclick = () => buyOrEquip('nitro', btn.dataset.buyNitro, window.Race3D.NITROS));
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

    // 20 分鐘護眼提醒
    setTimeout(() => $('eyecareModal').classList.remove('hidden'), 20 * 60 * 1000);
    $('eyecareCloseBtn').onclick = () => $('eyecareModal').classList.add('hidden');

    // 初始化 3D、離線佇列、URL 參數、PWA
    await applyUrlParams();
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
