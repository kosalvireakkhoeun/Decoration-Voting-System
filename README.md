# Decoration Voting · December 25, Day 1

A mobile ballot for seven decoration teams, an admin dashboard, and a live read-only projector view. The Vue SPA runs on Vite in development; Express can serve the compiled SPA and API on one origin in production.

## Local setup

Use **Node.js 22.19+** and npm.

```sh
npm ci
cp .env.example .env
# Set ADMIN_PASSWORD and a unique JWT_SECRET in .env.
npm run dev
```

| Page | Development URL |
| --- | --- |
| Public ballot | `http://localhost:5173/` |
| Admin | `http://localhost:5173/admin` |
| Projector | `http://localhost:5173/projector` |

Startup applies Knex migrations and seeds Groups 1–7 and a closed default event once. `npm run db:migrate` runs the same migrations without starting the app. SQLite data defaults to `data/voting.sqlite`; generated WebP photos and thumbnails default to `uploads/`. Both are ignored by Git.

## Configuration

Set variables in the root `.env` or inject them into the process environment.

| Variable | What to set |
| --- | --- |
| `NODE_ENV` | `development` locally; `production` on the venue host |
| `PORT` | Express HTTP port, default `3000` |
| `PUBLIC_BASE_URL` | Browser-facing origin, also used for the QR and CORS. Use a reachable LAN url for local phone tests, never `localhost`. Production requires `https://`. |
| `DATABASE_URL` | `sqlite:./data/voting.sqlite` locally; a `postgresql://…` connection string in production |
| `UPLOAD_DIR` | Persistent writable directory for photos; default `./uploads` |
| `JWT_SECRET` | Unique production secret, e.g. output of `openssl rand -hex 32` |
| `ADMIN_USERNAME` | Single admin username; default `admin` |
| `ADMIN_PASSWORD` | Admin password, hashed with bcrypt at startup. Use 72 bytes or fewer. |
| `ADMIN_PASSWORD_HASH` | Optional precomputed bcrypt hash instead of `ADMIN_PASSWORD`. Use only one setting. |
| `TRUST_PROXY_HOPS` | `0` by default; use `1` only when exactly one trusted proxy is in front of the app and the backend isn't directly reachable |
| `VOTE_RATE_LIMIT` | Requests per minute per source IP, default `3000`. Tune for the shared Wi-Fi. IP is not used for vote eligibility. |

## Event-day runbook

1. Sign in at `/admin`. Upload JPG, PNG, or WebP photos for the seven teams (up to eight at a time; 10 MB each). Drag thumbnails or use the arrows to reorder. Check the ballot on a phone.
2. Set the event title and a future deadline in **Asia/Phnom_Penh (UTC+7)**, then save. Click **Open voting** when attendees are ready. Deadline and lock are checked by the server for every new ballot.
3. Copy the public link or download the QR PNG. Scan it on the venue network before posting it. Open `/projector` on the display machine and use the browser’s full-screen mode.
4. Use **Lock voting** to close immediately. If voting closed automatically and the toggle is still enabled, setting a future deadline reopens it. If you explicitly locked it, set a future deadline and click **Open voting** again.
5. The projector shows final results at close. Scores are sums, not averages. Ties use competition ranking (for example `1, 1, 3`), so the final view can include more than three teams. Teams without ratings remain visible with zero points during voting but are omitted from final placements.

The one-ballot rule is per browser/device token, not proof of unique identity. Clearing both local storage and cookies, changing browsers, or using an incognito profile can produce a new token. A retry with the same token cannot add points. There is deliberately no destructive vote-reset control; use a separate staging database for rehearsal.

## Deploy behind HTTPS

1. Provision PostgreSQL with backups and a service account able to run the migrations. Mount a persistent `UPLOAD_DIR`; back it up alongside the database.
2. Set production environment variables, then run `npm ci`, `npm run build`, `npm run db:migrate`, and `npm start`. Run one Express process under a service manager. Disk uploads and the SSE broadcaster are single-instance; scaling to multiple replicas requires shared storage and cross-process event delivery.
3. Terminate TLS at a trusted proxy and serve all paths from the same HTTPS origin. Do not expose the Express port directly. If using Nginx, for example:

   ```nginx
   location / {
     client_max_body_size 85m;
     proxy_pass http://127.0.0.1:3000;
     proxy_http_version 1.1;
     proxy_set_header Host $host;
     proxy_set_header X-Forwarded-Proto $scheme;
     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
     proxy_set_header Connection "";
     proxy_buffering off;
     proxy_read_timeout 75s;
   }
   ```

   Ensure SSE is not buffered or compressed by any intermediary, and that idle timeouts exceed the heartbeat interval (15 seconds). Allow enough simultaneous connections for the audience. Confirm projector updates and reconnection on the venue network.

## Checks

```sh
npm test       # Node unit and SQLite HTTP integration tests
npm run build  # production SPA bundle
npm audit      # dependency advisory review
```

Public endpoints are rooted at `/api/public`, authenticated endpoints at `/api/admin`. `GET /api/public/stats` serves the same total-submissions and leaderboard snapshot used by the SSE `leaderboard` event, for 5-second fallback polling. The `settings` event carries the public event snapshot so connected ballots also pick up photo and team-name changes.
