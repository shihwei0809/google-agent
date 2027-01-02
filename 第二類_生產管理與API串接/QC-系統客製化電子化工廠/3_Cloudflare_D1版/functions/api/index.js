// --- Security Helpers (Web Crypto: SHA-256 salted password & HMAC-SHA256 admin token) ---
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const SENSITIVE_CONFIG_KEYS = new Set(['QC_PIN', 'TEAMS_MANAGER_WEBHOOK']);

function isSensitiveConfigKey(k) {
  return SENSITIVE_CONFIG_KEYS.has(k) || String(k).startsWith('TEAMS_WEBHOOK_');
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function b64urlEncode(bytes) {
  let bin = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecodeToStr(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPassword(password) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = toHex(saltBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${saltHex}:${password}`));
  return `sha256$${saltHex}$${toHex(digest)}`;
}

async function verifyPassword(inputPassword, storedValue) {
  if (!inputPassword || !storedValue) return false;
  if (storedValue.startsWith('sha256$')) {
    const parts = storedValue.split('$');
    if (parts.length !== 3) return false;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${parts[1]}:${inputPassword}`));
    return timingSafeEqual(toHex(digest), parts[2]);
  }
  return timingSafeEqual(String(inputPassword), String(storedValue));
}

async function getHmacKey(env) {
  const secret = env.ADMIN_TOKEN_SECRET || 'hs-qc-d1-hmac-v1-secret-2026';
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signAdminToken(username, role, env) {
  const payloadObj = { u: username, r: role, exp: Date.now() + ADMIN_TOKEN_TTL_MS };
  const payloadB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const key = await getHmacKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${b64urlEncode(sig)}`;
}

async function verifyAdminToken(request, payload, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (payload?.token || '');
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) return null;
  try {
    const key = await getHmacKey(env);
    const expectedSig = b64urlEncode(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)));
    if (!timingSafeEqual(sigB64, expectedSig)) return null;
    const data = JSON.parse(b64urlDecodeToStr(payloadB64));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch (e) {
    return null;
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" } });
  const h = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
  
  try {
    let action = url.searchParams.get("action");
    let payload = null;
    if (request.method === "POST") { 
      try { payload = await request.json(); action = payload.action || action; } catch(e) {} 
    }
    
    // --- Authentication ---
    if (action === "verifyLogin" && request.method === "POST") {
      const row = await env.DB.prepare("SELECT id, username, password_hash, role FROM Accounts WHERE username = ?").bind(payload?.username || '').first();
      if (row && await verifyPassword(payload?.password || '', row.password_hash)) {
        const token = await signAdminToken(row.username, row.role, env);
        return new Response(JSON.stringify({ success: true, username: row.username, role: row.role, token }), { headers: h });
      }
      return new Response(JSON.stringify({ error: "帳號或密碼錯誤" }), { headers: h, status: 401 });
    }

    const requireAdmin = async () => {
      const session = await verifyAdminToken(request, payload, env);
      if (!session) return new Response(JSON.stringify({ success: false, error: "未授權：請先登入管理員帳號" }), { headers: h, status: 401 });
      if (session.r !== 'admin') return new Response(JSON.stringify({ success: false, error: "權限不足：僅限管理員操作" }), { headers: h, status: 403 });
      return null;
    };
    
    // --- System Config ---
    if (action === "getConfig") {
      const session = await verifyAdminToken(request, payload, env);
      const isAdmin = session && session.r === 'admin';
      const { results } = await env.DB.prepare("SELECT * FROM System_Config").all();
      let configMap = {};
      results.forEach(r => {
        if (!isAdmin && isSensitiveConfigKey(r.config_key)) return;
        configMap[r.config_key] = r.config_value;
      });
      return new Response(JSON.stringify(configMap), { headers: h });
    }
    if (action === "fixDatabase") {
      const denied = await requireAdmin(); if (denied) return denied;
      await env.DB.prepare('DELETE FROM System_Config').run();
      const stmt = env.DB.prepare('INSERT INTO System_Config (config_key, config_value) VALUES (?, ?)');
      const defaults = [
        ['QC_PIN', '8888'],
        ['TEAMS_MANAGER_WEBHOOK', ''],
        ['TEAMS_WEBHOOK_資材課', ''],
        ['TEAMS_WEBHOOK_二部一課', ''],
        ['TEAMS_WEBHOOK_二部二課', ''],
        ['TEAMS_WEBHOOK_一部一課', ''],
        ['TEAMS_WEBHOOK_一部二課', ''],
        ['PWA_URL', 'https://qc-samples.pages.dev'],
        ['OPTIONS_FLOW_TYPES', '出貨, 進料, 補料, 委託'],
        ['OPTIONS_GRADES', '工業級, 電子級, UPS, IF, 回收液'],
        ['OPTIONS_DEPTS', '資材課, 二部一課, 二部二課, 一部一課, 一部二課'],
        ['OPTIONS_PRODUCTS', 'IPA, IPAUPS, IPAHQ, CPNE3(T), CPNE4, CPN-P1R, EBR, EBR-P1R, NBAC, NBAC-P1R, CPN, EG, NMP, GAA, ACT, PM, PMA98, heavy-R, DPM, DPM-B1, SEP73, Anone, GBL, PG, EBRR'],
        ['OPTIONS_JUDGE_RESULTS', 'PASS:合格放行, FAIL:不合格退回, 需特採:不符合內控需特採'],
        ['OPTIONS_PRODUCT_GRADES_MAP', 'EBR-P1R:電子級, IPAUPS:UPS'],
        ['OPTIONS_MULTI_ORDER_PRODUCTS', 'EBR-P1R, NBAC-P1R, CPN-P1R']
      ];
      await env.DB.batch(defaults.map(d => stmt.bind(d[0], d[1])));
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }

    if (action === "updateConfig" && request.method === "POST") {
      const denied = await requireAdmin(); if (denied) return denied;
      const configs = payload.configs || {};
      for (const key of Object.keys(configs)) await env.DB.prepare("INSERT INTO System_Config (config_key, config_value) VALUES (?, ?) ON CONFLICT(config_key) DO UPDATE SET config_value=excluded.config_value").bind(key, configs[key]).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }
    
    // --- Accounts Management ---
    if (action === "getAccounts") {
      const denied = await requireAdmin(); if (denied) return denied;
      const { results } = await env.DB.prepare("SELECT id, username, role, created_at FROM Accounts").all();
      return new Response(JSON.stringify({ success: true, count: results.length, data: results }), { headers: h });
    }
    if (action === "createAccount" && request.method === "POST") {
      const denied = await requireAdmin(); if (denied) return denied;
      const hashed = await hashPassword(payload.password);
      await env.DB.prepare("INSERT INTO Accounts (username, password_hash, role) VALUES (?, ?, ?)").bind(payload.username, hashed, payload.role || 'user').run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }
    if (action === "changePassword" && request.method === "POST") {
      const denied = await requireAdmin(); if (denied) return denied;
      const hashed = await hashPassword(payload.newPassword);
      await env.DB.prepare("UPDATE Accounts SET password_hash = ? WHERE id = ?").bind(hashed, payload.id).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }
    if (action === "deleteAccount" && request.method === "POST") {
      const denied = await requireAdmin(); if (denied) return denied;
      await env.DB.prepare("DELETE FROM Accounts WHERE id = ?").bind(payload.id).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }

    // --- Core QC Business Logic ---
    if (action === "getSamples") {
      const { results } = await env.DB.prepare("SELECT * FROM QC_Samples ORDER BY createdAt DESC LIMIT 100").all();
      return new Response(JSON.stringify(results), { headers: h });
    }

    if (action === "getRecycleRecords") {
      try {
        const res = await fetch(`https://recycle-portal.pages.dev/api/records?action=query&_t=${Date.now()}`, {
          headers: { "Accept": "application/json" }
        });
        const text = await res.text();
        return new Response(text, { status: res.status, headers: h });
      } catch (e) {
        return new Response(JSON.stringify({ value: [], error: e.message }), { headers: h });
      }
    }

    if (action === "fixFlowTypes") {
      const resFix = await env.DB.prepare("UPDATE QC_Samples SET flowType = '進料' WHERE (barcode LIKE '%ESPM%' OR barcode LIKE '%espm%') AND flowType != '進料'").run().catch(()=>{});
      return new Response(JSON.stringify({ success: true, updated: resFix?.meta?.changes || 0 }), { headers: h });
    }
    
    if ((action === "submitSample" || action === "createSample") && request.method === "POST") {
      // payload expects: id, barcode, productName, tankNo, customer, quantity, flowType, dept, requester, grade
      const data = payload.payload || payload;
      const { id, barcode, productName, tankNo, customer, quantity, flowType, dept, requester, grade, remark } = data;
      await env.DB.prepare("ALTER TABLE QC_Samples ADD COLUMN remark TEXT").run().catch(e=>{});

      // 1. ID 冪等檢查（避免離線佇列重播或雙擊重複寫入同一筆）
      if (id) {
        const existingById = await env.DB.prepare("SELECT id FROM QC_Samples WHERE id = ?").bind(id).first();
        if (existingById) {
          return new Response(JSON.stringify({ success: true, deduplicated: true }), { headers: h });
        }
      }

      // 2. 待驗中單號重複攔截（completed / failed 的二次複驗不阻擋）
      const splitTokens = (str) => String(str || '')
        .split(/[,，、\s]+/)
        .map(t => t.trim().toUpperCase())
        .filter(t => t && !t.includes('庫存'));
      const incomingTokens = splitTokens(barcode);

      if (incomingTokens.length > 0) {
        const { results: pendingRows } = await env.DB.prepare(
          "SELECT id, barcode, productName, requester, createdAt FROM QC_Samples WHERE status = 'pending'"
        ).all();
        for (const row of (pendingRows || [])) {
          const rowTokens = splitTokens(row.barcode);
          const matchedToken = incomingTokens.find(t => rowTokens.includes(t));
          if (matchedToken) {
            return new Response(JSON.stringify({
              success: false,
              duplicate: true,
              existingId: row.id,
              error: `重複送樣攔截：單號 ${matchedToken} 目前尚在待驗中（${row.requester || '未知'} 於 ${row.createdAt || ''} 送樣），請勿重複送單！`
            }), { headers: h, status: 409 });
          }
        }
      } else {
        // 無單號（自動產生「日期-庫存」）：檢查 5 分鐘內相同品名/槽號/車牌/送樣人的待驗紀錄
        const dupStock = await env.DB.prepare(`
          SELECT id, requester, createdAt FROM QC_Samples
          WHERE status = 'pending'
            AND productName = ? AND tankNo = ? AND customer = ? AND requester = ?
            AND createdAt >= datetime('now', '+8 hours', '-5 minutes')
          LIMIT 1
        `).bind(productName || '', tankNo || '', customer || '', requester || '').first();
        if (dupStock) {
          return new Response(JSON.stringify({
            success: false,
            duplicate: true,
            existingId: dupStock.id,
            error: `重複送樣攔截：相同品名/槽號/車牌 5 分鐘內已有待驗紀錄（${dupStock.createdAt || ''}），請勿重複送單！`
          }), { headers: h, status: 409 });
        }
      }

      const s_status = data.status || 'pending';
      const s_result = data.qcResult || null;
      const s_note = data.qcNote || null;
      const s_approver = data.qcApprover || null;
      const s_compAt = (s_status === 'completed') ? (data.completedAt || new Date().toISOString().replace('T', ' ').substring(0, 19)) : null;

      // 智慧動向嚴格防呆校正：ESPM 必為進料，ESXM 必為出貨，容錯比對
      let cleanFlowType = String(flowType || '').trim();
      const bUpper = String(barcode || '').toUpperCase();
      if (bUpper.includes('ESPM')) {
        cleanFlowType = '進料';
      } else if (bUpper.includes('ESXM')) {
        cleanFlowType = '出貨';
      } else if (cleanFlowType.includes('進')) {
        cleanFlowType = '進料';
      } else if (cleanFlowType.includes('出')) {
        cleanFlowType = '出貨';
      }
      if (!cleanFlowType) cleanFlowType = '進料';

      await env.DB.prepare("INSERT INTO QC_Samples (id, barcode, productName, tankNo, customer, quantity, flowType, dept, requester, grade, remark, status, qcResult, qcNote, qcApprover, completedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+8 hours'))")
        .bind(id||null, barcode||null, productName||null, tankNo||null, customer||null, quantity||null, cleanFlowType, dept||null, requester||null, grade||null, remark||null, s_status, s_result, s_note, s_approver, s_compAt).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }



    if (action === "completeSample" && request.method === "POST") {
      const { id, result, note, pin, approver } = payload;
      
      const { results: cfgResults } = await env.DB.prepare("SELECT * FROM System_Config").all();
      let configMap = {}; cfgResults.forEach(r => { configMap[r.config_key] = r.config_value; });

      // 取得原本樣品資訊，為了發送 Teams
      const sample = await env.DB.prepare("SELECT * FROM QC_Samples WHERE id = ?").bind(id).first();
      if (!sample) {
        return new Response(JSON.stringify({ success: false, error: "找不到該樣品" }), { headers: h });
      }

      let status = "completed";
      if (result === "FAIL" || result === "需特採") status = "failed";
      
      let finalNote = note;
      if (result === '特採' && sample.qcResult === '需特採') {
        finalNote = `[初驗:${sample.qcApprover}] ${sample.qcNote || ''}\n[特採:${approver}] ${note}`;
      }
      
      // 若已有紀錄，不覆蓋原來的 completedAt
      let completedAt = sample.completedAt || new Date(new Date().getTime() + 8*60*60*1000).toISOString().replace('T', ' ').substring(0, 19);

      await env.DB.prepare("UPDATE QC_Samples SET status = ?, qcResult = ?, qcNote = ?, qcApprover = ?, completedAt = ? WHERE id = ?")
        .bind(status, result, finalNote, approver || 'QC', completedAt, id).run();

      // 如果是不合格(FAIL)，自動產生下一輪重送排程
      if (result === 'FAIL') {
        const newId = crypto.randomUUID();
        const parentId = sample.parentId || sample.id;
        const round = parseInt(sample.round || 1) + 1;
        await env.DB.prepare(`
          INSERT INTO QC_Samples (id, barcode, productName, tankNo, customer, quantity, flowType, dept, requester, grade, remark, parentId, round, status, isAlerted)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)
        `).bind(newId, sample.barcode, sample.productName, sample.tankNo, sample.customer, sample.quantity, sample.flowType, sample.dept, sample.requester, sample.grade, sample.remark || null, parentId, round).run();
      }

      // 通知 Teams
      const deptWebhook = configMap['TEAMS_WEBHOOK_' + sample.dept];
      const managerWebhook = configMap['TEAMS_MANAGER_WEBHOOK'];

      const isPass = (status === 'completed' || result === 'PASS' || result === '特採');
      let resultTitle = result;
      if (result === 'FAIL') resultTitle = '⛔ FAIL (已自動產生下一次重送排程)';
      else if (result === '需特採') resultTitle = '⚠️ 不符合內控 (等待主管審核特採)';
      else if (result === '特採') resultTitle = '🚨 經主管特採放行';
      
      const title = isPass
        ? `✅【檢驗完成】${sample.productName}` 
        : `❌【檢驗未通過】${sample.productName}`;
      const color = isPass ? '28a745' : 'dc3545';
      const actualApprover = approver || 'QC';

      const facts = [
        { name: '檢驗結果', value: `**${resultTitle}**` },
        { name: '審核人員', value: actualApprover },
        { name: '單號', value: sample.barcode || '-' },
        { name: '槽號/車牌', value: `${sample.tankNo || '-'} / ${sample.customer || '-'}` },
        { name: '檢驗備註', value: finalNote || '無' }
      ];

      const msg = {
        "@type": "MessageCard",
        "@context": "http://schema.org/extensions",
        "themeColor": color,
        "summary": title,
        "sections": [{ "activityTitle": title, "activitySubtitle": "QC 品管系統", "facts": facts }]
      };

      const sendWebhook = async (url) => {
        if (!url) return;
        try { await fetch(url, { method: 'POST', body: JSON.stringify(msg) }); } catch(e) {}
      };

      await Promise.all([sendWebhook(deptWebhook), sendWebhook(managerWebhook)]);

      return new Response(JSON.stringify({ success: true }), { headers: h });
    }

    if (action === "updateSample" && request.method === "POST") {
      // QC Approvals and Judgements
      // payload expects: id, result, note, approver
      const { id, result, note, approver } = payload;
      let status = "completed";
      if (result === "退件" || result === "重取樣") status = "failed";
      
      await env.DB.prepare("UPDATE QC_Samples SET status = ?, qcResult = ?, qcNote = ?, qcApprover = ?, completedAt = datetime('now', '+8 hours') WHERE id = ?")
        .bind(status||null, result||null, note||null, approver||null, id||null).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }
    
    if (action === "updatePhotoUrl" && request.method === "POST") {
      await env.DB.prepare("UPDATE QC_Samples SET photoUrl = ? WHERE id = ?").bind(payload.url, payload.id).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }

    if (action === "deleteSample" && request.method === "POST") {
      await env.DB.prepare("DELETE FROM QC_Samples WHERE id = ?").bind(payload.id).run();
      return new Response(JSON.stringify({ success: true }), { headers: h });
    }

    if (action === "saveOrders" && request.method === "POST") {
      // 匯入 T100 排程並自動增量去重 (如 IPAHQ 排程系統防呆機制)
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS T100_Orders (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, flowType TEXT, productName TEXT, tankNo TEXT, container TEXT, quantity TEXT, customer TEXT, grade TEXT, targetDate TEXT, date TEXT, time TEXT, note TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)").run();
      await env.DB.prepare("ALTER TABLE T100_Orders ADD COLUMN date TEXT").run().catch(e=>{});
      await env.DB.prepare("ALTER TABLE T100_Orders ADD COLUMN time TEXT").run().catch(e=>{});
      await env.DB.prepare("ALTER TABLE T100_Orders ADD COLUMN note TEXT").run().catch(e=>{});
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_t100_doc ON T100_Orders (doc_no)").run().catch(e=>{});
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_t100_date ON T100_Orders (date)").run().catch(e=>{});

      const orders = payload.orders || [];
      const mode = payload.mode || "merge"; // 預設 merge (增量去重)，亦支援 overwrite (手動全清)

      if (mode === "overwrite") {
        await env.DB.prepare("DELETE FROM T100_Orders").run();
      }

      if (orders.length === 0) {
        return new Response(JSON.stringify({ success: true, added: 0, skipped: 0, total: 0 }), { headers: h });
      }

      // 取得資料庫中最近 60 天內排程，用於單號與特徵值重複檢查
      const { results: existingRows } = await env.DB.prepare(`
        SELECT doc_no, productName, tankNo, date, targetDate, flowType, container, customer 
        FROM T100_Orders 
        WHERE createdAt >= datetime('now', '-60 days') OR date >= date('now', '-60 days')
      `).all();

      const makeKey = (o) => {
        const doc = String(o.doc_no || '').trim().toLowerCase();
        const prod = String(o.productName || '').trim().toLowerCase();
        const tank = String(o.tankNo || '').trim().toLowerCase();
        const date = String(o.date || o.targetDate || '').trim();
        const flow = String(o.flowType || '').trim();
        const cont = String(o.container || o.customer || '').trim().toLowerCase();
        if (doc) return `${doc}_${prod}_${tank}`;
        return `${date}_${flow}_${cont}_${prod}_${tank}`;
      };

      const existingKeySet = new Set((existingRows || []).map(makeKey));
      const newOrders = [];
      let skippedCount = 0;

      for (const o of orders) {
        const k = makeKey(o);
        if (existingKeySet.has(k)) {
          skippedCount++;
        } else {
          existingKeySet.add(k); // 避免同一個 Excel 內部重複
          newOrders.push(o);
        }
      }

      // 批次寫入新進貨/出貨排程
      if (newOrders.length > 0) {
        const stmt = env.DB.prepare("INSERT INTO T100_Orders (doc_no, flowType, productName, tankNo, container, quantity, customer, grade, targetDate, date, time, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        const batchStmts = newOrders.map(o => stmt.bind(
          o.doc_no||'', 
          o.flowType||'', 
          o.productName||'', 
          o.tankNo||'', 
          o.container||'', 
          o.quantity||'', 
          o.customer||'', 
          o.grade||'', 
          o.targetDate||'', 
          o.date||'', 
          o.time||'', 
          o.note||''
        ));
        await env.DB.batch(batchStmts);
      }

      const totalCountRow = await env.DB.prepare("SELECT COUNT(*) as c FROM T100_Orders").first();
      const totalCount = totalCountRow ? totalCountRow.c : 0;

      return new Response(JSON.stringify({ 
        success: true, 
        added: newOrders.length, 
        skipped: skippedCount, 
        total: totalCount, 
        importedAt: new Date().toISOString() 
      }), { headers: h });
    }

    if (action === "clearOrders" || action === "deleteOrders") {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS T100_Orders (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT, flowType TEXT, productName TEXT, tankNo TEXT, container TEXT, quantity TEXT, customer TEXT, grade TEXT, targetDate TEXT, date TEXT, time TEXT, note TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)").run();
      
      // 1. 支援單筆排程刪除 (依 id 或 doc_no)
      const singleId = (payload && payload.id) || url.searchParams.get("id");
      const singleDoc = (payload && payload.doc_no) || url.searchParams.get("doc_no");
      if (singleId) {
        const res = await env.DB.prepare("DELETE FROM T100_Orders WHERE id = ?").bind(singleId).run();
        return new Response(JSON.stringify({ 
          success: true, 
          message: `Order #${singleId} deleted`, 
          deletedId: singleId,
          changes: res?.meta?.changes || 0
        }), { headers: h });
      } else if (singleDoc) {
        const res = await env.DB.prepare("DELETE FROM T100_Orders WHERE doc_no = ?").bind(singleDoc).run();
        return new Response(JSON.stringify({ 
          success: true, 
          message: `Order doc ${singleDoc} deleted`, 
          deletedDoc: singleDoc,
          changes: res?.meta?.changes || 0
        }), { headers: h });
      }

      // 2. 支援指定多個 ID 批次刪除 (ids 陣列)
      const ids = (payload && payload.ids) || [];
      if (Array.isArray(ids) && ids.length > 0) {
        // D1 批次執行
        const placeholders = ids.map(() => '?').join(',');
        const res = await env.DB.prepare(`DELETE FROM T100_Orders WHERE id IN (${placeholders})`).bind(...ids).run();
        return new Response(JSON.stringify({ 
          success: true, 
          message: `${ids.length} orders deleted`, 
          deletedIds: ids,
          changes: res?.meta?.changes || 0
        }), { headers: h });
      }

      // 3. 支援指定日期清除
      const targetDate = (payload && payload.date) || url.searchParams.get("date");
      if (targetDate && targetDate.trim() && targetDate.trim().toUpperCase() !== 'ALL') {
        const d = targetDate.trim();
        const res = await env.DB.prepare("DELETE FROM T100_Orders WHERE date = ? OR targetDate = ?").bind(d, d).run();
        return new Response(JSON.stringify({ 
          success: true, 
          message: `Orders for date ${d} cleared`, 
          deletedDate: d,
          changes: res?.meta?.changes || 0
        }), { headers: h });
      } else {
        await env.DB.prepare("DELETE FROM T100_Orders").run();
        return new Response(JSON.stringify({ success: true, message: 'All T100 orders cleared' }), { headers: h });
      }
    }

    if (action === "updateOrder" && request.method === "POST") {
      const id = payload && payload.id;
      if (!id) {
        return new Response(JSON.stringify({ success: false, error: "Missing order id" }), { status: 400, headers: h });
      }
      const container = payload.container !== undefined ? String(payload.container).trim() : null;
      const tankNo = payload.tankNo !== undefined ? String(payload.tankNo).trim() : null;
      const time = payload.time !== undefined ? String(payload.time).trim() : null;
      const quantity = payload.quantity !== undefined ? String(payload.quantity).trim() : null;
      const note = payload.note !== undefined ? String(payload.note) : null;
      const res = await env.DB.prepare(`
        UPDATE T100_Orders
        SET container = COALESCE(?, container),
            tankNo = COALESCE(?, tankNo),
            time = COALESCE(?, time),
            quantity = COALESCE(?, quantity),
            note = COALESCE(?, note)
        WHERE id = ?
      `).bind(container, tankNo, time, quantity, note, id).run();
      return new Response(JSON.stringify({
        success: true,
        id,
        changes: res?.meta?.changes || 0
      }), { headers: h });
    }

    if (action === "getOrders") {
      // 取得近 45 天排程，利用 idx_t100_date_time 索引避免全表掃描
      const { results } = await env.DB.prepare(`
        SELECT * FROM T100_Orders 
        WHERE date >= date('now', '-45 days')
        ORDER BY date DESC, time ASC, id DESC 
        LIMIT 800
      `).all();
      return new Response(JSON.stringify({ success: true, count: results.length, orders: results }), { headers: h });
    }

    
    if (action === "checkOverdue") {
      // 取得 Teams Webhook 設定
      const { results: cfgResults } = await env.DB.prepare("SELECT * FROM System_Config").all();
      let configMap = {}; cfgResults.forEach(r => { configMap[r.config_key] = r.config_value; });
      
      const managerWebhook = configMap['TEAMS_MANAGER_WEBHOOK'];
      // deptsWebhooks dynamically resolved via TEAMS_WEBHOOK_ + dept

      // 計算是否超過檢驗時效，發送警告通知
      const { results: samples } = await env.DB.prepare(`
        SELECT *, (julianday('now', '+8 hours') - julianday(createdAt)) * 24 as diffHours
        FROM QC_Samples 
        WHERE status = 'pending'
      `).all();

      let alertedCount = 0;
      let logs = [];

      for (const s of samples) {
        let alertLevel = 0;
        let alertTitle = "";
        
        if (s.diffHours >= 4 && (s.isAlerted || 0) < 2) {
          alertLevel = 2;
          alertTitle = `🔴【QC 嚴重超時警告】等待檢驗已達 ${s.diffHours.toFixed(1)} 小時 (超過4小時)`;
        } else if (s.diffHours >= 2 && s.diffHours < 4 && (s.isAlerted || 0) < 1) {
          alertLevel = 1;
          alertTitle = `⚠️【QC 檢驗超時警告】等待檢驗已達 ${s.diffHours.toFixed(1)} 小時 (超過2小時)`;
        }

        if (alertLevel > 0) {
          const pwaUrl = configMap['PWA_URL'] || 'https://qc-samples.pages.dev';
          const cardPayload = {
            "type": "message",
            "attachments": [
              {
                "contentType": "application/vnd.microsoft.card.adaptive",
                "contentUrl": null,
                "content": {
                  "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
                  "type": "AdaptiveCard",
                  "version": "1.4",
                  "body": [
                    {
                      "type": "TextBlock",
                      "text": `🚨【QC 檢驗超時警報】等候已達 ${s.diffHours.toFixed(1)} 小時`,
                      "weight": "Bolder",
                      "size": "Large",
                      "color": "Attention"
                    },
                    {
                      "type": "TextBlock",
                      "text": `樣品檢驗已逾 ${alertLevel === 2 ? '4' : '2'} 小時未判定，請品管與 ${s.dept} 儘速處理`,
                      "wrap": true
                    },
                    {
                      "type": "FactSet",
                      "facts": [
                        { "title": "🏢 送樣單位:", "value": `${s.dept}（送樣人：${s.requester || '無'}）` },
                        { "title": "🧪 檢驗品名:", "value": s.productName },
                        { "title": "🛢️ 槽號 / 車牌:", "value": `${s.tankNo || '-'} / ${s.customer || '-'}` },
                        { "title": "📋 單號編號:", "value": s.barcode || '-' },
                        { "title": "⏰ 送樣時間:", "value": s.createdAt }
                      ]
                    }
                  ],
                  "actions": [
                    {
                      "type": "Action.OpenUrl",
                      "title": "📱 開啟 PWA 看板立即判定",
                      "url": pwaUrl
                    }
                  ]
                }
              }
            ]
          };

          const urls = [];
          if (managerWebhook) urls.push(managerWebhook);
          if (s.dept && configMap['TEAMS_WEBHOOK_' + s.dept]) urls.push(configMap['TEAMS_WEBHOOK_' + s.dept]);

          // 先原子更新警告狀態搶鎖：若 D1 寫入失敗/滿額或已被併發搶先更新，直接中止不重複推播
          const upd = await env.DB.prepare(
            "UPDATE QC_Samples SET isAlerted = ? WHERE id = ? AND COALESCE(isAlerted, 0) < ?"
          ).bind(alertLevel, s.id, alertLevel).run();
          if ((upd.meta?.changes || 0) === 0) continue;

          for (const url of urls) {
            if (!url) continue;
            try {
              await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(cardPayload)
              });
            } catch(e) { logs.push(`Failed to send to ${s.dept}: ${e.message}`); }
          }

          alertedCount++;
          logs.push(`Alerted level ${alertLevel} for ${s.barcode}`);
        }
      }
      
      return new Response(JSON.stringify({ success: true, alertedCount, logs }), { headers: h });
    }

    if (action === "returnForResample" && request.method === "POST") {
      const { id, note, pin } = payload;
      
      // 1. 檢查 PIN
      const pinCfg = await env.DB.prepare("SELECT config_value FROM System_Config WHERE config_key = 'QC_PIN'").first();
      const sysPin = pinCfg ? pinCfg.config_value : '8888';
      if (pin !== sysPin) {
        return new Response(JSON.stringify({ success: false, error: '系統預設密碼錯誤，請重新輸入' }), { headers: h });
      }

      // 2. 取得原記錄
      const sample = await env.DB.prepare("SELECT * FROM QC_Samples WHERE id = ?").bind(id).first();
      if (!sample) {
        return new Response(JSON.stringify({ success: false, error: '找不到該筆樣品紀錄' }), { headers: h });
      }

      // 3. 更新原記錄 (failed)
      const nowStr = new Date(new Date().getTime() + 8*60*60*1000).toISOString().replace('T', ' ').substring(0, 19);
      await env.DB.prepare(`
        UPDATE QC_Samples 
        SET status = 'failed', qcResult = 'FAIL', qcNote = ?, completedAt = ? 
        WHERE id = ?
      `).bind(note || '檢驗判定不合格，退回重新送樣', nowStr, id).run();

      // 4. 新增退回重新送樣記錄
      const newId = crypto.randomUUID();
      const parentId = sample.parentId || sample.id;
      const round = parseInt(sample.round || 1) + 1;
      await env.DB.prepare(`
        INSERT INTO QC_Samples (id, barcode, productName, tankNo, customer, quantity, flowType, dept, requester, grade, parentId, round, status, isAlerted, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, datetime('now', '+8 hours'))
      `).bind(newId, sample.barcode, sample.productName, sample.tankNo, sample.customer, sample.quantity, sample.flowType, sample.dept, sample.requester, sample.grade, parentId, round).run();

      return new Response(JSON.stringify({ success: true, round: round, newId: newId }), { headers: h });
    }

    if (action === "getEmployees") {
      const { results } = await env.DB.prepare("SELECT * FROM Employees").all();
      return new Response(JSON.stringify({ success: true, data: results }), { headers: h });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), { headers: h, status: 400 });
  } catch (err) { 
    return new Response(JSON.stringify({ error: err.message }), { headers: h, status: 500 }); 
  }
}



