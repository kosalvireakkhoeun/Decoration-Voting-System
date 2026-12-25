import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './config.js';
import { createHttp, finishHttp } from './http.js';
import { adminRouter } from './auth.js';
import { addPhotoRoutes } from './photos.js';
import { publicRouter } from './voting.js';
import { liveUpdates } from './live.js';
import { addEventAdminRoutes } from './event-admin.js';

export async function createApp(db, config) {
  const app = createHttp(config);
  const live = liveUpdates(db);
  const admin = await adminRouter(config);
  addPhotoRoutes(admin, db, config, live.changed);
  addEventAdminRoutes(admin, db, config, live.changed);
  app.use('/api/admin', admin);
  app.get('/api/public/stream', live.stream);
  app.use('/api/public', publicRouter(db, config, live.changed));
  app.use('/uploads', express.static(config.uploadDir, { maxAge: '1d', immutable: true }));
  app.get('/api/health', async (_req, res) => {
    const teams = await db('teams').select('number', 'name').orderBy('number');
    res.json({ teams });
  });
  const dist = resolve(root, 'client/dist');
  if (existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get(['/', '/projector', '/admin', '/admin/login'], (_req, res) => res.sendFile(resolve(dist, 'index.html')));
  }
  finishHttp(app);
  return app;
}
