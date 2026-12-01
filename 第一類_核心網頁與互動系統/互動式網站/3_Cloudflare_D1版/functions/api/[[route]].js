// Cloudflare Pages Functions REST API — 企業 SOP 互動影音教學平台 (v2.0.0)
// 共用主庫 hs-material-report-db (edu_* 前綴) + 高併發原子寫入 + 台灣時區 (Asia/Taipei UTC+8) + Rule 10 動態模型偵測

let cachedModels = null;
let cachedModelsAt = 0;
const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function nowTaipei() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).format(new Date()).replace(/\//g, '-');
}

function json(data, status = 200) {
  return new Response(JSON.stringify({
    ...data,
    serverTimeMs: Date.now(),
    serverTimeTaipei: nowTaipei()
  }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password, X-Gemini-Key'
    }
  });
}

function requireAdmin(request, env) {
  const expected = String(env.ADMIN_PASSWORD || '8888').trim();
  const provided = String(request.headers.get('X-Admin-Password') || '').trim();
  if (!provided || provided !== expected) {
    return json({ error: '此功能僅限管理員使用，請先驗證管理密碼' }, 401);
  }
  return null;
}

async function ensureLiveAudioTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS edu_live_audio (
      course_id TEXT PRIMARY KEY,
      active INTEGER NOT NULL DEFAULT 0,
      sfu_session_id TEXT NOT NULL DEFAULT '',
      track_name TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    )
  `).run();
}

async function ensureLivePresenceTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS edu_live_presence (
      course_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      learner_name TEXT NOT NULL DEFAULT '未填姓名學員',
      role TEXT NOT NULL DEFAULT 'student',
      listening INTEGER NOT NULL DEFAULT 0,
      last_seen_ms INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (course_id, client_id)
    )
  `).run();
}

async function ensureLiveAudioChunksTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS edu_live_audio_chunks (
      course_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      data_b64 TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (course_id, seq)
    )
  `).run();
}

async function cfCallsFetch(env, path, method = 'POST', body = undefined) {
  const appId = String(env.CF_CALLS_APP_ID || '').trim();
  const appSecret = String(env.CF_CALLS_APP_SECRET || '').trim();
  if (!appId || !appSecret) {
    const err = new Error('尚未設定 Cloudflare Realtime SFU 環境變數 (CF_CALLS_APP_ID / CF_CALLS_APP_SECRET)');
    err.status = 503;
    throw err;
  }
  const headers = {
    'Authorization': `Bearer ${appSecret}`
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(appId)}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.errorCode) {
    const msg = data.errorDescription || data.error || `HTTP ${resp.status}`;
    const err = new Error(`Cloudflare SFU 錯誤: ${msg}`);
    err.status = 502;
    throw err;
  }
  return data;
}

function scoreModelName(name) {
  if (name === 'gemini-flash-latest') return 100000;
  if (name === 'gemini-pro-latest') return 90000;
  const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/);
  const ver = verMatch ? parseFloat(verMatch[1]) * 1000 : 0;
  let bonus = 0;
  if (name.includes('flash')) bonus += 200;
  if (name.includes('lite')) bonus -= 50;
  if (name.includes('pro')) bonus += 100;
  if (name.includes('exp') || name.includes('preview')) bonus -= 20;
  return ver + bonus;
}

async function discoverGeminiModels(apiKey, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedModels && (now - cachedModelsAt) < MODEL_CACHE_TTL_MS) {
    return cachedModels;
  }
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`無法查詢 /v1beta/models (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const list = (data.models || [])
    .filter(m =>
      Array.isArray(m.supportedGenerationMethods) &&
      m.supportedGenerationMethods.includes('generateContent') &&
      m.name && m.name.includes('gemini') &&
      !m.name.includes('embedding') &&
      !m.name.includes('tts') &&
      !m.name.includes('image')
    )
    .map(m => m.name.replace(/^models\//, ''));

  const sorted = [...new Set(list)].sort((a, b) => scoreModelName(b) - scoreModelName(a));
  if (sorted.length > 0) {
    cachedModels = sorted;
    cachedModelsAt = now;
  }
  return sorted;
}

async function callGeminiWithDynamicFallback(apiKey, requestPayload) {
  const attempted = [];
  let lastError = '';

  for (let pass = 0; pass < 2; pass++) {
    const forceRefresh = pass === 1;
    let models = [];
    try {
      models = await discoverGeminiModels(apiKey, forceRefresh);
    } catch (e) {
      lastError = e.message;
      continue;
    }

    for (const modelName of models) {
      if (attempted.includes(modelName) && !forceRefresh) continue;
      attempted.push(modelName);
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload)
          }
        );
        if (resp.ok) {
          const parsed = await resp.json();
          const text = parsed?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (text) {
            return { text, modelUsed: modelName, attempted };
          }
          lastError = `${modelName}: 回傳內容為空`;
        } else {
          const errBody = await resp.text();
          lastError = `${modelName} HTTP ${resp.status}: ${errBody.slice(0, 200)}`;
          if (![403, 404, 429, 500, 503].includes(resp.status)) {
            break;
          }
        }
      } catch (err) {
        lastError = `${modelName} 連線異常: ${err.message}`;
      }
    }
  }

  const err = new Error(`所有可用模型皆失敗。已嘗試模型: [${attempted.join(', ')}]；最後錯誤: ${lastError}`);
  err.attempted = attempted;
  err.lastError = lastError;
  throw err;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method === 'OPTIONS') return json({ ok: true });

  const db = env.DB;
  if (!db) return json({ error: 'D1 binding DB not configured' }, 500);

  const route = Array.isArray(params.route) ? params.route.join('/') : (params.route || '');
  const method = request.method;
  const url = new URL(request.url);

  try {
    // 0. 管理員密碼驗證：POST /api/admin/verify
    if (route === 'admin/verify' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const expected = String(env.ADMIN_PASSWORD || '8888').trim();
      const provided = String(body.password || request.headers.get('X-Admin-Password') || '').trim();
      if (!provided || provided !== expected) {
        return json({ ok: false, error: '管理員密碼錯誤' }, 401);
      }
      return json({ ok: true });
    }

    // 1. 課程大廳：GET /api/courses
    if (route === 'courses' && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM edu_courses ORDER BY updated_at DESC').all();
      const courses = results.map(r => ({
        id: r.id,
        code: r.code,
        title: r.title,
        category: r.category,
        summary: r.summary,
        externalVideoUrl: r.external_video_url || '',
        slides: JSON.parse(r.slides_json || '[]'),
        docVersion: r.doc_version || 'v1.0',
        lastReviewedAt: r.last_reviewed_at || '',
        reviewCycleDays: Number(r.review_cycle_days || 365),
        reviewer: r.reviewer || '',
        updatedAt: r.updated_at
      }));
      return json({ courses });
    }

    // 2. 新增/更新課程：POST /api/courses (單列原子 UPSERT，限管理員)
    if (route === 'courses' && method === 'POST') {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const c = await request.json();
      if (!c.id || !c.title || !Array.isArray(c.slides)) {
        return json({ error: '缺少必要欄位 (id, title, slides)' }, 400);
      }
      const ts = nowTaipei();
      const reviewDate = c.lastReviewedAt || ts.slice(0, 10);
      const docVer = c.docVersion || 'v1.0';
      const cycleDays = Math.max(30, parseInt(c.reviewCycleDays, 10) || 365);
      const reviewer = c.reviewer || '';
      await db.prepare(`
        INSERT INTO edu_courses (id, code, title, category, summary, external_video_url, slides_json, doc_version, last_reviewed_at, review_cycle_days, reviewer, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code = excluded.code,
          title = excluded.title,
          category = excluded.category,
          summary = excluded.summary,
          external_video_url = excluded.external_video_url,
          slides_json = excluded.slides_json,
          doc_version = excluded.doc_version,
          last_reviewed_at = excluded.last_reviewed_at,
          review_cycle_days = excluded.review_cycle_days,
          reviewer = excluded.reviewer,
          updated_at = excluded.updated_at
      `).bind(
        c.id,
        c.code || '',
        c.title,
        c.category || '一般SOP',
        c.summary || '',
        c.externalVideoUrl || '',
        JSON.stringify(c.slides),
        docVer,
        reviewDate,
        cycleDays,
        reviewer,
        ts
      ).run();
      return json({ ok: true, id: c.id, updatedAt: ts, docVersion: docVer, lastReviewedAt: reviewDate, reviewCycleDays: cycleDays, reviewer });
    }

    // 2.5 定期教材複審簽核：POST /api/courses/review (單列原子寫入，限管理員)
    if (route === 'courses/review' && method === 'POST') {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const c = await request.json();
      if (!c.id) {
        return json({ error: '缺少課程 id' }, 400);
      }
      const ts = nowTaipei();
      const reviewDate = c.lastReviewedAt || ts.slice(0, 10);
      const docVer = String(c.docVersion || 'v1.0').trim() || 'v1.0';
      const cycleDays = Math.max(30, parseInt(c.reviewCycleDays, 10) || 365);
      const reviewer = String(c.reviewer || '').trim() || '管理員';

      const upd = await db.prepare(`
        UPDATE edu_courses
        SET doc_version = ?, last_reviewed_at = ?, review_cycle_days = ?, reviewer = ?, updated_at = ?
        WHERE id = ?
      `).bind(docVer, reviewDate, cycleDays, reviewer, ts, c.id).run();

      if (upd.meta && upd.meta.changes === 0 && c.title && Array.isArray(c.slides)) {
        await db.prepare(`
          INSERT INTO edu_courses (id, code, title, category, summary, external_video_url, slides_json, doc_version, last_reviewed_at, review_cycle_days, reviewer, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            doc_version = excluded.doc_version,
            last_reviewed_at = excluded.last_reviewed_at,
            review_cycle_days = excluded.review_cycle_days,
            reviewer = excluded.reviewer,
            updated_at = excluded.updated_at
        `).bind(
          c.id,
          c.code || '',
          c.title,
          c.category || '一般SOP',
          c.summary || '',
          c.externalVideoUrl || '',
          JSON.stringify(c.slides),
          docVer,
          reviewDate,
          cycleDays,
          reviewer,
          ts
        ).run();
      }
      return json({ ok: true, id: c.id, docVersion: docVer, lastReviewedAt: reviewDate, reviewCycleDays: cycleDays, reviewer, updatedAt: ts });
    }

    // 3. 刪除課程：DELETE /api/courses/:id (限管理員)
    if (route.startsWith('courses/') && method === 'DELETE') {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const id = decodeURIComponent(route.slice('courses/'.length));
      await db.prepare('DELETE FROM edu_courses WHERE id = ?').bind(id).run();
      return json({ ok: true, id });
    }

    // 4. 完課紀錄查詢：GET /api/completions
    if (route === 'completions' && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM edu_completions ORDER BY seq DESC, created_at DESC LIMIT 300').all();
      const records = results.map(r => ({
        id: r.id,
        seq: r.seq,
        courseId: r.course_id,
        courseTitle: r.course_title,
        learnerName: r.learner_name,
        score: r.score,
        totalQuestions: r.total_questions,
        mode: r.mode,
        details: JSON.parse(r.details_json || '{}'),
        createdAt: r.created_at
      }));
      return json({ records });
    }

    // 5. 寫入完課紀錄：POST /api/completions (高併發原子配號 + RETURNING)
    if (route === 'completions' && method === 'POST') {
      const rec = await request.json();
      const learnerName = String(rec.learnerName || '').trim();
      if (!rec.courseId || !learnerName || learnerName === '匿名學員') {
        return json({ error: '不可匿名送出，請先填寫姓名／工號' }, 400);
      }
      const ts = nowTaipei();
      const id = rec.id || `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const row = await db.prepare(`
        INSERT INTO edu_completions (id, seq, course_id, course_title, learner_name, score, total_questions, mode, details_json, created_at)
        VALUES (
          ?,
          (SELECT COALESCE(MAX(seq), 0) + 1 FROM edu_completions),
          ?, ?, ?, ?, ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          score = excluded.score,
          total_questions = excluded.total_questions,
          details_json = excluded.details_json
        RETURNING id, seq
      `).bind(
        id,
        rec.courseId,
        rec.courseTitle || '',
        rec.learnerName,
        Number(rec.score || 0),
        Number(rec.totalQuestions || 0),
        rec.mode || 'self',
        JSON.stringify(rec.details || {}),
        rec.createdAt || ts
      ).first();
      return json({ ok: true, id: row?.id || id, seq: row?.seq || 0, createdAt: rec.createdAt || ts });
    }

    // 6. Lv.5 現場同步狀態查詢：GET /api/live/state?courseId=...
    if (route === 'live/state' && method === 'GET') {
      const courseId = url.searchParams.get('courseId') || '';
      if (!courseId) return json({ error: '缺少 courseId' }, 400);

      let session = await db.prepare('SELECT * FROM edu_live_sessions WHERE course_id = ?').bind(courseId).first();
      if (!session) {
        session = { course_id: courseId, current_slide: 1, round_id: 1, updated_at: nowTaipei() };
      }

      const { results: votes } = await db.prepare(
        'SELECT learner_name, answer FROM edu_live_votes WHERE course_id = ? AND round_id = ? AND slide_index = ?'
      ).bind(courseId, session.round_id, session.current_slide).all();

      const answers = { A: 0, B: 0, C: 0, D: 0 };
      const voters = [];
      for (const v of votes) {
        if (answers[v.answer] !== undefined) answers[v.answer]++;
        voters.push(v.learner_name);
      }

      let audioRow = null;
      try {
        await ensureLiveAudioTable(db);
        audioRow = await db.prepare('SELECT active, sfu_session_id, track_name, started_at FROM edu_live_audio WHERE course_id = ?').bind(courseId).first();
      } catch { /* ignore if table not ready */ }

      let onlineStudents = [];
      try {
        await ensureLivePresenceTable(db);
        const cutoffMs = Date.now() - 20000;
        const { results: presRows } = await db.prepare(
          "SELECT client_id, learner_name, listening, updated_at FROM edu_live_presence WHERE course_id = ? AND role = 'student' AND last_seen_ms >= ? ORDER BY last_seen_ms DESC"
        ).bind(courseId, cutoffMs).all();
        onlineStudents = (presRows || []).map(r => ({
          clientId: r.client_id,
          name: r.learner_name || '未填姓名學員',
          listening: Boolean(r.listening),
          lastSeenAt: r.updated_at
        }));
      } catch { /* ignore if table not ready */ }

      const listeningCount = onlineStudents.filter(s => s.listening).length;

      return json({
        courseId,
        currentSlide: session.current_slide,
        roundId: session.round_id,
        answers,
        voters,
        totalVotes: voters.length,
        onlineCount: onlineStudents.length,
        listeningCount,
        onlineStudents,
        audio: {
          configured: Boolean(env.CF_CALLS_APP_ID && env.CF_CALLS_APP_SECRET),
          active: Boolean(audioRow?.active),
          mode: audioRow?.sfu_session_id === 'https-chunked' ? 'https' : 'webrtc',
          latestSeq: audioRow?.sfu_session_id === 'https-chunked' ? Number(audioRow?.track_name || 0) : 0,
          sfuSessionId: audioRow?.sfu_session_id || '',
          trackName: audioRow?.track_name || '',
          startedAt: audioRow?.started_at || ''
        }
      });
    }

    // 6.5 Lv.5 學員在線心跳 / 離開：POST /api/live/presence (高併發單列原子寫入)
    if (route === 'live/presence' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const courseId = String(body.courseId || '').trim();
      const clientId = String(body.clientId || '').trim();
      if (!courseId || !clientId) {
        return json({ error: '缺少 courseId 或 clientId' }, 400);
      }
      await ensureLivePresenceTable(db);

      if (body.leaving === true) {
        await db.prepare('DELETE FROM edu_live_presence WHERE course_id = ? AND client_id = ?')
          .bind(courseId, clientId).run();
        return json({ ok: true, left: true });
      }

      const learnerName = String(body.learnerName || '').trim() || '未填姓名學員';
      const role = body.role === 'tutor' ? 'tutor' : 'student';
      const listening = body.listening ? 1 : 0;
      const nowMs = Date.now();
      const ts = nowTaipei();

      await db.prepare(`
        INSERT INTO edu_live_presence (course_id, client_id, learner_name, role, listening, last_seen_ms, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(course_id, client_id) DO UPDATE SET
          learner_name = excluded.learner_name,
          role = excluded.role,
          listening = excluded.listening,
          last_seen_ms = excluded.last_seen_ms,
          updated_at = excluded.updated_at
      `).bind(courseId, clientId, learnerName, role, listening, nowMs, ts).run();

      if (Math.random() < 0.05) {
        await db.prepare('DELETE FROM edu_live_presence WHERE last_seen_ms < ?')
          .bind(nowMs - 600000).run().catch(() => {});
      }

      return json({ ok: true, updatedAt: ts });
    }

    // 7. Lv.5 講師切頁或重置本題：POST /api/live/slide
    if (route === 'live/slide' && method === 'POST') {
      const { courseId, currentSlide, resetRound } = await request.json();
      if (!courseId) return json({ error: '缺少 courseId' }, 400);
      const ts = nowTaipei();
      const targetSlide = Math.max(1, Number(currentSlide || 1));

      const existing = await db.prepare('SELECT * FROM edu_live_sessions WHERE course_id = ?').bind(courseId).first();
      const nextRound = (!existing) ? 1 : (resetRound || existing.current_slide !== targetSlide ? existing.round_id + 1 : existing.round_id);

      await db.prepare(`
        INSERT INTO edu_live_sessions (course_id, current_slide, round_id, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(course_id) DO UPDATE SET
          current_slide = excluded.current_slide,
          round_id = excluded.round_id,
          updated_at = excluded.updated_at
      `).bind(courseId, targetSlide, nextRound, ts).run();

      return json({ ok: true, courseId, currentSlide: targetSlide, roundId: nextRound });
    }

    // 8. Lv.5 學員投票：POST /api/live/vote (高併發 INSERT OR IGNORE 防重複投票)
    if (route === 'live/vote' && method === 'POST') {
      const { courseId, roundId, slideIndex, learnerName, answer, isCorrect } = await request.json();
      const cleanName = String(learnerName || '').trim();
      const ans = String(answer || '').toUpperCase();
      if (!courseId || !cleanName || cleanName === '匿名學員' || !['A', 'B', 'C', 'D'].includes(ans)) {
        return json({ error: '不可匿名投票，請先填寫有效姓名／工號與選項' }, 400);
      }
      const rId = Number(roundId || 1);
      const sIdx = Number(slideIndex || 1);
      const sessionKey = `${courseId}:${rId}:${sIdx}:${cleanName}`;
      const ts = nowTaipei();

      const res = await db.prepare(`
        INSERT OR IGNORE INTO edu_live_votes (session_key, course_id, round_id, slide_index, learner_name, answer, is_correct, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(sessionKey, courseId, rId, sIdx, cleanName, ans, isCorrect ? 1 : 0, ts).run();

      if (res.meta && res.meta.changes === 0) {
        return json({ error: '您已經在本題提交過答案囉！', duplicate: true }, 409);
      }
      return json({ ok: true, sessionKey });
    }

    // 8.1 Lv.5 講師開播語音廣播：POST /api/live/audio/publish
    if (route === 'live/audio/publish' && method === 'POST') {
      const { courseId, offerSdp, mid, trackName } = await request.json();
      if (!courseId || !offerSdp) {
        return json({ error: '缺少 courseId 或 offerSdp' }, 400);
      }
      await ensureLiveAudioTable(db);
      const sessionRes = await cfCallsFetch(env, '/sessions/new', 'POST');
      const sessionId = sessionRes.sessionId;
      const finalTrackName = String(trackName || `tutor-mic-${Date.now()}`);
      const trackRes = await cfCallsFetch(env, `/sessions/${encodeURIComponent(sessionId)}/tracks/new`, 'POST', {
        sessionDescription: { type: 'offer', sdp: offerSdp },
        tracks: [{ location: 'local', mid: String(mid || '0'), trackName: finalTrackName }]
      });
      const answerSdp = trackRes?.sessionDescription?.sdp;
      if (!answerSdp) {
        return json({ error: 'Cloudflare SFU 未回傳有效的 Answer SDP' }, 502);
      }
      const ts = nowTaipei();
      await db.prepare(`
        INSERT INTO edu_live_audio (course_id, active, sfu_session_id, track_name, started_at, updated_at)
        VALUES (?, 1, ?, ?, ?, ?)
        ON CONFLICT(course_id) DO UPDATE SET
          active = 1,
          sfu_session_id = excluded.sfu_session_id,
          track_name = excluded.track_name,
          started_at = excluded.started_at,
          updated_at = excluded.updated_at
      `).bind(courseId, sessionId, finalTrackName, ts, ts).run();

      return json({ ok: true, sessionId, trackName: finalTrackName, answerSdp });
    }

    // 8.2 Lv.5 講師停止語音廣播：POST /api/live/audio/stop
    if (route === 'live/audio/stop' && method === 'POST') {
      const rawText = await request.text();
      let courseId = '';
      try { courseId = JSON.parse(rawText || '{}').courseId || ''; } catch { courseId = ''; }
      if (!courseId) return json({ error: '缺少 courseId' }, 400);
      await ensureLiveAudioTable(db);
      await ensureLiveAudioChunksTable(db);
      const ts = nowTaipei();
      await db.prepare('UPDATE edu_live_audio SET active = 0, updated_at = ? WHERE course_id = ?').bind(ts, courseId).run();
      await db.prepare('DELETE FROM edu_live_audio_chunks WHERE course_id = ?').bind(courseId).run();
      return json({ ok: true, courseId });
    }

    // 8.2.1 Lv.5 HTTPS 內網穿透語音上傳分段：POST /api/live/audio/chunk
    if (route === 'live/audio/chunk' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const courseId = String(body.courseId || '').trim();
      const dataB64 = String(body.dataB64 || '').trim();
      if (!courseId || !dataB64) {
        return json({ error: '缺少 courseId 或 dataB64' }, 400);
      }
      if (dataB64.length > 400000) {
        return json({ error: '音訊分段過大' }, 413);
      }
      await ensureLiveAudioTable(db);
      await ensureLiveAudioChunksTable(db);
      const ts = nowTaipei();

      const row = await db.prepare(`
        INSERT INTO edu_live_audio_chunks (course_id, seq, data_b64, created_at)
        VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM edu_live_audio_chunks WHERE course_id = ?), ?, ?)
        RETURNING seq
      `).bind(courseId, courseId, dataB64, ts).first();
      const nextSeq = Number(row?.seq || 1);

      await db.prepare('DELETE FROM edu_live_audio_chunks WHERE course_id = ? AND seq <= ?')
        .bind(courseId, nextSeq - 10).run();

      await db.prepare(`
        INSERT INTO edu_live_audio (course_id, active, sfu_session_id, track_name, started_at, updated_at)
        VALUES (?, 1, 'https-chunked', ?, ?, ?)
        ON CONFLICT(course_id) DO UPDATE SET
          active = 1,
          sfu_session_id = 'https-chunked',
          track_name = excluded.track_name,
          updated_at = excluded.updated_at
      `).bind(courseId, String(nextSeq), ts, ts).run();

      return json({ ok: true, seq: nextSeq });
    }

    // 8.2.2 Lv.5 HTTPS 內網穿透語音下載分段：GET /api/live/audio/chunk?courseId=...&seq=...
    if (route === 'live/audio/chunk' && method === 'GET') {
      const courseId = String(url.searchParams.get('courseId') || '').trim();
      const seqParam = url.searchParams.get('seq');
      if (!courseId) return json({ error: '缺少 courseId' }, 400);
      await ensureLiveAudioChunksTable(db);

      let chunk = null;
      if (seqParam !== null && seqParam !== '') {
        chunk = await db.prepare('SELECT seq, data_b64 FROM edu_live_audio_chunks WHERE course_id = ? AND seq = ?')
          .bind(courseId, Number(seqParam)).first();
      } else {
        chunk = await db.prepare('SELECT seq, data_b64 FROM edu_live_audio_chunks WHERE course_id = ? ORDER BY seq DESC LIMIT 1')
          .bind(courseId).first();
      }
      if (!chunk || !chunk.data_b64) {
        return new Response('', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
      }

      const binStr = atob(chunk.data_b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }

      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'X-Audio-Seq': String(chunk.seq),
          'Cache-Control': 'public, max-age=15',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // 8.3 Lv.5 學員訂閱講師語音：POST /api/live/audio/subscribe
    if (route === 'live/audio/subscribe' && method === 'POST') {
      const { courseId } = await request.json();
      if (!courseId) return json({ error: '缺少 courseId' }, 400);
      await ensureLiveAudioTable(db);
      const row = await db.prepare('SELECT active, sfu_session_id, track_name FROM edu_live_audio WHERE course_id = ?').bind(courseId).first();
      if (!row || !row.active || !row.sfu_session_id || !row.track_name) {
        return json({ error: '講師目前尚未開啟語音廣播' }, 409);
      }
      const subSession = await cfCallsFetch(env, '/sessions/new', 'POST');
      const subscriberSessionId = subSession.sessionId;
      const trackRes = await cfCallsFetch(env, `/sessions/${encodeURIComponent(subscriberSessionId)}/tracks/new`, 'POST', {
        tracks: [{
          location: 'remote',
          sessionId: row.sfu_session_id,
          trackName: row.track_name
        }]
      });
      const offerSdp = trackRes?.sessionDescription?.sdp;
      if (!offerSdp) {
        return json({ error: 'Cloudflare SFU 未回傳有效的 Offer SDP' }, 502);
      }
      return json({ ok: true, subscriberSessionId, offerSdp, sfuSessionId: row.sfu_session_id });
    }

    // 8.4 Lv.5 學員回傳 WebRTC Answer：POST /api/live/audio/answer
    if (route === 'live/audio/answer' && method === 'POST') {
      const { subscriberSessionId, answerSdp } = await request.json();
      if (!subscriberSessionId || !answerSdp) {
        return json({ error: '缺少 subscriberSessionId 或 answerSdp' }, 400);
      }
      await cfCallsFetch(env, `/sessions/${encodeURIComponent(subscriberSessionId)}/renegotiate`, 'PUT', {
        sessionDescription: { type: 'answer', sdp: answerSdp }
      });
      return json({ ok: true });
    }

    // 9. AI 查詢可用模型：GET /api/ai/models (限管理員)
    if (route === 'ai/models' && method === 'GET') {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const apiKey = request.headers.get('X-Gemini-Key') || env.GEMINI_API_KEY || '';
      if (!apiKey) return json({ error: '未設定 GEMINI_API_KEY' }, 401);
      const models = await discoverGeminiModels(apiKey, url.searchParams.get('refresh') === '1');
      return json({ models });
    }

    // 10. AI 匯入教材生成課程：POST /api/ai/generate-course (限管理員)
    if (route === 'ai/generate-course' && method === 'POST') {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const payload = await request.json();
      const apiKey = payload.clientApiKey || env.GEMINI_API_KEY || '';
      if (!apiKey) {
        return json({ error: '未配置 GEMINI_API_KEY，請於畫面輸入 API Key 或設定雲端環境變數。' }, 401);
      }

      const targetPages = Math.min(15, Math.max(4, parseInt(payload.pagesCount, 10) || 6));
      const fileName = payload.fileName || '未命名教材';
      const promptText = `你是一位台灣企業教育訓練專家與 SOP 影音腳本導演。請詳細閱讀提供的文件內容（檔名：${fileName}），製作一套「互動式教學影片與隨堂測驗」課程腳本。

請嚴格輸出合法的 JSON 物件（不要包含 markdown \`\`\` 標記），格式如下：
{
  "title": "課程主標題（精簡有力）",
  "category": "分類名稱（例如：儲槽作業、BPM行政、QC檢驗、安全衛生）",
  "summary": "60字以內課程簡介",
  "slides": [
    {
      "index": 1,
      "type": "slide",
      "title": "分鏡短標題",
      "headline": "投影片主標題",
      "bullets": ["重點1", "重點2", "重點3"],
      "callout": "關鍵防呆或注意事項提醒",
      "svgCode": "<svg viewBox=\"0 0 560 360\" xmlns=\"http://www.w3.org/2000/svg\">...含流程節點、動態虛線箭頭或警示脈動動畫之純 SVG 示意圖...</svg>",
      "narration": "口語化台灣國語旁白逐字稿（約60-120字，將英文縮寫或代號自然念出）"
    },
    {
      "index": 2,
      "type": "interactive",
      "title": "隨堂測驗短標題",
      "headline": "Q1：單選題完整題幹？",
      "options": {"A": "選項A", "B": "選項B", "C": "選項C", "D": "選項D"},
      "correctAnswer": "A",
      "explanation": "答案解析說明",
      "narration": "引導學員作答的口播提示"
    }
  ]
}

要求：
1. slides 總頁數必須精確為 ${targetPages} 頁（index 從 1 到 ${targetPages}）。
2. slide（講解頁）與 interactive（測驗頁）交錯穿插，至少包含 2 題測驗。
3. 所有文字使用繁體中文（台灣用語）。
4. 每個 "type": "slide" 講解頁皆須提供 "svgCode"，為精簡獨立的深色主題動態 SVG（viewBox="0 0 560 360"，長度 2500 字元以內），以流程圖、設備結構、數值紅線或決策分支將該頁重點視覺化；配色使用 #0f172a/#1e293b 背景卡片、#38bdf8 青色、#10b981 綠色、#f59e0b 琥珀、#f43f5e 紅色、#f8fafc 文字，並加入輕量 <animate> 或 <animateTransform> 動畫（如流動虛線箭頭、脈動狀態燈）；嚴禁使用 <script>、<foreignObject>、外部圖片或 on* 事件屬性。`;

      const parts = [];
      if (payload.base64Data) {
        let cleanBase64 = payload.base64Data;
        const b64Idx = cleanBase64.indexOf(';base64,');
        if (b64Idx !== -1) cleanBase64 = cleanBase64.slice(b64Idx + 8);
        parts.push({
          inlineData: {
            mimeType: payload.mimeType || 'application/pdf',
            data: cleanBase64
          }
        });
      }
      if (payload.textContent) {
        parts.push({ text: `【教材原文內容】\n${String(payload.textContent).slice(0, 60000)}` });
      }
      parts.push({ text: promptText });

      if (parts.length < 2) {
        return json({ error: '請上傳 PDF/DOCX/TXT 檔案或貼上教材文字內容' }, 400);
      }

      const geminiReq = {
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json' }
      };

      const { text, modelUsed, attempted } = await callGeminiWithDynamicFallback(apiKey, geminiReq);
      const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const courseObj = JSON.parse(cleaned);

      return json({
        ok: true,
        modelUsed,
        attempted,
        course: courseObj
      });
    }

    return json({ error: `未知的 API 路由: ${method} /api/${route}` }, 404);
  } catch (err) {
    return json({
      error: err.message || '伺服器內部錯誤',
      attempted: err.attempted || [],
      lastError: err.lastError || err.message
    }, 500);
  }
}
