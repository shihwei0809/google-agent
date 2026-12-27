import { nowTaipei } from './auth.js';

let v17SchemaReady = false;

export const DEFAULT_NOTIFY_EVENTS = {
  on_blocked: true,
  on_task_created: false,
  on_decision: false,
};

export async function ensureV17Schema(db) {
  if (v17SchemaReady || !db) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS off_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS off_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_off_audit_created ON off_audit_log(id DESC)`,
  ];
  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
    } catch {
      // ignore
    }
  }
  const alters = [
    'ALTER TABLE off_meetings ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE off_tasks ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE off_tasks ADD COLUMN source_key TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE off_memories ADD COLUMN source_meeting_id INTEGER',
    'ALTER TABLE off_memories ADD COLUMN superseded_by_decision_id INTEGER',
  ];
  for (const sql of alters) {
    try {
      await db.prepare(sql).run();
    } catch {
      // column already exists
    }
  }
  try {
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_off_tasks_source_key ON off_tasks(source_key)').run();
  } catch {
    // ignore
  }
  v17SchemaReady = true;
}

export async function logAudit(db, actor, action, targetType, targetId = null, detail = '') {
  if (!db) return;
  try {
    await ensureV17Schema(db);
    await db
      .prepare(
        `INSERT INTO off_audit_log (actor, action, target_type, target_id, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        String(actor || 'system'),
        String(action || ''),
        String(targetType || ''),
        targetId !== null && targetId !== undefined ? Number(targetId) : null,
        String(detail || '').slice(0, 400),
        nowTaipei()
      )
      .run();
  } catch {
    // 稽核紀錄不阻擋主流程
  }
}

export async function listAuditLog(db, { limit = 30 } = {}) {
  await ensureV17Schema(db);
  const lim = Math.min(100, Math.max(1, Number(limit) || 30));
  const res = await db.prepare('SELECT * FROM off_audit_log ORDER BY id DESC LIMIT ?').bind(lim).all();
  return res.results || [];
}

export async function resolveWebhookUrl(db, env) {
  const secretUrl = (env?.TEAMS_WEBHOOK_URL || '').trim();
  if (secretUrl) return { url: secretUrl, source: 'secret' };
  await ensureV17Schema(db);
  const row = await db.prepare("SELECT value FROM off_settings WHERE key = 'teams_webhook_url'").first();
  const dbUrl = (row?.value || '').trim();
  if (dbUrl) return { url: dbUrl, source: 'db' };
  return { url: '', source: 'none' };
}

export async function getNotifySettings(db, env) {
  await ensureV17Schema(db);
  const res = await db
    .prepare("SELECT key, value, updated_by, updated_at FROM off_settings WHERE key IN ('teams_notify_enabled', 'teams_notify_events', 'teams_webhook_url')")
    .all();
  const map = {};
  for (const row of res.results || []) map[row.key] = row;

  const enabled = map.teams_notify_enabled?.value === '1';
  let events = { ...DEFAULT_NOTIFY_EVENTS };
  if (map.teams_notify_events?.value) {
    try {
      const parsed = JSON.parse(map.teams_notify_events.value);
      events = {
        on_blocked: parsed.on_blocked !== false,
        on_task_created: Boolean(parsed.on_task_created),
        on_decision: Boolean(parsed.on_decision),
      };
    } catch {
      // keep defaults
    }
  }

  const hasSecret = Boolean((env?.TEAMS_WEBHOOK_URL || '').trim());
  const hasDbUrl = Boolean((map.teams_webhook_url?.value || '').trim());

  return {
    enabled,
    events,
    has_webhook_url: hasSecret || hasDbUrl,
    webhook_source: hasSecret ? 'secret' : hasDbUrl ? 'db' : 'none',
    updated_by: map.teams_notify_enabled?.updated_by || map.teams_notify_events?.updated_by || '',
    updated_at: map.teams_notify_enabled?.updated_at || map.teams_notify_events?.updated_at || '',
  };
}

