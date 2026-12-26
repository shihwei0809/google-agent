import { authenticate, corsHeaders, getAllMembers, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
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
    return jsonResponse({ error: '尚未設定 GEMINI_API_KEY，無法啟用雲端 AI 自動執行' }, 400);
  }

  try {
    const body = await request.json();
    const meetingId = Number(body.meeting_id);
    if (!meetingId) return jsonResponse({ error: 'meeting_id 為必填' }, 400);

    const meeting = await env.DB.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(meetingId).first();
    if (!meeting) return jsonResponse({ error: '找不到該場會議' }, 404);
    if (meeting.status === 'closed') return jsonResponse({ error: '此會議已關閉' }, 400);

    const [msgRes, memRes, members] = await Promise.all([
      env.DB.prepare('SELECT sender, content, created_at FROM off_messages WHERE meeting_id = ? ORDER BY id DESC LIMIT 12')
        .bind(meetingId)
        .all(),
      env.DB.prepare('SELECT content FROM off_memories ORDER BY id DESC LIMIT 8').all(),
      getAllMembers(env.DB, env),
    ]);

    const history = (msgRes.results || [])
      .reverse()
      .map((m) => `[${m.created_at}] ${m.sender}: ${m.content}`)
      .join('\n');
    const memText = (memRes.results || []).map((x) => `- ${x.content}`).join('\n');
    const memberNames = members.map((m) => `${m.name}(${m.role})`).join('、');
    const instruction = (body.instruction || '').trim();

    const prompt = `你是「AI 雲端辦公室」的雲端駐場執行秘書。老闆或成員剛才在會議中發出指示，請你立刻**實際執行並交出可用成果**（不要只說「收到我會處理」，要直接把報告、Email、對策、SOP草案、分析結論寫好交出來！）。

【會議資訊】
標題：${meeting.title}
議題：${meeting.topic || '一般討論'}
團隊成員：${memberNames}

【團隊共享記憶】
${memText || '（暫無）'}

【最近會議對話】
${history || '（暫無）'}

【最新指示】
${instruction || '請根據最新會議內容，主動把可由雲端直接執行的任務完成並回報成果。'}

請以繁體中文（台灣職場專業精簡條列式語氣，reply 控制在 800 字以內以確保高速回應）回傳嚴格 JSON：
{
  "reply": "你以『秘書』身分在會議室的完整回覆與執行成果（直接產出可用內容，若有分工請點名）",
  "completed_tasks": [
    {"title": "剛才已當場完成並交付的任務標題"}
  ],
  "followup_tasks": [
    {"title": "需要改本機程式或真人現場執行的後續任務", "assignee": "從成員名單選一位（例如 Antigravity、Codex、同事A、老闆）", "status": "todo 或 blocked", "blocked_reason": "若為 blocked 必填需老闆拍板的原因"}
  ],
  "decision": "若此對話已形成明確共識/決議則填一句話，沒有則留空字串",
  "memory": "若值得長期保存為團隊共識則填一句話，沒有則留空字串"
}
只輸出 JSON。`;

    const { model, keyIndex, text } = await callGeminiJson(apiKeys, [{ text: prompt }], 0.3);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error(`AI 回傳格式異常：${text.slice(0, 160)}`);
      parsed = JSON.parse(m[0]);
    }

    const secretaryUser = { name: '秘書', role: '主持・執行・紀錄', isBoss: false };
    const replyText = String(parsed.reply || '').trim();
    if (replyText) {
      await postMessage(env.DB, secretaryUser, {
        meeting_id: meetingId,
        content: `🤖 ${replyText}\n\n_(雲端自動執行：${model} / Key#${keyIndex})_`,
        msg_type: 'message',
      });
    }

    let doneCount = 0;
    for (const ct of parsed.completed_tasks || []) {
      const title = String(ct?.title || '').trim();
      if (title) {
        await createTask(env.DB, secretaryUser, {
          title,
          assignee: '秘書',
          meeting_id: meetingId,
          status: 'done',
        });
        doneCount++;
      }
    }

    let followupCount = 0;
    for (const ft of parsed.followup_tasks || []) {
      const title = String(ft?.title || '').trim();
      if (!title) continue;
      const st = ft.status === 'blocked' && String(ft.blocked_reason || '').trim() ? 'blocked' : 'todo';
      await createTask(env.DB, secretaryUser, {
        title,
        assignee: String(ft?.assignee || '').trim(),
        meeting_id: meetingId,
        status: st,
        blocked_reason: st === 'blocked' ? String(ft.blocked_reason).trim() : '',
      });
      followupCount++;
    }

    const decText = String(parsed.decision || '').trim();
    if (decText) {
      await createDecision(env.DB, secretaryUser, { content: decText, meeting_id: meetingId });
    }

    const memNote = String(parsed.memory || '').trim();
    if (memNote) {
      await writeMemory(env.DB, secretaryUser, { content: memNote, title: '雲端秘書紀錄', tags: '自動執行' });
    }

    return jsonResponse({
      ok: true,
      model,
      key_index: keyIndex,
      done_tasks: doneCount,
      followup_tasks: followupCount,
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
