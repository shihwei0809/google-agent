import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { callGeminiJson, parseApiKeys } from '../_lib/gemini.js';
import { createTask, DEFAULT_PROFILES, postMessage } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  const apiKeys = parseApiKeys(env);
  if (!apiKeys.length) {
    return jsonResponse({ error: '尚未設定 GEMINI_API_KEY' }, 400);
  }

  try {
    const body = await request.json();
    const meetingId = Number(body.meeting_id);
    if (!meetingId) return jsonResponse({ error: 'meeting_id 為必填' }, 400);

    const meeting = await env.DB.prepare('SELECT * FROM off_meetings WHERE id = ?').bind(meetingId).first();
    if (!meeting) return jsonResponse({ error: '找不到該場會議' }, 404);
    if (meeting.status === 'closed') return jsonResponse({ error: '此會議已關閉' }, 400);

    const [msgRes, memRes, profRes] = await Promise.all([
      env.DB.prepare('SELECT sender, content, created_at FROM off_messages WHERE meeting_id = ? ORDER BY id DESC LIMIT 12')
        .bind(meetingId)
        .all(),
      env.DB.prepare('SELECT content FROM off_memories ORDER BY id DESC LIMIT 6').all(),
      env.DB.prepare('SELECT * FROM off_profiles').all().catch(() => ({ results: [] })),
    ]);

    const profMap = {};
    for (const p of profRes.results || []) profMap[p.member_name] = p;
    const descOf = (name) => {
      const p = profMap[name] || DEFAULT_PROFILES[name];
      return p ? `${p.specialty}（${p.bio}）` : '';
    };

    const history = (msgRes.results || [])
      .reverse()
      .map((m) => `[${m.created_at}] ${m.sender}: ${m.content}`)
      .join('\n');
    const memText = (memRes.results || []).map((x) => `- ${x.content}`).join('\n');
    const extraPrompt = (body.topic_hint || '').trim();

    const prompt = `你是「AI 雲端辦公室」的圓桌多角腦力激盪引擎。請針對目前會議內容，模擬三位不同立場的專業成員接力討論（彼此要互相呼應或指出盲點，不要重複講一樣的話，每個人精簡 120~200 字，台灣職場務實語氣）：
1. 「同事A」：${descOf('同事A')}
2. 「Antigravity」：${descOf('Antigravity')}
3. 「秘書」：${descOf('秘書')}（綜合前面兩位意見，歸納出 2 個具體可選方案，明確點出哪 1~2 件事需要老闆拍板定案）

【會議資訊】
標題：${meeting.title}
議題：${meeting.topic || '一般討論'}
${extraPrompt ? `【老闆補充焦點】\n${extraPrompt}\n` : ''}
【團隊共享記憶】
${memText || '（暫無）'}

【目前會議討論】
${history || '（暫無，請直接就會議標題與議題展開討論）'}

請回傳嚴格 JSON：
{
  "speeches": [
    {"speaker": "同事A", "content": "現場實務與風險意見..."},
    {"speaker": "Antigravity", "content": "系統與防呆設計建議..."},
    {"speaker": "秘書", "content": "綜合收斂與請老闆拍板的選項..."}
  ],
  "pending_decision": "需要老闆拍板的一句話核心問題（會建為 blocked 任務提醒拍板，若無則留空）"
}
只輸出 JSON。`;

    const { model, keyIndex, text } = await callGeminiJson(apiKeys, [{ text: prompt }], 0.4, 26000);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error(`AI 回傳格式異常：${text.slice(0, 160)}`);
      parsed = JSON.parse(m[0]);
    }

    const roleMap = {
      同事A: { name: '同事A', role: '與會者', isBoss: false },
      Antigravity: { name: 'Antigravity', role: '與會者', isBoss: false },
      秘書: { name: '秘書', role: '主持・執行・紀錄', isBoss: false },
    };

    let postedCount = 0;
    for (const sp of parsed.speeches || []) {
      const spk = String(sp?.speaker || '').trim();
      const content = String(sp?.content || '').trim();
      if (!content) continue;
      const actor = roleMap[spk] || roleMap['秘書'];
      const tag = spk === '同事A' ? '👷【現場實務視角】' : spk === 'Antigravity' ? '🚀【系統防呆視角】' : '📋【秘書收斂建議】';
      await postMessage(env.DB, actor, {
        meeting_id: meetingId,
        content: `${tag}\n${content}${spk === '秘書' ? `\n\n_(圓桌腦力激盪：${model} / Key#${keyIndex})_` : ''}`,
        msg_type: 'message',
      });
      postedCount++;
    }

    const pending = String(parsed.pending_decision || '').trim();
    if (pending) {
      await createTask(env.DB, roleMap['秘書'], {
        title: `【待拍板】${pending}`,
        assignee: '老闆',
        meeting_id: meetingId,
        status: 'blocked',
        blocked_reason: '圓桌討論收斂完成，待老闆選擇方案拍板',
      });
    }

    return jsonResponse({
      ok: true,
      model,
      key_index: keyIndex,
      speeches_posted: postedCount,
      has_pending_decision: Boolean(pending),
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
