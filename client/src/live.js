import { api } from './api.js';

export function subscribe({ settings, leaderboard, status = () => {}, error = () => {} }) {
  let closed = false;
  let connected = false;
  let polling = false;
  let source;
  async function poll() {
    if (closed || connected || polling) return;
    polling = true;
    try {
      const [event, stats] = await Promise.all([settings && api('/public/event', { timeout: 4500 }), leaderboard && api('/public/stats', { timeout: 4500 })]);
      if (closed || connected) return;
      settings?.(event); leaderboard?.(stats); status('polling');
    } catch (err) { if (!closed && !connected) { status('offline'); error(err); } }
    finally { polling = false; }
  }
  function connect() {
    if (closed || typeof EventSource === 'undefined') return;
    source?.close();
    connected = false;
    source = new EventSource('/api/public/stream');
    source.onopen = () => { connected = true; status('live'); };
    source.onerror = () => { connected = false; status('reconnecting'); void poll(); };
    for (const [type, handler] of [['settings', settings], ['leaderboard', leaderboard]]) {
      if (handler) source.addEventListener(type, event => handler(JSON.parse(event.data)));
    }
  }
  function disconnect() { source?.close(); connected = false; status('offline'); }
  window.addEventListener('offline', disconnect);
  window.addEventListener('online', connect);
  if (navigator.onLine) connect(); else disconnect();
  const interval = setInterval(poll, 5000);
  void poll();
  return () => {
    closed = true; clearInterval(interval); source?.close();
    window.removeEventListener('offline', disconnect); window.removeEventListener('online', connect);
  };
}
