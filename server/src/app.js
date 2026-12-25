import { createHttp, finishHttp } from './http.js';
import { adminRouter } from './auth.js';
import { addPhotoRoutes } from './photos.js';
import { publicRouter } from './voting.js';
import { liveUpdates } from './live.js';
import { addEventAdminRoutes } from './event-admin.js';
import { createStorage } from './storage.js';

export async function createApp(db, config, storage = createStorage(config)) {
  const app = createHttp(config);
  const live = liveUpdates(db, storage);
  app.locals.live = live;
  app.locals.storage = storage;
  const admin = await adminRouter(config);
  addPhotoRoutes(admin, db, storage, live.changed);
  addEventAdminRoutes(admin, db, config, live.changed);
  app.use('/api/admin', admin);
  app.get('/api/public/stream', live.stream);
  app.use('/api/public', publicRouter(db, storage, live.changed));
  app.get('/api/health', async (_req, res) => {
    await db.raw('SELECT 1');
    res.json({ ok: true, time: new Date().toISOString() });
  });
  finishHttp(app);
  return app;
}
