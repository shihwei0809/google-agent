import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { callGeminiJson, parseApiKeys, safeParseJson } from '../_lib/gemini.js';
import { createDecision, createTask, postMessage, writeMemory } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  const apiKeys = parseApiKeys(env);
  if (!apiKeys.length) {
    return jsonResponse({ error: '尚未於 Cloudflare 設定 GEMINI_API_KEY。' }, 400);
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
    const prompt = `你是專業的台灣企業會議秘書。請根據提供的會議錄音（可能包含多位不同與會者談話）或討論文字，以繁體中文（台灣慣用語）輸出嚴格合法的 JSON 格式（字串內請勿出現未轉義雙引號，也不要加多餘逗號）：
{
  "summary": ["重點摘要1", "重點摘要2", "重點摘要3"],
  "speaker_notes": [
    {"speaker": "發言者A（若對話中有提到姓名或職稱如副理、組長請直接標註）", "points": "此人主要觀點與主張"}
  ],
  "decisions": ["明確拍板的決議1"],
  "tasks": [{"title": "具體待辦任務", "assignee": "負責人（沒提到就填待指定）"}],
  "memories": ["值得跨會議保存的長期共識（沒有就回空陣列）"]
}
若是多人錄音，務必依聲音特徵區分不同發言者並整理於 speaker_notes。只輸出 JSON。`;

    parts.push({ text: prompt });
    if (audioBase64) {
      parts.push({ inline_data: { mime_type: mimeType, data: audioBase64 } });
    } else if (transcriptText) {
      parts.push({ text: `以下是本場會議討論內容：\n${transcriptText}` });
    } else {
      const msgRes = await env.DB.prepare('SELECT sender, content, created_at FROM off_messages WHERE meeting_id = ? ORDER BY id ASC LIMIT 60')
        .bind(meetingId)
        .all();
      const lines = (msgRes.results || []).map((m) => `[${m.created_at}] ${m.sender}: ${m.content}`).join('\n');
      if (!lines) return jsonResponse({ error: '沒有錄音檔且本場會議尚無文字紀錄可整理' }, 400);
      parts.push({ text: `以下是本場會議紀錄：\n${lines}` });
    }

    const { model, keyIndex, text } = await callGeminiJson(apiKeys, parts, 0.2, 26000);
    const parsed = safeParseJson(text);

    const secretaryUser = { name: '秘書', role: '主持・執行・紀錄', isBoss: false };
    const summaryArr = Array.isArray(parsed.summary) ? parsed.summary : [String(parsed.summary || '').trim()].filter(Boolean);
    const speakerArr = Array.isArray(parsed.speaker_notes) ? parsed.speaker_notes : [];

    const blocks = [];
    if (summaryArr.length) {
      blocks.push('📌【核心摘要】\n' + summaryArr.map((s) => `• ${s}`).join('\n'));
    }
    if (speakerArr.length) {
      const spLines = speakerArr
        .filter((x) => x && (x.speaker || x.points))
        .map((x) => `• **${x.speaker || '發言者'}**：${x.points || ''}`);
      if (spLines.length) blocks.push('🗣️【各發言人重點整理】\n' + spLines.join('\n'));
    }

    const summaryText = blocks.join('\n\n');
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
      speakers_detected: speakerArr.length,
      decisions_added: createdDecisions.length,
      tasks_added: createdTasks.length,
      memories_added: createdMemories.length,
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
