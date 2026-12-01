/**
 * Cloudflare Pages Functions + D1 Serverless API
 * 完整支援路由：
 * - GET  /api/dashboard
 * - POST /api/scrape
 * - POST /api/quotes
 * - POST /api/shipments
 * - POST /api/shipments/update_vessel
 * - POST /api/shipments/delete
 */

const PREFIX_MAP = {
  "EGLV": ["長榮海運 (Evergreen)", "一般危險品貨櫃 (桶裝)"],
  "EISU": ["長榮海運 (Evergreen)", "一般危險品貨櫃 (桶裝)"],
  "YMLU": ["陽明海運 (Yang Ming)", "一般危險品貨櫃 (桶裝)"],
  "WHLU": ["萬海航運 (Wan Hai)", "一般危險品貨櫃 (桶裝)"],
  "TSLU": ["德翔海運 (T.S. Lines)", "一般危險品貨櫃 (桶裝)"],
  "SITU": ["海豐國際 (SITC)", "一般危險品貨櫃 (桶裝)"],
  "KMTU": ["高麗海運 (KMTC)", "一般危險品貨櫃 (桶裝)"],
  "ONEY": ["海洋網聯 (ONE)", "一般危險品貨櫃 (桶裝)"],
  "MAEU": ["馬士基 (Maersk)", "一般危險品貨櫃 (桶裝)"],
  "CMAU": ["達飛海運 (CMA CGM)", "一般危險品貨櫃 (桶裝)"],
  "COSU": ["中遠海運 (COSCO)", "一般危險品貨櫃 (桶裝)"],
  "OOLU": ["東方海外 (OOCL)", "一般危險品貨櫃 (桶裝)"],
  "EXFU": ["EXSIF Worldwide (全球最大化工槽罐商)", "ISO-Tank 液體槽罐櫃"],
  "STTU": ["Stolt Tank Containers (思多而特化學槽車)", "ISO-Tank 液體槽罐櫃"],
  "HOYU": ["Hoyer Global (霍耶化工物流)", "ISO-Tank 液體槽罐櫃"],
  "NRSU": ["NRS 日陸物流 (日本 IPA 主力槽罐)", "ISO-Tank 液體槽罐櫃"],
  "SGCU": ["Seaco Global (化工槽罐租賃)", "ISO-Tank 液體槽罐櫃"],
  "BGLU": ["Bertschi (貝爾奇化工物流)", "ISO-Tank 液體槽罐櫃"],
  "JOTU": ["JOT 日本石油輸送 (日本 IPA 槽罐)", "ISO-Tank 液體槽罐櫃"]
};

const KNOWN_VESSEL_IMO = {
  "KMTC SINGAPORE": "9217412",
  "WAN HAI 315": "9302695",
  "TS PUSAN": "9854844",
  "WAN HAI 308": "9536985",
  "TS KAOHSIUNG": "9810068",
  "WAN HAI 285": "9871323",
  "EVER BUILD": "9790062",
  "YM MOBILITY": "9457737",
  "SITC KEELUNG": "9712761",
  "KMTC KEELUNG": "9157741",
  "MATSU MARU": "9821079",
  "STOLT": "9272668"
};

function getTaiwanNow() {
  const d = new Date();
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const str = fmt.format(d);
  return { date: str.slice(0, 10), datetime: str.replace("T", " ").slice(0, 19) };
}

function resolveImo(vesselName) {
  const v = (vesselName || "").toUpperCase();
  const m = v.match(/\b(9\d{6})\b/);
  if (m) return m[1];
  for (const [k, imo] of Object.entries(KNOWN_VESSEL_IMO)) {
    if (v.includes(k)) return imo;
  }
  return "";
}

