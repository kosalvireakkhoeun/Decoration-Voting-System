import { eventView, statsView } from './voting.js';

export function liveUpdates(db) {
  const clients = new Set();
  const pending = new Set();
  const reads = { settings: eventView, leaderboard: statsView };
  let sending = false;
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
          const frame = `event: ${type}\ndata: ${JSON.stringify(await reads[type](db))}\n\n`;
          for (const client of clients) write(client, frame);
        } catch (error) {
          console.error('Could not publish live update:', error);
          for (const client of clients) client.destroy();
        }
      }
    } finally { sending = false; }
  }
  function changed(...types) { for (const type of types) pending.add(type); void flush(); }
  function stream(_req, res) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    write(res, 'retry: 2000\n\n');
    clients.add(res);
    const heartbeat = setInterval(() => write(res, ': heartbeat\n\n'), 15_000);
    res.once('close', () => { clearInterval(heartbeat); clients.delete(res); });
    changed('settings', 'leaderboard');
  }
  return { stream, changed };
}
