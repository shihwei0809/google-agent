// Cloudflare Pages Function: /api/records
// 高併發單列原子寫入 + 台灣時區 (Asia/Taipei) + 冪等防重送 (client_uid) + 組長/組員個別加分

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

let schemaEnsured = false;

async function ensureSchemaColumns(env) {
  if (schemaEnsured) return;
  const alterSqls = [
    "ALTER TABLE insp_records ADD COLUMN closed_by TEXT DEFAULT ''",
    "ALTER TABLE insp_records ADD COLUMN points REAL DEFAULT NULL",
    "ALTER TABLE insp_records ADD COLUMN item_code TEXT DEFAULT ''",
    "ALTER TABLE insp_records ADD COLUMN person_points_json TEXT DEFAULT ''",
  ];
  for (const sql of alterSqls) {
    try {
      await env.DB.prepare(sql).run();
    } catch (e) {
      const msg = String(e?.message || e).toLowerCase();
      if (!msg.includes('duplicate column')) throw e;
    }
  }
  schemaEnsured = true;
}

function isAdmin(request, env) {
  const expected = String(env.ADMIN_PASSCODE || 'shihwei').trim();
  const provided = String(request.headers.get('X-Admin-Passcode') || '').trim();
  return Boolean(expected) && provided === expected;
}

async function loadLeaderAuthData(env) {
  let staffRoles = {};
  let leaderPasswords = {};
  let leaderAliases = {};
  try {
    const { results } = await env.DB.prepare(
      "SELECT group_key, items_json FROM insp_options WHERE group_key IN ('staff_roles', 'leader_passwords', 'leader_aliases')"
    ).all();
    for (const row of results || []) {
      try {
        const obj = JSON.parse(row.items_json);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          if (row.group_key === 'staff_roles') staffRoles = obj;
          if (row.group_key === 'leader_passwords') leaderPasswords = obj;
          if (row.group_key === 'leader_aliases') leaderAliases = obj;
        }
      } catch {}
    }
  } catch {}
  return { staffRoles, leaderPasswords, leaderAliases };
}

async function verifyLeaderAuth(request, env) {
  const rawName = request.headers.get('X-Leader-Name') || '';
  const rawPwd = request.headers.get('X-Leader-Password') || '';
  let loginId = '';
  let password = '';
  try { loginId = decodeURIComponent(rawName).trim(); } catch { loginId = String(rawName).trim(); }
  try { password = decodeURIComponent(rawPwd).trim(); } catch { password = String(rawPwd).trim(); }
  const { staffRoles, leaderPasswords, leaderAliases } = await loadLeaderAuthData(env);
  if (!loginId || !password) return { ok: false, name: '', displayName: '', staffRoles };
  let realName = '';
  if (staffRoles[loginId] === 'leader') {
    realName = loginId;
  } else {
    for (const [rn, al] of Object.entries(leaderAliases)) {
      if (al === loginId && staffRoles[rn] === 'leader') {
        realName = rn;
        break;
      }
    }
  }
  if (!realName) return { ok: false, name: '', displayName: '', staffRoles };
  const expected = String(leaderPasswords[realName] || '1234').trim();
  if (password !== expected) return { ok: false, name: '', displayName: '', staffRoles };
  const displayName = String(leaderAliases[realName] || '').trim() || realName;
  return { ok: true, name: realName, displayName, staffRoles };
}

function sanitizePersonPoints(raw, allowNegative = true) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    const name = String(k).trim();
    const num = Number(v);
    if (!name || !Number.isFinite(num)) continue;
    clean[name] = allowNegative ? num : Math.max(0, num);
  }
  return Object.keys(clean).length ? clean : null;
}

function normalizeRow(row, hideDeficiencyPerson = false) {
  let photos = [];
  let audio = null;
  let personPoints = null;
  try { photos = JSON.parse(row.photos_json || '[]'); } catch { photos = []; }
  try { audio = row.audio_json ? JSON.parse(row.audio_json) : null; } catch { audio = null; }
  try {
    if (row.person_points_json) {
      const parsed = JSON.parse(row.person_points_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) personPoints = parsed;
    }
  } catch { personPoints = null; }
  const maskPerson = hideDeficiencyPerson && row.type === 'deficiency';
  return {
    id: row.id,
    seq: row.seq,
    record_no: row.record_no,
    client_uid: row.client_uid,
    type: row.type,
    inspector: row.inspector,
    location: row.location,
    target_person: maskPerson ? '' : row.target_person,
    category: row.category,
    severity: row.severity,
    item_code: row.item_code || '',
    points: maskPerson ? null : (row.points !== undefined && row.points !== null ? Number(row.points) : null),
    person_points: maskPerson ? null : personPoints,
    due_date: row.due_date,
    praise_action: row.praise_action,
    description: row.description,
    photos,
    audio,
    status: row.status,
    close_note: row.close_note || '',
    close_photo: row.close_photo || '',
    closed_by: row.closed_by || '',
    closed_at_tw: row.closed_at_tw || '',
    record_date_tw: row.record_date_tw,
    created_at_tw: row.created_at_tw,
    updated_at_tw: row.updated_at_tw,
  };
}