export async function saveNotifySettings(db, user, { enabled, events, webhook_url }) {
  await ensureV17Schema(db);
  const ts = nowTaipei();
  const enabledVal = enabled ? '1' : '0';
  const safeEvents = {
    on_blocked: events?.on_blocked !== false,
    on_task_created: Boolean(events?.on_task_created),
    on_decision: Boolean(events?.on_decision),
  };

  await db
    .prepare(
      `INSERT INTO off_settings (key, value, updated_by, updated_at)
       VALUES ('teams_notify_enabled', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(enabledVal, user.name, ts)
    .run();

  await db
    .prepare(
      `INSERT INTO off_settings (key, value, updated_by, updated_at)
       VALUES ('teams_notify_events', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(JSON.stringify(safeEvents), user.name, ts)
    .run();

  if (typeof webhook_url === 'string' && webhook_url.trim()) {
    const cleanUrl = webhook_url.trim();
    if (!cleanUrl.startsWith('https://')) {
      throw new Error('Webhook URL 必須以 https:// 開頭');
    }
    await db
      .prepare(
        `INSERT INTO off_settings (key, value, updated_by, updated_at)
         VALUES ('teams_webhook_url', ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      )
      .bind(cleanUrl, user.name, ts)
      .run();
  }

  await logAudit(db, user.name, 'settings_update', 'settings', null, `teams_enabled=${enabledVal}, on_blocked=${safeEvents.on_blocked}`);
  return { enabled: Boolean(enabled), events: safeEvents, updated_by: user.name, updated_at: ts };
}

export async function getHiddenSeatMembers(db) {
  await ensureV17Schema(db);
  const row = await db.prepare("SELECT value FROM off_settings WHERE key = 'hidden_seat_members'").first();
  if (!row?.value) return [];
  try {
    const arr = JSON.parse(row.value);
    return Array.isArray(arr) ? arr.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

export async function toggleHiddenSeatMember(db, user, memberName, hide) {
  await ensureV17Schema(db);
  const name = String(memberName || '').trim();
  if (!name) throw new Error('缺少成員名稱');
  if (name === '老闆') throw new Error('不可隱藏老闆座位');
  const set = new Set(await getHiddenSeatMembers(db));
  if (hide) set.add(name);
  else set.delete(name);
  const next = Array.from(set);
  const ts = nowTaipei();
  await db
    .prepare(
      `INSERT INTO off_settings (key, value, updated_by, updated_at)
       VALUES ('hidden_seat_members', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(JSON.stringify(next), user.name, ts)
    .run();
  await logAudit(db, user.name, hide ? 'seat_hide' : 'seat_show', 'member', null, name);
  return next;
}

export async function sendTeamsCard(webhookUrl, { title, subtitle = '', facts = [], actionUrl = 'https://ai-cloud-office-f3z.pages.dev' }) {
  const url = (webhookUrl || '').trim();
  if (!url) return { ok: false, status: 0, detail: '尚未設定 TEAMS_WEBHOOK_URL Secret' };

  const cardBody = [
    {
      type: 'TextBlock',
      text: title,
      weight: 'Bolder',
      size: 'Medium',
      color: 'Attention',
      wrap: true,
    },
  ];
  if (subtitle) {
    cardBody.push({
      type: 'TextBlock',
      text: subtitle,
      isSubtle: true,
      spacing: 'None',
      wrap: true,
    });
  }
  if (facts.length) {
    cardBody.push({
      type: 'FactSet',
      facts: facts.map((f) => ({ title: String(f.title), value: String(f.value || '—') })),
    });
  }

  const payload = {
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
              title: '🏢 前往 AI 雲端辦公室拍板',
              url: actionUrl,
            },
          ],
        },
      },
    ],
  };

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });
    const text = await resp.text().catch(() => '');
    return { ok: resp.ok, status: resp.status, detail: text.slice(0, 200) };
  } catch (err) {
    return { ok: false, status: 0, detail: String(err?.message || err) };
  }
}

export async function getInspAlertEnabled(db) {
  await ensureV17Schema(db);
  const row = await db.prepare("SELECT value FROM off_settings WHERE key = 'insp_alert_enabled'").first();
  if (!row) return true; // 預設啟用優缺失紅線／逾期自動監控
  return row.value !== '0';
}

