// functions/api/materials.js
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const filename = url.searchParams.get("file");

  try {
    // 1. 如果有帶檔名參數，讀取單一教材內容
    if (filename) {
      if (!env.BUCKET) {
        return new Response(JSON.stringify({ error: "R2 儲存庫未正確綁定" }), { status: 500 });
      }

      const obj = await env.BUCKET.get(filename);
      if (!obj) {
        // 若 R2 查無此檔，嘗試自 D1 備援查詢
        if (env.DB) {
          const row = await env.DB.prepare("SELECT content FROM materials WHERE filename = ?").bind(filename).first();
          if (row && row.content) {
            return Response.json({ content: row.content });
          }
        }
        return new Response(JSON.stringify({ error: "找不到該教材檔案" }), { status: 404 });
      }

      const text = await obj.text();
      return Response.json({ content: text });
    }

    // 2. 沒帶參數，列出所有教材清單 (雙向合併 D1 與 R2，檔名去重)
    const fileSet = new Set();
    const list = [];

    // 先讀取 D1 結構化資料
    if (env.DB) {
      try {
        const { results } = await env.DB.prepare(
          "SELECT filename, title, category, sort_order FROM materials ORDER BY sort_order ASC, id ASC"
        ).all();
        if (results) {
          results.forEach(r => {
            if (r.filename && !fileSet.has(r.filename)) {
              fileSet.add(r.filename);
              list.push(r.filename);
            }
          });
        }
      } catch (dbErr) {
        console.warn("D1 query failed:", dbErr);
      }
    }

    // 再合併 R2 Bucket 內所有 .md / .txt 檔案
    if (env.BUCKET) {
      try {
        const listed = await env.BUCKET.list({ prefix: "" });
        if (listed && listed.objects) {
          listed.objects.forEach(o => {
            if ((o.key.endsWith(".md") || o.key.endsWith(".txt")) && !fileSet.has(o.key)) {
              fileSet.add(o.key);
              list.push(o.key);
            }
          });
        }
      } catch (r2Err) {
        console.warn("R2 list failed:", r2Err);
      }
    }

    return Response.json({ materials: list });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let filename = "";
    let content = "";

    if (contentType.includes("application/json")) {
      const body = await request.json();
      filename = body.filename;
      content = body.content || "";
    } else {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!file) return new Response(JSON.stringify({ error: "未提供檔案" }), { status: 400 });
      filename = file.name;
      content = await file.text();
    }

    if (!filename) return new Response(JSON.stringify({ error: "缺少檔名" }), { status: 400 });

    // 存入 R2
    if (env.BUCKET) {
      await env.BUCKET.put(filename, content, {
        httpMetadata: { contentType: "text/markdown; charset=utf-8" }
      });
    }

    // 同步更新至 D1
    if (env.DB) {
      const title = filename.replace(/\.(md|txt)$/i, "");
      await env.DB.prepare(`
        INSERT INTO materials (filename, title, content, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(filename) DO UPDATE SET
          content = excluded.content,
          updated_at = CURRENT_TIMESTAMP
      `).bind(filename, title, content).run();
    }

    return Response.json({ message: "教材已成功儲存至雲端", filename });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const url = new URL(request.url);
    const filename = url.searchParams.get("file");
    if (!filename) return new Response(JSON.stringify({ error: "缺少檔名參數" }), { status: 400 });

    if (env.BUCKET) {
      await env.BUCKET.delete(filename);
    }

    if (env.DB) {
      await env.DB.prepare("DELETE FROM materials WHERE filename = ?").bind(filename).run();
    }

    return Response.json({ message: "教材已成功刪除" });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
