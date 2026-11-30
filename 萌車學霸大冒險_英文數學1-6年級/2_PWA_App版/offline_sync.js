// 離線優先與自動重連補傳佇列 (Offline-First Sync Queue)
window.OfflineSync = (() => {
  'use strict';

  const QUEUE_KEY = 'chibi_offline_queue_v1';
  let syncing = false;
  let onStatusChange = null;

  function loadQueue() {
    try {
      return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function saveQueue(q) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    if (onStatusChange) onStatusChange(q.length);
  }

  function enqueue(endpoint, payload) {
    const q = loadQueue();
    q.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      endpoint,
      payload,
      createdAt: new Date().toISOString()
    });
    saveQueue(q);
  }

  async function postOrQueue(endpoint, payload) {
    if (!navigator.onLine) {
      enqueue(endpoint, payload);
      return { queued: true };
    }
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      enqueue(endpoint, payload);
      return { queued: true };
    }
  }

  async function flush() {
    if (syncing || !navigator.onLine) return 0;
    const q = loadQueue();
    if (q.length === 0) return 0;

    syncing = true;
    let flushedCount = 0;
    const remaining = [];

    for (const item of q) {
      try {
        const res = await fetch(item.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item.payload)
        });
        if (res.ok) flushedCount++;
        else remaining.push(item);
      } catch {
        remaining.push(item);
      }
    }

    saveQueue(remaining);
    syncing = false;
    return flushedCount;
  }

  function init(cb) {
    onStatusChange = cb;
    window.addEventListener('online', () => {
      flush().then(cnt => {
        if (cnt > 0 && window.showChibiToast) {
          window.showChibiToast(`🟢 網路已恢復！已自動補傳 ${cnt} 筆離線學習紀錄`);
        }
      });
    });
    setInterval(() => {
      if (navigator.onLine && loadQueue().length > 0) flush();
    }, 30000);
    if (onStatusChange) onStatusChange(loadQueue().length);
  }

  return {
    init,
    postOrQueue,
    flush,
    getPendingCount: () => loadQueue().length
  };
})();
