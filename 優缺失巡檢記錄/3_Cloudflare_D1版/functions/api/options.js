// Cloudflare Pages Function: /api/options
// 雲端同步自訂區域、人員、分類與常用片語（單列原子 UPSERT）

const DEFAULT_OPTIONS = {
  locations: ['地磅區', '廠區大門', '倉儲區', '作業現場', '停車場', '辦公區'],
  staff: ['早班地磅組', '晚班地磅組', '現場班長', '倉管組', '維修組', '外包司機'],
  categories: ['5S整理整頓', '工安環保', '設備保養', '作業流程', '服務態度'],
  phrases_deficiency: [
    '地面有油漬需立即清理',
    '動線堆放雜物影響通行',
    '未依規定配戴安全帽/反光背心',
    '標示牌模糊脫落需更新',
    '設備異常異音待檢修',
  ],
  phrases_strength: [
    '作業區域整潔工具歸位確實',
    '主動協助司機引導動線順暢',
    '安全護具配戴完整標準',
    '表單填寫詳實無缺漏',
  ],
};

const DEFAULT_SCORING_CONFIG = {
  base_points: 90,
  max_points: 100,
  multi_person_mode: 'full', // 'full' | 'primary_half' | 'split'
  deficiency_points: { '輕微': 1, '一般': 2, '嚴重': 5, '重大紅線': 10 },
  strength_points: 1,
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
    let scoringConfig = {
      ...DEFAULT_SCORING_CONFIG,
      deficiency_points: { ...DEFAULT_SCORING_CONFIG.deficiency_points },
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
      } else if (admin && row.group_key === 'scoring_config') {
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
            };
          }
        } catch {}
      }
    }

    const resp = { ok: true, options: merged, location_custodians: locationCustodians };
    if (admin) {
      resp.scoring_config = scoringConfig;
    }
    return jsonResp(resp);
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const admin = isAdmin(request, env);
    const body = await request.json();
    const groupKey = String(body.group_key || '').trim();
    if (!admin && groupKey !== 'location_custodians') {
      return jsonResp({ ok: false, error: '需要管理員權限才能修改此設定' }, 403);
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
    } else if (groupKey === 'scoring_config') {
      if (!items || typeof items !== 'object' || Array.isArray(items)) {
        return jsonResp({ ok: false, error: 'scoring_config 格式錯誤' }, 400);
      }
      const mode = ['full', 'primary_half', 'split'].includes(items.multi_person_mode)
        ? items.multi_person_mode
        : DEFAULT_SCORING_CONFIG.multi_person_mode;
      const defPts = items.deficiency_points || {};
      payloadToSave = {
        base_points: Number.isFinite(Number(items.base_points)) ? Number(items.base_points) : DEFAULT_SCORING_CONFIG.base_points,
        max_points: Number.isFinite(Number(items.max_points)) ? Number(items.max_points) : DEFAULT_SCORING_CONFIG.max_points,
        multi_person_mode: mode,
        deficiency_points: {
          '輕微': Number.isFinite(Number(defPts['輕微'])) ? Math.max(0, Number(defPts['輕微'])) : 1,
          '一般': Number.isFinite(Number(defPts['一般'])) ? Math.max(0, Number(defPts['一般'])) : 2,
          '嚴重': Number.isFinite(Number(defPts['嚴重'])) ? Math.max(0, Number(defPts['嚴重'])) : 5,
          '重大紅線': Number.isFinite(Number(defPts['重大紅線'])) ? Math.max(0, Number(defPts['重大紅線'])) : 10,
        },
        strength_points: Number.isFinite(Number(items.strength_points)) ? Math.max(0, Number(items.strength_points)) : 1,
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
