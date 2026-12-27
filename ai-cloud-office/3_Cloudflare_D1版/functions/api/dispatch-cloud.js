import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { postMessage, updateTask } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) {
    return jsonResponse({ error: '僅限「老闆」身分可啟動雲端一鍵派工，以控管自動化執行與安全性。' }, 403);
  }

  const githubPat = (env.GITHUB_PAT || '').trim();
  const githubRepo = (env.GITHUB_REPO || 'shihwei0809/google-agent').trim();
  const workflowFile = (env.GITHUB_WORKFLOW_FILE || 'office_cloud_dispatch.yml').trim();
  const githubRef = (env.GITHUB_REF || 'main').trim();

  if (!githubPat) {
    return jsonResponse(
      {
        error:
          '尚未在 Cloudflare Pages 設定 GITHUB_PAT！請在本機執行：\nnpx wrangler pages secret put GITHUB_PAT --project-name ai-cloud-office\n（填入具 Actions: Read and write 權限的 GitHub Token）',
        needs_secret: 'GITHUB_PAT',
      },
      400
    );
  }

  try {
    const body = await request.json();
    const taskId = Number(body.task_id);
    if (!taskId) return jsonResponse({ error: '缺少 task_id' }, 400);

    const task = await env.DB.prepare('SELECT * FROM off_tasks WHERE id = ?').bind(taskId).first();
    if (!task) return jsonResponse({ error: `找不到任務 #${taskId}` }, 404);

    const extraNote = String(body.extra_note || '').trim();
    const targetProject = String(body.target_project || '').trim();
    const meetingId = Number(body.meeting_id || task.meeting_id || 0);

    const dispatchUrl = `https://api.github.com/repos/${githubRepo}/actions/workflows/${workflowFile}/dispatches`;
    const ghResp = await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${githubPat}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ai-cloud-office-dispatcher',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: githubRef,
        inputs: {
          task_id: String(task.id),
          task_title: String(task.title || '').slice(0, 300),
          assignee: String(task.assignee || 'Antigravity'),
          meeting_id: meetingId ? String(meetingId) : '',
          target_project: targetProject,
          extra_note: extraNote.slice(0, 800),
        },
      }),
    });

    if (!ghResp.ok) {
      const errText = await ghResp.text();
      return jsonResponse(
        {
          error: `觸發 GitHub Actions 失敗 (HTTP ${ghResp.status})：${errText.slice(0, 300)}`,
        },
        502
      );
    }

    // 標記任務為進行中
    const updatedTask = await updateTask(
      env.DB,
      user,
      { task_id: task.id, status: 'doing' },
      { env, waitUntil: context.waitUntil ? context.waitUntil.bind(context) : null }
    );

    // 在會議室留下派工紀錄
    if (meetingId) {
      const actionsUrl = `https://github.com/${githubRepo}/actions/workflows/${workflowFile}`;
      await postMessage(env.DB, user, {
        meeting_id: meetingId,
        content: `🚀 已啟動雲端一鍵派工（GitHub Actions）：任務 #${task.id}「${task.title}」${targetProject ? `（目標專案：${targetProject}）` : ''}${extraNote ? `\n補充說明：${extraNote}` : ''}\n💡 筆電可隨時蓋上，雲端執行完成後將自動回報結果。\n🔗 執行進度：${actionsUrl}`,
        msg_type: 'message',
      });
    }

    return jsonResponse({
      ok: true,
      task: updatedTask,
      actions_url: `https://github.com/${githubRepo}/actions/workflows/${workflowFile}`,
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
