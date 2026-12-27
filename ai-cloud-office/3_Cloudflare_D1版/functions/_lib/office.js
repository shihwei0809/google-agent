import { getAllMembers, nowTaipei, touchActivity } from './auth.js';
import { ensureV17Schema, getHiddenSeatMembers, logAudit, notifyIfBlocked, syncInspectionAlerts } from './notify.js';

export async function getOfficeStatus(db, env, user) {
  await touchActivity(db, user.name);
  const members = (await getAllMembers(db, env)).map((m) => ({
    name: m.name,
    role: m.role,
    is_boss: m.isBoss,
  }));

  const [mCnt, msgCnt, tCnt, memCnt, dCnt] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS c FROM off_meetings').first(),
    db.prepare('SELECT COUNT(*) AS c FROM off_messages').first(),
    db.prepare('SELECT COUNT(*) AS c FROM off_tasks').first(),
    db.prepare('SELECT COUNT(*) AS c FROM off_memories').first(),
    db.prepare('SELECT COUNT(*) AS c FROM off_decisions').first(),
  ]);

  return {
    current_member: { name: user.name, role: user.role, is_boss: user.isBoss },
    members,
    counts: {
      meetings: mCnt?.c || 0,
      messages: msgCnt?.c || 0,
      tasks: tCnt?.c || 0,
      memories: memCnt?.c || 0,
      decisions: dCnt?.c || 0,
    },
    server_time: nowTaipei(),
    serverTimeMs: Date.now(),
  };
}

export async function listMeetings(db, includeClosed = true) {
  const sql = includeClosed
    ? `SELECT m.*,
              (SELECT COUNT(*) FROM off_messages WHERE meeting_id = m.id) AS message_count,
              (SELECT MAX(id) FROM off_messages WHERE meeting_id = m.id) AS last_message_id
       FROM off_meetings m
       ORDER BY CASE WHEN m.status = 'open' THEN 0 ELSE 1 END, m.id DESC`
    : `SELECT m.*,
              (SELECT COUNT(*) FROM off_messages WHERE meeting_id = m.id) AS message_count,
              (SELECT MAX(id) FROM off_messages WHERE meeting_id = m.id) AS last_message_id
       FROM off_meetings m
       WHERE m.status = 'open'
       ORDER BY m.id DESC`;
  const res = await db.prepare(sql).all();
  return res.results || [];
}

export async function createMeeting(db, user, { title, topic = '', is_test = 0 }) {
  await ensureV17Schema(db);
  const cleanTitle = (title || '').trim();
  if (!cleanTitle) throw new Error('會議標題 (title) 為必填');
  const ts = nowTaipei();
  const testFlag = is_test ? 1 : 0;
  await touchActivity(db, user.name);
  const row = await db
    .prepare(
      `INSERT INTO off_meetings (title, topic, status, conclusion, created_by, created_at, is_test)
       VALUES (?, ?, 'open', '', ?, ?, ?)
       RETURNING *`
    )
    .bind(cleanTitle, (topic || '').trim(), user.name, ts, testFlag)
    .first();
  await logAudit(db, user.name, 'meeting_create', 'meeting', row?.id, cleanTitle);
  return row;
}

