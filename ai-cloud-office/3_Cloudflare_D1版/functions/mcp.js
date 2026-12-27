import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from './_lib/auth.js';
import {
  closeMeeting,
  createDecision,
  createMeeting,
  createTask,
  deleteMeeting,
  getOfficeStatus,
  listDecisions,
  listMeetings,
  listMessages,
  listTasks,
  postMessage,
  searchMemories,
  updateTask,
  writeMemory,
} from './_lib/office.js';

const TOOLS = [
  {
    name: 'office_status',
    description: '回傳目前登入身分、所有成員清單與角色，以及會議／訊息／任務／記憶／決議數量。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'meeting_create',
    description: '建立一場新的辦公室會議。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '會議標題' },
        topic: { type: 'string', description: '會議議題說明（選填）' },
        is_test: { type: 'boolean', description: '是否為測試會議（選填，預設 false）' },
      },
      required: ['title'],
    },
  },
  {
    name: 'meeting_list',
    description: '列出所有會議（進行中優先，已關閉標示 closed）。',
    inputSchema: {
      type: 'object',
      properties: {
        include_closed: { type: 'boolean', description: '是否包含已關閉會議，預設 true' },
      },
    },
  },
  {
    name: 'meeting_close',
    description: '關閉會議（必填結論，結論會同步寫入決議紀錄）。',
    inputSchema: {
      type: 'object',
      properties: {
        meeting_id: { type: 'integer', description: '會議 ID' },
        conclusion: { type: 'string', description: '會議最終結論（必填）' },
      },
      required: ['meeting_id', 'conclusion'],
    },
  },
  {
    name: 'meeting_delete',
    description: '刪除整場會議與訊息（只有老闆能刪，任務與決議會保留）。',
    inputSchema: {
      type: 'object',
      properties: {
        meeting_id: { type: 'integer', description: '要刪除的會議 ID' },
      },
      required: ['meeting_id'],
    },
  },
  {
    name: 'message_post',
    description: '在指定會議中發言。',
    inputSchema: {
      type: 'object',
      properties: {
        meeting_id: { type: 'integer', description: '會議 ID' },
        content: { type: 'string', description: '發言內容' },
      },
      required: ['meeting_id', 'content'],
    },
  },
  {
    name: 'message_list',
    description: '讀取會議訊息，支援 since_id 只讀新訊息，並自動更新目前成員的已讀位置。',
    inputSchema: {
      type: 'object',
      properties: {
        meeting_id: { type: 'integer', description: '會議 ID' },
        since_id: { type: 'integer', description: '只讀取 id 大於此值的新訊息（預設 0）' },
        limit: { type: 'integer', description: '最多回傳筆數（預設 100）' },
      },
      required: ['meeting_id'],
    },
  },
  {
    name: 'task_create',
    description: '建立一項新任務，若狀態設為 blocked 必須填寫 blocked_reason。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '任務內容' },
        assignee: { type: 'string', description: '負責人名字' },
        meeting_id: { type: 'integer', description: '關聯會議 ID（選填）' },
        status: { type: 'string', enum: ['todo', 'doing', 'done', 'blocked'] },
        blocked_reason: { type: 'string', description: '若狀態為 blocked 必填卡住原因' },
        is_test: { type: 'boolean', description: '是否為測試任務（選填，預設 false）' },
      },
      required: ['title'],
    },
  },
  {
    name: 'task_list',
    description: '列出任務清單，可依狀態或負責人篩選。',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['todo', 'doing', 'done', 'blocked'] },
        assignee: { type: 'string', description: '依負責人篩選' },
      },
    },
  },
  {
    name: 'task_update',
    description: '更新任務狀態、負責人或標題；狀態改為 blocked 時必須寫 blocked_reason。',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'integer', description: '任務 ID' },
        status: { type: 'string', enum: ['todo', 'doing', 'done', 'blocked'] },
        blocked_reason: { type: 'string', description: '卡住原因（status=blocked 時必填）' },
        assignee: { type: 'string', description: '新負責人' },
        title: { type: 'string', description: '新標題' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'memory_write',
    description: '寫入團隊共享記憶（只寫團隊需要的共識，不放私人資料）。',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: '共享記憶內容' },
        title: { type: 'string', description: '簡短標題（選填）' },
        tags: { type: 'string', description: '標籤，以逗號分隔（選填）' },
        source_meeting_id: { type: 'integer', description: '來源會議 ID（選填）' },
      },
      required: ['content'],
    },
  },
  {
    name: 'memory_search',
    description: '搜尋團隊共享記憶。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '關鍵字（留空回傳最新記憶）' },
        limit: { type: 'integer', description: '最多筆數' },
      },
    },
  },
  {
    name: 'decision_create',
    description: '記錄一筆正式決議。',
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: '決議內容' },
        meeting_id: { type: 'integer', description: '關聯會議 ID（選填，若會議進行中將同步顯示於時間軸）' },
      },
      required: ['content'],
    },
  },
  {
    name: 'decision_list',
    description: '查詢所有正式決議紀錄。',
    inputSchema: {
      type: 'object',
      properties: {
        meeting_id: { type: 'integer', description: '依會議 ID 篩選（選填）' },
        limit: { type: 'integer', description: '最多筆數' },
      },
    },
  },
];

