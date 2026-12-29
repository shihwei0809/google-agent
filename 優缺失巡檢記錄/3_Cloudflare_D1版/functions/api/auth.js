// Cloudflare Pages Function: /api/auth
// 組長登入驗證 (POST) 與組長自行修改密碼／代號 (PUT)（支援真名或代號登入，不限密碼長度）

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getTaiwanTimeStr() {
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
  const p = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

async function loadAuthMaps(env) {
  const { results } = await env.DB.prepare(
    "SELECT group_key, items_json FROM insp_options WHERE group_key IN ('staff_roles', 'leader_passwords', 'leader_aliases')"
  ).all();

  let staffRoles = {};
  let leaderPasswords = {};
  let leaderAliases = {};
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
  return { staffRoles, leaderPasswords, leaderAliases };
}

function resolveLeaderRealName(inputId, staffRoles, leaderAliases) {
  if (staffRoles[inputId] === 'leader') return inputId;
  for (const [realName, alias] of Object.entries(leaderAliases)) {
    if (alias === inputId && staffRoles[realName] === 'leader') return realName;
  }
  return '';
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const loginId = String(body.name || '').trim();
    const password = String(body.password || '').trim();
    if (!loginId || !password) {
      return jsonResp({ ok: false, error: '請選擇組長帳號／代號並輸入密碼' }, 400);
    }

    const { staffRoles, leaderPasswords, leaderAliases } = await loadAuthMaps(env);
    const realName = resolveLeaderRealName(loginId, staffRoles, leaderAliases);
    if (!realName) {
      return jsonResp({ ok: false, error: `「${loginId}」尚未設定為組長，請聯絡管理員設定` }, 403);
    }

    const expected = String(leaderPasswords[realName] || '1234').trim();
    if (password !== expected) {
      return jsonResp({ ok: false, error: '組長密碼錯誤，請重新輸入' }, 401);
    }

    const alias = String(leaderAliases[realName] || '').trim();
    const displayName = alias || realName;
    return jsonResp({ ok: true, role: 'leader', name: displayName, display_name: displayName, alias });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const body = await request.json();
    const loginId = String(body.name || '').trim();
    const oldPassword = String(body.old_password || '').trim();
    const newPassword = String(body.new_password || '').trim();
    const hasNewAlias = body.new_alias !== undefined;
    const newAlias = hasNewAlias ? String(body.new_alias || '').trim() : null;

    if (!loginId || !oldPassword) {
      return jsonResp({ ok: false, error: '請輸入目前舊密碼以驗證身分' }, 400);
    }
    if (!newPassword && !hasNewAlias) {
      return jsonResp({ ok: false, error: '請填寫新密碼或新代號' }, 400);
    }

    const { staffRoles, leaderPasswords, leaderAliases } = await loadAuthMaps(env);
    const realName = resolveLeaderRealName(loginId, staffRoles, leaderAliases);
    if (!realName) {
      return jsonResp({ ok: false, error: `「${loginId}」不是組長帳號` }, 403);
    }

    const expected = String(leaderPasswords[realName] || '1234').trim();
    if (oldPassword !== expected) {
      return jsonResp({ ok: false, error: '舊密碼不正確，請重新確認' }, 401);
    }

    const nowTw = getTaiwanTimeStr();

    if (hasNewAlias) {
      if (newAlias) {
        for (const [otherName, otherAlias] of Object.entries(leaderAliases)) {
          if (otherName !== realName && otherAlias === newAlias) {
            return jsonResp({ ok: false, error: `代號「${newAlias}」已被其他組長使用，請換一個` }, 400);
          }
        }
        leaderAliases[realName] = newAlias;
      } else {
        delete leaderAliases[realName];
      }
      await env.DB.prepare(`
        INSERT INTO insp_options (group_key, items_json, updated_at_tw)
        VALUES ('leader_aliases', ?, ?)
        ON CONFLICT(group_key) DO UPDATE SET
          items_json = excluded.items_json,
          updated_at_tw = excluded.updated_at_tw
      `).bind(JSON.stringify(leaderAliases), nowTw).run();
    }

    if (newPassword) {
      leaderPasswords[realName] = newPassword;
      await env.DB.prepare(`
        INSERT INTO insp_options (group_key, items_json, updated_at_tw)
        VALUES ('leader_passwords', ?, ?)
        ON CONFLICT(group_key) DO UPDATE SET
          items_json = excluded.items_json,
          updated_at_tw = excluded.updated_at_tw
      `).bind(JSON.stringify(leaderPasswords), nowTw).run();
    }

    const finalAlias = String(leaderAliases[realName] || '').trim();
    const displayName = finalAlias || realName;
    return jsonResp({ ok: true, name: displayName, display_name: displayName, alias: finalAlias, updated_at_tw: nowTw });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