export async function closeMeeting(db, user, { meeting_id, conclusion }) {
  const id = Number(meeting_id);
  const cleanConclusion = (conclusion || '').trim();
  if (!id) throw new Error('meeting_id 為必填');
  if (!cleanConclusion) throw new Error('關閉會議必須填寫結論 (conclusion)');

  const meeting = await db.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(id).first();
  if (!meeting) throw new Error(`找不到會議 #${id}`);
  if (meeting.status === 'closed') throw new Error(`會議 #${id} 已經關閉`);

  const ts = nowTaipei();
  await touchActivity(db, user.name);

  await db
    .prepare(
      `UPDATE off_meetings
       SET status = 'closed', conclusion = ?, closed_at = ?
       WHERE id = ?`
    )
    .bind(cleanConclusion, ts, id)
    .run();

  const decision = await db
    .prepare(
      `INSERT INTO off_decisions (meeting_id, meeting_title, content, decided_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(id, meeting.title, `【結案結論】${cleanConclusion}`, user.name, ts)
    .first();

  await db
    .prepare(
      `INSERT INTO off_messages (meeting_id, sender, content, msg_type, created_at)
       VALUES (?, ?, ?, 'decision', ?)`
    )
    .bind(id, user.name, `【結案結論】${cleanConclusion}`, ts)
    .run();

  const updated = await db.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(id).first();
  await logAudit(db, user.name, 'meeting_close', 'meeting', id, cleanConclusion);
  return { meeting: updated, decision };
}

export async function deleteMeeting(db, user, { meeting_id }) {
  if (!user.isBoss) {
    const err = new Error('權限不足：只有「老闆」可以刪除會議');
    err.status = 403;
    throw err;
  }
  const id = Number(meeting_id);
  if (!id) throw new Error('meeting_id 為必填');

  const meeting = await db.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(id).first();
  if (!meeting) throw new Error(`找不到會議 #${id}`);

  await touchActivity(db, user.name);
  // 刪除整場會議與該場訊息與已讀游標，任務與決議保留
  await db.prepare('DELETE FROM off_messages WHERE meeting_id = ?').bind(id).run();
  await db.prepare('DELETE FROM off_read_cursors WHERE meeting_id = ?').bind(id).run();
  await db.prepare('DELETE FROM off_meetings WHERE id = ?').bind(id).run();
  await logAudit(db, user.name, 'meeting_delete', 'meeting', id, meeting.title);

  return { deleted_meeting_id: id, title: meeting.title, note: '已刪除會議與訊息，任務與決議已保留' };
}

export async function postMessage(db, user, { meeting_id, content, msg_type = 'message' }) {
  const id = Number(meeting_id);
  const cleanContent = (content || '').trim();
  if (!id) throw new Error('meeting_id 為必填');
  if (!cleanContent) throw new Error('訊息內容 (content) 不可為空');

  const meeting = await db.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(id).first();
  if (!meeting) throw new Error(`找不到會議 #${id}`);
  if (meeting.status === 'closed') throw new Error(`會議 #${id} 已關閉，無法再發言`);

  const safeType = ['message', 'decision', 'summary'].includes(msg_type) ? msg_type : 'message';
  const ts = nowTaipei();
  await touchActivity(db, user.name);

  const msg = await db
    .prepare(
      `INSERT INTO off_messages (meeting_id, sender, content, msg_type, created_at)
       VALUES (?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(id, user.name, cleanContent, safeType, ts)
    .first();

  await db
    .prepare(
      `INSERT INTO off_read_cursors (member_name, meeting_id, last_read_message_id, last_active_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(member_name, meeting_id) DO UPDATE SET
         last_read_message_id = MAX(off_read_cursors.last_read_message_id, excluded.last_read_message_id),
         last_active_at = excluded.last_active_at`
    )
    .bind(user.name, id, msg.id, ts)
    .run();

  return msg;
}

export async function listMessages(db, user, { meeting_id, since_id = 0, limit = 100 }) {
  const id = Number(meeting_id);
  if (!id) throw new Error('meeting_id 為必填');
  const since = Math.max(0, Number(since_id) || 0);
  const lim = Math.min(200, Math.max(1, Number(limit) || 100));

  const res = await db
    .prepare(
      `SELECT * FROM off_messages
       WHERE meeting_id = ? AND id > ?
       ORDER BY id ASC
       LIMIT ?`
    )
    .bind(id, since, lim)
    .all();

  const messages = res.results || [];
  const ts = nowTaipei();
  await touchActivity(db, user.name);

  const maxRow = await db
    .prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM off_messages WHERE meeting_id = ?')
    .bind(id)
    .first();
  const latestId = messages.length ? messages[messages.length - 1].id : (maxRow?.max_id || since);

  if (latestId > 0) {
    await db
      .prepare(
        `INSERT INTO off_read_cursors (member_name, meeting_id, last_read_message_id, last_active_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(member_name, meeting_id) DO UPDATE SET
           last_read_message_id = MAX(off_read_cursors.last_read_message_id, excluded.last_read_message_id),
           last_active_at = excluded.last_active_at`
      )
      .bind(user.name, id, latestId, ts)
      .run();
  }

  return { meeting_id: id, since_id: since, latest_id: latestId, messages };
}

export const DEFAULT_PROFILES = {
  老闆: {
    specialty: '最終拍板・方向決策・驗收打勾',
    tier: '👑 決策者',
    bio: '負責訂定會議議題、對卡關 (blocked) 項目做最終裁決，並驗收團隊與 AI 交付成果。',
  },
  秘書: {
    specialty: '會議主持・語音紀錄・行政信件・公司 Word 彙整',
    tier: '☁️ 雲端免費 4 Key',
    bio: '24 小時雲端駐場執行（吃 4 組免費 Gemini API Key，不扣訂閱額度）。負責錄音整理、即時自動接單與圓桌收斂。',
  },
  Antigravity: {
    specialty: '主力程式開發・Cloudflare 部署・系統防呆・自動化',
    tier: '⭐ 唯一付費主力',
    bio: '唯一具備付費訂閱額度的核心工程主力。負責重度寫程式、資料庫設計、修 Bug、跨系統自動化與雲端部署。',
  },
  Codex: {
    specialty: '程式邏輯審查・演算法抓漏・第二意見',
    tier: '🆓 免費省額度',
    bio: '免費方案，適合精準點名使用：在關鍵程式碼上線前做邏輯審查與邊界條件抓漏，平常不消耗無謂額度。',
  },
  Claude: {
    specialty: '管理制度潤飾・法規紅線風控・對外公文精修',
    tier: '🆓 免費省額度',
    bio: '免費方案，適合高價值文字工作：檢視管理辦法（如優缺失計點）的法規風險、潤飾給副理/高層的正式報告。',
  },
  Muse: {
    specialty: '簡報大綱・視覺企劃・溝通話術發想',
    tier: '🆓 免費省額度',
    bio: '免費方案，適合創意發想與提案包裝：協助把硬邦邦的制度轉成好溝通的簡報結構與宣導口號。',
  },
  同事A: {
    specialty: '現場實務回饋・線下作業執行窗口',
    tier: '👷 真人同事',
    bio: '代表第一線現場實務視角，負責回饋執行痛點、人情與例外狀況，並承接線下實務任務。',
  },
};

export async function createTask(
  db,
  user,
  { title, assignee = '', meeting_id = null, status = 'todo', blocked_reason = '', due_date = '', is_test = 0 },
  { env = null, waitUntil = null } = {}
) {
  await ensureV17Schema(db);
  const cleanTitle = (title || '').trim();
  if (!cleanTitle) throw new Error('任務標題 (title) 為必填');
  const safeStatus = ['todo', 'doing', 'done', 'blocked'].includes(status) ? status : 'todo';
  const cleanReason = (blocked_reason || '').trim();
  if (safeStatus === 'blocked' && !cleanReason) {
    throw new Error('任務狀態為 blocked 時，必須填寫卡住原因 (blocked_reason)');
  }
  const cleanDue = (due_date || '').trim();
  const testFlag = is_test ? 1 : 0;

  const ts = nowTaipei();
  await touchActivity(db, user.name);
  const row = await db
    .prepare(
      `INSERT INTO off_tasks (meeting_id, title, assignee, status, blocked_reason, due_date, created_by, created_at, updated_at, is_test)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(meeting_id ? Number(meeting_id) : null, cleanTitle, (assignee || '').trim(), safeStatus, cleanReason, cleanDue, user.name, ts, ts, testFlag)
    .first();

  await logAudit(db, user.name, 'task_create', 'task', row?.id, `${cleanTitle} [${safeStatus}]`);
  if (row && safeStatus === 'blocked' && env) {
    const p = notifyIfBlocked(db, env, row, user.name).catch(() => {});
    if (waitUntil) waitUntil(p);
    else await p;
  }
  return row;
}

export async function listTasks(db, { status = '', assignee = '' } = {}) {
  let sql = 'SELECT * FROM off_tasks WHERE 1=1';
  const binds = [];
  if (status) {
    sql += ' AND status = ?';
    binds.push(status);
  }
  if (assignee) {
    sql += ' AND assignee = ?';
    binds.push(assignee);
  }
  sql += ` ORDER BY CASE status WHEN 'blocked' THEN 0 WHEN 'doing' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END, id DESC`;
  const stmt = binds.length ? db.prepare(sql).bind(...binds) : db.prepare(sql);
  const res = await stmt.all();
  return res.results || [];
}

export async function updateTask(
  db,
  user,
  { task_id, status, blocked_reason, assignee, title, due_date },
  { env = null, waitUntil = null } = {}
) {
  await ensureV17Schema(db);
  const id = Number(task_id);
  if (!id) throw new Error('task_id 為必填');

  const existing = await db.prepare('SELECT * FROM off_tasks WHERE id = ?').bind(id).first();
  if (!existing) throw new Error(`找不到任務 #${id}`);

  const nextStatus = status !== undefined ? status : existing.status;
  if (!['todo', 'doing', 'done', 'blocked'].includes(nextStatus)) {
    throw new Error('status 必須為 todo / doing / done / blocked');
  }
  const nextReason =
    nextStatus === 'blocked'
      ? (blocked_reason !== undefined ? blocked_reason : existing.blocked_reason).trim()
      : '';
  if (nextStatus === 'blocked' && !nextReason) {
    throw new Error('將任務設為 blocked 時，必須填寫卡住原因 (blocked_reason)');
  }
  const nextAssignee = assignee !== undefined ? assignee.trim() : existing.assignee;
  const nextTitle = title !== undefined && title.trim() ? title.trim() : existing.title;
  const nextDue = due_date !== undefined ? String(due_date).trim() : (existing.due_date || '');
  const ts = nowTaipei();
  await touchActivity(db, user.name);

  const row = await db
    .prepare(
      `UPDATE off_tasks
       SET title = ?, assignee = ?, status = ?, blocked_reason = ?, due_date = ?, updated_at = ?
       WHERE id = ?
       RETURNING *`
    )
    .bind(nextTitle, nextAssignee, nextStatus, nextReason, nextDue, ts, id)
    .first();

  await logAudit(db, user.name, 'task_update', 'task', id, `${existing.status}->${nextStatus} ${nextTitle}`);
  const becameBlocked = nextStatus === 'blocked' && (existing.status !== 'blocked' || nextReason !== existing.blocked_reason);
  if (row && becameBlocked && env) {
    const p = notifyIfBlocked(db, env, row, user.name).catch(() => {});
    if (waitUntil) waitUntil(p);
    else await p;
  }
  return row;
}

export async function deleteTask(db, user, { task_id }) {
  if (!user.isBoss) {
    const err = new Error('權限不足：只有「老闆」可以刪除任務');
    err.status = 403;
    throw err;
  }
  const id = Number(task_id);
  if (!id) throw new Error('task_id 為必填');
  await touchActivity(db, user.name);
  await db.prepare('DELETE FROM off_tasks WHERE id = ?').bind(id).run();
  await logAudit(db, user.name, 'task_delete', 'task', id, '');
  return { deleted_task_id: id };
}

export async function writeMemory(db, user, { content, title = '', tags = '', source_meeting_id = null, superseded_by_decision_id = null }) {
  await ensureV17Schema(db);
  const cleanContent = (content || '').trim();
  if (!cleanContent) throw new Error('共享記憶內容 (content) 不可為空');
  const ts = nowTaipei();
  await touchActivity(db, user.name);

  const row = await db
    .prepare(
      `INSERT INTO off_memories (title, content, tags, source_meeting_id, superseded_by_decision_id, author, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(
      (title || '').trim(),
      cleanContent,
      (tags || '').trim(),
      source_meeting_id ? Number(source_meeting_id) : null,
      superseded_by_decision_id ? Number(superseded_by_decision_id) : null,
      user.name,
      ts
    )
    .first();
  await logAudit(db, user.name, 'memory_write', 'memory', row?.id, (title || cleanContent).slice(0, 80));
  return row;
}

export async function searchMemories(db, { query = '', limit = 50 } = {}) {
  const q = (query || '').trim();
  const lim = Math.min(100, Math.max(1, Number(limit) || 50));
  if (!q) {
    const res = await db.prepare('SELECT * FROM off_memories ORDER BY id DESC LIMIT ?').bind(lim).all();
    return res.results || [];
  }
  const pattern = `%${q}%`;
  const res = await db
    .prepare(
      `SELECT * FROM off_memories
       WHERE title LIKE ? OR content LIKE ? OR tags LIKE ? OR author LIKE ?
       ORDER BY id DESC
       LIMIT ?`
    )
    .bind(pattern, pattern, pattern, pattern, lim)
    .all();
  return res.results || [];
}

export async function createDecision(db, user, { content, meeting_id = null }) {
  const cleanContent = (content || '').trim();
  if (!cleanContent) throw new Error('決議內容 (content) 不可為空');
  const ts = nowTaipei();
  await touchActivity(db, user.name);

  let meetingTitle = '';
  const mid = meeting_id ? Number(meeting_id) : null;
  if (mid) {
    const m = await db.prepare('SELECT title, status FROM off_meetings WHERE id = ?').bind(mid).first();
    if (m) {
      meetingTitle = m.title;
      if (m.status === 'open') {
        await db
          .prepare(
            `INSERT INTO off_messages (meeting_id, sender, content, msg_type, created_at)
             VALUES (?, ?, ?, 'decision', ?)`
          )
          .bind(mid, user.name, cleanContent, ts)
          .run();
      }
    }
  }

  const row = await db
    .prepare(
      `INSERT INTO off_decisions (meeting_id, meeting_title, content, decided_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(mid, meetingTitle, cleanContent, user.name, ts)
    .first();
  await logAudit(db, user.name, 'decision_create', 'decision', row?.id, cleanContent.slice(0, 80));
  return row;
}

export async function purgeTestData(db, user) {
  if (!user.isBoss) {
    const err = new Error('權限不足：只有「老闆」可以清除測試資料');
    err.status = 403;
    throw err;
  }
  await ensureV17Schema(db);
  const testMeetings = await db.prepare('SELECT id FROM off_meetings WHERE is_test = 1').all();
  const ids = (testMeetings.results || []).map((r) => r.id);
  for (const mid of ids) {
    await db.prepare('DELETE FROM off_messages WHERE meeting_id = ?').bind(mid).run();
    await db.prepare('DELETE FROM off_read_cursors WHERE meeting_id = ?').bind(mid).run();
  }
  const delM = await db.prepare('DELETE FROM off_meetings WHERE is_test = 1').run();
  const delT = await db.prepare('DELETE FROM off_tasks WHERE is_test = 1').run();
  const meetingsDeleted = delM?.meta?.changes ?? ids.length;
  const tasksDeleted = delT?.meta?.changes ?? 0;
  await logAudit(db, user.name, 'purge_test_data', 'system', null, `meetings=${meetingsDeleted}, tasks=${tasksDeleted}`);
  return { ok: true, meetings_deleted: meetingsDeleted, tasks_deleted: tasksDeleted };
}

export async function listDecisions(db, { meeting_id = null, limit = 50 } = {}) {
  const lim = Math.min(100, Math.max(1, Number(limit) || 50));
  if (meeting_id) {
    const res = await db
      .prepare('SELECT * FROM off_decisions WHERE meeting_id = ? ORDER BY id DESC LIMIT ?')
      .bind(Number(meeting_id), lim)
      .all();
    return res.results || [];
  }
  const res = await db.prepare('SELECT * FROM off_decisions ORDER BY id DESC LIMIT ?').bind(lim).all();
  return res.results || [];
}

export async function getFullState(db, env, user, requestedMeetingId = null) {
  await touchActivity(db, user.name);
  await syncInspectionAlerts(db, env).catch(() => {});
  const meetings = await listMeetings(db, true);
  let activeMeeting = null;
  if (requestedMeetingId) {
    activeMeeting = meetings.find((m) => m.id === Number(requestedMeetingId)) || null;
  }
  if (!activeMeeting && meetings.length > 0) {
    activeMeeting = meetings.find((m) => m.status === 'open') || meetings[0];
  }

  let messages = [];
  let cursors = [];
  if (activeMeeting) {
    const msgRes = await db
      .prepare('SELECT * FROM off_messages WHERE meeting_id = ? ORDER BY id ASC LIMIT 300')
      .bind(activeMeeting.id)
      .all();
    messages = msgRes.results || [];

    const latestId = messages.length ? messages[messages.length - 1].id : 0;
    if (latestId > 0) {
      await db
        .prepare(
          `INSERT INTO off_read_cursors (member_name, meeting_id, last_read_message_id, last_active_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(member_name, meeting_id) DO UPDATE SET
             last_read_message_id = MAX(off_read_cursors.last_read_message_id, excluded.last_read_message_id),
             last_active_at = excluded.last_active_at`
        )
        .bind(user.name, activeMeeting.id, latestId, nowTaipei())
        .run();
    }

    const curRes = await db
      .prepare('SELECT * FROM off_read_cursors WHERE meeting_id = ?')
      .bind(activeMeeting.id)
      .all();
    cursors = curRes.results || [];
  }

  const [tasks, memories, decisions, activitiesRes, avatarsRes, profilesRes, hiddenSeats] = await Promise.all([
    listTasks(db),
    searchMemories(db, { limit: 60 }),
    listDecisions(db, { limit: 60 }),
    db.prepare('SELECT * FROM off_member_activity').all(),
    db.prepare('SELECT member_name, updated_at FROM off_avatars').all(),
    db.prepare('SELECT * FROM off_profiles').all().catch(() => ({ results: [] })),
    getHiddenSeatMembers(db).catch(() => []),
  ]);
  const hiddenSeatSet = new Set(hiddenSeats);

  const actMap = {};
  for (const a of activitiesRes.results || []) actMap[a.member_name] = a.last_active_at;
  const avMap = {};
  for (const av of avatarsRes.results || []) avMap[av.member_name] = av.updated_at;
  const profMap = {};
  for (const pf of profilesRes.results || []) profMap[pf.member_name] = pf;
  const curMap = {};
  for (const c of cursors) curMap[c.member_name] = c.last_read_message_id;

  const latestMsgId = messages.length ? messages[messages.length - 1].id : 0;
  const members = (await getAllMembers(db, env)).map((m) => {
    const readUpTo = curMap[m.name] || 0;
    const defProf = DEFAULT_PROFILES[m.name] || {
      specialty: '團隊協作・任務執行',
      tier: '👤 團隊成員',
      bio: '參與會議討論並執行指派任務。',
    };
    const dbProf = profMap[m.name];
    return {
      name: m.name,
      role: m.role,
      is_boss: m.isBoss,
      hidden_seat: hiddenSeatSet.has(m.name),
      last_active_at: actMap[m.name] || null,
      read_up_to: readUpTo,
      has_unread: latestMsgId > 0 && readUpTo < latestMsgId,
      avatar_url: avMap[m.name]
        ? `/api/avatar?member=${encodeURIComponent(m.name)}&v=${avMap[m.name]}`
        : null,
      profile: {
        specialty: dbProf?.specialty || defProf.specialty,
        tier: dbProf?.tier || defProf.tier,
        bio: dbProf?.bio || defProf.bio,
      },
    };
  });

  return {
    current_member: { name: user.name, role: user.role, is_boss: user.isBoss },
    has_gemini_key: Boolean((env.GEMINI_API_KEY || '').trim()),
    members,
    meetings,
    active_meeting_id: activeMeeting ? activeMeeting.id : null,
    messages,
    tasks,
    memories,
    decisions,
    server_time: nowTaipei(),
    serverTimeMs: Date.now(),
  };
}
