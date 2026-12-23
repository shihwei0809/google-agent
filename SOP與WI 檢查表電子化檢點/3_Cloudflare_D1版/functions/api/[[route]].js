// Cloudflare Pages Functions REST API — 高併發原子寫入 + 台灣時區 (Asia/Taipei UTC+8)
function nowTaipei() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).format(new Date());
}

function getTaipeiDateParts() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short'
  });
  const parts = {};
  fmt.formatToParts(now).forEach(p => { parts[p.type] = p.value; });
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const weekday = parts.weekday || '';
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  return { dateStr, weekday, isWeekend, display: nowTaipei() };
}

async function loadTeamsConfig(db) {
  const row = await db.prepare("SELECT payload_json FROM wi_templates WHERE id = '__TEAMS_CONFIG__'").first();
  if (!row) return { webhookUrl: '', enabled: true, lastNotifiedDate: '' };
  try {
    const parsed = JSON.parse(row.payload_json || '{}');
    return {
      webhookUrl: String(parsed.webhookUrl || '').trim(),
      enabled: parsed.enabled !== false,
      lastNotifiedDate: String(parsed.lastNotifiedDate || '')
    };
  } catch (_) {
    return { webhookUrl: '', enabled: true, lastNotifiedDate: '' };
  }
}

async function saveTeamsConfig(db, cfg) {
  const ts = nowTaipei();
  await db.prepare(`
    INSERT INTO wi_templates (id, group_key, form_code, wi_version, is_latest, payload_json, updated_at)
    VALUES ('__TEAMS_CONFIG__', '__SYS__', 'TEAMS', '1.0', 0, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      payload_json = excluded.payload_json,
      updated_at = excluded.updated_at
  `).bind(JSON.stringify(cfg), ts).run();
  return ts;
}

