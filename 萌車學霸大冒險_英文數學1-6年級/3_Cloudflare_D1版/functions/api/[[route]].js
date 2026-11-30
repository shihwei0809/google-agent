// Cloudflare Pages Functions REST API for 萌車學霸大冒險
// 嚴格遵守：單列原子 SQL、Asia/Taipei 時區、Rule 10 動態 Gemini 模型偵測

function twNow() {
  const parts = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}+08:00`;
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify({ ...data, serverTimeMs: Date.now() }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

async function handleAiGenerate(env, body) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonRes({ ok: false, error: '雲端尚未設定 GEMINI_API_KEY，請老師直接在畫面上輸入自己的 Gemini API Key。' }, 400);
  }
  const prompt = body.prompt || '';
  if (!prompt) return jsonRes({ ok: false, error: '缺少 prompt' }, 400);

  // Rule 10: 動態向 Google 查詢可用模型
  const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
  if (!listRes.ok) {
    return jsonRes({ ok: false, error: `查詢模型失敗 (${listRes.status})` }, 502);
  }
  const listData = await listRes.json();
  const models = (listData.models || [])
    .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent') && !m.name.includes('embedding'))
    .map(m => m.name.replace('models/', ''))
    .sort((a, b) => (b.includes('flash') ? 1 : 0) - (a.includes('flash') ? 1 : 0));

  const tried = [];
  let lastError = '';
  for (const model of models.slice(0, 6)) {
    tried.push(model);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!res.ok) {
      lastError = `${model} (${res.status})`;
      continue;
    }
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const s = cleaned.indexOf('{');
    const e = cleaned.lastIndexOf('}');
    if (s >= 0 && e > s) {
      try {
        const pack = JSON.parse(cleaned.slice(s, e + 1));
        return jsonRes({ ok: true, pack, usedModel: model });
      } catch (err) {
        lastError = `${model}: JSON parse error`;
      }
    }
  }
  return jsonRes({ ok: false, error: `模型嘗試失敗 (${tried.join(', ')}): ${lastError}` }, 502);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return jsonRes({ ok: true });

  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '');
  const db = env.DB;

  try {
    // 1. 健康檢查
    if (path === 'health' && request.method === 'GET') {
      await db.prepare('SELECT 1 AS ok').first();
      return jsonRes({ ok: true, db: 'connected', twTime: twNow() });
    }

    // 2. 寫入成績（高併發原子單列 INSERT RETURNING）
    if (path === 'records' && request.method === 'POST') {
      const b = await request.json();
      const studentName = String(b.studentName || '小小學霸').slice(0, 32);
      const className = String(b.className || '未填班級').slice(0, 24);
      const subject = b.subject === 'math' ? 'math' : 'en';
      const grade = Number(b.grade || 3);
      const unitId = String(b.unitId || 'unit3').slice(0, 64);
      const unitTitle = String(b.unitTitle || unitId).slice(0, 80);
      const mode = String(b.mode || 'race').slice(0, 20);
      const correctCount = Number(b.correctCount || 0);
      const totalCount = Number(b.totalCount || 10);
      const score = Number(b.score || 0);
      const stars = Number(b.stars || 0);

      const row = await db.prepare(
        `INSERT INTO race_records (student_name, class_name, subject, grade, unit_id, unit_title, mode, correct_count, total_count, score, stars, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, created_at`
      ).bind(studentName, className, subject, grade, unitId, unitTitle, mode, correctCount, totalCount, score, stars, twNow()).first();

      return jsonRes({ ok: true, id: row.id, createdAt: row.created_at });
    }

    // 3. 寫入錯題統計（原子 UPSERT）
    if (path === 'mistakes' && request.method === 'POST') {
      const b = await request.json();
      const subject = b.subject === 'math' ? 'math' : 'en';
      const grade = Number(b.grade || 3);
      const unitId = String(b.unitId || 'unknown').slice(0, 64);
      const prompt = String(b.prompt || '').slice(0, 240);
      const answer = String(b.answer || '').slice(0, 120);
      if (!prompt) return jsonRes({ ok: false, error: 'missing prompt' }, 400);

      await db.prepare(
        `INSERT INTO race_mistakes (subject, grade, unit_id, prompt, answer, wrong_count, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(unit_id, prompt) DO UPDATE SET wrong_count = wrong_count + 1, updated_at = excluded.updated_at`
      ).bind(subject, grade, unitId, prompt, answer, twNow()).run();

      return jsonRes({ ok: true });
    }

    // 4. 班級排行榜
    if (path === 'leaderboard' && request.method === 'GET') {
      const { results } = await db.prepare(
        `SELECT student_name, class_name, subject, grade, unit_title, score, created_at
         FROM race_records
         ORDER BY score DESC, id DESC
         LIMIT 30`
      ).all();
      return jsonRes({ ok: true, rows: results || [] });
    }

    // 5. 錯題熱區與總覽統計
    if (path === 'analytics' && request.method === 'GET') {
      const agg = await db.prepare(
        `SELECT COUNT(*) AS totalPlays, COALESCE(ROUND(AVG(score)), 0) AS avgScore FROM race_records`
      ).first();
      const mAgg = await db.prepare(
        `SELECT COALESCE(SUM(wrong_count), 0) AS totalMistakes FROM race_mistakes`
      ).first();
      const { results } = await db.prepare(
        `SELECT subject, grade, unit_id, prompt, answer, wrong_count FROM race_mistakes ORDER BY wrong_count DESC LIMIT 10`
      ).all();

      return jsonRes({
        ok: true,
        totalPlays: agg?.totalPlays || 0,
        avgScore: agg?.avgScore || 0,
        totalMistakes: mAgg?.totalMistakes || 0,
        hotspots: results || []
      });
    }

    // 6. 自訂題包 CRUD (?pack=CODE)
    if (path === 'packs' && request.method === 'POST') {
      const b = await request.json();
      const packCode = (b.packCode && /^[A-Za-z0-9_-]{4,16}$/.test(b.packCode))
        ? b.packCode
        : `P${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const title = String(b.title || '老師自訂題包').slice(0, 80);
      const subject = b.subject === 'math' ? 'math' : 'en';
      const grade = Number(b.grade || 3);
      const packJson = JSON.stringify(b);

      await db.prepare(
        `INSERT INTO race_custom_packs (pack_code, title, subject, grade, pack_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(pack_code) DO UPDATE SET title = excluded.title, pack_json = excluded.pack_json`
      ).bind(packCode, title, subject, grade, packJson, twNow()).run();

      return jsonRes({ ok: true, packCode });
    }

    if (path.startsWith('packs/') && request.method === 'GET') {
      const code = decodeURIComponent(path.slice('packs/'.length));
      const row = await db.prepare(`SELECT pack_json FROM race_custom_packs WHERE pack_code = ?`).bind(code).first();
      if (!row) return jsonRes({ ok: false, error: '找不到此題包代碼' }, 404);
      return jsonRes({ ok: true, pack: JSON.parse(row.pack_json) });
    }

    if (path.startsWith('packs/') && request.method === 'DELETE') {
      const code = decodeURIComponent(path.slice('packs/'.length));
      await db.prepare(`DELETE FROM race_custom_packs WHERE pack_code = ?`).bind(code).run();
      return jsonRes({ ok: true });
    }

    // 7. 線上 AI 生成代理
    if (path === 'ai-generate' && request.method === 'POST') {
      const b = await request.json();
      return await handleAiGenerate(env, b);
    }

    return jsonRes({ ok: false, error: 'Not Found' }, 404);
  } catch (err) {
    return jsonRes({ ok: false, error: err.message || 'Internal Error' }, 500);
  }
}
