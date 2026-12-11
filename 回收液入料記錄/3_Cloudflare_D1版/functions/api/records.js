// Cloudflare Pages Functions API: /api/records
// 提供高效能、毫秒級的回收液入料資料讀取、新增、狀態更新與刪除，並支援伺服器端雙向回寫 Google Sheets

const GAS_URL = "https://script.google.com/macros/s/AKfycbxRnwQm3KmR3eZSGFK4-cm5chGdj5jc8DJiTTvU-OzIkAX9qtFdvPsn_UgTEcuhaRkU/exec";

async function forwardToGas(payload, origin = "https://recycle-portal.pages.dev") {
  try {
    const body = { ...payload };
    ['t_url', 'v_url', 'a_url', 'tBeforeUrl', 'vPhotoUrl', 'tAfterUrl'].forEach(key => {
      if (body[key] && typeof body[key] === 'string' && body[key].startsWith('/')) {
        body[key] = origin + body[key];
      }
    });

    await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch (err) {
    console.warn("Cloudflare Worker forwardToGas warning:", err);
  }
}

async function forwardToQcSample(data) {
  try {
    const res = await fetch("https://qc-samples.pages.dev/api?action=submitSample", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submitSample",
        id: `recycle_${data.id}`,
        barcode: data.doc_no || "",
        productName: data.product_name || "",
        tankNo: data.tank_no || "",
        customer: data.license_plate || "",
        quantity: data.quantity || "",
        flowType: data.flow_type || "進料",
        grade: data.grade || "回收液",
        dept: data.dept || "資材課",
        requester: data.requester || "",
        remark: data.sample_note || ""
      })
    });
    return res.ok || res.status === 409;
  } catch (err) {
    console.warn("forwardToQcSample warning:", err);
    return false;
  }
}

