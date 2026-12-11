function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function taipeiNowStr() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date()).replace(/\//g, '-');
}

function mapRecordRow(row) {
  let packages = [];
  try {
    packages = JSON.parse(row.packages_json || '[]');
  } catch {
    packages = [];
  }
  return {
    id: row.id,
    status: row.status,
    flow: row.flow,
    mode: row.mode,
    sub: row.sub,
    inTime: row.in_time,
    outTime: row.out_time || '',
    slipIn: row.slip_in || '',
    slipOut: row.slip_out || '',
    cust: row.cust || '',
    prod: row.prod || '',
    tankNo: row.tank_no || '',
    inTruck: row.in_truck || '',
    inHead: Number(row.in_head) || 0,
    inGross: Number(row.in_gross) || 0,
    outTruck: row.out_truck || '',
    outHead: Number(row.out_head) || 0,
    outGross: Number(row.out_gross) || 0,
    deduct: Number(row.deduct) || 0,
    netWeight: Number(row.net_weight) || 0,
    erpDone: Boolean(row.erp_done),
    packages
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const db = env.DB;
  const routeParts = params.route || [];
  const path = '/' + routeParts.join('/');
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  try {
    if (path === '/health' && method === 'GET') {
      return jsonRes({
        ok: true,
        mode: 'CLOUDFLARE_D1',
        hasDb: Boolean(db),
        serverTimeMs: Date.now(),
        taipeiNow: taipeiNowStr()
      });
    }

    if (!db) {
      return jsonRes({ ok: false, error: 'D1 binding DB missing' }, 500);
    }

    if (path === '/bootstrap' && method === 'GET') {
      const recRes = await db.prepare('SELECT * FROM wb_records ORDER BY in_time DESC LIMIT 500').all();
      const tankRes = await db.prepare('SELECT * FROM wb_tanks ORDER BY updated DESC').all();
      const custRes = await db.prepare('SELECT * FROM wb_customers ORDER BY updated DESC').all();
      const pmRes = await db.prepare('SELECT * FROM wb_pkg_presets ORDER BY kind ASC, updated DESC').all();
      return jsonRes({
        ok: true,
        serverTimeMs: Date.now(),
        taipeiNow: taipeiNowStr(),
        records: (recRes.results || []).map(mapRecordRow),
        tanks: (tankRes.results || []).map(t => ({
          tankNo: t.tank_no,
          vendor: t.vendor || '',
          prod: t.prod || '',
          emptyWeight: Number(t.empty_weight) || 0,
          updated: t.updated || ''
        })),
        customers: (custRes.results || []).map(c => ({
          name: c.name,
          defaultProd: c.default_prod || '',
          defaultMode: c.default_mode || '一般車',
          updated: c.updated || ''
        })),
        pkgPresets: (pmRes.results || []).map(p => ({
          name: p.name,
          kind: p.kind || '產品包材',
          unitWeight: Number(p.unit_weight) || 0,
          tareWeight: Number(p.tare_weight) || 0,
          palletName: p.pallet_name || '',
          perPalletQty: Number(p.per_pallet_qty) || 0,
          note: p.note || '',
          updated: p.updated || ''
        }))
      });
    }

    if (path === '/records' && method === 'GET') {
      const url = new URL(request.url);
      const from = (url.searchParams.get('from') || '').trim();
      const to = (url.searchParams.get('to') || '').trim();
      let sql = 'SELECT * FROM wb_records';
      const binds = [];
      const conds = [];
      if (from) {
        conds.push('substr(COALESCE(NULLIF(out_time, \'\'), in_time), 1, 10) >= ?');
        binds.push(from);
      }
      if (to) {
        conds.push('substr(COALESCE(NULLIF(out_time, \'\'), in_time), 1, 10) <= ?');
        binds.push(to);
      }
      if (conds.length) sql += ' WHERE ' + conds.join(' AND ');
      sql += ' ORDER BY in_time DESC LIMIT 5000';
      const stmt = binds.length ? db.prepare(sql).bind(...binds) : db.prepare(sql);
      const res = await stmt.all();
      return jsonRes({
        ok: true,
        from,
        to,
        count: (res.results || []).length,
        records: (res.results || []).map(mapRecordRow)
      });
    }

    if (path === '/records' && method === 'POST') {
      const r = await request.json();
      if (!r || !r.id) return jsonRes({ ok: false, error: 'Missing record id' }, 400);
      const now = taipeiNowStr();
      await db.prepare(`
        INSERT INTO wb_records (
          id, status, flow, mode, sub, in_time, out_time, slip_in, slip_out,
          cust, prod, tank_no, in_truck, in_head, in_gross,
          out_truck, out_head, out_gross, deduct, net_weight, erp_done, packages_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          flow = excluded.flow,
          mode = excluded.mode,
          sub = excluded.sub,
          in_time = excluded.in_time,
          out_time = excluded.out_time,
          slip_in = excluded.slip_in,
          slip_out = excluded.slip_out,
          cust = excluded.cust,
          prod = excluded.prod,
          tank_no = excluded.tank_no,
          in_truck = excluded.in_truck,
          in_head = excluded.in_head,
          in_gross = excluded.in_gross,
          out_truck = excluded.out_truck,
          out_head = excluded.out_head,
          out_gross = excluded.out_gross,
          deduct = excluded.deduct,
          net_weight = excluded.net_weight,
          erp_done = excluded.erp_done,
          packages_json = excluded.packages_json,
          updated_at = excluded.updated_at
      `).bind(
        String(r.id),
        String(r.status || 'in'),
        String(r.flow || '進貨'),
        String(r.mode || '一般車'),
        String(r.sub || r.mode || '一般車'),
        String(r.inTime || now),
        String(r.outTime || ''),
        String(r.slipIn || ''),
        String(r.slipOut || ''),
        String(r.cust || ''),
        String(r.prod || ''),
        String(r.tankNo || ''),
        String(r.inTruck || ''),
        Number(r.inHead) || 0,
        Number(r.inGross) || 0,
        String(r.outTruck || ''),
        Number(r.outHead) || 0,
        Number(r.outGross) || 0,
        Number(r.deduct) || 0,
        Number(r.netWeight) || 0,
        r.erpDone ? 1 : 0,
        JSON.stringify(Array.isArray(r.packages) ? r.packages : []),
        now
      ).run();
      return jsonRes({ ok: true, id: r.id, serverTimeMs: Date.now() });
    }

    if (routeParts[0] === 'records' && routeParts[1] && method === 'DELETE') {
      const id = decodeURIComponent(routeParts[1]);
      await db.prepare('DELETE FROM wb_records WHERE id = ?').bind(id).run();
      return jsonRes({ ok: true, deleted: id });
    }

    if (path === '/tanks' && method === 'POST') {
      const t = await request.json();
      if (!t || !t.tankNo) return jsonRes({ ok: false, error: 'Missing tankNo' }, 400);
      await db.prepare(`
        INSERT INTO wb_tanks (tank_no, vendor, prod, empty_weight, updated)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(tank_no) DO UPDATE SET
          vendor = excluded.vendor,
          prod = excluded.prod,
          empty_weight = excluded.empty_weight,
          updated = excluded.updated
      `).bind(
        String(t.tankNo).trim().toUpperCase(),
        String(t.vendor || ''),
        String(t.prod || ''),
        Number(t.emptyWeight) || 0,
        String(t.updated || taipeiNowStr().slice(0, 10))
      ).run();
      return jsonRes({ ok: true, tankNo: t.tankNo });
    }

    if (routeParts[0] === 'tanks' && routeParts[1] && method === 'DELETE') {
      const tankNo = decodeURIComponent(routeParts[1]).toUpperCase();
      await db.prepare('DELETE FROM wb_tanks WHERE tank_no = ?').bind(tankNo).run();
      return jsonRes({ ok: true, deleted: tankNo });
    }

    if (path === '/customers' && method === 'POST') {
      const c = await request.json();
      if (!c || !c.name) return jsonRes({ ok: false, error: 'Missing customer name' }, 400);
      await db.prepare(`
        INSERT INTO wb_customers (name, default_prod, default_mode, updated)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(name) DO UPDATE SET
          default_prod = excluded.default_prod,
          default_mode = excluded.default_mode,
          updated = excluded.updated
      `).bind(
        String(c.name).trim(),
        String(c.defaultProd || ''),
        String(c.defaultMode || '一般車'),
        String(c.updated || taipeiNowStr().slice(0, 10))
      ).run();
      return jsonRes({ ok: true, name: c.name });
    }

    if (routeParts[0] === 'customers' && routeParts[1] && method === 'DELETE') {
      const name = decodeURIComponent(routeParts[1]);
      await db.prepare('DELETE FROM wb_customers WHERE name = ?').bind(name).run();
      return jsonRes({ ok: true, deleted: name });
    }

    if (path === '/pkg-presets' && method === 'POST') {
      const p = await request.json();
      if (!p || !p.name) return jsonRes({ ok: false, error: 'Missing preset name' }, 400);
      await db.prepare(`
        INSERT INTO wb_pkg_presets (name, kind, unit_weight, tare_weight, pallet_name, per_pallet_qty, note, updated)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(name) DO UPDATE SET
          kind = excluded.kind,
          unit_weight = excluded.unit_weight,
          tare_weight = excluded.tare_weight,
          pallet_name = excluded.pallet_name,
          per_pallet_qty = excluded.per_pallet_qty,
          note = excluded.note,
          updated = excluded.updated
      `).bind(
        String(p.name).trim(),
        String(p.kind || '產品包材'),
        Number(p.unitWeight) || 0,
        Number(p.tareWeight) || 0,
        String(p.palletName || ''),
        Number(p.perPalletQty) || 0,
        String(p.note || ''),
        String(p.updated || taipeiNowStr().slice(0, 10))
      ).run();
      return jsonRes({ ok: true, name: p.name });
    }

    if (routeParts[0] === 'pkg-presets' && routeParts[1] && method === 'DELETE') {
      const name = decodeURIComponent(routeParts[1]);
      await db.prepare('DELETE FROM wb_pkg_presets WHERE name = ?').bind(name).run();
      return jsonRes({ ok: true, deleted: name });
    }

    return jsonRes({ ok: false, error: 'Not Found' }, 404);
  } catch (err) {
    return jsonRes({ ok: false, error: err.message || String(err) }, 500);
  }
}
