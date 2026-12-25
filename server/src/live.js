import { eventView, statsView } from './voting.js';
import { HttpError } from './http.js';

export function liveUpdates(db, storage) {
  // This broadcaster is in memory because Render runs exactly one API instance.
  const clients = new Set();
  const pending = new Set();
  const reads = { settings: () => eventView(db, storage), leaderboard: () => statsView(db) };
  const frame = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  let sending = false;
  let stopping = false;
  let revision = 0;
  const write = (res, text) => {
    if (res.destroyed) return;
    if (res.writableLength > 256 * 1024) res.destroy();
    else res.write(text);
  };
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      while (pending.size) {
        const [type] = pending;
        pending.delete(type);
        if (!clients.size) continue;
        try {
          const data = frame(type, await reads[type]());
          for (const client of clients) write(client, data);
        } catch (error) {
          console.error('Could not publish live update:', error.code ?? error.message);
          for (const client of clients) client.destroy();
        }
      }
    } finally { sending = false; }
  }
  function changed(...types) { if (!stopping) { revision++; for (const type of types) pending.add(type); void flush(); } }
  async function stream(_req, res) {
    // Read before sending headers so a database outage yields the normal JSON 503.
    const startRevision = revision;
    const settings = await reads.settings();
    const leaderboard = await reads.leaderboard();
    if (stopping) throw new HttpError(503, 'Server is restarting. Please reconnect.');
    if (res.destroyed) return;
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    write(res, `retry: 3000\n\n${frame('leaderboard', leaderboard)}${frame('settings', settings)}`);
    clients.add(res);
    const heartbeat = setInterval(() => write(res, ': ping\n\n'), 22_000);
    res.once('close', () => { clearInterval(heartbeat); clients.delete(res); });
    if (startRevision !== revision) changed('settings', 'leaderboard');
  }
  function close() {
    stopping = true;
    pending.clear();
    for (const client of clients) client.end();
  }
  return { stream, changed, close };
}
