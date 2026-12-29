// Cloudflare Pages Function: /api/my-records
// 當事人以「工號 + 個人密碼」查詢個人當年度優缺失與計點明細 (POST)，以及自行修改個人查詢密碼 (PUT)

export const DEFAULT_STAFF_EMP_IDS = {
  '育綾': 'C0588',
  '俊宏': 'C0589',
  '世民': 'C0605',
  '源松': 'C0614',
  '彥志': 'C0663',
  '玟寧': 'C0664',
  '健利': 'C0676',
  '孟賢': 'C0683',
  '俊翰': 'C0704',
  '溢銜': 'C0718',
  '令融': 'C0723',
  '原暢': 'C0731',
  '聖國': 'C0735',
  '佳隆': 'C0736',
  '敬宗': 'C0761',
  '皓楷': 'C0765',
  '宏吉': 'C0768',
  '志修': 'C0769',
  '立杰': 'C0770',
  '俊源': 'C0800',
  '東和': 'C0810',
  '崇恩': 'C0818',
  '承河': 'C0854',
  '家宏': 'C0861',
  '志弘': 'C0865',
  '明宏': 'C0885',
  '博文': 'C0895',
  '建霖': 'C0896',
  '振榮': 'C0905',
  '韋勝': 'C0909',
  '莠婷': 'C0926',
};