async function lookupImoOnline(vesselName) {
  const existing = resolveImo(vesselName);
  if (existing) return existing;
  const clean = (vesselName || "")
    .replace(/\(.*?\)/g, "")
    .replace(/IMO\s*[:：]?\s*\d*/gi, "")
    .trim();
  if (!clean || /待定|待確認|ETD|ETA|UNKNOWN/i.test(clean) || clean.length < 3) {
    return "";
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const resp = await fetch(
      `https://www.vesselfinder.com/vessels?name=${encodeURIComponent(clean)}`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
        signal: ctrl.signal
      }
    );
    clearTimeout(timer);
    if (!resp.ok) return "";
    const html = await resp.text();
    const m = html.match(/\/vessels\/details\/(\d{7})/);
    return m ? m[1] : "";
  } catch (e) {
    return "";
  }
}

function identifyShipment(containerNo, vesselName, resolvedImo = "") {
  const cleanNo = (containerNo || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const prefix = cleanNo.slice(0, 4);
  const found = PREFIX_MAP[prefix] || [`自動識別代碼 (${prefix || "未知"})`, "ISO-Tank / 標準危險品櫃"];
  let boxType = found[1];
  if (prefix.length === 4 && (prefix[3] === "K" || prefix[3] === "T")) {
    boxType = "ISO-Tank 液體槽罐櫃";
  }
  const vClean = (vesselName || "").trim().toUpperCase();
  const imo = resolvedImo || resolveImo(vClean);
  const displayV = imo && !vClean.includes("IMO") ? `${vClean} (IMO:${imo})` : (vClean || "待確認船名");
  const aisUrl = imo
    ? `https://www.vesselfinder.com/?imo=${imo}`
    : (vClean && !vClean.includes("待定") ? `https://www.vesselfinder.com/vessels?name=${encodeURIComponent(vClean)}` : "https://www.vesselfinder.com/?p=TWTXG");

  return {
    container_no: cleanNo || "未填櫃號",
    prefix,
    carrier: found[0],
    box_type: boxType,
    vessel_name: displayV,
    imo,
    ais_url: aisUrl,
    twport_url: "https://tpnet.twport.com.tw/IFAWeb/Function/ShipTrk",
    carrier_url: "https://www.track-trace.com/container"
  };
}

async function fetchFxRates() {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD");
    const data = await res.json();
    const usdTwd = Number(data.rates.TWD || 32.98);
    const usdCny = Number(data.rates.CNY || 6.69);
    return {
      USD_TWD: Number(usdTwd.toFixed(4)),
      USD_CNY: Number(usdCny.toFixed(4)),
      CNY_TWD: Number((usdTwd / usdCny).toFixed(4)),
      source: "Cloudflare D1 + open.er-api.com"
    };
  } catch (e) {
    return { USD_TWD: 32.98, USD_CNY: 6.69, CNY_TWD: 4.9297, source: "Cloudflare D1 Fallback" };
  }
}

function convertPrice(rawPrice, rawUnit, fx) {
  const unit = (rawUnit || "USD/MT").toUpperCase();
  const p = Number(rawPrice) || 0;
  let usdMt = p, twdKg = (p * fx.USD_TWD) / 1000;
  if (unit === "RMB/MT" || unit === "CNY/MT") {
    usdMt = p / fx.USD_CNY;
    twdKg = (p * fx.CNY_TWD) / 1000;
  } else if (unit === "TWD/KG") {
    twdKg = p;
    usdMt = (p * 1000) / fx.USD_TWD;
  } else if (unit === "TWD/MT") {
    twdKg = p / 1000;
    usdMt = p / fx.USD_TWD;
  }
  return {
    usd_mt: Number(usdMt.toFixed(2)),
    twd_kg: Number(twdKg.toFixed(2))
  };
}