function json(data, status = 200) {
  return new Response(JSON.stringify({ ...data, serverTimeMs: Date.now(), serverTimeTaipei: nowTaipei() }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method === 'OPTIONS') return json({ ok: true });

  const db = env.DB;
  if (!db) return json({ error: 'D1 binding DB not configured' }, 500);

  const route = Array.isArray(params.route) ? params.route.join('/') : (params.route || '');
  const method = request.method;

  try {
    // 1. GET /api/templates (排除系統保留設定列)
    if (route === 'templates' && method === 'GET') {
      const { results } = await db.prepare("SELECT payload_json FROM wi_templates WHERE id NOT IN ('__MASTER_OPTIONS__', '__TEAMS_CONFIG__') ORDER BY updated_at DESC").all();
      return json({ templates: results.map(r => JSON.parse(r.payload_json)) });
    }

    // 1.5 GET / POST /api/options (常用儲槽、泵浦與料品比重主檔，跨裝置雲端同步)
    if (route === 'options' && method === 'GET') {
      const row = await db.prepare("SELECT payload_json FROM wi_templates WHERE id = '__MASTER_OPTIONS__'").first();
      return json({ options: row ? JSON.parse(row.payload_json) : null });
    }
    if (route === 'options' && method === 'POST') {
      const opts = await request.json();
      const ts = nowTaipei();
      await db.prepare(`
        INSERT INTO wi_templates (id, group_key, form_code, wi_version, is_latest, payload_json, updated_at)
        VALUES ('__MASTER_OPTIONS__', '__SYS__', 'OPTIONS', '1.0', 0, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `).bind(JSON.stringify(opts || {}), ts).run();
      return json({ ok: true, updatedAt: ts });
    }

    // 2. POST /api/templates (單列原子 UPSERT + 同群組舊版標記)
    if (route === 'templates' && method === 'POST') {
      const tpl = await request.json();
      const ts = nowTaipei();
      if (tpl.isLatest) {
        await db.prepare('UPDATE wi_templates SET is_latest = 0 WHERE group_key = ? AND id != ?')
          .bind(tpl.groupKey, tpl.id).run();
      }
      await db.prepare(`
        INSERT INTO wi_templates (id, group_key, form_code, wi_version, is_latest, payload_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          form_code = excluded.form_code,
          wi_version = excluded.wi_version,
          is_latest = excluded.is_latest,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `).bind(tpl.id, tpl.groupKey, tpl.formCode, tpl.wiVersion || '', tpl.isLatest ? 1 : 0, JSON.stringify(tpl), ts).run();
      return json({ ok: true, id: tpl.id });
    }

    // 2.5 DELETE /api/templates/:id (移除誤升版次，保護系統保留列)
    if (route.startsWith('templates/') && method === 'DELETE') {
      const tplId = decodeURIComponent(route.slice('templates/'.length));
      if (!tplId || tplId === '__MASTER_OPTIONS__' || tplId === '__TEAMS_CONFIG__') return json({ error: 'Invalid template id' }, 400);
      await db.prepare('DELETE FROM wi_templates WHERE id = ?').bind(tplId).run();
      return json({ ok: true, deletedId: tplId });
    }

    // 3. GET /api/records
    if (route === 'records' && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM wi_records ORDER BY seq DESC, created_at DESC LIMIT 200').all();
      const records = results.map(r => ({
        id: r.id,
        seq: r.seq,
        createdAt: r.created_at,
        status: r.status,
        templateSnapshot: JSON.parse(r.template_snapshot_json),
        meta: JSON.parse(r.meta_json),
        answers: JSON.parse(r.answers_json),
        signatures: JSON.parse(r.signatures_json || '{}')
      }));
      return json({ records });
    }

    // 4. POST /api/records (高併發原子配號寫入 + RETURNING)
    if (route === 'records' && method === 'POST') {
      const rec = await request.json();
      const ts = nowTaipei();
      const row = await db.prepare(`
        INSERT INTO wi_records (id, seq, group_key, form_code, status, created_at, template_snapshot_json, meta_json, answers_json, signatures_json, updated_at)
        VALUES (
          ?,
          (SELECT COALESCE(MAX(seq), 0) + 1 FROM wi_records),
          ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          answers_json = excluded.answers_json,
          signatures_json = excluded.signatures_json,
          updated_at = excluded.updated_at
        RETURNING id, seq
      `).bind(
        rec.id,
        rec.templateSnapshot?.groupKey || '',
        rec.templateSnapshot?.formCode || '',
        rec.status || 'pending',
        rec.createdAt || ts,
        JSON.stringify(rec.templateSnapshot || {}),
        JSON.stringify(rec.meta || {}),
        JSON.stringify(rec.answers || {}),
        JSON.stringify(rec.signatures || {}),
        ts
      ).first();
      return json({ ok: true, id: row?.id || rec.id, seq: row?.seq });
    }

    // 5. POST /api/records/:id/sign (單列原子補簽，不覆蓋其他紀錄)
    const signMatch = route.match(/^records\/([^/]+)\/sign$/);
    if (signMatch && method === 'POST') {
      const recId = decodeURIComponent(signMatch[1]);
      const { signerKey, name, dataUrl, status } = await request.json();
      const existing = await db.prepare('SELECT signatures_json FROM wi_records WHERE id = ?').bind(recId).first();
      if (!existing) return json({ error: 'Record not found' }, 404);
      const sigs = JSON.parse(existing.signatures_json || '{}');
      const ts = nowTaipei();
      sigs[signerKey] = { name, dataUrl, signedAt: ts };
      await db.prepare('UPDATE wi_records SET signatures_json = ?, status = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(sigs), status || 'pending', ts, recId).run();
      return json({ ok: true, id: recId, signedAt: ts });
    }

    // 5.5 POST /api/records/:id/answers (主管／管理員補傳現場照片或調整時間標籤，單列原子更新)
    const ansMatch = route.match(/^records\/([^/]+)\/answers$/);
    if (ansMatch && method === 'POST') {
      const recId = decodeURIComponent(ansMatch[1]);
      const { answers } = await request.json();
      const ts = nowTaipei();
      await db.prepare('UPDATE wi_records SET answers_json = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(answers || {}), ts, recId).run();
      return json({ ok: true, id: recId, updatedAt: ts });
    }

    // 6. GET / POST /api/signatures (主管常用簽名檔庫)
    if (route === 'signatures' && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM wi_saved_signatures').all();
      const map = {};
      results.forEach(r => {
        map[r.role] = { roleLabel: r.role_label, name: r.name, pin: r.pin, dataUrl: r.data_url, updatedAt: r.updated_at };
      });
      return json({ signatures: map });
    }

    if (route === 'signatures' && method === 'POST') {
      const s = await request.json();
      const ts = nowTaipei();
      await db.prepare(`
        INSERT INTO wi_saved_signatures (role, role_label, name, pin, data_url, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(role) DO UPDATE SET
          name = excluded.name,
          pin = excluded.pin,
          data_url = excluded.data_url,
          updated_at = excluded.updated_at
      `).bind(s.role, s.roleLabel || s.role, s.name || '', s.pin || '1234', s.dataUrl || '', ts).run();
      return json({ ok: true });
    }

    // 7. GET / POST / DELETE /api/drafts (跨裝置共享作業中暫存區，支援品管補簽與換班交接)
    if (route === 'drafts' && method === 'GET') {
      const { results } = await db.prepare('SELECT payload_json FROM wi_drafts ORDER BY updated_at DESC LIMIT 100').all();
      return json({ drafts: results.map(r => JSON.parse(r.payload_json)) });
    }

    if (route === 'drafts' && method === 'POST') {
      const d = await request.json();
      const ts = nowTaipei();
      d.savedAt = ts;
      await db.prepare(`
        INSERT INTO wi_drafts (id, group_key, plant, payload_json, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          plant = excluded.plant,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `).bind(d.id, d.groupKey || '', d.meta?.plant || '', JSON.stringify(d), ts).run();
      return json({ ok: true, id: d.id, savedAt: ts });
    }

    const draftDelMatch = route.match(/^drafts\/([^/]+)$/);
    if (draftDelMatch && method === 'DELETE') {
      const draftId = decodeURIComponent(draftDelMatch[1]);
      await db.prepare('DELETE FROM wi_drafts WHERE id = ?').bind(draftId).run();
      return json({ ok: true, id: draftId });
    }

    // 8. GET / POST /api/teams-config (主管待簽 Teams Webhook 提醒設定)
    if (route === 'teams-config' && method === 'GET') {
      const cfg = await loadTeamsConfig(db);
      return json({
        enabled: cfg.enabled,
        hasWebhook: !!cfg.webhookUrl,
        webhookPreview: cfg.webhookUrl ? (cfg.webhookUrl.slice(0, 36) + '...') : '',
        lastNotifiedDate: cfg.lastNotifiedDate
      });
    }

    if (route === 'teams-config' && method === 'POST') {
      const body = await request.json();
      const prev = await loadTeamsConfig(db);
      let nextUrl = prev.webhookUrl;
      if (body.webhookUrl === '__CLEAR__') {
        nextUrl = '';
      } else if (typeof body.webhookUrl === 'string' && body.webhookUrl.trim() && body.webhookUrl.trim() !== '__KEEP__') {
        nextUrl = body.webhookUrl.trim();
      }
      const nextCfg = {
        webhookUrl: nextUrl,
        enabled: body.enabled !== false,
        lastNotifiedDate: prev.lastNotifiedDate
      };
      const ts = await saveTeamsConfig(db, nextCfg);
      return json({
        ok: true,
        enabled: nextCfg.enabled,
        hasWebhook: !!nextCfg.webhookUrl,
        webhookPreview: nextCfg.webhookUrl ? (nextCfg.webhookUrl.slice(0, 36) + '...') : '',
        lastNotifiedDate: nextCfg.lastNotifiedDate,
        updatedAt: ts
      });
    }

    // 9. GET / POST /api/notify-pending (平日待主管補簽彙整 Teams 推播，週六日不派送)
    if (route === 'notify-pending' && (method === 'POST' || method === 'GET')) {
      const url = new URL(request.url);
      let body = {};
      if (method === 'POST') {
        try { body = await request.json(); } catch (_) { body = {}; }
      }
      const isTest = Boolean(body.test || url.searchParams.get('test') === '1' || url.searchParams.get('test') === 'true');
      const isForce = Boolean(body.force || url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true');
      const tp = getTaipeiDateParts();

      if (!isTest && tp.isWeekend) {
        return json({ ok: true, skipped: true, reason: 'weekend', weekday: tp.weekday, date: tp.dateStr });
      }

      const cfg = await loadTeamsConfig(db);
      if (!cfg.webhookUrl) {
        return json({ error: '尚未設定 Teams Webhook 網址' }, 400);
      }
      if (!isTest && !isForce && !cfg.enabled) {
        return json({ ok: true, skipped: true, reason: 'disabled', date: tp.dateStr });
      }
      if (!isTest && !isForce && cfg.lastNotifiedDate === tp.dateStr) {
        return json({ ok: true, skipped: true, reason: 'already_notified_today', date: tp.dateStr });
      }

      const { results: pendingRows } = await db.prepare(
        "SELECT id, group_key, form_code, created_at, template_snapshot_json, meta_json, signatures_json FROM wi_records WHERE status = 'pending' ORDER BY created_at DESC"
      ).all();

      if (!isTest && pendingRows.length === 0) {
        return json({ ok: true, skipped: true, reason: 'no_pending', count: 0, date: tp.dateStr });
      }

      const summaryLines = pendingRows.slice(0, 15).map((r, idx) => {
        const tpl = JSON.parse(r.template_snapshot_json || '{}');
        const meta = JSON.parse(r.meta_json || '{}');
        const sigs = JSON.parse(r.signatures_json || '{}');
        const missingSigners = (tpl.signers || [])
          .filter(s => (s.role === 'leader' || s.role === 'manager') && !sigs[s.key])
          .map(s => s.label);
        const plantStr = meta.plant ? `｜${meta.plant}` : '';
        const signerStr = missingSigners.length ? `（尚缺：${missingSigners.join('、')}）` : '（待主管確認）';
        return `${idx + 1}. **${r.id}**｜${tpl.shortCode || r.group_key} ${tpl.title || r.form_code}${plantStr}｜${r.created_at} ${signerStr}`;
      });
      if (pendingRows.length > 15) {
        summaryLines.push(`…另有 ${pendingRows.length - 15} 筆待主管補簽表單，請至系統檢視完整清單。`);
      }

      const cardTitle = isTest
        ? `🧪 [測試] SOP/WI 電子檢點表 — 待主管補簽提醒（目前共 ${pendingRows.length} 筆）`
        : `📋 SOP/WI 電子檢點表 — 待主管補簽提醒（共 ${pendingRows.length} 筆）`;

      const cardBody = [
        { type: 'TextBlock', text: cardTitle, weight: 'Bolder', size: 'Medium', color: pendingRows.length > 0 ? 'Attention' : 'Good', wrap: true },
        { type: 'TextBlock', text: `檢查時間：${tp.display}（平日 16:00 自動巡檢，週六日不派送）`, isSubtle: true, spacing: 'None', size: 'Small', wrap: true },
        {
          type: 'TextBlock',
          text: pendingRows.length > 0 ? summaryLines.join('\n') : '目前無待主管補簽表單（此為 Teams 連線測試通知）。',
          wrap: true,
          spacing: 'Medium'
        }
      ];

      const teamsPayload = {
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            contentUrl: null,
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              body: cardBody,
              actions: [
                {
                  type: 'Action.OpenUrl',
                  title: '前往主管補簽系統',
                  url: 'https://wi-checklist-system.pages.dev'
                }
              ]
            }
          }
        ]
      };

      const resp = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(teamsPayload)
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return json({ error: `Teams Webhook 推播失敗 (HTTP ${resp.status})`, detail: errText.slice(0, 200) }, 502);
      }

      if (!isTest) {
        cfg.lastNotifiedDate = tp.dateStr;
        await saveTeamsConfig(db, cfg);
      }

      return json({ ok: true, sent: true, count: pendingRows.length, test: isTest, date: tp.dateStr });
    }

    return json({ error: 'Route not found', route }, 404);
  } catch (err) {
    return json({ error: err.message || String(err) }, 500);
  }
}