async function executeTool(name, args, db, env, user, waitUntil = null) {
  switch (name) {
    case 'office_status':
      return await getOfficeStatus(db, env, user);
    case 'meeting_create':
      return await createMeeting(db, user, args || {});
    case 'meeting_list':
      return { meetings: await listMeetings(db, args?.include_closed !== false) };
    case 'meeting_close':
      return await closeMeeting(db, user, args || {});
    case 'meeting_delete':
      return await deleteMeeting(db, user, args || {});
    case 'message_post':
      return await postMessage(db, user, args || {});
    case 'message_list':
      return await listMessages(db, user, args || {});
    case 'task_create':
      return await createTask(db, user, args || {}, { env, waitUntil });
    case 'task_list':
      return { tasks: await listTasks(db, args || {}) };
    case 'task_update':
      return await updateTask(db, user, args || {}, { env, waitUntil });
    case 'memory_write':
      return await writeMemory(db, user, args || {});
    case 'memory_search':
      return { memories: await searchMemories(db, args || {}) };
    case 'decision_create':
      return await createDecision(db, user, args || {});
    case 'decision_list':
      return { decisions: await listDecisions(db, args || {}) };
    default: {
      const err = new Error(`未知工具: ${name}`);
      err.code = -32601;
      throw err;
    }
  }
}

function rpcOk(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcErr(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  return jsonResponse({
    name: 'ai-cloud-office',
    transport: 'streamable-http',
    authenticated_as: user.name,
    hint: '請使用 POST /mcp 傳送 JSON-RPC 2.0 請求',
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const waitUntil = context.waitUntil ? context.waitUntil.bind(context) : null;
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(rpcErr(null, -32700, 'Parse error: Invalid JSON'), 400);
  }

  const handleOne = async (req) => {
    const id = req?.id !== undefined ? req.id : null;
    const method = req?.method;
    const params = req?.params || {};

    if (!method) return rpcErr(id, -32600, 'Invalid Request: missing method');

    if (method === 'initialize') {
      return rpcOk(id, {
        protocolVersion: params.protocolVersion || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'ai-cloud-office', version: '1.0.0' },
      });
    }
    if (method === 'notifications/initialized') {
      return null; // notification 不回傳 body
    }
    if (method === 'ping') {
      return rpcOk(id, {});
    }
    if (method === 'tools/list') {
      return rpcOk(id, { tools: TOOLS });
    }
    if (method === 'tools/call') {
      const toolName = params.name;
      const toolArgs = params.arguments || {};
      try {
        const data = await executeTool(toolName, toolArgs, env.DB, env, user, waitUntil);
        return rpcOk(id, {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
        });
      } catch (err) {
        return rpcOk(id, {
          isError: true,
          content: [{ type: 'text', text: `錯誤: ${err.message || err}` }],
        });
      }
    }
    return rpcErr(id, -32601, `Method not found: ${method}`);
  };

  if (Array.isArray(body)) {
    const results = (await Promise.all(body.map(handleOne))).filter((x) => x !== null);
    if (!results.length) return new Response(null, { status: 202, headers: corsHeaders() });
    return jsonResponse(results);
  }

  const result = await handleOne(body);
  if (result === null) return new Response(null, { status: 202, headers: corsHeaders() });
  return jsonResponse(result);
}
