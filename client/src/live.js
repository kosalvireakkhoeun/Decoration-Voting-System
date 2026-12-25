import { api, apiUrl } from './api.js';

const WAKE_WINDOW = 90_000;
const WAKE_INTERVAL = 3000;
const POLL_INTERVAL = 5000;
const SSE_RETRY = 30_000;

export function subscribe({ settings, leaderboard, status = () => {}, error = () => {}, waking = () => {} }) {
  let closed = false, live = false, polling = false, degraded = false, failures = 0;
  let source, pollTimer, reconnectTimer, handshakeTimer, wakeTimer, wakeRequest;
  let hasSettings = false, latestSettings;
  const lifetime = new AbortController();

  function applySettings(event) {
    if (latestSettings && event.serverTime < latestSettings) return;
    latestSettings = event.serverTime;
    hasSettings = true;
    clearTimeout(wakeTimer);
    wakeRequest?.abort();
    waking(false);
    settings?.(event);
  }

  const wakeDeadline = performance.now() + WAKE_WINDOW;
  async function wake() {
    if (closed || hasSettings || !settings) return;
    const start = performance.now();
    if (start >= wakeDeadline) {
      waking(false);
      error(new Error('The server is not responding. Please try again.'));
      return;
    }
    wakeRequest = new AbortController();
    const showMessage = setTimeout(() => { if (!closed && !hasSettings) waking(true); }, 1000);
    try {
      const event = await api('/public/event', { signal: wakeRequest.signal, timeout: Math.min(WAKE_INTERVAL, Math.ceil(wakeDeadline - start)) });
      if (!closed && !hasSettings) applySettings(event);
    } catch (err) {
      if (closed || hasSettings) return;
      if (err.status && err.status < 500 && err.status !== 429) { waking(false); error(err); return; }
      waking(true);
      wakeTimer = setTimeout(wake, Math.max(0, Math.min(start + WAKE_INTERVAL, wakeDeadline) - performance.now()));
    } finally { clearTimeout(showMessage); }
  }

  async function poll() {
    if (closed || !degraded || live || polling || !navigator.onLine) return;
    polling = true;
    const options = { timeout: 4500, signal: lifetime.signal };
    try {
      // The wake loop owns the first event request; after that, poll settings for lock changes.
      const [event, scores] = await Promise.all([
        settings && hasSettings && api('/public/event', options),
        leaderboard && api('/public/leaderboard', { ...options, withHeaders: true })
      ]);
      if (closed || live) return;
      if (event) applySettings(event);
      if (scores) leaderboard({ leaderboard: scores.data, totalSubmissions: Number(scores.headers.get('X-Total-Submissions')) });
      status('polling');
    } catch {
      if (!closed && !live) status('reconnecting');
    } finally { polling = false; }
  }

  function fallback() {
    degraded = true;
    source?.close();
    clearTimeout(handshakeTimer);
    clearTimeout(reconnectTimer);
    if (!pollTimer) { pollTimer = setInterval(poll, POLL_INTERVAL); void poll(); }
    reconnectTimer = setTimeout(connect, SSE_RETRY);
  }

  function connect() {
    if (closed || !navigator.onLine || typeof EventSource === 'undefined') return;
    clearTimeout(reconnectTimer);
    source?.close();
    try { source = new EventSource(apiUrl('/public/stream')); }
    catch { fallback(); return; }
    const current = source;
    function failed() {
      if (closed || source !== current) return;
      clearTimeout(handshakeTimer);
      current.close();
      source = null;
      live = false;
      if (++failures >= 3 || degraded) fallback();
      else { status('reconnecting'); reconnectTimer = setTimeout(connect, WAKE_INTERVAL); }
    }
    // EventSource can stop retrying after a failed handshake. Manage the retries
    // here so an API restart, including a stalled response, always recovers.
    handshakeTimer = setTimeout(failed, 12_000);
    current.addEventListener('settings', message => {
      if (closed || source !== current) return;
      const event = JSON.parse(message.data);
      clearTimeout(handshakeTimer);
      // A settings snapshot, not just HTTP headers, confirms a working stream.
      live = true; degraded = false; failures = 0;
      clearInterval(pollTimer); pollTimer = null;
      status('live'); applySettings(event);
    });
    current.addEventListener('leaderboard', message => {
      if (!closed && source === current) leaderboard?.(JSON.parse(message.data));
    });
    current.onerror = failed;
  }

  function offline() { source?.close(); source = null; live = false; clearTimeout(reconnectTimer); clearTimeout(handshakeTimer); status('offline'); }
  function online() { if (degraded) void poll(); connect(); }
  window.addEventListener('offline', offline);
  window.addEventListener('online', online);
  if (typeof EventSource === 'undefined') fallback();
  else if (navigator.onLine) connect();
  else offline();
  void wake();
  return () => {
    closed = true; source?.close(); lifetime.abort(); wakeRequest?.abort();
    clearTimeout(wakeTimer); clearTimeout(reconnectTimer); clearTimeout(handshakeTimer); clearInterval(pollTimer);
    window.removeEventListener('offline', offline); window.removeEventListener('online', online);
  };
}