async function buildDashboardPayload(db, fx) {
  const { results: allQuotes } = await db.prepare(
    "SELECT * FROM chemical_quotes ORDER BY record_date ASC"
  ).all();

  const byKey = {};
  const datesSet = new Set();
  for (const r of allQuotes || []) {
    datesSet.add(r.record_date);
    if (!byKey[r.chem_key]) byKey[r.chem_key] = [];
    byKey[r.chem_key].push(r);
  }

  const cards = [];
  const latestMap = {};
  for (const key of ["IPA_CFR", "IPA_CN", "ACETONE", "PROPYLENE"]) {
    const series = byKey[key] || [];
    if (!series.length) continue;
    const curr = series[series.length - 1];
    const prev = series.length >= 2 ? series[series.length - 2] : curr;
    const wk = series.length >= 7 ? series[series.length - 7] : series[0];

    const convCurr = convertPrice(curr.raw_price, curr.raw_unit, fx);
    const convPrev = convertPrice(prev.raw_price, prev.raw_unit, fx);
    const convWk = convertPrice(wk.raw_price, wk.raw_unit, fx);

    const diff1d = Number((convCurr.usd_mt - convPrev.usd_mt).toFixed(2));
    const pct1d = convPrev.usd_mt ? Number(((diff1d / convPrev.usd_mt) * 100).toFixed(2)) : 0;
    const diff7d = Number((convCurr.usd_mt - convWk.usd_mt).toFixed(2));
    const pct7d = convWk.usd_mt ? Number(((diff7d / convWk.usd_mt) * 100).toFixed(2)) : 0;

    const card = {
      chem_key: key,
      chem_name: curr.chem_name,
      category: curr.category,
      record_date: curr.record_date,
      raw_price: curr.raw_price,
      raw_unit: curr.raw_unit,
      usd_mt: convCurr.usd_mt,
      twd_kg: convCurr.twd_kg,
      diff_usd_1d: diff1d,
      pct_1d: pct1d,
      diff_usd_7d: diff7d,
      pct_7d: pct7d,
      note: curr.note,
      history: series.slice(-90).map(it => ({
        date: it.record_date,
        usd_mt: it.usd_mt,
        twd_kg: it.twd_kg,
        raw_price: it.raw_price
      }))
    };
    cards.push(card);
    latestMap[key] = card;
  }

  let spreadAnalysis = {};
  if (latestMap.IPA_CN && latestMap.ACETONE) {
    const spUsd = Number((latestMap.IPA_CN.usd_mt - latestMap.ACETONE.usd_mt).toFixed(2));
    const spTwd = Number((latestMap.IPA_CN.twd_kg - latestMap.ACETONE.twd_kg).toFixed(2));
    const level = spUsd < 125 ? "RED" : (spUsd < 160 ? "YELLOW" : "GREEN");
    const advice = spUsd < 125
      ? "🚨 【強烈補漲預警】上游丙酮漲幅已逼近 IPA（價差低於 $125 USD/MT 成本線），工廠利潤壓縮，IPA 隨時調漲，建議立即鎖定下批訂單！"
      : (spUsd < 160
        ? "⚠️ 【成本偏緊】丙酮與 IPA 價差處於中低水位（$125~$160 USD/MT），建議分批建立安全庫存。"
        : "✅ 【價差充裕】目前 IPA 與上游丙酮維持健康加工利潤區間，可按正常週期採購。");
    spreadAnalysis = {
      spread_usd_mt: spUsd,
      spread_twd_kg: spTwd,
      alert_level: level,
      advice
    };
  }

  const { results: rawShipments } = await db.prepare(
    "SELECT * FROM shipment_tracking ORDER BY id ASC"
  ).all();

  const todayMs = Date.now();
  const shipments = (rawShipments || []).map(r => {
    let daysLeft = 99;
    if (r.eta && !r.eta.includes("待定")) {
      const dt = Date.parse(r.eta);
      if (!isNaN(dt)) daysLeft = Math.round((dt - todayMs) / 86400000);
    }
    return { ...r, days_left: daysLeft };
  });

  return {
    status: "ok",
    fx,
    dates: Array.from(datesSet).sort().slice(-90),
    cards,
    spread_analysis: spreadAnalysis,
    shipments
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json; charset=utf-8"
  };

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (path === "/api/ipa_schedule" && request.method === "GET") {
    const twNow = getTaiwanNow();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const resp = await fetch("https://ipa-pwa-app.pages.dev/api/data", {
        headers: { "Cache-Control": "no-cache" },
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const tankMap = {};
      for (const t of data.tanksList || []) {
        tankMap[t.id] = {
          name: t.name || t.id,
          plant_id: t.plantId || "",
          type: t.type || "SUPPLY"
        };
      }

      const days = {};
      const monthsSet = new Set();
      const grid = data.manualGridData || {};
      for (const [monthKey, tanksObj] of Object.entries(grid)) {
        if (!/^\d{4}-\d{2}$/.test(monthKey) || !tanksObj || typeof tanksObj !== "object") continue;
        const [yr, mo] = monthKey.split("-").map(Number);
        const maxDaysInMonth = new Date(yr, mo, 0).getDate();

        for (const [tankId, daysObj] of Object.entries(tanksObj)) {
          const meta = tankMap[tankId];
          if (meta && meta.type !== "SUPPLY") continue;
          if (!daysObj || typeof daysObj !== "object") continue;

          for (const [dayIdxStr, entry] of Object.entries(daysObj)) {
            const dayIdx = Number(dayIdxStr);
            if (!Number.isInteger(dayIdx) || dayIdx < 0) continue;
            const dayNum = dayIdx + 1;
            if (dayNum > maxDaysInMonth) continue;
            const mt = Number(entry && entry.in);
            if (!mt || isNaN(mt) || mt <= 0) continue;

            const dateStr = `${monthKey}-${String(dayNum).padStart(2, "0")}`;
            monthsSet.add(monthKey);
            if (!days[dateStr]) {
              days[dateStr] = { total_mt: 0, total_trucks: 0, by_tank: [] };
            }
            const trucks = Math.round(mt / 17.5);
            days[dateStr].total_mt = Number((days[dateStr].total_mt + mt).toFixed(2));
            days[dateStr].total_trucks = Math.round(days[dateStr].total_mt / 17.5);
            days[dateStr].by_tank.push({
              tank_id: tankId,
              tank_name: meta ? meta.name : tankId,
              plant_id: meta ? meta.plant_id : "",
              mt: Number(mt.toFixed(2)),
              trucks
            });
          }
        }
      }

      return new Response(
        JSON.stringify({
          status: "ok",
          source: "https://ipa-pwa-app.pages.dev/api/data",
          updated_at_tw: twNow.datetime,
          months: Array.from(monthsSet).sort(),
          days
        }),
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    } catch (err) {
      return new Response(
        JSON.stringify({
          status: "error",
          source: "https://ipa-pwa-app.pages.dev/api/data",
          updated_at_tw: twNow.datetime,
          message: err.message || String(err),
          months: [],
          days: {}
        }),
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
  }

  const fx = await fetchFxRates();
  if (!env.DB) {
    return new Response(JSON.stringify({ error: "D1 DB binding missing", fx }), { status: 500, headers: corsHeaders });
  }

  if (path === "/api/dashboard" && request.method === "GET") {
    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/scrape" && request.method === "POST") {
    const today = new Date().toISOString().slice(0, 10);
    const nowStr = new Date().toISOString().replace("T", " ").slice(0, 19);
    await env.DB.prepare(
      "INSERT OR REPLACE INTO fx_rates VALUES (?, ?, ?, ?, ?)"
    ).bind(today, fx.USD_TWD, fx.USD_CNY, fx.CNY_TWD, nowStr).run();

    for (const key of ["IPA_CFR", "IPA_CN", "ACETONE", "PROPYLENE"]) {
      const lastRow = await env.DB.prepare(
        "SELECT * FROM chemical_quotes WHERE chem_key=? ORDER BY record_date DESC LIMIT 1"
      ).bind(key).first();
      if (lastRow) {
        const conv = convertPrice(lastRow.raw_price, lastRow.raw_unit, fx);
        await env.DB.prepare(
          `INSERT OR REPLACE INTO chemical_quotes
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          today,
          lastRow.chem_key,
          lastRow.chem_name,
          lastRow.category,
          lastRow.raw_price,
          lastRow.raw_unit,
          conv.usd_mt,
          conv.twd_kg,
          fx.USD_TWD,
          lastRow.note,
          nowStr
        ).run();
      }
    }

    const payload = await buildDashboardPayload(env.DB, fx);
    payload.message = `✅ Cloudflare D1 已自動抓取今日 (${today}) 最新即期匯率 (1 USD = ${fx.USD_TWD} TWD) 並更新 IPA / 丙酮 / 丙烯雙單位行情！`;
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/quotes" && request.method === "POST") {
    const body = await request.json();
    const conv = convertPrice(body.raw_price, body.raw_unit, fx);
    const today = body.record_date || new Date().toISOString().slice(0, 10);
    const nameMap = {
      "IPA_CFR": ["異丙醇 IPA (東北亞 CFR 進口盤)", "主力標的"],
      "IPA_CN": ["異丙醇 IPA (華東現貨出廠)", "主力標的"],
      "ACETONE": ["丙酮 Acetone (上游原料)", "上游原料"],
      "PROPYLENE": ["丙烯 Propylene (上游原料)", "上游原料"]
    };
    const [chemName, category] = nameMap[body.chem_key] || [body.chem_name || body.chem_key, "主力標的"];
    await env.DB.prepare(
      `INSERT OR REPLACE INTO chemical_quotes
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      today,
      body.chem_key,
      chemName,
      category,
      Number(body.raw_price),
      body.raw_unit,
      conv.usd_mt,
      conv.twd_kg,
      fx.USD_TWD,
      body.note || "雲端D1報價登錄",
      new Date().toISOString().replace("T", " ").slice(0, 19)
    ).run();

    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/shipments" && request.method === "POST") {
    const body = await request.json();
    const twNow = getTaiwanNow();
    const onlineImo = await lookupImoOnline(body.vessel_name);
    const ident = identifyShipment(body.container_no, body.vessel_name, onlineImo);
    const conv = convertPrice(body.buy_price, body.buy_unit, fx);
    await env.DB.prepare(
      `INSERT OR REPLACE INTO shipment_tracking
       (order_no, container_no, prefix, carrier, box_type, vessel_name, voyage,
        chem_item, qty_mt, buy_price_usd_mt, buy_price_twd_kg, pol, pod, etd, eta,
        status, ais_url, carrier_url, twport_url, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      body.order_no || `PO-${ident.container_no.slice(-4)}`,
      ident.container_no,
      ident.prefix,
      ident.carrier,
      ident.box_type,
      ident.vessel_name,
      body.voyage || "最新航次",
      (body.chem_item && String(body.chem_item).trim()) ? String(body.chem_item).trim() : "IPA 異丙醇",
      Number(body.qty_mt || 175.0),
      conv.usd_mt,
      conv.twd_kg,
      body.pol || "韓國起運港",
      body.pod || "TAICHUNG 台中港",
      body.etd || twNow.date,
      body.eta || twNow.date,
      body.status || "航行中 (準點)",
      ident.ais_url,
      ident.carrier_url,
      ident.twport_url,
      body.note || "雲端D1船期追蹤",
      twNow.datetime
    ).run();

    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/live_port_status" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const targetCno = body.container_no || "";
    const { results: rows } = targetCno
      ? await env.DB.prepare("SELECT * FROM shipment_tracking WHERE container_no=?").bind(targetCno).all()
      : await env.DB.prepare("SELECT * FROM shipment_tracking").all();

    const portZhMap = {
      "KAOHSIUNG": "高雄港", "TAICHUNG": "台中港", "KEELUNG": "基隆港",
      "CHILUNG": "基隆港", "TAIPEI": "台北港", "ULSAN": "韓國蔚山港(LG起運港)",
      "BUSAN": "韓國釜山港", "PUSAN": "韓國釜山港", "SHANGHAI": "上海港", "NINGBO": "寧波港"
    };
    const toZh = (p) => {
      if (!p) return "海上航行";
      const up = p.toUpperCase();
      for (const [k, v] of Object.entries(portZhMap)) {
        if (up.includes(k)) return `${v} (${p.trim()})`;
      }
      return p.trim();
    };

    const buildNeutralAis = (imo) => ({
      imo,
      state: "INFO",
      live_summary: `🛰️ AIS 衛星節點暫時限流，請點「直達單船海圖」查看即時位置 (IMO:${imo})`
    });

    const twNow = getTaiwanNow();
    const resolvedImoByContainer = {};
    for (const r of rows || []) {
      let imo = resolveImo(r.vessel_name || "");
      if (!imo && r.vessel_name) {
        imo = await lookupImoOnline(r.vessel_name);
        if (imo) {
          const ident = identifyShipment(r.container_no, r.vessel_name, imo);
          await env.DB.prepare(
            "UPDATE shipment_tracking SET vessel_name=?, ais_url=?, updated_at=? WHERE container_no=?"
          ).bind(ident.vessel_name, ident.ais_url, twNow.datetime, r.container_no).run();
        }
      }
      if (imo) resolvedImoByContainer[r.container_no] = imo;
    }

    const uniqueImos = [...new Set(Object.values(resolvedImoByContainer).filter(Boolean))];
    const imoCache = {};

    await Promise.all(uniqueImos.map(async (imo) => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3200);
        const resp = await fetch(`https://www.vesselfinder.com/vessels/details/${imo}`, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const html = await resp.text();
        const mTb = html.match(/<p class="text2">([\s\S]*?)<\/p>/i);
        const rawText = mTb ? mTb[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
        const repM = rawText.match(/reported\s+([^.]+?)\s+by AIS/i);
        const repStr = repM ? repM[1].trim() : "即時";
        const spdM = rawText.match(/sailing at a speed of\s+([\d.]+\s*knots)/i);
        const spdStr = spdM ? spdM[1].replace("knots", "節") : "在港/低速";
        const arrM = rawText.match(/arrived at the port of\s+([^.]+?)\s+on\s+([A-Za-z]+\s+\d+,\s*[\d:]+(?:\s*UTC)?)/i);
        const enM = rawText.match(/en route to the port of\s+([^,]+(?:,\s*[^,]+)?)\s*,.*?expected to arrive there on\s+([A-Za-z]+\s+\d+,\s*[\d:]+)/i);

        if (arrM) {
          const pZh = toZh(arrM[1]);
          imoCache[imo] = {
            imo, state: "ARRIVED", port: pZh, eta_or_ata: arrM[2].trim(), speed: spdStr,
            live_summary: `⚓ 已靠泊【${pZh}】｜實際到港: ${arrM[2].trim()} (AIS更新: ${repStr})`
          };
        } else if (enM) {
          const pZh = toZh(enM[1]);
          imoCache[imo] = {
            imo, state: "EN_ROUTE", port: pZh, eta_or_ata: enM[2].trim(), speed: spdStr,
            live_summary: `🚢 航向【${pZh}】｜最新AIS預計到港(ETA): ${enM[2].trim()}｜航速: ${spdStr} (${repStr})`
          };
        } else {
          imoCache[imo] = buildNeutralAis(imo);
        }
      } catch (e) {
        imoCache[imo] = buildNeutralAis(imo);
      }
    }));

    let updatedCount = 0;
    const nowStr = twNow.datetime;
    for (const r of rows || []) {
      const etdMatch = `${r.etd || ""} ${r.pol || ""}`.match(/(202\d-\d{2}-\d{2})/);
      const etdIso = etdMatch ? etdMatch[1] : "";
      if (etdIso && etdIso > twNow.date) {
        const cleanNote = `⏳ 尚未開航 (預計 ${etdIso} 開航 ➔ ${r.eta || "待定"} 到港)，開航後自動追蹤本航次 AIS`;
        if (/最新AIS預計到港|實際到港|Nov\s+\d{1,2}/i.test(r.note || "")) {
          await env.DB.prepare(
            "UPDATE shipment_tracking SET note=?, updated_at=? WHERE container_no=?"
          ).bind(cleanNote, nowStr, r.container_no).run();
          updatedCount++;
        }
        continue;
      }

      const imo = resolvedImoByContainer[r.container_no] || resolveImo(r.vessel_name || "");
      const info = imo ? imoCache[imo] : null;
      if (info && info.live_summary) {
        await env.DB.prepare(
          "UPDATE shipment_tracking SET note=?, updated_at=? WHERE container_no=?"
        ).bind(info.live_summary, nowStr, r.container_no).run();
        updatedCount++;
      }
    }

    const payload = await buildDashboardPayload(env.DB, fx);
    payload.live_vessels = imoCache;
    payload.message = `⚡ 已免帳密完成全表 ${updatedCount} 批船期之即時港務靠泊與 AIS 到港時間 (ETA) 查詢！`;
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/shipments/update_vessel" && request.method === "POST") {
    const body = await request.json();
    const twNow = getTaiwanNow();
    const onlineImo = await lookupImoOnline(body.vessel_name);
    const ident = identifyShipment(body.container_no, body.vessel_name, onlineImo);
    await env.DB.prepare(
      "UPDATE shipment_tracking SET vessel_name=?, ais_url=?, updated_at=? WHERE container_no=?"
    ).bind(
      ident.vessel_name,
      ident.ais_url,
      twNow.datetime,
      body.container_no
    ).run();

    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/shipments/batch_sync" && request.method === "POST") {
    const body = await request.json();
    const list = body.shipments || [];
    const twNow = getTaiwanNow();
    if (list.length > 0) {
      if (body.mode !== "append") {
        await env.DB.prepare("DELETE FROM shipment_tracking").run();
      }
      const nowStr = twNow.datetime;
      for (const s of list) {
        await env.DB.prepare(
          `INSERT OR REPLACE INTO shipment_tracking
           (order_no, container_no, prefix, carrier, box_type, vessel_name, voyage,
            chem_item, qty_mt, buy_price_usd_mt, buy_price_twd_kg, pol, pod, etd, eta,
            status, ais_url, carrier_url, twport_url, note, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          s.order_no || "",
          s.container_no || s.order_no || "",
          (s.container_no || "").slice(0, 4),
          s.carrier || "",
          s.box_type || "ISO-Tank",
          s.vessel_name || "",
          s.voyage || "",
          s.chem_item || "IPA 異丙醇",
          Number(s.qty_mt || 175.0),
          Number(s.buy_price_usd_mt || 1020.0),
          Number(s.buy_price_twd_kg || 33.65),
          s.pol || "",
          s.pod || "TAICHUNG 台中港",
          s.etd || "",
          s.eta || "",
          s.status || "",
          s.ais_url || "https://www.vesselfinder.com/?p=TWTXG",
          s.carrier_url || "https://www.track-trace.com/container",
          s.twport_url || "https://tpnet.twport.com.tw/IFAWeb/Function/ShipTrk",
          s.note || "",
          nowStr
        ).run();
      }
    }
    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/shipments/mark_completed" && request.method === "POST") {
    const body = await request.json();
    const twNow = getTaiwanNow();
    await env.DB.prepare(
      "UPDATE shipment_tracking SET status=?, updated_at=? WHERE container_no=?"
    ).bind(
      body.status || "✅ 已完成入廠",
      twNow.datetime,
      body.container_no
    ).run();
    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  if (path === "/api/shipments/delete" && request.method === "POST") {
    const body = await request.json();
    await env.DB.prepare(
      "DELETE FROM shipment_tracking WHERE container_no=?"
    ).bind(body.container_no).run();

    const payload = await buildDashboardPayload(env.DB, fx);
    return new Response(JSON.stringify(payload), { headers: corsHeaders });
  }

  const payload = await buildDashboardPayload(env.DB, fx);
  return new Response(JSON.stringify(payload), { headers: corsHeaders });
}
