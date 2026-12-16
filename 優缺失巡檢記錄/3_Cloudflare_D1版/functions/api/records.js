// Cloudflare Pages Function: /api/records
// 高併發單列原子寫入 + 台灣時區 (Asia/Taipei) + 冪等防重送 (client_uid)

function getTaiwanNow() {
  const now = new Date();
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
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const dateTw = `${parts.year}-${parts.month}-${parts.day}`;
  const timeTw = `${dateTw} ${parts.hour}:${parts.minute}:${parts.second}`;
  const dateCompact = `${parts.year}${parts.month}${parts.day}`;
  return { dateTw, timeTw, dateCompact, serverTimeMs: now.getTime() };
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function normalizeRow(row) {
  let photos = [];
  let audio = null;
  try { photos = JSON.parse(row.photos_json || '[]'); } catch { photos = []; }
  try { audio = row.audio_json ? JSON.parse(row.audio_json) : null; } catch { audio = null; }
  return {
    id: row.id,
    seq: row.seq,
    record_no: row.record_no,
    client_uid: row.client_uid,
    type: row.type,
    inspector: row.inspector,
    location: row.location,
    target_person: row.target_person,
    category: row.category,
    severity: row.severity,
    due_date: row.due_date,
    praise_action: row.praise_action,
    description: row.description,
    photos,
    audio,
    status: row.status,
    close_note: row.close_note || '',
    close_photo: row.close_photo || '',
    closed_at_tw: row.closed_at_tw || '',
    record_date_tw: row.record_date_tw,
    created_at_tw: row.created_at_tw,
    updated_at_tw: row.updated_at_tw,
  };
}

export async function onRequestGet({ request, env }) {
  try {
    const { timeTw, serverTimeMs } = getTaiwanNow();
    const url = new URL(request.url);
    const type = url.searchParams.get('type') || '';
    const status = url.searchParams.get('status') || '';
    const location = url.searchParams.get('location') || '';
    const person = url.searchParams.get('person') || '';
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';
    const q = (url.searchParams.get('q') || '').trim();
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 1000);

    const where = [];
    const binds = [];
    if (type === 'deficiency' || type === 'strength') {
      where.push('type = ?');
      binds.push(type);
    }
    if (status === 'open' || status === 'closed') {
      where.push('status = ?');
      binds.push(status);
    }
    if (location) {
      where.push('location = ?');
      binds.push(location);
    }
    if (person) {
      where.push('target_person LIKE ?');
      binds.push(`%${person}%`);
    }
    if (from) {
      where.push('record_date_tw >= ?');
      binds.push(from);
    }
    if (to) {
      where.push('record_date_tw <= ?');
      binds.push(to);
    }
    if (q) {
      where.push('(description LIKE ? OR location LIKE ? OR target_person LIKE ? OR category LIKE ? OR record_no LIKE ?)');
      const like = `%${q}%`;
      binds.push(like, like, like, like, like);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const stmt = env.DB.prepare(
      `SELECT * FROM insp_records ${whereSql} ORDER BY seq DESC LIMIT ?`
    ).bind(...binds, limit);
    const { results } = await stmt.all();

    return jsonResp({
      ok: true,
      serverTimeMs,
      serverTimeTw: timeTw,
      records: (results || []).map(normalizeRow),
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const { dateTw, timeTw, dateCompact, serverTimeMs } = getTaiwanNow();

    const type = body.type === 'strength' ? 'strength' : 'deficiency';
    const inspector = String(body.inspector || 'shihwei').trim() || 'shihwei';
    const location = String(body.location || '').trim();
    const targetPerson = String(body.target_person || '').trim();
    const category = String(body.category || '5S整理整頓').trim();
    const severity = type === 'deficiency' ? String(body.severity || '一般').trim() : '';
    const dueDate = type === 'deficiency' ? String(body.due_date || '').trim() : '';
    const praiseAction = type === 'strength' ? String(body.praise_action || '').trim() : '';
    const description = String(body.description || '').trim();
    const clientUid = body.client_uid ? String(body.client_uid).trim() : null;

    if (!location || !targetPerson || !description) {
      return jsonResp({ ok: false, error: '區域、相關人員與事項內容為必填欄位' }, 400);
    }

    const photos = Array.isArray(body.photos) ? body.photos.slice(0, 4) : [];
    const photosJson = JSON.stringify(photos);
    const audioJson = body.audio ? JSON.stringify(body.audio) : null;

    // 冪等檢查：若離線重傳帶入已存在之 client_uid，直接回傳既有資料不重複寫入
    if (clientUid) {
      const existing = await env.DB.prepare(
        'SELECT * FROM insp_records WHERE client_uid = ?'
      ).bind(clientUid).first();
      if (existing) {
        return jsonResp({
          ok: true,
          deduped: true,
          serverTimeMs,
          serverTimeTw: timeTw,
          record: normalizeRow(existing),
        });
      }
    }

    // 單列原子配號寫入（高併發防撞號重試機制）
    let inserted = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const sql = `
          INSERT INTO insp_records (
            seq, record_no, client_uid, type, inspector, location, target_person,
            category, severity, due_date, praise_action, description,
            photos_json, audio_json, status, record_date_tw, created_at_tw, updated_at_tw
          )
          VALUES (
            (SELECT COALESCE(MAX(seq), 0) + 1 FROM insp_records),
            'INSP-' || ? || '-' || printf('%04d', (SELECT COALESCE(MAX(seq), 0) + 1 FROM insp_records)),
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          )
          RETURNING *
        `;
        inserted = await env.DB.prepare(sql).bind(
          dateCompact,
          clientUid,
          type,
          inspector,
          location,
          targetPerson,
          category,
          severity,
          dueDate,
          praiseAction,
          description,
          photosJson,
          audioJson,
          type === 'strength' ? 'closed' : 'open',
          dateTw,
          timeTw,
          timeTw
        ).first();
        if (inserted) break;
      } catch (e) {
        lastErr = e;
        const msg = String(e?.message || e);
        if (msg.includes('UNIQUE') && clientUid) {
          const existing = await env.DB.prepare(
            'SELECT * FROM insp_records WHERE client_uid = ?'
          ).bind(clientUid).first();
          if (existing) {
            return jsonResp({
              ok: true,
              deduped: true,
              serverTimeMs,
              serverTimeTw: timeTw,
              record: normalizeRow(existing),
            });
          }
        }
        if (!msg.includes('UNIQUE') && !msg.includes('SQLITE_BUSY')) {
          throw e;
        }
      }
    }

    if (!inserted) {
      throw lastErr || new Error('原子寫入失敗');
    }

    return jsonResp({
      ok: true,
      serverTimeMs,
      serverTimeTw: timeTw,
      record: normalizeRow(inserted),
    }, 201);
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const body = await request.json();
    const { timeTw, serverTimeMs } = getTaiwanNow();
    const id = parseInt(body.id, 10);
    if (!id) {
      return jsonResp({ ok: false, error: '缺少有效的 id' }, 400);
    }

    if (body.action === 'close') {
      const closeNote = String(body.close_note || '').trim();
      const closePhoto = String(body.close_photo || '');
      const updated = await env.DB.prepare(`
        UPDATE insp_records
        SET status = 'closed', close_note = ?, close_photo = ?, closed_at_tw = ?, updated_at_tw = ?
        WHERE id = ?
        RETURNING *
      `).bind(closeNote, closePhoto, timeTw, timeTw, id).first();

      if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
      return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated) });
    }

    if (body.action === 'reopen') {
      const updated = await env.DB.prepare(`
        UPDATE insp_records
        SET status = 'open', updated_at_tw = ?
        WHERE id = ?
        RETURNING *
      `).bind(timeTw, id).first();
      if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
      return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated) });
    }

    // 一般欄位更新
    const updated = await env.DB.prepare(`
      UPDATE insp_records
      SET location = COALESCE(?, location),
          target_person = COALESCE(?, target_person),
          category = COALESCE(?, category),
          severity = COALESCE(?, severity),
          due_date = COALESCE(?, due_date),
          praise_action = COALESCE(?, praise_action),
          description = COALESCE(?, description),
          updated_at_tw = ?
      WHERE id = ?
      RETURNING *
    `).bind(
      body.location ?? null,
      body.target_person ?? null,
      body.category ?? null,
      body.severity ?? null,
      body.due_date ?? null,
      body.praise_action ?? null,
      body.description ?? null,
      timeTw,
      id
    ).first();

    if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated) });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const url = new URL(request.url);
    const id = parseInt(url.searchParams.get('id') || '0', 10);
    const testPrefix = url.searchParams.get('cleanup_test_prefix') || '';

    // 壓測清理專用（僅允許刪除 __STRESS_TEST_ 前綴資料）
    if (testPrefix && testPrefix.startsWith('__STRESS_TEST_')) {
      const res = await env.DB.prepare(
        'DELETE FROM insp_records WHERE client_uid LIKE ?'
      ).bind(`${testPrefix}%`).run();
      return jsonResp({ ok: true, deleted: res.meta?.changes ?? 0 });
    }

    if (!id) return jsonResp({ ok: false, error: '缺少有效的 id' }, 400);
    const res = await env.DB.prepare('DELETE FROM insp_records WHERE id = ?').bind(id).run();
    return jsonResp({ ok: true, deleted: res.meta?.changes ?? 0 });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
