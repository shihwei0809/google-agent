export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json;charset=utf-8"
  };

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const payload = request.method === "POST"
      ? await request.json()
      : Object.fromEntries(url.searchParams);
    const { action, username } = payload;
    const pin = payload.password !== undefined ? payload.password : payload.pin;
    const db = env.DB;

    if (!db) {
      throw new Error("D1 資料庫 (DB) 尚未綁定，請檢查 Cloudflare Pages 設定");
    }

    // 0. 自助註冊新帳號（完全開放）
    if (action === "register") {
      const cleanUser = String(username || "").trim();
      const cleanPwd = String(pin || "").trim();
      validateUsernameFormat(cleanUser);
      validatePasswordFormat(cleanPwd);

      const exists = await db.prepare(
        "SELECT username FROM sk_users WHERE LOWER(username) = LOWER(?)"
      ).bind(cleanUser).first();
      if (exists) throw new Error("此使用者名稱已被註冊，請換一個名稱");

      const hashed = await hashPassword(cleanPwd);
      await db.batch([
        db.prepare("INSERT INTO sk_users (username, pin) VALUES (?, ?)").bind(cleanUser, hashed),
        db.prepare("INSERT INTO sk_summary (category, content, username) VALUES (?, ?, ?)")
          .bind("目前狀態", "新建立的個人保養空間！可按右上角「➕ 快速新增產品」拍照建檔，或到「💬 AI 諮詢」讓助理幫你規劃流程。", cleanUser)
      ]);

      const data = await loadUserData(db, cleanUser);
      return jsonResp({ success: true, username: cleanUser, data }, corsHeaders);
    }

    // 1. 登入並讀取個人資料
    if (action === "login") {
      if (!username || !pin) throw new Error("請輸入使用者名稱與密碼");
      const uname = await validateUser(db, username, pin);
      const data = await loadUserData(db, uname);
      return jsonResp({ success: true, username: uname, data }, corsHeaders);
    }

    // 2. 查詢資料庫防忘登記總表（公開唯讀摘要）
    if (action === "getRegistry") {
      const reg = await db.prepare(
        "SELECT system_code, system_name, table_name, description FROM _system_registry ORDER BY system_code, table_name"
      ).all();
      return jsonResp({ success: true, data: reg.results }, corsHeaders);
    }

    // 以下所有敏感操作均須驗證密碼
    const uname = await validateUser(db, username, pin);

    // 2.5 修改密碼
    if (action === "changePassword") {
      const newPwd = String(payload.newPassword || "").trim();
      validatePasswordFormat(newPwd);
      const hashed = await hashPassword(newPwd);
      await db.prepare(
        "UPDATE sk_users SET pin = ? WHERE LOWER(username) = LOWER(?)"
      ).bind(hashed, uname).run();
      return jsonResp({ success: true, data: { success: true, message: "密碼已更新成功" } }, corsHeaders);
    }

    // 3. 儲存勾選狀態
    if (action === "saveChecklist") {
      await db.prepare(
        "INSERT OR REPLACE INTO sk_checklist (username, step_key, value, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)"
      ).bind(uname, payload.key, payload.value ? 1 : 0).run();
      return jsonResp({ success: true, data: { success: true } }, corsHeaders);
    }

    // 4. 清除今日勾選
    if (action === "clearChecklist") {
      await db.prepare("DELETE FROM sk_checklist WHERE LOWER(username) = LOWER(?)").bind(uname).run();
      return jsonResp({ success: true, data: { success: true } }, corsHeaders);
    }

    // 5. 新增保養品（含照片縮圖 image_data）
    if (action === "addNewProduct") {
      const p = payload.productData || {};
      const productName = (p.Product || p.productName || "").trim();
      if (!productName) throw new Error("產品名稱不能為空");

      await db.batch([
        db.prepare("INSERT INTO sk_products (product, status, description, image_data, username) VALUES (?, ?, ?, ?, ?)")
          .bind(productName, p.Status || "適合", p.Description || "", p.ImageData || "", uname),
        db.prepare("INSERT INTO sk_instructions (product, dosage, usage_method, interval_time, attention, username) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(productName, p.Dosage || "", p.UsageMethod || "", p.Interval || "", p.Attention || "", uname)
      ]);

      return jsonResp({
        success: true,
        data: { success: true, message: `成功新增產品：${productName}` }
      }, corsHeaders);
    }

    // 6. 補傳 / 更新現有產品照片
    if (action === "updateProductImage") {
      const productName = (payload.productName || "").trim();
      const imageData = payload.imageData || "";
      if (!productName) throw new Error("缺少產品名稱");
      await db.prepare(
        "UPDATE sk_products SET image_data = ? WHERE LOWER(username) = LOWER(?) AND product = ?"
      ).bind(imageData, uname, productName).run();
      return jsonResp({ success: true, data: { success: true, message: `已更新「${productName}」照片` } }, corsHeaders);
    }

    // 7. 刪除保養品
    if (action === "deleteProduct") {
      const productName = (payload.productName || "").trim();
      if (!productName) throw new Error("缺少產品名稱");
      await db.batch([
        db.prepare("DELETE FROM sk_products WHERE LOWER(username)=LOWER(?) AND product=?").bind(uname, productName),
        db.prepare("DELETE FROM sk_instructions WHERE LOWER(username)=LOWER(?) AND product=?").bind(uname, productName)
      ]);
      return jsonResp({ success: true, data: { success: true, message: `已刪除：${productName}` } }, corsHeaders);
    }

    // 8. AI 拍照辨識保養品並自動填表
    if (action === "analyzeProductImage") {
      const dataUrl = payload.imageBase64 || "";
      if (!dataUrl) throw new Error("未提供圖片資料");

      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const mimeType = match ? match[1] : "image/jpeg";
      const base64Data = match ? match[2] : dataUrl;

      const [sum, prod, avoid] = await Promise.all([
        db.prepare("SELECT category, content FROM sk_summary WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
        db.prepare("SELECT product, status FROM sk_products WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
        db.prepare("SELECT do_not, reason FROM sk_avoid_rules").all()
      ]);

      const userCtx =
        "【用戶膚況】\n" + sum.results.map(r => `- ${r.category}: ${r.content}`).join("\n") +
        "\n【避雷規則】\n" + avoid.results.map(r => `- 不要:${r.do_not}(${r.reason})`).join("\n") +
        "\n【現有保養品】" + prod.results.map(r => r.product).join("、");

      const prompt = `請仔細辨識這張保養品照片上的品牌、產品名稱與成分/類型，並對照以下用戶膚況與避雷規則進行專業評估。
${userCtx}

請「只回傳純 JSON 物件」（不要包含 markdown 標記或任何多餘解釋文字），欄位固定如下：
{
  "Product": "品牌＋中文品名 (原文/英文名)",
  "Status": "從以下四選一：非常適合 / 適合 / 穩定後再用 / 目前不建議",
  "Description": "簡潔說明主要成分、功效，以及對該用戶膚況的評估理由（若與現有品重複請註明）",
  "Dosage": "建議單次用量（如：1～2滴管、半顆黃豆、兩指長）",
  "UsageMethod": "建議使用方式（如：手掌輕壓吸收、薄擦全臉）",
  "Interval": "使用頻率或與下一步驟間隔時間（如：30～60秒、一週2次）",
  "Attention": "注意事項與避雷提醒（如：乾燥刺痛時停用、避開眼周、勿與A醛同晚）"
}`;

      const visionResult = await callVisionAnalyze(env, mimeType, base64Data, prompt);
      return jsonResp({ success: true, data: visionResult.parsed, model: visionResult.model }, corsHeaders);
    }

    // 9. AI 諮詢（支援 Cloudflare Workers AI + Gemini 多階降級）
    if (action === "askGemini" || action === "askAi") {
      const question = (payload.question || "").trim();
      if (!question) throw new Error("問題不可為空");
      const engine = payload.engine || "deepseek-r1";

      const [sum, prod, avoid, rout] = await Promise.all([
        db.prepare("SELECT category, content FROM sk_summary WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
        db.prepare("SELECT product, status, description FROM sk_products WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
        db.prepare("SELECT do_not, reason, correct_way FROM sk_avoid_rules").all(),
        db.prepare("SELECT time_of_day, flow FROM sk_routines WHERE LOWER(username)=LOWER(?)").bind(uname).all()
      ]);

      let ctx = "【目前皮膚狀態與主力組合】\n" + sum.results.map(r => `- ${r.category}: ${r.content}`).join("\n");
      ctx += "\n\n【保養產品清單與適合度】\n" + prod.results.map(r => `- ${r.product} (${r.status}): ${r.description}`).join("\n");
      ctx += "\n\n【保養避雷規則】\n" + avoid.results.map(r => `- 不要: ${r.do_not} | 原因: ${r.reason} | 正確做法: ${r.correct_way}`).join("\n");
      ctx += "\n\n【早晚保養流程】\n" + rout.results.map(r => `- ${r.time_of_day}: ${r.flow}`).join("\n");

      const systemInstruction =
        "你是一位專業的個人皮膚保養顧問。請使用繁體中文，根據以下用戶保養資料庫親切、專業、精簡地回答問題。\n" +
        "當用戶皮膚紅腫、刺痛、脫皮時，務必依據避雷規則警告暫停酸類、A醛、高濃度維C，改以修護為主。\n" +
        "【新產品評估】：若用戶詢問資料庫外的新產品，請比對膚況與避雷規則，判定適合度（「非常適合」、「穩定後再用」、「目前不建議」）並說明原因。\n" +
        "【自動登錄】：若用戶明確要求「幫我新增」、「加到資料庫」，回覆最尾端必須附加：\n" +
        '[[ADD_PRODUCT_JSON: {"Product":"產品名稱","Status":"適合度","Description":"用途說明","Dosage":"用量","UsageMethod":"使用方法","Interval":"間隔","Attention":"注意事項"}]]\n\n' +
        `【當前使用者：${uname} 的保養品資料庫】\n${ctx}`;

      let reply = "";
      let usedModel = "";

      if (engine === "deepseek-r1" && env.AI) {
        const cfModels = [
          "@cf/qwen/qwq-32b",
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
          "@cf/google/gemma-3-12b-it",
          "@cf/meta/llama-3.1-8b-instruct-fast"
        ];
        let cfLastErr = "";
        for (const cfModel of cfModels) {
          try {
            const aiRes = await env.AI.run(cfModel, {
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: question }
              ],
              max_tokens: 1200,
              temperature: 0.6
            });
            let rawText = aiRes.response || aiRes.choices?.[0]?.message?.content || "";
            if (rawText) {
              reply = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || rawText;
              usedModel = `Cloudflare AI (${cfModel})`;
              break;
            }
          } catch (e) {
            cfLastErr = `${cfModel}: ${e.message}`;
          }
        }
        if (!reply) {
          const fallback = await callGeminiFallback(env.GEMINI_API_KEY, systemInstruction, question);
          reply = fallback.text + `\n\n_(Cloudflare AI 備援切換：${cfLastErr})_`;
          usedModel = fallback.model;
        }
      } else {
        const res = await callGeminiFallback(env.GEMINI_API_KEY, systemInstruction, question);
        reply = res.text;
        usedModel = res.model;
      }

      return jsonResp({ success: true, data: reply, model: usedModel }, corsHeaders);
    }

    // 10. AI 依用戶目前實際產品清單深度規劃早晚保養程序並寫入 D1
    if (action === "generateRoutines") {
      const [sum, prod, inst, avoid] = await Promise.all([
        db.prepare("SELECT category, content FROM sk_summary WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
        db.prepare("SELECT product as Product, status as Status, description as Description FROM sk_products WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
        db.prepare("SELECT product as Product, dosage as Dosage, usage_method as UsageMethod, interval_time as Interval, attention as Attention FROM sk_instructions WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
        db.prepare("SELECT do_not, reason, correct_way FROM sk_avoid_rules").all()
      ]);

      const { usable, advanced } = classifyProductsByStatus(prod.results);
      if (usable.length === 0) {
        const autoRoutines = buildRoutinesFromProducts(prod.results, inst.results);
        return jsonResp({
          success: true,
          data: { routines: autoRoutines, routineSource: "auto", model: "rule-engine (empty)" }
        }, corsHeaders);
      }

      const instMap = {};
      inst.results.forEach(r => { instMap[String(r.Product || "").trim().toLowerCase()] = r; });

      const usableDesc = usable.map(p => {
        const info = instMap[String(p.Product || "").trim().toLowerCase()];
        const extra = info ? ` | 用法:${info.UsageMethod || ""} | 間隔:${info.Interval || ""} | 注意:${info.Attention || ""}` : "";
        return `- ${p.Product} [${p.Status}]: ${p.Description || ""}${extra}`;
      }).join("\n");

      const advDesc = advanced.length
        ? advanced.map(p => `- ${p.Product} [${p.Status}]: ${p.Description || ""}`).join("\n")
        : "（無）";

      const prompt = `請根據以下使用者「實際擁有且可用」的保養品清單、膚況與避雷規則，規劃最安全有效的保養步驟流程。

【嚴格規則】
1. **只能使用「實際擁有且可用產品」清單中出現的產品名稱**，絕對不可憑空捏造或混入清單外（例如雅漾、SD、CeraVe 等若不在清單內就絕不能出現）。
2. 若清單中沒有洗面乳，早上可用「清水或溫和洗臉」、晚上可用「溫和洗臉」。
3. 步驟請依「清潔 → 噴霧/化妝水 → 精華 → 乳液/乳霜 → 防曬（僅早上）」排序，以「 → 」串接。
4. 「乾燥急救」只能從可用產品中挑選溫和修護品，開頭固定為「停用功效型產品」。
5. 只回傳純 JSON 物件（不要 markdown 標記），格式固定：
{
  "routines": [
    { "TimeOfDay": "早上", "Flow": "..." },
    { "TimeOfDay": "晚上", "Flow": "..." },
    { "TimeOfDay": "乾燥急救", "Flow": "..." }
  ]
}

【用戶膚況】
${sum.results.map(r => `- ${r.category}: ${r.content}`).join("\n") || "無特別註記"}

【實際擁有且可用產品】
${usableDesc}

【進階／穩定後再用產品（勿放入日常與急救）】
${advDesc}

【避雷規則】
${avoid.results.map(r => `- 不要:${r.do_not}（${r.reason}）→ ${r.correct_way}`).join("\n")}`;

      const aiRes = await runTextJsonTask(env, prompt);
      const parsedRoutines = Array.isArray(aiRes.parsed?.routines) ? aiRes.parsed.routines : [];
      if (parsedRoutines.length === 0) {
        throw new Error("AI 未回傳有效的 routines 陣列");
      }

      const finalRoutines = parsedRoutines
        .filter(r => r && r.TimeOfDay && r.Flow)
        .map(r => ({ TimeOfDay: String(r.TimeOfDay).trim(), Flow: String(r.Flow).trim() }));

      if (advanced.length > 0 && !finalRoutines.some(r => r.TimeOfDay.includes("進階"))) {
        finalRoutines.push({
          TimeOfDay: "進階／穩定後",
          Flow: advanced.map(p => `${p.Product}（${p.Status}）`).join("、")
        });
      }

      const fp = computeProductsFingerprint(prod.results);
      const metaKey = `routines_meta:${uname.toLowerCase()}`;
      const stmts = [
        db.prepare("DELETE FROM sk_routines WHERE LOWER(username)=LOWER(?)").bind(uname),
        ...finalRoutines.map(r =>
          db.prepare("INSERT INTO sk_routines (time_of_day, flow, username) VALUES (?, ?, ?)")
            .bind(r.TimeOfDay, r.Flow, uname)
        ),
        db.prepare("INSERT OR REPLACE INTO sk_config (config_key, config_val) VALUES (?, ?)")
          .bind(metaKey, `ai:${fp}`)
      ];
      await db.batch(stmts);

      return jsonResp({
        success: true,
        data: { routines: finalRoutines, routineSource: "ai", model: aiRes.model }
      }, corsHeaders);
    }

    throw new Error(`未定義的操作類型: ${action}`);
  } catch (err) {
    return jsonResp({ success: false, error: err.message || String(err) }, corsHeaders, 400);
  }
}

function jsonResp(obj, headers, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers });
}

function validateUsernameFormat(username) {
  if (!username || username.length < 2 || username.length > 32) {
    throw new Error("使用者名稱長度需為 2～32 字元");
  }
  if (!/^[a-zA-Z0-9_\u4e00-\u9fff.-]+$/.test(username)) {
    throw new Error("使用者名稱僅支援中英文、數字與 _ . -");
  }
}

function validatePasswordFormat(password) {
  if (!password || password.length < 4 || password.length > 64) {
    throw new Error("密碼長度需為 4～64 字元");
  }
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function hashPassword(password, saltBytes = null, iterations = 10000) {
  const salt = saltBytes || crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$${iterations}$${toHex(salt)}$${toHex(bits)}`;
}

async function verifyPassword(password, stored) {
  if (!stored) return { ok: false, needsUpgrade: false };
  if (stored.startsWith("pbkdf2$")) {
    const parts = stored.split("$");
    if (parts.length !== 4) return { ok: false, needsUpgrade: false };
    const iterations = parseInt(parts[1], 10);
    const salt = fromHex(parts[2]);
    const expected = parts[3];
    const computed = await hashPassword(password, salt, iterations);
    const computedHash = computed.split("$")[3];
    if (computedHash.length !== expected.length) return { ok: false, needsUpgrade: false };
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ computedHash.charCodeAt(i);
    }
    return { ok: diff === 0, needsUpgrade: false };
  }
  return { ok: stored === password, needsUpgrade: stored === password };
}

async function loadUserData(db, uname) {
  const metaKey = `routines_meta:${uname.toLowerCase()}`;
  const [summary, products, instructions, routines, sunscreens, avoidRules, dupes, checklist, routineMeta] = await Promise.all([
    db.prepare("SELECT id, category as Category, content as Content FROM sk_summary WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
    db.prepare("SELECT id, product as Product, status as Status, description as Description, COALESCE(image_data, '') as ImageData FROM sk_products WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
    db.prepare("SELECT id, product as Product, dosage as Dosage, usage_method as UsageMethod, interval_time as Interval, attention as Attention FROM sk_instructions WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
    db.prepare("SELECT id, time_of_day as TimeOfDay, flow as Flow FROM sk_routines WHERE LOWER(username)=LOWER(?) ORDER BY id").bind(uname).all(),
    db.prepare("SELECT id, rank as Rank, product as Product, score as Score, position as Position, recommendation as Recommendation FROM sk_sunscreens ORDER BY id").all(),
    db.prepare("SELECT id, do_not as DoNot, reason as Reason, correct_way as CorrectWay FROM sk_avoid_rules ORDER BY id").all(),
    db.prepare("SELECT id, original_product as OriginalProduct, dupe_product as DupeProduct, category as Category FROM sk_dupes ORDER BY id").all(),
    db.prepare("SELECT step_key, value FROM sk_checklist WHERE LOWER(username)=LOWER(?)").bind(uname).all(),
    db.prepare("SELECT config_val FROM sk_config WHERE config_key = ?").bind(metaKey).first()
  ]);

  const checklistMap = {};
  checklist.results.forEach(r => { checklistMap[r.step_key] = (r.value === 1); });

  const fp = computeProductsFingerprint(products.results);
  const hasMatchingAiRoutines = Boolean(
    routineMeta &&
    routineMeta.config_val === `ai:${fp}` &&
    routines.results.length > 0
  );
  const resolvedRoutines = hasMatchingAiRoutines
    ? routines.results
    : buildRoutinesFromProducts(products.results, instructions.results);
  const { usable } = classifyProductsByStatus(products.results);

  return {
    summary: summary.results,
    products: products.results,
    instructions: instructions.results,
    routines: resolvedRoutines,
    routineSource: hasMatchingAiRoutines ? "ai" : "auto",
    usableProductCount: usable.length,
    sunscreens: sunscreens.results,
    avoidRules: avoidRules.results,
    dupes: dupes.results,
    checklistState: checklistMap
  };
}

async function validateUser(db, username, pin) {
  if (!username || !pin) throw new Error("認證失敗：未提供帳號或密碼");
  const user = await db.prepare(
    "SELECT username, pin FROM sk_users WHERE LOWER(username) = LOWER(?)"
  ).bind(String(username).trim()).first();
  if (!user) throw new Error("帳號或密碼錯誤");

  const check = await verifyPassword(String(pin).trim(), user.pin);
  if (!check.ok) throw new Error("帳號或密碼錯誤");

  // 舊明碼帳號於首次驗證通過時無痛升級為 PBKDF2 雜湊
  if (check.needsUpgrade) {
    try {
      const upgraded = await hashPassword(String(pin).trim());
      await db.prepare("UPDATE sk_users SET pin = ? WHERE username = ?")
        .bind(upgraded, user.username).run();
    } catch (_) {}
  }
  return user.username;
}

function extractJsonObject(text) {
  const cleaned = String(text || "").replace(/```json/gi, "").replace(/```/g, "").trim();
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("AI 回傳格式非 JSON：" + cleaned.slice(0, 120));
  return JSON.parse(m[0]);
}

async function callVisionAnalyze(env, mimeType, base64Data, prompt) {
  let lastError = "";
  const dataUrl = `data:${mimeType};base64,${base64Data}`;

  // 1. 優先使用 Cloudflare Workers AI 多模態視覺模型（原生內網直連、免受 HKG 區域封鎖、秒級回應）
  if (env.AI) {
    const cfVisionModels = [
      "@cf/meta/llama-4-scout-17b-16e-instruct",
      "@cf/google/gemma-3-12b-it"
    ];
    for (const cfModel of cfVisionModels) {
      try {
        const cfRes = await env.AI.run(cfModel, {
          messages: [{
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } }
            ]
          }],
          max_tokens: 900,
          temperature: 0.2
        });
        const text = cfRes.response || cfRes.choices?.[0]?.message?.content || "";
        if (text) {
          return { parsed: extractJsonObject(text), model: `Cloudflare Vision (${cfModel})` };
        }
      } catch (e) {
        lastError += `${cfModel}: ${e.message} | `;
      }
    }
  }

  // 2. 備援：Google Gemini Flash Vision 多階降級（5s 快速超時防卡死）
  if (env.GEMINI_API_KEY) {
    const models = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-1.5-flash"];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(5000),
            body: JSON.stringify({
              contents: [{
                role: "user",
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType, data: base64Data } }
                ]
              }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 900,
                responseMimeType: "application/json"
              }
            })
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return { parsed: extractJsonObject(text), model: `Gemini Vision (${model})` };
          }
        } else {
          const errBody = await res.text();
          lastError += `${model} (${res.status}): ${errBody.slice(0, 120)} | `;
        }
      } catch (e) {
        lastError += `${model}: ${e.message} | `;
      }
    }
  }

  throw new Error("圖片辨識失敗：" + (lastError || "無可用的視覺模型"));
}

async function callGeminiFallback(apiKey, systemInstruction, userQuestion) {
  if (!apiKey) {
    return {
      text: "⚠️ 系統尚未設定 GEMINI_API_KEY，建議切換上方引擎使用免費的 Cloudflare Workers AI。",
      model: "none"
    };
  }
  const models = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-1.5-flash"];
  let lastError = "";

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: userQuestion }] }],
            systemInstruction: { parts: [{ text: systemInstruction }] },
            generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
          })
        }
      );
      if (res.ok) {
        const json = await res.json();
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { text, model };
      } else {
        const errBody = await res.text();
        lastError = `${model} (${res.status}): ${errBody.slice(0, 150)}`;
      }
    } catch (e) {
      lastError = `${model}: ${e.message}`;
    }
  }
  return { text: `❌ 所有 Gemini 模型均呼叫失敗。最後錯誤：${lastError}`, model: "error" };
}

function computeProductsFingerprint(products) {
  return (products || [])
    .map(p => `${String(p.Product || p.product || "").trim()}|${String(p.Status || p.status || "").trim()}`)
    .sort()
    .join(";");
}

function classifyProductsByStatus(products) {
  const usable = [];
  const advanced = [];
  for (const p of (products || [])) {
    const name = String(p.Product || p.product || "").trim();
    const status = String(p.Status || p.status || "").trim();
    if (!name) continue;
    if (/未購買|停用|目前不建議|不建議/.test(status)) continue;
    if (/穩定後|少用|14天後|後期|白瓶後|最後再用/.test(status)) {
      advanced.push({ Product: name, Status: status, Description: p.Description || p.description || "" });
    } else {
      usable.push({ Product: name, Status: status, Description: p.Description || p.description || "" });
    }
  }
  return { usable, advanced };
}

function detectProductLayer(text) {
  if (/防曬|SPF|PA\+|隔離|素顏霜/i.test(text)) return "sunscreen";
  if (/(洗臉|洗面|潔顏|潔膚|慕斯)/.test(text) && !/洗面膜|泥膜/.test(text)) return "cleanser";
  if (/噴霧|活泉水|化妝水|機能水|爽膚水|精露/.test(text)) return "mist_toner";
  if (/神經醯胺|舒緩|修護精華|B5精華|積雪草|菸鹼醯胺/i.test(text)) return "serum_soothe";
  if (/玻尿酸|透明質酸|保濕精華/.test(text)) return "serum_hydrate";
  if (/精華|安瓶|原液|維C|維他命C|亮白|淡斑|A醛|A醇|視黃醇|水楊酸|杏仁酸|果酸|壬二酸/i.test(text)) return "serum_other";
  if (/乳霜|能量霜|面霜|乳液|凝乳|凝凍|水凝霜|CeraVe|B5\+|修護霜/i.test(text)) return "cream";
  return "other";
}

function buildRoutinesFromProducts(products, instructions = []) {
  const { usable, advanced } = classifyProductsByStatus(products);
  const advRow = advanced.length > 0
    ? [{ TimeOfDay: "進階／穩定後", Flow: advanced.map(p => `${p.Product}（${p.Status}）`).join("、") }]
    : [];

  if (usable.length === 0) {
    return [
      { TimeOfDay: "早上", Flow: "尚未建立可用保養品，請點右上角「➕ 快速新增產品」建立您的產品清單" },
      { TimeOfDay: "晚上", Flow: "尚未建立可用保養品，請點右上角「➕ 快速新增產品」建立您的產品清單" },
      { TimeOfDay: "乾燥急救", Flow: "停用功效型產品 → 清水洗臉與基礎保濕（請先新增您的修護產品）" },
      ...advRow
    ];
  }

  const instMap = {};
  (instructions || []).forEach(r => {
    const key = String(r.Product || r.product || "").trim().toLowerCase();
    if (key) instMap[key] = r;
  });

  const layerOrder = ["cleanser", "mist_toner", "serum_soothe", "serum_hydrate", "serum_other", "cream", "sunscreen", "other"];
  const morningBuckets = Object.fromEntries(layerOrder.map(k => [k, []]));
  const nightBuckets = Object.fromEntries(layerOrder.map(k => [k, []]));
  const rescueBuckets = { mist_toner: [], serum_soothe: [], serum_hydrate: [], cream: [], other: [] };

  for (const p of usable) {
    const info = instMap[p.Product.toLowerCase()] || {};
    const combined = `${p.Product} ${p.Description} ${info.UsageMethod || info.usage_method || ""} ${info.Attention || info.attention || ""}`;
    const layer = detectProductLayer(combined);

    const nightOnly = /A醛|A醇|視黃醇|晚上用|夜間|每晚|水楊酸|杏仁酸|果酸|壬二酸/i.test(combined);
    const morningOnly = layer === "sunscreen" || /日間|出門前|白天用/.test(combined);

    if (!nightOnly) morningBuckets[layer].push(p.Product);
    if (!morningOnly) nightBuckets[layer].push(p.Product);

    const isIrritating = /A醛|A醇|視黃醇|水楊酸|杏仁酸|果酸|壬二酸|酸類|維C|維他命C|穀胱甘肽|亮白|淡斑|泥膜|去角質|控油|防曬|SPF|素顏霜/i.test(combined);
    if (!isIrritating && layer !== "sunscreen" && layer !== "cleanser") {
      if (rescueBuckets[layer]) rescueBuckets[layer].push(p.Product);
      else rescueBuckets.other.push(p.Product);
    }
  }

  const formatFlow = (buckets, defaultCleanser) => {
    const steps = [];
    steps.push(buckets.cleanser.length ? buckets.cleanser.join(" 或 ") : defaultCleanser);
    for (const k of ["mist_toner", "serum_soothe", "serum_hydrate", "serum_other", "cream", "sunscreen", "other"]) {
      if (buckets[k].length) steps.push(buckets[k].join(" 或 "));
    }
    return steps.join(" → ");
  };

  const rescueSteps = ["停用功效型產品"];
  for (const k of ["mist_toner", "serum_soothe", "serum_hydrate", "cream", "other"]) {
    if (rescueBuckets[k].length) rescueSteps.push(rescueBuckets[k].join(" 或 "));
  }
  if (rescueSteps.length === 1) {
    rescueSteps.push("清水洗臉與基礎鎖水保濕");
  }

  return [
    { TimeOfDay: "早上", Flow: formatFlow(morningBuckets, "清水/溫和洗臉") },
    { TimeOfDay: "晚上", Flow: formatFlow(nightBuckets, "溫和洗臉") },
    { TimeOfDay: "乾燥急救", Flow: rescueSteps.join(" → ") },
    ...advRow
  ];
}

async function runTextJsonTask(env, prompt) {
  let lastError = "";
  if (env.AI) {
    const cfModels = [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/google/gemma-3-12b-it",
      "@cf/meta/llama-3.1-8b-instruct-fast"
    ];
    for (const cfModel of cfModels) {
      try {
        const aiRes = await env.AI.run(cfModel, {
          messages: [{ role: "user", content: prompt }],
          max_tokens: 1000,
          temperature: 0.2
        });
        const text = aiRes.response || aiRes.choices?.[0]?.message?.content || "";
        if (text) {
          return { parsed: extractJsonObject(text), model: `Cloudflare AI (${cfModel})` };
        }
      } catch (e) {
        lastError += `${cfModel}: ${e.message} | `;
      }
    }
  }

  if (env.GEMINI_API_KEY) {
    const fb = await callGeminiFallback(env.GEMINI_API_KEY, "你是專業皮膚保養顧問，請只回傳合法 JSON。", prompt);
    if (fb.model !== "error" && fb.model !== "none") {
      return { parsed: extractJsonObject(fb.text), model: `Gemini (${fb.model})` };
    }
    lastError += fb.text;
  }

  throw new Error("AI 規劃失敗：" + (lastError || "無可用模型"));
}
