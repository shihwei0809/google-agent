// 線上 AI 動態模組生成器 + 老師自訂題包引擎 (遵守 Rule 10 動態模型偵測與降級)
window.AIModuleGen = (() => {
  'use strict';

  const LS_KEY = 'chibi_custom_packs_v1';
  const LS_API_KEY = 'chibi_gemini_api_key';
  const LS_MODELS_CACHE = 'chibi_gemini_models_cache_v1';
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 小時快取

  function loadCustomPacks() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function saveCustomPacks(packs) {
    localStorage.setItem(LS_KEY, JSON.stringify(packs));
  }

  function upsertPack(pack) {
    const packs = loadCustomPacks();
    const idx = packs.findIndex(p => p.id === pack.id);
    if (idx >= 0) packs[idx] = pack;
    else packs.unshift(pack);
    saveCustomPacks(packs);
    return pack;
  }

  function deleteLocalPack(id) {
    const packs = loadCustomPacks().filter(p => p.id !== id);
    saveCustomPacks(packs);
  }

  function getApiKey() {
    return (localStorage.getItem(LS_API_KEY) || '').trim();
  }

  function setApiKey(key) {
    localStorage.setItem(LS_API_KEY, (key || '').trim());
  }

  // Rule 10: 動態查詢 Google 官方 /v1beta/models，依版本由新到舊排序，絕不寫死過期版號
  async function fetchAvailableModels(apiKey, forceRefresh = false) {
    if (!forceRefresh) {
      try {
        const cached = JSON.parse(localStorage.getItem(LS_MODELS_CACHE) || 'null');
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.models) && cached.models.length > 0) {
          return cached.models;
        }
      } catch {}
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`無法取得模型列表 (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = await res.json();
    const raw = (data.models || []).filter(m =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      m.name &&
      !m.name.includes('embedding') &&
      !m.name.includes('imagen') &&
      !m.name.includes('aqa')
    );

    // 優先序：gemini-flash-latest -> 含 flash 且版號較新 -> 含 pro -> 其餘
    const score = name => {
      const n = name.replace('models/', '').toLowerCase();
      if (n === 'gemini-flash-latest') return 1000;
      let s = 0;
      if (n.includes('flash')) s += 400;
      else if (n.includes('pro')) s += 200;
      const verMatch = n.match(/gemini-(\d+)(?:\.(\d+))?/);
      if (verMatch) s += Number(verMatch[1]) * 50 + Number(verMatch[2] || 0) * 5;
      if (n.includes('lite')) s -= 20;
      return s;
    };

    const sorted = raw
      .map(m => m.name.replace('models/', ''))
      .sort((a, b) => score(b) - score(a));

    if (sorted.length === 0) {
      throw new Error('Google API 未回傳任何支援 generateContent 的可用模型');
    }

    localStorage.setItem(LS_MODELS_CACHE, JSON.stringify({ ts: Date.now(), models: sorted }));
    return sorted;
  }

  function buildPrompt(topic, subject, grade, count) {
    const subjLabel = subject === 'math' ? '數學' : '英文';
    return `你是一位台灣國小${grade}年級${subjLabel}老師，請針對主題「${topic}」設計一份給小學生玩的賽車競速教學模組。
請嚴格只輸出合法 JSON（不要加 markdown \`\`\`json 標記，也不要任何前後說明文字），格式如下：
{
  "title": "模組標題（15字內）",
  "subtitle": "小${grade}${subjLabel}・AI 專屬賽道",
  "subject": "${subject}",
  "grade": ${Number(grade)},
  "words": [
    { "en": "單字或關鍵詞", "zh": "中文意思或公式", "phonetic": "[音標或提示]", "emoji": "🌟", "example": "簡短例句或算式說明" }
  ],
  "questions": [
    {
      "prompt": "題目內容（清楚簡短）",
      "speakText": "朗讀用的文字（英文題填英文、數學題填中文）",
      "choices": ["選項A", "選項B", "選項C", "選項D"],
      "answer": "必須與 choices 中其中一項完全相同",
      "explain": "給小朋友看的白話詳解"
    }
  ]
}
要求：
1. questions 必須剛好 ${count} 題，每題 4 個不重複選項，answer 必須完全等於 choices 之一。
2. words 至少 4~6 筆重點單字或觀念卡。
3. 難度適合台灣 108 課綱國小${grade}年級。`;
  }

  function extractJson(text) {
    const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('AI 回傳內容不含有效 JSON');
    return JSON.parse(cleaned.slice(start, end + 1));
  }

  function normalizePack(raw, subject, grade) {
    const id = raw.id || `custom_${Date.now().toString(36)}`;
    const questions = (raw.questions || []).filter(q => q.prompt && Array.isArray(q.choices) && q.choices.length >= 2 && q.answer);
    if (questions.length === 0) throw new Error('題庫內沒有有效題目');
    return {
      id,
      packCode: raw.packCode || '',
      title: raw.title || '老師自訂賽道',
      subtitle: raw.subtitle || `小${grade}${subject === 'math' ? '數學' : '英文'}・自訂模組`,
      subject: raw.subject || subject || 'en',
      grade: Number(raw.grade || grade || 3),
      isCustom: true,
      words: Array.isArray(raw.words) ? raw.words : [],
      concepts: Array.isArray(raw.concepts) ? raw.concepts : [],
      questions: questions.map(q => ({
        ...q,
        speakLang: (raw.subject || subject) === 'math' ? 'zh-TW' : 'en-US'
      })),
      createdAt: raw.createdAt || new Date().toISOString()
    };
  }

  // 線上 AI 生成（支援前端直連 Gemini 動態模型 或 後端 /api/ai-generate）
  async function generateWithAI({ topic, subject = 'en', grade = 3, count = 10, onProgress }) {
    const apiKey = getApiKey();
    const prompt = buildPrompt(topic, subject, grade, count);

    // 若未填前端 Key，嘗試走後端代理（若雲端有設 GEMINI_API_KEY secret）
    if (!apiKey) {
      if (onProgress) onProgress('正在透過雲端 AI 代理生成題庫...');
      const res = await fetch('/api/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, subject, grade, count, prompt })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '請先輸入您的 Gemini API Key（免費申請），或請管理員於雲端設定 GEMINI_API_KEY。');
      }
      return normalizePack(data.pack, subject, grade);
    }

    // Rule 10: 動態取得模型清單 + 降級迴圈
    if (onProgress) onProgress('正在向 Google 查詢最新可用 Gemini 模型...');
    let models = await fetchAvailableModels(apiKey, false);
    const tried = [];
    let lastError = '';

    const tryModels = async list => {
      for (const model of list) {
        tried.push(model);
        if (onProgress) onProgress(`嘗試模型：${model} 生成中...`);
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7 }
            })
          });
          if (!res.ok) {
            const errBody = await res.text();
            lastError = `${model} (${res.status}): ${errBody.slice(0, 180)}`;
            if (res.status === 404 || res.status === 429 || res.status === 403 || res.status >= 500) {
              continue;
            }
            throw new Error(lastError);
          }
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = extractJson(text);
          return { pack: normalizePack(parsed, subject, grade), usedModel: model };
        } catch (err) {
          lastError = `${model}: ${err.message}`;
        }
      }
      return null;
    };

    let result = await tryModels(models.slice(0, 6));
    if (!result) {
      // 快取清單全失效時，強制重拉一次 /v1beta/models 再試
      models = await fetchAvailableModels(apiKey, true);
      result = await tryModels(models.slice(0, 6));
    }
    if (!result) {
      throw new Error(`所有可用模型皆呼叫失敗。\n已嘗試模型：${tried.join(' → ')}\n最後錯誤：${lastError}`);
    }
    return result;
  }

  // 30 秒貼上文字快速轉賽道（支援「單字,中文,例句」或「題目|正解|干擾1|干擾2|干擾3|解析」）
  function parseQuickText({ title, subject = 'en', grade = 3, text }) {
    const lines = (text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) throw new Error('請至少輸入一行內容');

    const words = [];
    const questions = [];

    for (const line of lines) {
      if (line.includes('|')) {
        const parts = line.split('|').map(s => s.trim());
        if (parts.length >= 3) {
          const [prompt, answer, ...rest] = parts;
          const distractors = rest.slice(0, 3);
          const explain = rest[3] || `正確答案是 ${answer}`;
          const choices = [answer, ...distractors];
          while (choices.length < 4) choices.push(`選項${choices.length + 1}`);
          questions.push({
            prompt,
            speakText: prompt,
            choices: choices.sort(() => Math.random() - 0.5),
            answer,
            explain
          });
        }
      } else {
        const parts = line.split(/[,，\t]/).map(s => s.trim());
        if (parts.length >= 2) {
          words.push({
            en: parts[0],
            zh: parts[1],
            phonetic: '',
            emoji: '📘',
            example: parts[2] || `${parts[0]} — ${parts[1]}`
          });
        }
      }
    }

    // 若貼的是單字表，自動轉出測驗題
    if (questions.length === 0 && words.length >= 2) {
      words.forEach((w, idx) => {
        const others = words.filter(x => x.en !== w.en).sort(() => Math.random() - 0.5).slice(0, 3);
        const choices = [w.zh, ...others.map(o => o.zh)].sort(() => Math.random() - 0.5);
        questions.push({
          prompt: `「${w.en}」的意思是哪一個？`,
          speakText: w.en,
          choices,
          answer: w.zh,
          explain: `${w.en} = ${w.zh}。${w.example || ''}`
        });
      });
    }

    return normalizePack({ title, subject, grade, words, questions }, subject, grade);
  }

  return {
    loadCustomPacks,
    upsertPack,
    deleteLocalPack,
    getApiKey,
    setApiKey,
    generateWithAI,
    parseQuickText,
    normalizePack
  };
})();