export async function onRequestGet({ request, env }) {
  try {
    await ensureSchemaColumns(env);
    const admin = isAdmin(request, env);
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
      if (admin) {
        where.push('target_person LIKE ?');
        binds.push(`%${person}%`);
      } else {
        where.push("(type = 'strength' AND target_person LIKE ?)");
        binds.push(`%${person}%`);
      }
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
      const like = `%${q}%`;
      if (admin) {
        where.push('(description LIKE ? OR location LIKE ? OR target_person LIKE ? OR category LIKE ? OR record_no LIKE ? OR item_code LIKE ?)');
        binds.push(like, like, like, like, like, like);
      } else {
        where.push("(description LIKE ? OR location LIKE ? OR category LIKE ? OR record_no LIKE ? OR item_code LIKE ? OR (type = 'strength' AND target_person LIKE ?))");
        binds.push(like, like, like, like, like, like);
      }
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const stmt = env.DB.prepare(
      `SELECT * FROM insp_records ${whereSql} ORDER BY seq DESC LIMIT ?`
    ).bind(...binds, limit);
    const { results } = await stmt.all();

    return jsonResp({
      ok: true,
      isAdmin: admin,
      serverTimeMs,
      serverTimeTw: timeTw,
      records: (results || []).map((r) => normalizeRow(r, !admin)),
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    await ensureSchemaColumns(env);
    const admin = isAdmin(request, env);
    const body = await request.json();
    const { dateTw, timeTw, dateCompact, serverTimeMs } = getTaiwanNow();

    const type = body.type === 'strength' ? 'strength' : 'deficiency';
    let inspector = String(body.inspector || (admin ? 'shihwei' : '')).trim();
    let leaderRealName = '';
    let staffRoles = {};
    if (!admin) {
      const auth = await verifyLeaderAuth(request, env);
      if (!auth.ok) {
        return jsonResp({ ok: false, error: '請先登入組長帳號後再送出記錄' }, 401);
      }
      inspector = auth.displayName;
      leaderRealName = auth.name;
      staffRoles = auth.staffRoles;
    }
    const location = String(body.location || '').trim();
    const targetPerson = String(body.target_person || '').trim();
    const category = String(body.category || '5S整理整頓').trim();
    const severity = type === 'deficiency' ? String(body.severity || '一般').trim() : '';
    const itemCode = String(body.item_code || '').trim();
    const dueDate = type === 'deficiency' ? String(body.due_date || '').trim() : '';
    const praiseAction = type === 'strength' ? String(body.praise_action || '').trim() : '';
    const description = String(body.description || '').trim();
    const clientUid = body.client_uid ? String(body.client_uid).trim() : null;

    if (!inspector) {
      return jsonResp({ ok: false, error: '請先登入組長帳號' }, 400);
    }
    if (!location || !targetPerson || !description) {
      return jsonResp({ ok: false, error: '區域、相關人員與事項內容為必填欄位' }, 400);
    }

    let points = null;
    let personPoints = null;

    if (admin) {
      if (body.points !== undefined && body.points !== null && body.points !== '' && Number.isFinite(Number(body.points))) {
        points = Number(body.points);
      }
      personPoints = sanitizePersonPoints(body.person_points, true);
    } else if (type === 'strength') {
      // 組長模式僅允許對「組員」給正數加分，不可幫自己或標記為組長者加分
      const rawMap = sanitizePersonPoints(body.person_points, false);
      if (rawMap) {
        const filtered = {};
        for (const [name, pts] of Object.entries(rawMap)) {
          if (name === inspector || name === leaderRealName) {
            return jsonResp({ ok: false, error: '組長模式不可幫自己加分，請由管理員核定' }, 403);
          }
          if (staffRoles[name] === 'leader' && pts > 0) {
            return jsonResp({ ok: false, error: `「${name}」為組長，組長加分請由管理員操作` }, 403);
          }
          if (pts > 0) filtered[name] = Math.min(pts, 10);
        }
        if (Object.keys(filtered).length) personPoints = filtered;
      }
      if (body.points !== undefined && body.points !== null && body.points !== '' && Number.isFinite(Number(body.points))) {
        const pVal = Math.max(0, Math.min(Number(body.points), 10));
        // 若未給 person_points，檢查 targetPerson 是否含自己或組長
        if (!personPoints) {
          const people = targetPerson.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean);
          for (const p of people) {
            if (p === inspector || p === leaderRealName) {
              return jsonResp({ ok: false, error: '組長模式不可幫自己加分，請由管理員核定' }, 403);
            }
            if (staffRoles[p] === 'leader' && pVal > 0) {
              return jsonResp({ ok: false, error: `「${p}」為組長，組長加分請由管理員操作` }, 403);
            }
          }
        }
        points = pVal;
      }
    }

    const personPointsJson = personPoints ? JSON.stringify(personPoints) : '';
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
          record: normalizeRow(existing, !admin),
        });
      }
    }

    // 單列原子配號寫入（高併發防撞號重試機制）
    let inserted = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        const sql = `
          INSERT INTO insp_records (
            seq, record_no, client_uid, type, inspector, location, target_person,
            category, severity, item_code, points, person_points_json, due_date, praise_action, description,
            photos_json, audio_json, status, record_date_tw, created_at_tw, updated_at_tw
          )
          VALUES (
            (SELECT COALESCE(MAX(seq), 0) + 1 FROM insp_records),
            'INSP-' || ? || '-' || printf('%04d', (SELECT COALESCE(MAX(seq), 0) + 1 FROM insp_records)),
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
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
          itemCode,
          points,
          personPointsJson,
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
        const msg = String(e?.message || e).toLowerCase();
        if (msg.includes('unique') && clientUid) {
          const existing = await env.DB.prepare(
            'SELECT * FROM insp_records WHERE client_uid = ?'
          ).bind(clientUid).first();
          if (existing) {
            return jsonResp({
              ok: true,
              deduped: true,
              serverTimeMs,
              serverTimeTw: timeTw,
              record: normalizeRow(existing, !admin),
            });
          }
        }
        if (!msg.includes('unique') && !msg.includes('busy') && !msg.includes('locked')) {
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
      record: normalizeRow(inserted, !admin),
    }, 201);
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    await ensureSchemaColumns(env);
    const admin = isAdmin(request, env);
    const body = await request.json();
    const { timeTw, serverTimeMs } = getTaiwanNow();
    const id = parseInt(body.id, 10);
    if (!id) {
      return jsonResp({ ok: false, error: '缺少有效的 id' }, 400);
    }

    if (body.action === 'close') {
      const closeNote = String(body.close_note || '').trim();
      const closePhoto = String(body.close_photo || '');
      let closedBy = String(body.closed_by || '').trim();
      if (!admin) {
        const auth = await verifyLeaderAuth(request, env);
        if (!auth.ok) {
          return jsonResp({ ok: false, error: '請先登入組長帳號後再執行結案' }, 401);
        }
        closedBy = auth.displayName;
      }
      if (!closedBy) {
        return jsonResp({ ok: false, error: '請填寫結案人姓名' }, 400);
      }
      const updated = await env.DB.prepare(`
        UPDATE insp_records
        SET status = 'closed', close_note = ?, close_photo = ?, closed_by = ?, closed_at_tw = ?, updated_at_tw = ?
        WHERE id = ?
        RETURNING *
      `).bind(closeNote, closePhoto, closedBy, timeTw, timeTw, id).first();

      if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
      return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated, !admin) });
    }

    if (!admin) {
      return jsonResp({ ok: false, error: '需要管理員權限' }, 403);
    }

    if (body.action === 'reopen') {
      const updated = await env.DB.prepare(`
        UPDATE insp_records
        SET status = 'open', updated_at_tw = ?
        WHERE id = ?
        RETURNING *
      `).bind(timeTw, id).first();
      if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
      return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated, false) });
    }

    // 一般欄位更新
    const putPoints = (body.points !== undefined && body.points !== null && body.points !== '' && Number.isFinite(Number(body.points)))
      ? Number(body.points)
      : null;
    const putPersonPoints = body.person_points !== undefined
      ? (sanitizePersonPoints(body.person_points, true) ? JSON.stringify(sanitizePersonPoints(body.person_points, true)) : '')
      : null;

    const updated = await env.DB.prepare(`
      UPDATE insp_records
      SET location = COALESCE(?, location),
          target_person = COALESCE(?, target_person),
          category = COALESCE(?, category),
          severity = COALESCE(?, severity),
          item_code = COALESCE(?, item_code),
          points = COALESCE(?, points),
          person_points_json = COALESCE(?, person_points_json),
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
      body.item_code ?? null,
      putPoints,
      putPersonPoints,
      body.due_date ?? null,
      body.praise_action ?? null,
      body.description ?? null,
      timeTw,
      id
    ).first();

    if (!updated) return jsonResp({ ok: false, error: '找不到該筆記錄' }, 404);
    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated, false) });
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

    if (!isAdmin(request, env)) {
      return jsonResp({ ok: false, error: '需要管理員權限才能刪除記錄' }, 403);
    }

    const beforeDate = (url.searchParams.get('before_date') || '').trim();
    if (beforeDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(beforeDate)) {
        return jsonResp({ ok: false, error: '日期格式錯誤（需 YYYY-MM-DD）' }, 400);
      }
      const res = await env.DB.prepare('DELETE FROM insp_records WHERE record_date_tw <= ?').bind(beforeDate).run();
      return jsonResp({ ok: true, deleted: res.meta?.changes ?? 0, before_date: beforeDate });
    }

    if (!id) return jsonResp({ ok: false, error: '缺少有效的 id' }, 400);
    const res = await env.DB.prepare('DELETE FROM insp_records WHERE id = ?').bind(id).run();
    return jsonResp({ ok: true, deleted: res.meta?.changes ?? 0 });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
