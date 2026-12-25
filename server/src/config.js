import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const root = fileURLToPath(new URL('../../', import.meta.url));
dotenv.config({ path: resolve(root, '.env') });

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_BASE_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
  DATABASE_URL: z.string().regex(/^(sqlite:.+|postgres(?:ql)?:\/\/.+)$/).default('sqlite:./data/voting.sqlite'),
  UPLOAD_DIR: z.string().default('./uploads'),
  JWT_SECRET: z.string().min(24).default('development-only-secret-change-me'),
  ADMIN_USERNAME: z.string().min(1).default('admin'),
  ADMIN_PASSWORD: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72).optional(),
  ADMIN_PASSWORD_HASH: z.string().regex(/^\$2[ab]\$\d\d\$[./A-Za-z0-9]{53}$/).optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
  VOTE_RATE_LIMIT: z.coerce.number().int().positive().default(3000)
});

export function loadConfig(input = process.env) {
  const env = schema.parse(input);
  const base = new URL(env.PUBLIC_BASE_URL);
  if (base.pathname !== '/' || base.search || base.hash || base.username || base.password) throw new Error('PUBLIC_BASE_URL must be an origin');
  const production = env.NODE_ENV === 'production';
  if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD_HASH) throw new Error('Configure only one admin password setting');
  if (production && (base.protocol !== 'https:' || !env.DATABASE_URL.startsWith('postgres') || !input.JWT_SECRET || env.JWT_SECRET.includes('change-me') || env.JWT_SECRET === 'replace-with-a-long-random-secret' || (!env.ADMIN_PASSWORD_HASH && (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD === 'replace-with-your-password')))) {
    throw new Error('Production requires HTTPS PUBLIC_BASE_URL, PostgreSQL, a unique JWT_SECRET, and real admin credentials');
  }
  return {
    production, port: env.PORT, publicBaseUrl: base.origin, databaseUrl: env.DATABASE_URL,
    uploadDir: resolve(root, env.UPLOAD_DIR), jwtSecret: env.JWT_SECRET,
    username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD ?? (env.ADMIN_PASSWORD_HASH ? undefined : 'admin-dev-only'),
    passwordHash: env.ADMIN_PASSWORD_HASH, trustProxy: env.TRUST_PROXY_HOPS, voteRateLimit: env.VOTE_RATE_LIMIT
  };
}
