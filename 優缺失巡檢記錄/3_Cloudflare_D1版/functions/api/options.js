// Cloudflare Pages Function: /api/options
// 雲端同步自訂區域、人員、分類、常用片語、人員角色（組長/組員）與計點規則（單列原子 UPSERT）

import { DEFAULT_STAFF_EMP_IDS } from './my-records.js';

const DEFAULT_OPTIONS = {
  locations: ['地磅區', '廠區大門', '倉儲區', '作業現場', '停車場', '辦公區'],
  staff: ['早班地磅組', '晚班地磅組', '現場班長', '倉管組', '維修組', '外包司機'],
  categories: ['工安環保', '作業流程', '設備保養', '5S整理整頓', '服務態度與紀律'],
  phrases_deficiency: [
    '地面有油漬需立即清理',
    '動線堆放雜物影響通行',
    '未依規定配戴安全帽/反光背心',
    '標示牌模糊脫落需更新',
    '設備異常異音待檢修',
  ],
  phrases_strength: [
    '區域 5S 維持優異、工具歸位確實',
    '主動協助司機引導動線順暢',
    '落實自主檢查發現設備/工安異常並即時通報改善',
    '主動支援突發異常應變與跨區協助',
    '即時勸阻並提報不安全作業行為預防危害',
    '改進作業方法或推動節能減廢有具體成效',
    '主動參與訓練考取專業證照並應用於現場',
    '提出具體有效改善提案並附方案計畫',
    '重大異常即時應變處置/攔截事故避免災損',
    '表單填寫詳實零缺漏',
  ],
};

const DEFAULT_SCORING_CONFIG = {
  base_points: 90,
  max_points: 0,
  multi_person_mode: 'full', // 'full' | 'primary_half' | 'split'
  deficiency_points: { '輕微': 1, '一般': 2, '中度': 3, '嚴重': 5, '重大紅線': 10 },
  bonus_points: {
    '一般優點表揚': 1,
    '落實自主檢查與異常通報': 2,
    '主動支援突發／跨區協助': 2,
    '提報不安全行為（工安預防）': 2,
    '工作方法改進／節能減廢': 2,
    '主動學習與專業證照提升': 2,
    '全月零缺失獎勵': 2,
    '改善提案（具方案計畫）': 3,
    '重大異常應變／攔截事故／緊急救護': 5,
    '重大改善落地成效／連續一季零缺失': 5,
  },
  strength_points: 1,
  auto_zero_deficiency_bonus: true,
};

function isAdmin(request, env) {
  const expected = String(env.ADMIN_PASSCODE || 'shihwei').trim();
  const provided = String(request.headers.get('X-Admin-Passcode') || '').trim();
  return Boolean(expected) && provided === expected;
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

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestGet({ request, env }) {
  try {
    const admin = isAdmin(request, env);
    const { results } = await env.DB.prepare('SELECT group_key, items_json FROM insp_options').all();
    const merged = { ...DEFAULT_OPTIONS };
    let locationCustodians = {};
    let staffRoles = {};
    let leaderAliases = {};
    let leaderPasswords = {};
    let staffEmpIds = { ...DEFAULT_STAFF_EMP_IDS };
    let staffPasswords = {};
    let zeroDefOverrides = {};
    let scoringConfig = {
      ...DEFAULT_SCORING_CONFIG,
      deficiency_points: { ...DEFAULT_SCORING_CONFIG.deficiency_points },
      bonus_points: { ...DEFAULT_SCORING_CONFIG.bonus_points },
    };

    for (const row of results || []) {
      if (row.group_key in merged) {
        try {
          const arr = JSON.parse(row.items_json);
          if (Array.isArray(arr)) merged[row.group_key] = arr;
        } catch {}
      } else if (row.group_key === 'location_custodians') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            locationCustodians = obj;
          }
        } catch {}
      } else if (row.group_key === 'staff_roles') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            staffRoles = obj;
          }
        } catch {}
      } else if (row.group_key === 'leader_aliases') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            leaderAliases = obj;
          }
        } catch {}
      } else if (admin && row.group_key === 'leader_passwords') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            leaderPasswords = obj;
          }
        } catch {}
      } else if (admin && row.group_key === 'staff_emp_ids') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            for (const [k, v] of Object.entries(obj)) {
              const nm = String(k).trim();
              const cd = String(v || '').trim().toUpperCase();
              if (nm && cd) staffEmpIds[nm] = cd;
            }
          }
        } catch {}
      } else if (admin && row.group_key === 'staff_passwords') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            staffPasswords = obj;
          }
        } catch {}
      } else if (admin && row.group_key === 'zero_def_overrides') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            zeroDefOverrides = obj;
          }
        } catch {}
      } else if (row.group_key === 'scoring_config') {
        try {
          const obj = JSON.parse(row.items_json);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            scoringConfig = {
              ...DEFAULT_SCORING_CONFIG,
              ...obj,
              deficiency_points: {
                ...DEFAULT_SCORING_CONFIG.deficiency_points,
                ...(obj.deficiency_points || {}),
              },
              bonus_points: {
                ...DEFAULT_SCORING_CONFIG.bonus_points,
                ...(obj.bonus_points || {}),
              },
            };
          }
        } catch {}
      }
    }

    const leaders = Object.entries(staffRoles)
      .filter(([, r]) => r === 'leader')
      .map(([n]) => n);
    const leaderAccounts = leaders.map((n) => ({
      id: leaderAliases[n] ? leaderAliases[n] : n,
      label: leaderAliases[n] ? leaderAliases[n] : n,
    }));

    const resp = {
      ok: true,
      options: merged,
      location_custodians: locationCustodians,
      staff_roles: staffRoles,
      leaders,
      leader_accounts: leaderAccounts,
      bonus_points: scoringConfig.bonus_points,
    };
    if (admin) {
      resp.scoring_config = scoringConfig;
      resp.leader_passwords = leaderPasswords;
      resp.leader_aliases = leaderAliases;
      resp.staff_emp_ids = staffEmpIds;
      resp.staff_passwords = staffPasswords;
      resp.zero_def_overrides = zeroDefOverrides;
    }
    return jsonResp(resp);
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