export async function setInspAlertEnabled(db, user, enabled) {
  await ensureV17Schema(db);
  const ts = nowTaipei();
  const val = enabled ? '1' : '0';
  await db
    .prepare(
      `INSERT INTO off_settings (key, value, updated_by, updated_at)
       VALUES ('insp_alert_enabled', ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    )
    .bind(val, user.name, ts)
    .run();
  await logAudit(db, user.name, 'settings_update', 'settings', null, `insp_alert_enabled=${val}`);
  return Boolean(enabled);
}

let lastInspSyncMs = 0;

export async function syncInspectionAlerts(db, env, { force = false } = {}) {
  await ensureV17Schema(db);
  const enabled = await getInspAlertEnabled(db);
  if (!enabled) return { skipped: true, reason: 'disabled', created: 0, auto_closed: 0, scanned: 0 };

  const nowMs = Date.now();
  if (!force && nowMs - lastInspSyncMs < 45000) {
    return { skipped: true, reason: 'throttled', created: 0, auto_closed: 0, scanned: 0 };
  }
  lastInspSyncMs = nowMs;

  const ts = nowTaipei();
  const todayTw = ts.slice(0, 10);

  // 1. 讀取優缺失巡檢系統未結案的「重大紅線」或「已逾期」缺失（同庫 insp_records，不曝光人員姓名）
  let openAlerts = [];
  try {
    const res = await db
      .prepare(
        `SELECT id, record_no, location, category, severity, due_date, description, inspector, record_date_tw
         FROM insp_records
         WHERE type = 'deficiency'
           AND status = 'open'
           AND (
             severity = '重大紅線'
             OR (due_date IS NOT NULL AND TRIM(due_date) != '' AND due_date < ?)
           )
         ORDER BY id DESC
         LIMIT 50`
      )
      .bind(todayTw)
      .all();
    openAlerts = res.results || [];
  } catch {
    return { skipped: true, reason: 'no_insp_table', created: 0, auto_closed: 0, scanned: 0 };
  }

  // 2. 查出已存在之 insp:* 任務（防重複建卡）
  const existingRes = await db
    .prepare("SELECT id, source_key, status FROM off_tasks WHERE source_key LIKE 'insp:%'")
    .all();
  const existingMap = new Map();
  for (const row of existingRes.results || []) {
    existingMap.set(row.source_key, row);
  }

  let created = 0;
  for (const r of openAlerts) {
    const sourceKey = `insp:${r.id}`;
    if (existingMap.has(sourceKey)) continue;

    const isRedline = r.severity === '重大紅線';
    const prefix = isRedline ? '【巡檢重大紅線】' : '【巡檢逾期未結】';
    const title = `${prefix}${r.location || '現場'}｜${r.category || '缺失'}（${r.record_no || '#' + r.id}）`;
    const descShort = String(r.description || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    const reason = isRedline
      ? `重大紅線缺失：${descShort}（記錄人：${r.inspector || '—'}）`
      : `改善期限 ${r.due_date} 已逾期未結案：${descShort}（記錄人：${r.inspector || '—'}）`;

    const inserted = await db
      .prepare(
        `INSERT INTO off_tasks (meeting_id, title, assignee, status, blocked_reason, due_date, created_by, created_at, updated_at, is_test, source_key)
         VALUES (NULL, ?, '同事A', 'blocked', ?, ?, '優缺失巡檢系統', ?, ?, 0, ?)
         RETURNING *`
      )
      .bind(title, reason, r.due_date || '', ts, ts, sourceKey)
      .first();

    if (inserted) {
      created++;
      await logAudit(db, '優缺失巡檢系統', 'alert_blocked', 'task', inserted.id, `${sourceKey} ${title}`);
      await notifyIfBlocked(db, env, inserted, '優缺失巡檢系統').catch(() => {});
    }
  }

  // 3. 若原巡檢紀錄已結案，自動將辦公室對應之未結任務改為 done
  let autoClosed = 0;
  const openLinked = (existingRes.results || []).filter((t) => t.status !== 'done');
  if (openLinked.length > 0) {
    const closedRes = await db
      .prepare("SELECT id FROM insp_records WHERE status = 'closed'")
      .all();
    const closedIds = new Set((closedRes.results || []).map((x) => `insp:${x.id}`));
    for (const t of openLinked) {
      if (closedIds.has(t.source_key)) {
        await db
          .prepare("UPDATE off_tasks SET status = 'done', blocked_reason = '', updated_at = ? WHERE id = ?")
          .bind(ts, t.id)
          .run();
        await logAudit(db, '優缺失巡檢系統', 'alert_auto_closed', 'task', t.id, `${t.source_key} 現場已結案`);
        autoClosed++;
      }
    }
  }

  return { skipped: false, created, auto_closed: autoClosed, scanned: openAlerts.length };
}

export async function notifyIfBlocked(db, env, task, actor) {
  if (!task || task.status !== 'blocked' || Number(task.is_test) === 1) return;
  const { url: webhookUrl } = await resolveWebhookUrl(db, env);
  if (!webhookUrl) return;

  const settings = await getNotifySettings(db, env);
  if (!settings.enabled || !settings.events.on_blocked) return;

  await sendTeamsCard(webhookUrl, {
    title: `🔴 待老闆拍板｜任務 #${task.id}`,
    subtitle: 'AI 雲端辦公室有任務卡關，需要您做出裁決',
    facts: [
      { title: '任務內容', value: task.title },
      { title: '卡住原因', value: task.blocked_reason || '未填寫' },
      { title: '負責人', value: task.assignee || '未指派' },
      { title: '回報人', value: actor || task.created_by || '—' },
      { title: '時間', value: nowTaipei() },
    ],
  });
}