function normalizeDateYMD(val) {
  if (!val) return "";
  const m = String(val).trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (!m) return "";
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

function splitDocTokens(docNo) {
  if (!docNo) return [];
  return String(docNo)
    .split(/[,，\s]+/)
    .map(s => s.trim().toUpperCase())
    .filter(Boolean);
}

async function findDuplicateRecord(db, { date, license_plate, doc_no }) {
  const newDocs = splitDocTokens(doc_no);
  // 僅針對明確「單號重疊」做伺服器端硬性阻擋；同日同車號允許第二趟（由前端提示＋查詢頁標示）
  if (newDocs.length === 0) return null;

  const { results } = await db.prepare(
    "SELECT id, date, license_plate, doc_no, status, sample_time, before_time, requester FROM recycle_records WHERE doc_no IS NOT NULL AND doc_no != '' ORDER BY created_at DESC LIMIT 300"
  ).all();

  for (const r of (results || [])) {
    const rDocs = splitDocTokens(r.doc_no);
    if (rDocs.length === 0) continue;
    const overlap = newDocs.filter(d => rDocs.includes(d));
    if (overlap.length > 0) {
      return { existing: r, reason: `單號重複 (${overlap.join(', ')})` };
    }
  }
  return null;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  // 跨域 CORS 處理
  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      }
    });
  }

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json"
  };

  try {
    // 檢查資料庫綁定
    if (!env.DB) {
      return new Response(JSON.stringify({ success: false, detail: "D1 資料庫未綁定" }), {
        status: 500,
        headers: corsHeaders
      });
    }

    // 自動建表（若尚未初始化）
    await env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS recycle_records (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        license_plate TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        sample_photo_url TEXT,
        sample_time TEXT,
        sample_note TEXT,
        doc_no TEXT,
        flow_type TEXT,
        grade TEXT,
        product_name TEXT,
        tank_no TEXT,
        quantity TEXT,
        dept TEXT,
        requester TEXT,
        t_before_url TEXT,
        v_photo_url TEXT,
        t_after_url TEXT,
        before_time TEXT,
        after_time TEXT,
        duration INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).run();

    // 安全補齊既有資料表的新欄位（取樣建檔 + QC 同款欄位）
    for (const colSql of [
      "ALTER TABLE recycle_records ADD COLUMN sample_photo_url TEXT",
      "ALTER TABLE recycle_records ADD COLUMN sample_time TEXT",
      "ALTER TABLE recycle_records ADD COLUMN sample_note TEXT",
      "ALTER TABLE recycle_records ADD COLUMN doc_no TEXT",
      "ALTER TABLE recycle_records ADD COLUMN flow_type TEXT",
      "ALTER TABLE recycle_records ADD COLUMN grade TEXT",
      "ALTER TABLE recycle_records ADD COLUMN product_name TEXT",
      "ALTER TABLE recycle_records ADD COLUMN tank_no TEXT",
      "ALTER TABLE recycle_records ADD COLUMN quantity TEXT",
      "ALTER TABLE recycle_records ADD COLUMN dept TEXT",
      "ALTER TABLE recycle_records ADD COLUMN requester TEXT"
    ]) {
      try {
        await env.DB.prepare(colSql).run();
      } catch (_) {}
    }

    // GET 請求處理
    if (request.method === "GET") {
      const action = url.searchParams.get("action");

      if (action === "sync_to_gas") {
        // 伺服器端全量批次回寫至 Google Sheets
        const { results } = await env.DB.prepare(
          "SELECT * FROM recycle_records ORDER BY created_at ASC"
        ).all();

        const formatted = results.map(r => ({
          id: r.id,
          date: r.date,
          license_plate: r.license_plate,
          status: r.status,
          tBeforeUrl: r.t_before_url ? (r.t_before_url.startsWith('http') ? r.t_before_url : url.origin + r.t_before_url) : '',
          vPhotoUrl: r.v_photo_url ? (r.v_photo_url.startsWith('http') ? r.v_photo_url : url.origin + r.v_photo_url) : '',
          tAfterUrl: r.t_after_url ? (r.t_after_url.startsWith('http') ? r.t_after_url : url.origin + r.t_after_url) : '',
          before_time: r.before_time,
          after_time: r.after_time,
          duration: r.duration
        }));

        try {
          const gasRes = await fetch(GAS_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "sync_from_d1",
              records: formatted
            })
          });
          const gasData = await gasRes.json().catch(() => ({ success: false }));

          return new Response(JSON.stringify({
            success: true,
            total_synced: formatted.length,
            gas_response: gasData
          }), { headers: corsHeaders });
        } catch (gasErr) {
          return new Response(JSON.stringify({
            success: false,
            detail: "呼叫 Google 試算表失敗: " + gasErr.toString()
          }), { status: 500, headers: corsHeaders });
        }
      } else if (action === "sampled") {
        // 已取樣待入料清單 (status = 'sampled')
        const { results } = await env.DB.prepare(
          "SELECT id, date, license_plate, status, sample_photo_url, sample_time, sample_note, doc_no, flow_type, grade, product_name, tank_no, quantity, dept, requester FROM recycle_records WHERE status = 'sampled' ORDER BY created_at ASC"
        ).all();

        const formatted = results.map(r => ({
          id: r.id,
          date: r.date,
          license_plate: r.license_plate,
          status: r.status,
          samplePhotoUrl: r.sample_photo_url,
          sample_time: r.sample_time,
          sample_note: r.sample_note || '',
          doc_no: r.doc_no || '',
          flow_type: r.flow_type || '',
          grade: r.grade || '',
          product_name: r.product_name || '',
          tank_no: r.tank_no || '',
          quantity: r.quantity || '',
          dept: r.dept || '',
          requester: r.requester || ''
        }));

        return new Response(JSON.stringify({ records: formatted }), { headers: corsHeaders });
      } else if (action === "query") {
        // 歷史查詢模式：回傳所有紀錄，依建立時間倒序
        const { results } = await env.DB.prepare(
          "SELECT * FROM recycle_records ORDER BY created_at DESC LIMIT 500"
        ).all();

        const formatted = results.map(r => ({
          id: r.id,
          date: r.date,
          license_plate: r.license_plate,
          status: r.status,
          samplePhotoUrl: r.sample_photo_url,
          sample_time: r.sample_time,
          sample_note: r.sample_note || '',
          doc_no: r.doc_no || '',
          flow_type: r.flow_type || '',
          grade: r.grade || '',
          product_name: r.product_name || '',
          tank_no: r.tank_no || '',
          quantity: r.quantity || '',
          dept: r.dept || '',
          requester: r.requester || '',
          tBeforeUrl: r.t_before_url,
          vPhotoUrl: r.v_photo_url,
          tAfterUrl: r.t_after_url,
          before_time: r.before_time,
          after_time: r.after_time,
          duration: r.duration
        }));

        return new Response(JSON.stringify({ records: formatted }), { headers: corsHeaders });
      } else {
        // 預設模式：僅回傳待入料清單 (status = 'pending')，含品管照與洩料前照片狀態
        const { results } = await env.DB.prepare(
          "SELECT id, date, license_plate, before_time, sample_photo_url, sample_time, sample_note, doc_no, flow_type, grade, product_name, tank_no, quantity, dept, requester, t_before_url, v_photo_url FROM recycle_records WHERE status = 'pending' ORDER BY created_at ASC"
        ).all();

        const formatted = results.map(r => ({
          id: r.id,
          date: r.date,
          license_plate: r.license_plate,
          before_time: r.before_time,
          samplePhotoUrl: r.sample_photo_url || '',
          sample_time: r.sample_time || '',
          sample_note: r.sample_note || '',
          doc_no: r.doc_no || '',
          flow_type: r.flow_type || '',
          grade: r.grade || '',
          product_name: r.product_name || '',
          tank_no: r.tank_no || '',
          quantity: r.quantity || '',
          dept: r.dept || '',
          requester: r.requester || '',
          tBeforeUrl: r.t_before_url || '',
          vPhotoUrl: r.v_photo_url || ''
        }));

        return new Response(JSON.stringify({ records: formatted }), { headers: corsHeaders });
      }
    }

    // POST 請求處理
    if (request.method === "POST") {
      const payload = await request.json();
      const action = payload.action;

      // 0. 取樣建檔 (sample_record)
      if (action === "sample_record") {
        const { id, date, license_plate, client_sample_time, s_url, sample_note, doc_no, flow_type, grade, product_name, tank_no, quantity, dept, requester, force_duplicate } = payload;
        if (!id || !license_plate) {
          return new Response(JSON.stringify({ success: false, detail: "缺少必要欄位（車號／櫃號）" }), {
            status: 400,
            headers: corsHeaders
          });
        }

        const existing = await env.DB.prepare("SELECT id, status FROM recycle_records WHERE id = ?").bind(id).first();
        if (existing) {
          return new Response(JSON.stringify({ success: true, message: "取樣 ID 已存在，略過新增" }), { headers: corsHeaders });
        }

        if (!force_duplicate) {
          const dup = await findDuplicateRecord(env.DB, { date, license_plate, doc_no });
          if (dup) {
            return new Response(JSON.stringify({
              success: false,
              isDuplicate: true,
              existing: dup.existing,
              detail: `${dup.reason}，雲端已有紀錄（時間：${dup.existing.sample_time || dup.existing.before_time || dup.existing.date || '未知'}），已阻擋重複建檔`
            }), {
              status: 409,
              headers: corsHeaders
            });
          }
        }

        const sTime = client_sample_time || new Date().toLocaleString('zh-TW', { hour12: false });
        await env.DB.prepare(`
          INSERT INTO recycle_records (id, date, license_plate, status, sample_photo_url, sample_time, sample_note, doc_no, flow_type, grade, product_name, tank_no, quantity, dept, requester)
          VALUES (?, ?, ?, 'sampled', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          id,
          date,
          license_plate,
          s_url || "",
          sTime,
          sample_note || "",
          doc_no || "",
          flow_type || "進料",
          grade || "回收液",
          product_name || "",
          tank_no || "",
          quantity || "",
          dept || "",
          requester || ""
        ).run();

        const qcSynced = await forwardToQcSample({
          id, license_plate, sample_note, doc_no, flow_type, grade, product_name, tank_no, quantity, dept, requester
        });

        return new Response(JSON.stringify({ success: true, qc_synced: qcSynced, message: "取樣建檔紀錄已建立至 D1 並同步至 QC" }), { headers: corsHeaders });
      }

      // 0b. 補拍品管室送樣照片 (update_sample_photo)
      if (action === "update_sample_photo") {
        const { id, s_url, client_sample_time } = payload;
        if (!id || !s_url) {
          return new Response(JSON.stringify({ success: false, detail: "缺少紀錄 ID 或品管送樣照片網址" }), {
            status: 400,
            headers: corsHeaders
          });
        }
        const sTime = client_sample_time || new Date().toLocaleString('zh-TW', { hour12: false });
        await env.DB.prepare(`
          UPDATE recycle_records
          SET sample_photo_url = ?,
              sample_time = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).bind(s_url, sTime, id).run();

        return new Response(JSON.stringify({ success: true, message: "品管送樣照片已補拍更新", s_url, sample_time: sTime }), { headers: corsHeaders });
      }

      // 1. 入料前登錄 (before_feed：支援由已取樣升級，或直接新建，並支援選填品管送樣照與備註)
      if (action === "before_feed") {
        const { id, date, license_plate, client_before_time, t_url, v_url, s_url, client_sample_time, sample_note } = payload;
        if (!id || !license_plate) {
          return new Response(JSON.stringify({ success: false, detail: "缺少必要欄位" }), {
            status: 400,
            headers: corsHeaders
          });
        }

        const bTime = client_before_time || new Date().toLocaleString('zh-TW', { hour12: false });
        const sTime = s_url ? (client_sample_time || bTime) : null;
        // 檢查是否已存在（sampled 或 pending 皆允許補拍／更新洩料前照片）
        const existing = await env.DB.prepare("SELECT id, status FROM recycle_records WHERE id = ?").bind(id).first();
        if (existing) {
          if (existing.status === "sampled" || existing.status === "pending") {
            await env.DB.prepare(`
              UPDATE recycle_records
              SET date = COALESCE(?, date),
                  license_plate = ?,
                  status = 'pending',
                  t_before_url = COALESCE(NULLIF(?, ''), t_before_url),
                  v_photo_url = COALESCE(NULLIF(?, ''), v_photo_url),
                  sample_photo_url = COALESCE(?, sample_photo_url),
                  sample_time = COALESCE(?, sample_time),
                  sample_note = COALESCE(?, sample_note),
                  before_time = COALESCE(NULLIF(before_time, ''), ?),
                  updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).bind(date || null, license_plate, t_url || "", v_url || "", s_url || null, sTime, sample_note || null, bTime, id).run();
          } else {
            return new Response(JSON.stringify({ success: true, message: "紀錄已完成，略過更新" }), { headers: corsHeaders });
          }
        } else {
          if (!payload.force_duplicate) {
            const dup = await findDuplicateRecord(env.DB, { date, license_plate, doc_no: payload.doc_no });
            if (dup) {
              return new Response(JSON.stringify({
                success: false,
                isDuplicate: true,
                existing: dup.existing,
                detail: `${dup.reason}，雲端已有紀錄，已阻擋重複新增`
              }), {
                status: 409,
                headers: corsHeaders
              });
            }
          }
          await env.DB.prepare(`
            INSERT INTO recycle_records (id, date, license_plate, status, sample_photo_url, sample_time, sample_note, t_before_url, v_photo_url, before_time)
            VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
          `).bind(id, date, license_plate, s_url || "", sTime || "", sample_note || "", t_url || "", v_url || "", bTime).run();
        }

        // 伺服器端非同步雙寫至 Google Sheets
        if (context.waitUntil) {
          context.waitUntil(forwardToGas({
            action: "before_feed",
            id: id,
            date: date,
            license_plate: license_plate,
            client_before_time: bTime,
            t_url: t_url,
            v_url: v_url
          }, url.origin));
        }

        return new Response(JSON.stringify({ success: true, message: "入料前紀錄已建立至 D1" }), { headers: corsHeaders });
      }

      // 2. 入料完成更新 (after_feed)
      if (action === "after_feed") {
        const { id, client_after_time, a_url } = payload;
        if (!id) {
          return new Response(JSON.stringify({ success: false, detail: "缺少紀錄 ID" }), {
            status: 400,
            headers: corsHeaders
          });
        }

        const record = await env.DB.prepare("SELECT * FROM recycle_records WHERE id = ?").bind(id).first();
        if (!record) {
          // 若後台找不到該筆（例如管理員直接在後台刪除），回傳 deleted 告知前端立即清理本地快取
          return new Response(JSON.stringify({ success: false, isDeleted: true, detail: "此紀錄已在後台刪除" }), {
            status: 404,
            headers: corsHeaders
          });
        }

        const aTime = client_after_time || new Date().toLocaleString('zh-TW', { hour12: false });
        let durationMin = null;
        try {
          if (record.before_time) {
            const t1 = new Date(record.before_time.replace(/-/g, "/")).getTime();
            const t2 = new Date(aTime.replace(/-/g, "/")).getTime();
            if (!isNaN(t1) && !isNaN(t2) && t2 >= t1) {
              durationMin = Math.round((t2 - t1) / (1000 * 60));
            }
          }
        } catch (e) {}

        await env.DB.prepare(`
          UPDATE recycle_records 
          SET status = 'completed',
              t_after_url = COALESCE(?, t_after_url),
              after_time = ?,
              duration = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).bind(a_url || "", aTime, durationMin, id).run();

        // 伺服器端非同步雙寫至 Google Sheets
        if (context.waitUntil) {
          context.waitUntil(forwardToGas({
            action: "after_feed",
            id: id,
            client_after_time: aTime,
            a_url: a_url
          }, url.origin));
        }

        return new Response(JSON.stringify({ success: true, message: "入料完成已更新至 D1" }), { headers: corsHeaders });
      }

      // 3. 一次性完成入料 (complete_feed，離線前後都在本機完成時)
      if (action === "complete_feed") {
        const { id, date, license_plate, client_before_time, client_after_time, t_url, v_url, a_url } = payload;
        
        let durationMin = null;
        try {
          if (client_before_time && client_after_time) {
            const t1 = new Date(client_before_time.replace(/-/g, "/")).getTime();
            const t2 = new Date(client_after_time.replace(/-/g, "/")).getTime();
            if (!isNaN(t1) && !isNaN(t2) && t2 >= t1) {
              durationMin = Math.round((t2 - t1) / (1000 * 60));
            }
          }
        } catch (e) {}

        await env.DB.prepare(`
          INSERT INTO recycle_records (id, date, license_plate, status, t_before_url, v_photo_url, t_after_url, before_time, after_time, duration)
          VALUES (?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            status = 'completed',
            t_after_url = excluded.t_after_url,
            after_time = excluded.after_time,
            duration = excluded.duration,
            updated_at = CURRENT_TIMESTAMP
        `).bind(id, date, license_plate, t_url || "", v_url || "", a_url || "", client_before_time || "", client_after_time || "", durationMin).run();

        // 伺服器端非同步雙寫至 Google Sheets
        if (context.waitUntil) {
          context.waitUntil(forwardToGas({
            action: "complete_feed",
            id: id,
            date: date,
            license_plate: license_plate,
            client_before_time: client_before_time,
            client_after_time: client_after_time,
            t_url: t_url,
            v_url: v_url,
            a_url: a_url
          }, url.origin));
        }

        return new Response(JSON.stringify({ success: true, message: "完整入料紀錄已寫入 D1" }), { headers: corsHeaders });
      }

      // 4. 補寫/更新 Google Drive 照片網址 (update_photos)
      if (action === "update_photos") {
        const { id, t_url, v_url, a_url } = payload;
        if (!id) return new Response(JSON.stringify({ success: false }), { headers: corsHeaders });

        await env.DB.prepare(`
          UPDATE recycle_records 
          SET t_before_url = COALESCE(?, t_before_url),
              v_photo_url = COALESCE(?, v_photo_url),
              t_after_url = COALESCE(?, t_after_url),
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).bind(t_url || null, v_url || null, a_url || null, id).run();

        return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
      }

      // 5. 後台手動刪除 (delete_record)
      if (action === "delete_record") {
        const { id } = payload;
        if (id) {
          await env.DB.prepare("DELETE FROM recycle_records WHERE id = ?").bind(id).run();
          // 同步清理 R2 照片空間
          if (env.PHOTOS) {
            try {
              await Promise.all([
                env.PHOTOS.delete(`${id}_sample.jpg`),
                env.PHOTOS.delete(`${id}_before.jpg`),
                env.PHOTOS.delete(`${id}_vehicle.jpg`),
                env.PHOTOS.delete(`${id}_after.jpg`)
              ]);
            } catch (r2Err) {
              console.warn("R2 照片清理略過", r2Err);
            }
          }
          // 伺服器端非同步雙寫至 Google Sheets 刪除該筆
          if (context.waitUntil) {
            context.waitUntil(forwardToGas({
              action: "delete_record",
              id: id
            }, url.origin));
          }
        }
        return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
      }

      return new Response(JSON.stringify({ success: false, detail: "未知的 action" }), {
        status: 400,
        headers: corsHeaders
      });
    }

    return new Response(JSON.stringify({ success: false, detail: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders
    });

  } catch (err) {
    return new Response(JSON.stringify({ success: false, detail: err.toString() }), {
      status: 500,
      headers: corsHeaders
    });
  }
}
