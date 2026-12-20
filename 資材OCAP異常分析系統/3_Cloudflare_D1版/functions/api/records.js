// Cloudflare Pages Function: /api/records
// 高併發單列原子寫入 + 原子配號 (RETURNING) + 台灣時區 (Asia/Taipei) + 冪等防重送 (client_uid)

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
  const minuteTw = `${dateTw} ${parts.hour}:${parts.minute}`;
  const dateCompact = `${parts.year}${parts.month}${parts.day}`;
  return { dateTw, timeTw, minuteTw, dateCompact, serverTimeMs: now.getTime() };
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

function safeJsonArray(str) {
  try {
    const v = JSON.parse(str || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function normalizeRow(row) {
  return {
    id: row.id,
    seq: row.seq,
    ocap_no: row.ocap_no,
    client_uid: row.client_uid || '',
    reporter: row.reporter || 'shihwei',
    occurred_at_tw: row.occurred_at_tw || '',
    detected_at_tw: row.detected_at_tw || '',
    area: row.area || '',
    material: row.material || '',
    shift: row.shift || '日班',
    severity: row.severity || 'L0',
    sop_ref: row.sop_ref || '',
    phenomenon: row.phenomenon || '',
    description: row.description || '',
    containment: safeJsonArray(row.containment_json),
    containment_note: row.containment_note || '',
    root_causes: safeJsonArray(row.root_causes_json),
    root_cause_detail: row.root_cause_detail || '',
    poka_yoke_level: row.poka_yoke_level || '',
    capa_action: row.capa_action || '',
    owner: row.owner || '',
    due_date: row.due_date || '',
    photos: safeJsonArray(row.photos_json),
    close_photo: row.close_photo || '',
    status: row.status || 'open',
    closed_at_tw: row.closed_at_tw || '',
    source_system: row.source_system || 'ocap',
    source_ref_no: row.source_ref_no || '',
    record_date_tw: row.record_date_tw || '',
    created_at_tw: row.created_at_tw || '',
    updated_at_tw: row.updated_at_tw || '',
  };
}

export async function onRequestGet({ request, env }) {
  try {
    const { timeTw, serverTimeMs } = getTaiwanNow();
    const url = new URL(request.url);
    const area = url.searchParams.get('area') || '';
    const material = url.searchParams.get('material') || '';
    const severity = url.searchParams.get('severity') || '';
    const status = url.searchParams.get('status') || '';
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';
    const q = (url.searchParams.get('q') || '').trim();
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 1000);

    const where = [];
    const binds = [];
    if (area) { where.push('area = ?'); binds.push(area); }
    if (material) { where.push('material = ?'); binds.push(material); }
    if (['L0', 'L1', 'L2', 'L3'].includes(severity)) { where.push('severity = ?'); binds.push(severity); }
    if (['open', 'in_progress', 'closed'].includes(status)) { where.push('status = ?'); binds.push(status); }
    if (from) { where.push('record_date_tw >= ?'); binds.push(from); }
    if (to) { where.push('record_date_tw <= ?'); binds.push(to); }
    if (q) {
      where.push('(ocap_no LIKE ? OR area LIKE ? OR material LIKE ? OR sop_ref LIKE ? OR phenomenon LIKE ? OR description LIKE ? OR owner LIKE ?)');
      const like = `%${q}%`;
      binds.push(like, like, like, like, like, like, like);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { results } = await env.DB.prepare(
      `SELECT * FROM ocap_records ${whereSql} ORDER BY seq DESC LIMIT ?`
    ).bind(...binds, limit).all();

    return jsonResp({
      ok: true,
      serverTimeMs,
      serverTimeTw: timeTw,
      records: (results || []).map(normalizeRow),
    });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const { dateTw, timeTw, minuteTw, dateCompact, serverTimeMs } = getTaiwanNow();

    const clientUid = String(body.client_uid || '').trim() || null;
    if (clientUid) {
      const existing = await env.DB.prepare('SELECT * FROM ocap_records WHERE client_uid = ?')
        .bind(clientUid)
        .first();
      if (existing) {
        return jsonResp({ ok: true, deduplicated: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(existing) });
      }
    }

    const area = String(body.area || '').trim();
    const material = String(body.material || '').trim();
    const severity = ['L0', 'L1', 'L2', 'L3'].includes(body.severity) ? body.severity : 'L0';
    const phenomenon = String(body.phenomenon || '').trim();
    const description = String(body.description || '').trim();
    if (!area || !material || !phenomenon || !description) {
      return jsonResp({ ok: false, error: '區域、物料、現象分類與事件描述為必填' }, 400);
    }

    const reporter = String(body.reporter || 'shihwei').trim() || 'shihwei';
    const occurredAt = String(body.occurred_at_tw || minuteTw).trim();
    const detectedAt = String(body.detected_at_tw || minuteTw).trim();
    const shift = String(body.shift || '日班').trim() || '日班';
    const sopRef = String(body.sop_ref || '').trim();
    const containment = Array.isArray(body.containment) ? body.containment : [];
    const containmentNote = String(body.containment_note || '').trim();
    const rootCauses = Array.isArray(body.root_causes) ? body.root_causes : [];
    const rootCauseDetail = String(body.root_cause_detail || '').trim();
    const pokaYokeLevel = String(body.poka_yoke_level || '').trim();
    const capaAction = String(body.capa_action || '').trim();
    const owner = String(body.owner || '').trim();
    const dueDate = String(body.due_date || '').trim();
    const photos = Array.isArray(body.photos) ? body.photos.slice(0, 4) : [];
    const sourceSystem = String(body.source_system || 'ocap').trim();
    const sourceRefNo = String(body.source_ref_no || '').trim();
    const recordDateTw = (occurredAt.slice(0, 10) && /^\d{4}-\d{2}-\d{2}$/.test(occurredAt.slice(0, 10)))
      ? occurredAt.slice(0, 10)
      : dateTw;

    // 單列原子配號寫入（遇高併發 UNIQUE 衝突自動重試最多 5 次）
    let inserted = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        inserted = await env.DB.prepare(
          `INSERT INTO ocap_records (
            seq, ocap_no, client_uid, reporter, occurred_at_tw, detected_at_tw,
            area, material, shift, severity, sop_ref, phenomenon, description,
            containment_json, containment_note, root_causes_json, root_cause_detail,
            poka_yoke_level, capa_action, owner, due_date, photos_json,
            status, source_system, source_ref_no, record_date_tw, created_at_tw, updated_at_tw
          )
          SELECT
            next_seq,
            'OCAP-' || ? || '-' || printf('%04d', next_seq),
            ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            'open', ?, ?, ?, ?, ?
          FROM (SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM ocap_records)
          RETURNING *`
        )
          .bind(
            dateCompact,
            clientUid, reporter, occurredAt, detectedAt,
            area, material, shift, severity, sopRef, phenomenon, description,
            JSON.stringify(containment), containmentNote, JSON.stringify(rootCauses), rootCauseDetail,
            pokaYokeLevel, capaAction, owner, dueDate, JSON.stringify(photos),
            sourceSystem, sourceRefNo, recordDateTw, timeTw, timeTw
          )
          .first();
        break;
      } catch (e) {
        const msg = String(e?.message || e);
        if (msg.includes('UNIQUE') && attempt < 4) {
          if (clientUid && msg.includes('client_uid')) {
            const existing = await env.DB.prepare('SELECT * FROM ocap_records WHERE client_uid = ?')
              .bind(clientUid)
              .first();
            if (existing) {
              return jsonResp({ ok: true, deduplicated: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(existing) });
            }
          }
          continue;
        }
        throw e;
      }
    }

    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(inserted) }, 201);
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const body = await request.json();
    const id = parseInt(body.id, 10);
    if (!id) return jsonResp({ ok: false, error: '缺少 id' }, 400);

    const existing = await env.DB.prepare('SELECT * FROM ocap_records WHERE id = ?').bind(id).first();
    if (!existing) return jsonResp({ ok: false, error: '找不到該筆 OCAP 紀錄' }, 404);

    const { timeTw, serverTimeMs } = getTaiwanNow();
    const nextStatus = ['open', 'in_progress', 'closed'].includes(body.status) ? body.status : existing.status;
    const rootCauses = Array.isArray(body.root_causes) ? body.root_causes : safeJsonArray(existing.root_causes_json);
    const pokaYoke = body.poka_yoke_level !== undefined ? String(body.poka_yoke_level || '').trim() : existing.poka_yoke_level;
    const capaAction = body.capa_action !== undefined ? String(body.capa_action || '').trim() : existing.capa_action;

    // 結案防呆：強制要求填寫「偏離 SOP 真因」與「防呆等級」
    if (nextStatus === 'closed') {
      if (!rootCauses.length) {
        return jsonResp({ ok: false, error: '結案前必須至少勾選一項「偏離 SOP 現場真因」' }, 400);
      }
      if (!pokaYoke) {
        return jsonResp({ ok: false, error: '結案前必須選擇「永久對策防呆等級 (L1~L4)」' }, 400);
      }
      if (!capaAction) {
        return jsonResp({ ok: false, error: '結案前必須填寫「永久改善對策」' }, 400);
      }
    }

    const closedAt = nextStatus === 'closed'
      ? (existing.closed_at_tw || timeTw)
      : '';

    const updated = await env.DB.prepare(
      `UPDATE ocap_records SET
        occurred_at_tw = ?,
        detected_at_tw = ?,
        area = ?,
        material = ?,
        shift = ?,
        severity = ?,
        sop_ref = ?,
        phenomenon = ?,
        description = ?,
        containment_json = ?,
        containment_note = ?,
        root_causes_json = ?,
        root_cause_detail = ?,
        poka_yoke_level = ?,
        capa_action = ?,
        owner = ?,
        due_date = ?,
        close_photo = ?,
        status = ?,
        closed_at_tw = ?,
        updated_at_tw = ?
      WHERE id = ?
      RETURNING *`
    )
      .bind(
        body.occurred_at_tw !== undefined ? String(body.occurred_at_tw).trim() : existing.occurred_at_tw,
        body.detected_at_tw !== undefined ? String(body.detected_at_tw).trim() : existing.detected_at_tw,
        body.area !== undefined ? String(body.area).trim() : existing.area,
        body.material !== undefined ? String(body.material).trim() : existing.material,
        body.shift !== undefined ? String(body.shift).trim() : existing.shift,
        ['L0', 'L1', 'L2', 'L3'].includes(body.severity) ? body.severity : existing.severity,
        body.sop_ref !== undefined ? String(body.sop_ref).trim() : existing.sop_ref,
        body.phenomenon !== undefined ? String(body.phenomenon).trim() : existing.phenomenon,
        body.description !== undefined ? String(body.description).trim() : existing.description,
        body.containment !== undefined ? JSON.stringify(Array.isArray(body.containment) ? body.containment : []) : existing.containment_json,
        body.containment_note !== undefined ? String(body.containment_note).trim() : existing.containment_note,
        JSON.stringify(rootCauses),
        body.root_cause_detail !== undefined ? String(body.root_cause_detail).trim() : existing.root_cause_detail,
        pokaYoke,
        capaAction,
        body.owner !== undefined ? String(body.owner).trim() : existing.owner,
        body.due_date !== undefined ? String(body.due_date).trim() : existing.due_date,
        body.close_photo !== undefined ? String(body.close_photo) : existing.close_photo,
        nextStatus,
        closedAt,
        timeTw,
        id
      )
      .first();

    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, record: normalizeRow(updated) });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const url = new URL(request.url);
    const id = parseInt(url.searchParams.get('id') || '0', 10);
    if (!id) return jsonResp({ ok: false, error: '缺少 id' }, 400);
    const res = await env.DB.prepare('DELETE FROM ocap_records WHERE id = ?').bind(id).run();
    const { timeTw, serverTimeMs } = getTaiwanNow();
    return jsonResp({ ok: true, deleted: res.meta?.changes || 0, serverTimeMs, serverTimeTw: timeTw });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}
