// functions/api/convert_sop.js - 上傳 SOP 透過動態最新 Gemini Flash 模型進行多模態深度提煉與教材生成
import { getApiKeys, getLatestTextModels, invalidateModelCache } from "../_lib/gemini_models.js";

function sanitizeMermaidCode(raw) {
  return String(raw || "")
    .split("\n")
    .map((line) => {
      if (/^\s*(graph|flowchart|subgraph|end|style|classDef|class|click|linkStyle|direction|%%)\b/i.test(line)) {
        return line;
      }
      return line
        .replace(/(\b[A-Za-z0-9_]+)\[([^"\[\]\n]+)\]/g, (full, id, label) => {
          if (
            label.startsWith("[") ||
            (label.startsWith("(") && label.endsWith(")")) ||
            (label.startsWith("/") && label.endsWith("/")) ||
            (label.startsWith("\\") && label.endsWith("\\"))
          ) {
            return full;
          }
          const safe = label.replace(/"/g, "&quot;");
          return `${id}["${safe}"]`;
        })
        .replace(/(\b[A-Za-z0-9_]+)\{([^"\{\}\n]+)\}/g, (full, id, label) => {
          if (label.startsWith("{")) {
            return full;
          }
          const safe = label.replace(/"/g, "&quot;");
          return `${id}{"${safe}"}`;
        });
    })
    .join("\n");
}

function sanitizeMermaidBlocksInMarkdown(md) {
  return String(md || "").replace(/```mermaid\s*\n([\s\S]*?)```/gi, (_, block) => {
    return "```mermaid\n" + sanitizeMermaidCode(block).trimEnd() + "\n```";
  });
}

export async function onRequestPost({ request, env }) {
  try {
    // 優先使用使用者自訂金鑰 (X-User-Gemini-Key)，未填則自動使用系統預設 GEMINI_API_KEY
    const apiKeys = getApiKeys(env, request);
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({ error: "系統未設定 GEMINI_API_KEY 環境變數，請至 Cloudflare Pages 後台配置" }), { status: 500 });
    }

    const contentType = request.headers.get("content-type") || "";
    let originalFilename = "";
    let title = "";
    let customInstruction = "";
    let extractedText = "";
    let inlineFile = null; // { mime_type, data }
    let uploadedImages = [];

    if (contentType.includes("application/json")) {
      const body = await request.json();
      originalFilename = body.filename || "未命名SOP";
      title = body.title || originalFilename.replace(/\.[^/.]+$/, "");
      customInstruction = body.instruction || "";
      extractedText = body.extracted_text || body.content || "";
      if (body.inline_data) {
        inlineFile = body.inline_data;
      }
      if (Array.isArray(body.uploaded_images)) {
        uploadedImages = body.uploaded_images
          .filter((img) => img && (img.url || img.filename))
          .map((img, idx) => {
            const fname = img.filename || "";
            const url = img.url || `/api/materials_static/${encodeURIComponent(fname)}`;
            return { page: img.page || idx + 1, filename: fname, url };
          });
      }
    } else {
      const formData = await request.formData();
      const file = formData.get("file");
      originalFilename = formData.get("filename") || (file ? file.name : "未命名SOP");
      title = formData.get("title") || originalFilename.replace(/\.[^/.]+$/, "");
      customInstruction = formData.get("instruction") || "";
      extractedText = formData.get("extracted_text") || "";

      if (file && !extractedText) {
        const fileExt = originalFilename.split(".").pop().toLowerCase();
        const arrayBuf = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);

        // 文字檔直接讀取
        if (fileExt === "txt" || fileExt === "md" || fileExt === "csv") {
          extractedText = new TextDecoder("utf-8").decode(bytes);
        } 
        // PDF 或圖片直接透過 Base64 傳給 Gemini 多模態原生引擎
        else if (fileExt === "pdf" || ["png", "jpg", "jpeg", "webp", "gif"].includes(fileExt)) {
          let binaryStr = "";
          const chunkSize = 8192;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binaryStr += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
          }
          const base64Data = btoa(binaryStr);
          const mimeMap = {
            pdf: "application/pdf",
            png: "image/png",
            jpg: "image/jpeg",
            jpeg: "image/jpeg",
            webp: "image/webp",
            gif: "image/gif"
          };
          inlineFile = {
            mime_type: mimeMap[fileExt] || "application/pdf",
            data: base64Data
          };
        }
      }
    }

    if (!extractedText && !inlineFile) {
      return new Response(JSON.stringify({ error: "未偵測到任何可解析的文字或文件內容" }), { status: 400 });
    }

    // 構建專業 SOP 提煉 Prompt
    const systemPrompt = `你是一個專業的企業教育訓練教材撰寫專家與 SOP 首席架構師。
請仔細閱讀並深入分析這份 SOP / 操作手冊文件。將原本繁複或瑣碎的內容，重新排版並提煉昇華為一份給基層員工或新人閱讀的高品質繁體中文 Markdown 圖文教學教材。

【輸出內容嚴格規範】：
# ${title}

## 💡 教材核心重點 (Key Takeaways)
提煉出這份作業程序中最關鍵的 3~5 個核心重點、安全注意事項或防呆法則（使用 Emoji 與清單條列）。

## 🖼️ 系統流程圖
請根據操作邏輯與前後順序，使用 Mermaid 語法繪製一段精簡直觀的流程圖 (必須為 \`\`\`mermaid \\n graph TD \\n ... \\n \`\`\`)。節點文字請簡短明瞭，**所有節點文字一律使用雙引號包覆**（例：\`A["步驟名稱 (補充)"]\`、\`B{"是否確認？"}\`），嚴禁在未加雙引號的節點內使用半形括號 \`()\`。

## 📖 步驟解析
將作業流程分步驟章節條列（如 ### 步驟一：...、### 步驟二：...）。
每個步驟必須清晰標註：
- 📌 **操作要點**：點擊位置、選單路徑、按鈕名稱
- 📝 **欄位輸入與說明**：必要填寫項與注意事項
- 🔍 **查核標準與防呆**：如何確認輸入正確

## ⚠️ 異常狀況與應變措施
整理現場可能遇到的 2~3 個常見異常狀況、原因與即時排除步驟表格。

## 📝 隨堂理解測驗 (自測題)
提供 2~3 題單選題或是非題，附上正確答案與解析，供學員課後自測。
${customInstruction ? `\n【使用者特別強化要求】：\n${customInstruction}\n` : ""}

${uploadedImages.length > 0 ? `【已上傳至雲端 R2 的真實操作截圖清單（共 ${uploadedImages.length} 張，請務必直接使用以下精確網址）】：
${uploadedImages.map((img) => `- 第 ${img.page} 頁：\`![第 ${img.page} 頁操作畫面](${img.url})\``).join("\n")}
` : ""}
【重要：真實操作畫面截圖嵌入與保留鐵律】：
原始文件中已由系統精準提取並上傳所有真實操作截圖，格式嚴格為：
\`![圖片說明描述](/api/materials_static/完整檔名.jpg)\` 或 \`![圖片說明描述](完整檔名.png)\`

【嚴格禁止違規行為，違者視為嚴重解析錯誤】：
❌ 絕對不可把括號 () 內的網址或檔名替換成「操作畫面」、「圖 1」、「文字說明」或「含空格之非檔名字串」！例如絕對嚴格禁止輸出 \`![操作畫面](操作畫面)\`、\`![說明](圖 1 說明)\` 或 \`![說明](圖 1)\`！
❌ 括號 () 內必須 100% 嚴格填寫上方清單或原文中提供的真實網址或檔案名稱（必須含 .png / .jpg / .jpeg / .webp 副檔名），絕對不可擅自更動！
✅ 請務必將每一個真實截圖標籤，精確且完整地安插在對應操作步驟下方，絕不可刪除或遺漏，讓學員能圖文對照操作學習！

【語言與格式要求】：
- 務必使用標準繁體中文（台灣業界習慣用語，如：欄位、設定、資料庫、專案、資訊）。
- 直接輸出 Markdown 內文，不要在最外層額外包覆 \`\`\`markdown 程式碼塊。`;

    // 動態向 Google 抓取最新可用 Gemini 模型清單並自動順序向下備援降級
    const { models, listError } = await getLatestTextModels(apiKeys);
    let generatedMarkdown = "";
    let usedModel = models[0];
    let lastError = listError || null;

    const parts = [];
    if (inlineFile) {
      parts.push({
        inline_data: {
          mime_type: inlineFile.mime_type,
          data: inlineFile.data
        }
      });
    }
    if (extractedText) {
      parts.push({
        text: `【待分析的 SOP 原始文件內容】：\n${extractedText.slice(0, 100000)}`
      });
    }
    parts.push({ text: systemPrompt });

    outerModelLoop:
    for (const model of models) {
      for (const key of apiKeys) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
          const res = await fetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": key
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts }],
              generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 8192
              }
            }),
            signal: AbortSignal.timeout(45000)
          });

          if (res.ok) {
            const resJson = await res.json();
            generatedMarkdown = resJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
            if (generatedMarkdown) {
              usedModel = model;
              break outerModelLoop;
            }
          } else {
            const errText = await res.text();
            lastError = `${model} (Key ...${key.slice(-6)}) HTTP ${res.status}: ${errText.slice(0, 260)}`;
            console.warn(`[Key Rotation] ${lastError}, 自動切換下一組金鑰重試...`);
            if (res.status === 404) {
              invalidateModelCache();
              break;
            }
            if (res.status === 503) {
              break;
            }
          }
        } catch (e) {
          lastError = `${model} 呼叫異常: ${e.message}`;
        }
      }
    }

    if (!generatedMarkdown) {
      return new Response(
        JSON.stringify({
          error: `Gemini AI 分析失敗（已嘗試動態模型：${models.join(", ")}）。最後錯誤：${lastError || "未知錯誤"}`
        }),
        { status: 502, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    // 移除最外層可能被 AI 自動包上的 ```markdown ... ```
    generatedMarkdown = generatedMarkdown.replace(/^```markdown\s*/i, "").replace(/```\s*$/i, "").trim();

    // 檔名設定
    const cleanTitle = title.replace(/\.(md|txt)$/i, "").trim() || "未命名SOP";
    const finalFilename = `${cleanTitle}.md`;
    const safeTitle = cleanTitle.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]/g, '_');

    // 自動強化正規化圖片連結，並以已上傳清單作為 100% 不掉圖防呆保底
    const isRealImageTarget = (src) => /\.(png|jpe?g|gif|webp|svg)($|\?)/i.test(String(src || "").trim());
    let fallbackImgCursor = 0;

    generatedMarkdown = generatedMarkdown.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match, alt, target) => {
      const t = target.trim();
      const label = (alt || "").trim() || "操作畫面";

      // 1. 若已是合法圖檔副檔名，確保路徑包含 /api/materials_static/（避免相對檔名載入失敗）
      if (isRealImageTarget(t)) {
        if (/^(https?:\/\/|\/|data:)/i.test(t)) {
          return `![${label}](${t})`;
        }
        return `![${label}](/api/materials_static/${encodeURIComponent(t)})`;
      }

      // 2. 若目標為假路徑（如「操作畫面」、「圖 1」等）且有實際上傳的截圖清單，自動映射回真實 R2 圖片
      if (uploadedImages.length > 0) {
        const pageMatch = t.match(/(?:第\s*|p|page\s*|圖\s*)(\d+)/i) || label.match(/(?:第\s*|p|page\s*|圖\s*)(\d+)/i);
        let chosen = null;
        if (pageMatch) {
          const num = parseInt(pageMatch[1], 10);
          chosen = uploadedImages.find((img) => img.page === num) || uploadedImages[num - 1] || null;
        }
        if (!chosen) {
          chosen = uploadedImages[Math.min(fallbackImgCursor, uploadedImages.length - 1)];
          fallbackImgCursor++;
        }
        if (chosen) {
          return `![${label}](${chosen.url})`;
        }
      }

      // 3. 無上傳清單時的舊版 Word 圖號正規化相容
      const figMatch = t.match(/圖\s*(\d+)/) || label.match(/圖\s*(\d+)/);
      if (figMatch) {
        const num = figMatch[1];
        return `![${label}](/api/materials_static/${encodeURIComponent(safeTitle)}_img_${num}.png)`;
      }
      return match;
    });

    // 最終保底：檢查是否有任何已上傳的 PDF/SOP 截圖被 AI 遺漏，若有則自動補入「原始 SOP 操作畫面對照」區塊
    if (uploadedImages.length > 0) {
      const missingImages = uploadedImages.filter((img) => {
        const hasUrl = img.url && generatedMarkdown.includes(img.url);
        const hasName = img.filename && (
          generatedMarkdown.includes(img.filename) ||
          generatedMarkdown.includes(encodeURIComponent(img.filename))
        );
        return !hasUrl && !hasName;
      });

      if (missingImages.length > 0) {
        const galleryBlock =
          `\n\n## 📸 原始 SOP 操作畫面對照\n\n` +
          missingImages
            .map((img) => `### 第 ${img.page} 頁操作畫面\n\n![第 ${img.page} 頁操作畫面](${img.url})`)
            .join("\n\n") +
          `\n`;

        const quizHeaderRegex = /\n(?=##\s*📝\s*隨堂)/;
        if (quizHeaderRegex.test(generatedMarkdown)) {
          generatedMarkdown = generatedMarkdown.replace(quizHeaderRegex, `${galleryBlock}\n`);
        } else {
          generatedMarkdown = `${generatedMarkdown}${galleryBlock}`;
        }
      }
    }

    // 自動修復 Mermaid 節點中未加雙引號的半形括號等特殊字元
    generatedMarkdown = sanitizeMermaidBlocksInMarkdown(generatedMarkdown);

    // 1. 存入 R2 Bucket
    if (env.BUCKET) {
      await env.BUCKET.put(finalFilename, generatedMarkdown, {
        httpMetadata: { contentType: "text/markdown; charset=utf-8" }
      });
    }

    // 2. 存入 D1 Database
    if (env.DB) {
      try {
        await env.DB.prepare(`
          INSERT INTO materials (filename, title, content, updated_at)
          VALUES (?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(filename) DO UPDATE SET
            content = excluded.content,
            updated_at = CURRENT_TIMESTAMP
        `).bind(finalFilename, cleanTitle, generatedMarkdown).run();
      } catch (dbErr) {
        console.warn("寫入 D1 失敗 (已存入 R2):", dbErr);
      }
    }

    return Response.json({
      success: true,
      message: `SOP 已成功透過 ${usedModel} 提煉並生成雲端教材！`,
      filename: finalFilename,
      title: cleanTitle,
      content: generatedMarkdown
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
