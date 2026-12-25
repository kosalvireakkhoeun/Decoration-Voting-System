import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { dbUnavailable } from './db.js';

export class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') { super(message); this.status = status; this.code = code; }
}

export function createHttp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    strictTransportSecurity: config.production ? undefined : false,
    contentSecurityPolicy: { directives: {
      upgradeInsecureRequests: config.production ? [] : null,
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"]
    } }
  }));
  app.use(cors({
    origin: (origin, done) => done(null, origin === config.corsOrigin ? config.corsOrigin : false),
    allowedHeaders: ['Content-Type', 'Authorization'], exposedHeaders: ['X-Total-Submissions']
  }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '32kb' }));
  return app;
}

export function finishHttp(app) {
  app.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) return res.status(400).json({ code: 'INVALID_INPUT', message: error.issues.map(i => i.message).join(' ') });
    if (error instanceof MulterError) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ code: error.code, message: error.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be 10 MB or less.' : 'Upload up to 8 photos at once using the photos field.' });
    if (error instanceof HttpError) return res.status(error.status).json({ code: error.code, message: error.message });
    if (dbUnavailable(error)) return res.set('Retry-After', '3').status(503).json({ code: 'DATABASE_UNAVAILABLE', message: 'The database is temporarily unavailable. Please try again.' });
    if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ code: 'INVALID_REQUEST', message: 'Invalid request.' });
    console.error(error);
    res.status(500).json({ code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' });
  });
}
