import { authenticate, corsHeaders, jsonResponse, nowTaipei, unauthorizedResponse } from '../_lib/auth.js';
import {
  ensureV17Schema,
  getInspAlertEnabled,
  getNotifySettings,
  listAuditLog,
  resolveWebhookUrl,
  saveNotifySettings,
  sendTeamsCard,
  setInspAlertEnabled,
  syncInspectionAlerts,
} from '../_lib/notify.js';
import { purgeTestData } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以查看系統設定與稽核紀錄' }, 403);

  try {
    await ensureV17Schema(env.DB);
    const [notify, insp_alert_enabled, audit_logs, testM, testT] = await Promise.all([
      getNotifySettings(env.DB, env),
      getInspAlertEnabled(env.DB),
      listAuditLog(env.DB, { limit: 30 }),
      env.DB.prepare('SELECT COUNT(*) AS c FROM off_meetings WHERE is_test = 1').first(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM off_tasks WHERE is_test = 1').first(),
    ]);
    return jsonResponse({
      notify,
      insp_alert_enabled,
      audit_logs,
      test_counts: {
        meetings: testM?.c || 0,
        tasks: testT?.c || 0,
      },
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestPatch({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以修改通知設定' }, 403);

  try {
    const body = await request.json();
    if (body.insp_alert_enabled !== undefined) {
      await setInspAlertEnabled(env.DB, user, Boolean(body.insp_alert_enabled));
    }
    if (body.enabled !== undefined || body.events !== undefined || body.webhook_url !== undefined) {
      await saveNotifySettings(env.DB, user, {
        enabled: Boolean(body.enabled),
        events: body.events || {},
        webhook_url: typeof body.webhook_url === 'string' ? body.webhook_url : '',
      });
    }
    const [notify, insp_alert_enabled] = await Promise.all([
      getNotifySettings(env.DB, env),
      getInspAlertEnabled(env.DB),
    ]);
    return jsonResponse({ ok: true, notify, insp_alert_enabled });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以執行系統操作' }, 403);

  try {
    const body = await request.json();
    if (body.action === 'test_teams') {
      const { url } = await resolveWebhookUrl(env.DB, env);
      if (!url) {
        return jsonResponse({ ok: false, error: '尚未設定 Teams Webhook 網址，請先於上方貼上並按「儲存開關」' }, 400);
      }
      const res = await sendTeamsCard(url, {
        title: '🔔 AI 雲端辦公室｜Teams 拍板通知測試',
        subtitle: '這是一則測試推播，代表未來任務進入「卡關／待拍板 (blocked)」時，您會即時收到通知。',
        facts: [
          { title: '觸發模式', value: '僅 on_blocked（待老闆拍板）' },
          { title: '測試操作人', value: user.name },
          { title: '測試時間', value: nowTaipei() },
        ],
      });
      if (!res.ok) {
        return jsonResponse({ ok: false, error: `Teams 回傳失敗 (HTTP ${res.status}): ${res.detail}` }, 400);
      }
      return jsonResponse(res, 200);
    }
    if (body.action === 'sync_insp') {
      const res = await syncInspectionAlerts(env.DB, env, { force: true });
      return jsonResponse({ ok: true, ...res });
    }
    if (body.action === 'purge_test') {
      const res = await purgeTestData(env.DB, user);
      return jsonResponse(res);
    }
    return jsonResponse({ error: '不支援的 action' }, 400);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, err.status || 400);
  }
}
