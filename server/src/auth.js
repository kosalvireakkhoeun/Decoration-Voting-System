import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError } from './http.js';

const login = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72) });
export function limit({ max, windowMs, message }) {
  return rateLimit({ limit: max, windowMs, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ code: 'RATE_LIMITED', message }) });
}

export async function adminRouter(config) {
  const router = express.Router();
  const passwordHash = config.passwordHash ?? await bcrypt.hash(config.password, 12);
  router.post('/login', limit({ max: 20, windowMs: 15 * 60_000, message: 'Too many login attempts. Try again later.' }), async (req, res) => {
    const credentials = login.parse(req.body);
    const valid = await bcrypt.compare(credentials.password, passwordHash);
    if (!valid || credentials.username !== config.username) throw new HttpError(401, 'Incorrect username or password.', 'INVALID_LOGIN');
    res.json({ token: jwt.sign({}, config.jwtSecret, { algorithm: 'HS256', subject: config.username, issuer: 'decoration-voting', audience: 'admin', expiresIn: '8h' }) });
  });
  router.use((req, _res, next) => {
    try {
      const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
      jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], subject: config.username, issuer: 'decoration-voting', audience: 'admin' });
      next();
    } catch { next(new HttpError(401, 'Please sign in as admin.', 'AUTH_REQUIRED')); }
  });
  router.get('/session', (_req, res) => res.json({ username: config.username }));
  return router;
}