const DEFAULT_SCORING_CONFIG = {
  base_points: 90,
  max_points: 0,
  multi_person_mode: 'full',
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

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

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
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    timeTw: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`,
    serverTimeMs: now.getTime(),
  };
}

async function loadSystemMaps(env) {
  const { results } = await env.DB.prepare(
    "SELECT group_key, items_json FROM insp_options WHERE group_key IN ('staff_emp_ids', 'staff_passwords', 'staff_roles', 'location_custodians', 'scoring_config')"
  ).all();

  const staffEmpIds = { ...DEFAULT_STAFF_EMP_IDS };
  let staffPasswords = {};
  let staffRoles = {};
  let locationCustodians = {};
  let scoringConfig = {
    ...DEFAULT_SCORING_CONFIG,
    deficiency_points: { ...DEFAULT_SCORING_CONFIG.deficiency_points },
    bonus_points: { ...DEFAULT_SCORING_CONFIG.bonus_points },
  };

  for (const row of results || []) {
    try {
      const obj = JSON.parse(row.items_json);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      if (row.group_key === 'staff_emp_ids') {
        for (const [k, v] of Object.entries(obj)) {
          const name = String(k).trim();
          const code = String(v || '').trim().toUpperCase();
          if (name && code) staffEmpIds[name] = code;
        }
      } else if (row.group_key === 'staff_passwords') {
        staffPasswords = obj;
      } else if (row.group_key === 'staff_roles') {
        staffRoles = obj;
      } else if (row.group_key === 'location_custodians') {
        locationCustodians = obj;
      } else if (row.group_key === 'scoring_config') {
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

  return { staffEmpIds, staffPasswords, staffRoles, locationCustodians, scoringConfig };
}

function resolveStaffByEmpId(inputEmpId, staffEmpIds) {
  const target = String(inputEmpId || '').trim().toUpperCase();
  if (!target) return null;
  for (const [name, code] of Object.entries(staffEmpIds)) {
    if (String(code || '').trim().toUpperCase() === target) {
      return { name, empId: target };
    }
  }
  return null;
}

function verifyStaffPassword(staffName, empId, inputPassword, staffPasswords) {
  const customPwd = String(staffPasswords[staffName] || '').trim();
  const provided = String(inputPassword || '').trim();
  if (!provided) return { ok: false, isDefault: !customPwd };
  if (customPwd) {
    return { ok: provided === customPwd, isDefault: false };
  }
  // 預設密碼＝本人大寫工號（大小寫不拘）
  return { ok: provided.toUpperCase() === empId.toUpperCase(), isDefault: true };
}

function computeRecordEffectivePoints(row, scoringConfig) {
  if (row.points !== null && row.points !== undefined && row.points !== '' && Number.isFinite(Number(row.points))) {
    return Number(row.points);
  }
  if (row.type === 'deficiency') {
    const p = Number(scoringConfig.deficiency_points?.[row.severity] ?? 2);
    return -Math.abs(p);
  }
  return Math.abs(Number(scoringConfig.strength_points ?? 1));
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const rawEmpId = String(body.emp_id || '').trim();
    const password = String(body.password || '').trim();
    if (!rawEmpId || !password) {
      return jsonResp({ ok: false, error: '請輸入工號與個人密碼' }, 400);
    }

    const { staffEmpIds, staffPasswords, staffRoles, locationCustodians, scoringConfig } = await loadSystemMaps(env);
    const resolved = resolveStaffByEmpId(rawEmpId, staffEmpIds);
    if (!resolved) {
      return jsonResp({ ok: false, error: `查無工號「${rawEmpId.toUpperCase()}」，請確認或聯絡管理員設定` }, 404);
    }

    const auth = verifyStaffPassword(resolved.name, resolved.empId, password, staffPasswords);
    if (!auth.ok) {
      return jsonResp({ ok: false, error: '個人密碼錯誤（預設密碼為本人大寫工號）' }, 401);
    }

    const nowTw = getTaiwanNow();
    const reqYear = Number(body.year) || nowTw.year;
    const yearStr = String(reqYear);
    const fromDate = `${yearStr}-01-01`;
    const toDate = `${yearStr}-12-31`;

    // 查詢該年度所有紀錄並在後端精準篩選本人（不受 500 筆限制，且不洩漏他人資料）
    const { results } = await env.DB.prepare(
      'SELECT * FROM insp_records WHERE record_date_tw >= ? AND record_date_tw <= ? ORDER BY record_date_tw DESC, id DESC'
    ).bind(fromDate, toDate).all();

    // 同時取得資料庫中有紀錄的年份列表（供切換年份）
    const { results: yearRows } = await env.DB.prepare(
      'SELECT DISTINCT substr(record_date_tw, 1, 4) AS y FROM insp_records WHERE record_date_tw IS NOT NULL ORDER BY y DESC'
    ).all();
    const yearsSet = new Set([nowTw.year, reqYear]);
    for (const yr of yearRows || []) {
      const n = Number(yr.y);
      if (n >= 2020 && n <= 2100) yearsSet.add(n);
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

    const staffName = resolved.name;
    const mode = scoringConfig.multi_person_mode || 'full';
    const myRecords = [];
    let defCount = 0;
    let strCount = 0;
    let deduct = 0;
    let bonus = 0;

    for (const row of results || []) {
      const people = String(row.target_person || '').split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean);
      let ppMap = null;
      try {
        if (row.person_points_json) {
          const parsed = JSON.parse(row.person_points_json);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ppMap = parsed;
        }
      } catch {
        ppMap = null;
      }
      const allPeople = Array.from(new Set([...people, ...(ppMap ? Object.keys(ppMap) : [])]));
      if (!allPeople.includes(staffName)) continue;

      const basePts = computeRecordEffectivePoints(row, scoringConfig);
      const locCusts = Array.isArray(locationCustodians[row.location]) ? locationCustodians[row.location] : [];
      const primary = locCusts[0] && allPeople.includes(locCusts[0]) ? locCusts[0] : allPeople[0];

      let sharePts = basePts;
      if (ppMap && staffName in ppMap && Number.isFinite(Number(ppMap[staffName]))) {
        sharePts = Number(ppMap[staffName]);
      } else if (allPeople.length > 1 && row.type === 'deficiency') {
        if (mode === 'primary_half') {
          sharePts = staffName === primary ? basePts : Math.round((basePts / 2) * 2) / 2;
        } else if (mode === 'split') {
          sharePts = Math.round((basePts / allPeople.length) * 10) / 10;
        }
      }

      if (row.type === 'deficiency') {
        defCount++;
        deduct += sharePts;
      } else {
        strCount++;
        bonus += sharePts;
      }

      let photos = [];
      try { photos = JSON.parse(row.photos_json || '[]'); } catch { photos = []; }

      myRecords.push({
        id: row.id,
        record_no: row.record_no,
        type: row.type,
        location: row.location,
        category: row.category,
        severity: row.severity || '',
        item_code: row.item_code || '',
        my_points: Math.round(sharePts * 10) / 10,
        is_shared: allPeople.length > 1,
        due_date: row.due_date || '',
        praise_action: row.praise_action || '',
        description: row.description,
        photos,
        status: row.status,
        close_note: row.close_note || '',
        close_photo: row.close_photo || '',
        closed_by: row.closed_by || '',
        closed_at_tw: row.closed_at_tw || '',
        record_date_tw: row.record_date_tw,
        created_at_tw: row.created_at_tw,
      });
    }

    const base = Number(scoringConfig.base_points ?? 90);
    const maxP = Number(scoringConfig.max_points ?? 0);
    deduct = Math.round(deduct * 10) / 10;
    bonus = Math.round(bonus * 10) / 10;
    let currentPoints = Math.round((base + deduct + bonus) * 10) / 10;
    if (maxP > 0 && currentPoints > maxP) currentPoints = maxP;

    const myLocations = Object.entries(locationCustodians)
      .filter(([, arr]) => Array.isArray(arr) && arr.includes(staffName))
      .map(([loc]) => loc);

    return jsonResp({
      ok: true,
      serverTimeMs: nowTw.serverTimeMs,
      year: reqYear,
      available_years: availableYears,
      is_default_password: auth.isDefault,
      staff: {
        name: staffName,
        emp_id: resolved.empId,
        role: staffRoles[staffName] === 'leader' ? 'leader' : 'member',
        locations: myLocations,
      },
      summary: {
        base_points: base,
        max_points: maxP,
        def_count: defCount,
        str_count: strCount,
        deduct,
        bonus,
        current_points: currentPoints,
      },
      records: myRecords,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const body = await request.json();
    const rawEmpId = String(body.emp_id || '').trim();
    const oldPassword = String(body.old_password || '').trim();
    const newPassword = String(body.new_password || '').trim();
    if (!rawEmpId || !oldPassword || !newPassword) {
      return jsonResp({ ok: false, error: '請填寫工號、目前密碼與新密碼' }, 400);
    }
    if (newPassword.length < 3) {
      return jsonResp({ ok: false, error: '新密碼至少需 3 個字元' }, 400);
    }

    const { staffEmpIds, staffPasswords } = await loadSystemMaps(env);
    const resolved = resolveStaffByEmpId(rawEmpId, staffEmpIds);
    if (!resolved) {
      return jsonResp({ ok: false, error: `查無工號「${rawEmpId.toUpperCase()}」` }, 404);
    }

    const auth = verifyStaffPassword(resolved.name, resolved.empId, oldPassword, staffPasswords);
    if (!auth.ok) {
      return jsonResp({ ok: false, error: '目前密碼驗證失敗，無法修改' }, 401);
    }

    const nextPasswords = { ...staffPasswords, [resolved.name]: newPassword };
    const { timeTw } = getTaiwanNow();
    await env.DB.prepare(`
      INSERT INTO insp_options (group_key, items_json, updated_at_tw)
      VALUES ('staff_passwords', ?, ?)
      ON CONFLICT(group_key) DO UPDATE SET
        items_json = excluded.items_json,
        updated_at_tw = excluded.updated_at_tw
    `).bind(JSON.stringify(nextPasswords), timeTw).run();

    return jsonResp({ ok: true, message: '個人查詢密碼已更新' });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
