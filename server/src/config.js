import dotenv from 'dotenv';
import { X509Certificate } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({
  path: ['../../.env', '../.env'].map(path => fileURLToPath(new URL(path, import.meta.url)))
});

const httpUrl = z.url({ protocol: /^https?$/ });
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_BASE_URL: httpUrl,
  CORS_ORIGIN: httpUrl,
  JWT_SECRET: z.string().min(32),
  ADMIN_USERNAME: z.string().min(1).max(100),
  ADMIN_PASSWORD: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72),
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/i),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(3),
  R2_PUBLIC_BASE_URL: httpUrl
});

const origin = (value, name, production) => {
  const url = new URL(value);
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password || (production && url.protocol !== 'https:')) {
    throw new Error(`${name} must be an ${production ? 'HTTPS' : 'HTTP(S)'} origin`);
  }
  return url.origin;
};

export function loadDatabaseConfig(input = process.env) {
  const parsed = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(input.DATABASE_URL);
  if (!parsed.success) throw new Error('DATABASE_URL must be a PostgreSQL connection URL');
  const url = new URL(parsed.data);
  // pg connection-string TLS options can override the explicit CA configuration.
  for (const key of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'sslnegotiation']) url.searchParams.delete(key);
  const ca = input.DATABASE_CA_CERT?.replace(/\\n/g, '\n').trim();
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!ca && (input.NODE_ENV === 'production' || !local)) throw new Error('DATABASE_CA_CERT is required for remote PostgreSQL');
  if (ca) {
    const certs = ca.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
    try {
      if (!certs.length || ca.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g, '').trim()) throw new Error();
      for (const cert of certs) new X509Certificate(cert);
    } catch {
      throw new Error('DATABASE_CA_CERT must contain the complete PostgreSQL CA PEM. Quote multiline values in .env.');
    }
  }
  return { connectionString: url.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : false };
}

export function loadConfig(input = process.env) {
  const env = schema.parse(input);
  const production = input.NODE_ENV === 'production';
  if (production && (env.JWT_SECRET.startsWith('replace-') || env.ADMIN_PASSWORD.startsWith('replace-'))) throw new Error('Set real admin credentials and a unique JWT_SECRET');
  return {
    production, port: env.PORT, database: loadDatabaseConfig(input),
    publicBaseUrl: origin(env.PUBLIC_BASE_URL, 'PUBLIC_BASE_URL', production), corsOrigin: origin(env.CORS_ORIGIN, 'CORS_ORIGIN', production),
    jwtSecret: env.JWT_SECRET, username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD,
    r2AccountId: env.R2_ACCOUNT_ID, r2AccessKeyId: env.R2_ACCESS_KEY_ID, r2SecretAccessKey: env.R2_SECRET_ACCESS_KEY,
    r2Bucket: env.R2_BUCKET, r2PublicBaseUrl: origin(env.R2_PUBLIC_BASE_URL, 'R2_PUBLIC_BASE_URL', production)
  };
}