async function isValidLeader(request, env) {
  const rawName = request.headers.get('X-Leader-Name') || '';
  const rawPwd = request.headers.get('X-Leader-Password') || '';
  let loginId = '';
  let password = '';
  try { loginId = decodeURIComponent(rawName).trim(); } catch { loginId = String(rawName).trim(); }
  try { password = decodeURIComponent(rawPwd).trim(); } catch { password = String(rawPwd).trim(); }
  if (!loginId || !password) return false;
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
  let realName = '';
  if (staffRoles[loginId] === 'leader') realName = loginId;
  else {
    for (const [rn, al] of Object.entries(leaderAliases)) {
      if (al === loginId && staffRoles[rn] === 'leader') { realName = rn; break; }
    }
  }
  if (!realName) return false;
  const expected = String(leaderPasswords[realName] || '1234').trim();
  return password === expected;
}

export async function onRequestPut({ request, env }) {
  try {
    const admin = isAdmin(request, env);
    const body = await request.json();
    const groupKey = String(body.group_key || '').trim();
    const leaderEditableKeys = new Set([
      'location_custodians',
      'locations',
      'staff',
      'categories',
      'phrases_deficiency',
      'phrases_strength',
    ]);
    if (!admin) {
      if (!leaderEditableKeys.has(groupKey)) {
        return jsonResp({ ok: false, error: '需要管理員權限才能修改此設定' }, 403);
      }
      if (groupKey !== 'location_custodians') {
        const leaderOk = await isValidLeader(request, env);
        if (!leaderOk) {
          return jsonResp({ ok: false, error: '請先登入組長帳號後再編輯區域、人員或事項' }, 401);
        }
      }
    }
    const items = body.items;
    const nowTw = getTaiwanTimeStr();
    let payloadToSave = null;

    if (groupKey === 'location_custodians') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'location_custodians 格式錯誤' }, 400);
      }
      const cleanMap = {};
      for (const [loc, list] of Object.entries(items)) {
        const cleanLoc = String(loc).trim();
        if (!cleanLoc || !Array.isArray(list)) continue;
        const cleanList = list.map((s) => String(s).trim()).filter(Boolean);
        if (cleanList.length) cleanMap[cleanLoc] = cleanList;
      }
      payloadToSave = cleanMap;
    } else if (groupKey === 'staff_roles') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'staff_roles 格式錯誤' }, 400);
      }
      const cleanRoles = {};
      for (const [name, role] of Object.entries(items)) {
        const cleanName = String(name).trim();
        if (!cleanName) continue;
        cleanRoles[cleanName] = role === 'leader' ? 'leader' : 'member';
      }
      payloadToSave = cleanRoles;
    } else if (groupKey === 'leader_aliases') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'leader_aliases 格式錯誤' }, 400);
      }
      const cleanAliases = {};
      const used = new Set();
      for (const [name, alias] of Object.entries(items)) {
        const cleanName = String(name).trim();
        const cleanAlias = String(alias ?? '').trim();
        if (!cleanName || !cleanAlias) continue;
        if (used.has(cleanAlias)) {
          return jsonResp({ ok: false, error: `組長代號「${cleanAlias}」重複，請每位組長使用不同代號` }, 400);
        }
        used.add(cleanAlias);
        cleanAliases[cleanName] = cleanAlias;
      }
      payloadToSave = cleanAliases;
    } else if (groupKey === 'zero_def_overrides') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'zero_def_overrides 格式錯誤' }, 400);
      }
      const clean = {};
      for (const [periodKey, map] of Object.entries(items)) {
        const pk = String(periodKey).trim();
        if (!pk || !map || typeof map !== 'object' || Array.isArray(map)) continue;
        const inner = {};
        for (const [person, val] of Object.entries(map)) {
          const pn = String(person).trim();
          if (!pn || typeof val !== 'boolean') continue;
          inner[pn] = val;
        }
        if (Object.keys(inner).length) clean[pk] = inner;
      }
      payloadToSave = clean;
    } else if (groupKey === 'leader_passwords') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'leader_passwords 格式錯誤' }, 400);
      }
      const cleanPwds = {};
      for (const [name, pwd] of Object.entries(items)) {
        const cleanName = String(name).trim();
        const cleanPwd = String(pwd ?? '').trim();
        if (!cleanName || !cleanPwd) continue;
        cleanPwds[cleanName] = cleanPwd;
      }
      payloadToSave = cleanPwds;
    } else if (groupKey === 'staff_emp_ids') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'staff_emp_ids 格式錯誤' }, 400);
      }
      const cleanIds = {};
      const usedCodes = new Set();
      for (const [name, code] of Object.entries(items)) {
        const cleanName = String(name).trim();
        const cleanCode = String(code ?? '').trim().toUpperCase();
        if (!cleanName || !cleanCode) continue;
        if (usedCodes.has(cleanCode)) {
          return jsonResp({ ok: false, error: `工號「${cleanCode}」重複，請每位同仁使用不同工號` }, 400);
        }
        usedCodes.add(cleanCode);
        cleanIds[cleanName] = cleanCode;
      }
      payloadToSave = cleanIds;
    } else if (groupKey === 'staff_passwords') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'staff_passwords 格式錯誤' }, 400);
      }
      const cleanPwds = {};
      for (const [name, pwd] of Object.entries(items)) {
        const cleanName = String(name).trim();
        const cleanPwd = String(pwd ?? '').trim();
        if (!cleanName || !cleanPwd) continue;
        cleanPwds[cleanName] = cleanPwd;
      }
      payloadToSave = cleanPwds;
    } else if (groupKey === 'scoring_config') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'scoring_config 格式錯誤' }, 400);
      }
      const mode = ['full', 'primary_half', 'split'].includes(items.multi_person_mode)
        ? items.multi_person_mode
        : DEFAULT_SCORING_CONFIG.multi_person_mode;
      const defPts = items.deficiency_points || {};
      const bonPts = items.bonus_points || {};
      const cleanBonusPoints = {};
      for (const [k, defVal] of Object.entries(DEFAULT_SCORING_CONFIG.bonus_points)) {
        cleanBonusPoints[k] = Number.isFinite(Number(bonPts[k])) ? Math.max(0, Number(bonPts[k])) : defVal;
      }
      payloadToSave = {
        base_points: Number.isFinite(Number(items.base_points)) ? Number(items.base_points) : DEFAULT_SCORING_CONFIG.base_points,
        max_points: Number.isFinite(Number(items.max_points)) ? Number(items.max_points) : DEFAULT_SCORING_CONFIG.max_points,
        multi_person_mode: mode,
        deficiency_points: {
          '輕微': Number.isFinite(Number(defPts['輕微'])) ? Math.max(0, Number(defPts['輕微'])) : 1,
          '一般': Number.isFinite(Number(defPts['一般'])) ? Math.max(0, Number(defPts['一般'])) : 2,
          '中度': Number.isFinite(Number(defPts['中度'])) ? Math.max(0, Number(defPts['中度'])) : 3,
          '嚴重': Number.isFinite(Number(defPts['嚴重'])) ? Math.max(0, Number(defPts['嚴重'])) : 5,
          '重大紅線': Number.isFinite(Number(defPts['重大紅線'])) ? Math.max(0, Number(defPts['重大紅線'])) : 10,
        },
        bonus_points: cleanBonusPoints,
        strength_points: Number.isFinite(Number(items.strength_points)) ? Math.max(0, Number(items.strength_points)) : 1,
        auto_zero_deficiency_bonus: items.auto_zero_deficiency_bonus !== false,
      };
    } else if ((groupKey in DEFAULT_OPTIONS) && Array.isArray(items)) {
      payloadToSave = items.map((s) => String(s).trim()).filter(Boolean);
    } else {
      return jsonResp({ ok: false, error: '無效的 group_key 或 items 格式' }, 400);
    }

    await env.DB.prepare(`
      INSERT INTO insp_options (group_key, items_json, updated_at_tw)
      VALUES (?, ?, ?)
      ON CONFLICT(group_key) DO UPDATE SET
        items_json = excluded.items_json,
        updated_at_tw = excluded.updated_at_tw
    `).bind(groupKey, JSON.stringify(payloadToSave), nowTw).run();

    return jsonResp({ ok: true, group_key: groupKey, items: payloadToSave, updated_at_tw: nowTw });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
