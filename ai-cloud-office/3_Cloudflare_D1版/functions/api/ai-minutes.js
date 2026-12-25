import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { callGeminiJson, parseApiKeys } from '../_lib/gemini.js';
import { createDecision, createTask, postMessage, writeMemory } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  const apiKeys = parseApiKeys(env);
  if (!apiKeys.length) {
    return jsonResponse(
      { error: '尚未於 Cloudflare 設定 GEMINI_API_KEY。' },
      400
    );
  }

  try {
    const body = await request.json();
    const meetingId = Number(body.meeting_id);
    if (!meetingId) return jsonResponse({ error: 'meeting_id 為必填' }, 400);

    const rawAudio = (body.audio_base64 || '').trim();
    const commaIdx = rawAudio.indexOf(',');
    const audioBase64 = (rawAudio.startsWith('data:') && commaIdx !== -1 ? rawAudio.slice(commaIdx + 1) : rawAudio).replace(/\s+/g, '');
    const mimeType = (body.mime_type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const transcriptText = (body.transcript || '').trim();

    const parts = [];
    const prompt = `你是專業的台灣企業會議秘書。請根據提供的會議錄音或討論內容，以繁體中文（台灣慣用語）輸出嚴格 JSON 格式，包含以下欄位：
{
  "summary": "3~6 條精簡會議重點摘要（含主要發言重點）",
  "decisions": ["明確拍板的決議1", "決議2"],
  "tasks": [{"title": "具體待辦任務", "assignee": "負責人（沒提到就填待指定）"}],
  "memories": ["值得跨會議保存的長期共識（沒有就回空陣列）"]
}
只輸出 JSON，不要多餘說明。`;

    parts.push({ text: prompt });
    if (audioBase64) {
      parts.push({ inline_data: { mime_type: mimeType, data: audioBase64 } });
    } else if (transcriptText) {
      parts.push({ text: `以下是本場會議討論內容：\n${transcriptText}` });
    } else {
      const msgRes = await env.DB.prepare('SELECT sender, content, created_at FROM off_messages WHERE meeting_id = ? ORDER BY id ASC')
        .bind(meetingId)
        .all();
      const lines = (msgRes.results || []).map((m) => `[${m.created_at}] ${m.sender}: ${m.content}`).join('\n');
      if (!lines) return jsonResponse({ error: '沒有錄音檔且本場會議尚無文字紀錄可整理' }, 400);
      parts.push({ text: `以下是本場會議紀錄：\n${lines}` });
    }

    const { model, keyIndex, text } = await callGeminiJson(apiKeys, parts, 0.2);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error(`AI 回傳非 JSON 格式：${text.slice(0, 200)}`);
      parsed = JSON.parse(m[0]);
    }

    const secretaryUser = { name: '秘書', role: '主持・執行・紀錄', isBoss: false };
    const summaryText = Array.isArray(parsed.summary) ? parsed.summary.map((s) => `• ${s}`).join('\n') : String(parsed.summary || '').trim();
    if (summaryText) {
      await postMessage(env.DB, secretaryUser, {
        meeting_id: meetingId,
        content: `✨【AI 秘書會議摘要（${model} / Key#${keyIndex}）】\n${summaryText}`,
        msg_type: 'summary',
      });
    }

    const createdDecisions = [];
    for (const d of parsed.decisions || []) {
      const txt = String(d || '').trim();
      if (txt) createdDecisions.push(await createDecision(env.DB, user, { content: txt, meeting_id: meetingId }));
    }

    const createdTasks = [];
    for (const t of parsed.tasks || []) {
      const title = String(t?.title || '').trim();
      if (title) {
        createdTasks.push(
          await createTask(env.DB, secretaryUser, {
            title,
            assignee: String(t?.assignee || '').trim(),
            meeting_id: meetingId,
            status: 'todo',
          })
        );
      }
    }

    const createdMemories = [];
    for (const mem of parsed.memories || []) {
      const txt = String(mem || '').trim();
      if (txt) createdMemories.push(await writeMemory(env.DB, secretaryUser, { content: txt, title: 'AI 會議共識', tags: '會議整理' }));
    }

    return jsonResponse({
      ok: true,
      model,
      key_index: keyIndex,
      total_keys: apiKeys.length,
      summary: summaryText,
      decisions_added: createdDecisions.length,
      tasks_added: createdTasks.length,
      memories_added: createdMemories.length,
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
