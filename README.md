# Decoration Voting · December 25, Day 1

The Vue SPA runs on **Vercel**. It talks directly to one long-running **Render** Express instance for REST and Server-Sent Events (SSE). **Aiven PostgreSQL** stores teams, photo keys and ballots. Browsers load public images directly from **Cloudflare R2**. Render holds the write credentials; they are never part of the frontend build.

## Local development

Use **Node.js 22.19+** (`nvm use`) and npm. Use Docker Compose for a local database, or skip Docker and supply your own PostgreSQL connection.

```sh
npm ci
cp server/.env.example .env # Skip this if you already have a .env to use.
cp client/.env.example client/.env
docker compose up -d --wait postgres
# Set a real development admin password, JWT secret, and development R2 credentials in .env.
npm run dev
```

Open `/vote`, `/admin`, or `/projector` at `http://localhost:5173`. The browser calls `http://localhost:3000` directly, with no Vite proxy. For testing on a phone over Wi-Fi, replace `localhost` with the computer's LAN address in `VITE_API_BASE_URL`, `CORS_ORIGIN`, and `PUBLIC_BASE_URL`, and allow both ports through the local firewall. Database and R2 credentials never go into `client/.env`.

To use your own database, put `DATABASE_URL` in the repository-root `.env` and set `DATABASE_CA_CERT` to the CA PEM for remote PostgreSQL. In `.env`, wrap the entire multiline PEM in quotes, including the `BEGIN CERTIFICATE` and `END CERTIFICATE` lines, or use a single line with literal `\n` escapes. The backend and migration command use the same settings: exported environment variables take precedence over the root `.env`, with `server/.env` still supported for variables not set elsewhere. Neither file should be committed. Development can use cleartext PostgreSQL on loopback only.

`npm run dev` and `npm start` apply PostgreSQL migrations to the configured database before starting the API. `npm run migrate` runs just the migrations and inserts missing default teams/settings without replacing existing event data. Once the API is running, `/api/health` runs a read-only PostgreSQL query to confirm connectivity.

## Deploy

### 1. Aiven PostgreSQL

1. Create and start an Aiven for PostgreSQL service. Create or select the database for this event and a database user with permission to create and migrate its schema.
2. Copy the PostgreSQL service URI. Download the service CA certificate from Aiven's connection details.
3. Set Render's `DATABASE_URL` to the URI without `sslmode` or other TLS query options. Paste the CA PEM into `DATABASE_CA_CERT` (multiline text or literal `\n`). The API explicitly verifies the certificate and limits the shared pool to five connections. If you restrict Aiven network access, allow Render's outbound addresses for the selected region.

### 2. Cloudflare R2

1. Create a dedicated event bucket. Create an R2 API token with **Object Read & Write** access scoped to that bucket. Keep the account ID, access key ID and secret access key in Render only.
2. Enable public reads through a custom domain on the bucket, or use the bucket's `r2.dev` URL for development or a small event. `r2.dev` is rate-limited; prefer a custom domain for event traffic. Public access is only for display images; the ballot does not upload directly from the browser.
3. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `R2_PUBLIC_BASE_URL` on Render. The last variable is the public HTTPS origin, not the S3 API endpoint.

### 3. Render API

1. Create one Node **Web Service** from the repository root (or use `render.yaml`). Use **exactly one instance** and leave autoscaling off. No persistent disk or same-origin static hosting is needed.
2. Set the build command to `npm ci --omit=dev -w server` and the start command to `npm run migrate && node server/index.js`. Use `/api/health` as the health-check path. Render injects `PORT`; Express binds to `0.0.0.0`.
3. Set the variables listed in [`server/.env.example`](server/.env.example), with `NODE_ENV=production`, a real admin username/password, a long random `JWT_SECRET`, and the Aiven/R2 settings above. Set both `CORS_ORIGIN` and `PUBLIC_BASE_URL` to the exact browser-facing Vercel origin (no path). If the final Vercel URL isn't known yet, update these settings and redeploy after step 4.
4. Check `https://<service>.onrender.com/api/health` for `{ "ok": true, "time": "…" }`. A database outage returns HTTP 503. The API closes SSE connections on shutdown and clients reconnect automatically. Free plans can sleep; consider upgrading before event day.

### 4. Vercel SPA

1. Import the same repository as a Vercel project and select **`client`** as the root directory. Leave **Include source files outside of the Root Directory** enabled so the install can see the workspace lockfile. Use the Vite preset (`npm run build`, output `dist`).
2. Set `VITE_API_BASE_URL=https://<service>.onrender.com` in the production environment and deploy. It is a public, build-time origin. Do not put any backend secrets in Vercel. A preview or custom domain needs an API configured to allow that exact origin.
3. Open `/vote`, `/admin` and `/projector` directly on the Vercel URL. `client/vercel.json` only rewrites SPA routes to `index.html`; REST and SSE connect directly to Render. The QR generated by `/api/admin/share` points to the Vercel `/vote` route.

Optional: set `VITE_PREVIEW_VOTE_URL` in `client/.env` or in Vercel before building (for example, `https://your-preview.vercel.app/vote`). This changes only the link shown next to and copied by the admin **Copy** button, not the QR code or API origin. If unset, the button copies the server-provided public voting link.

### Existing photos

Start from an empty PostgreSQL database for a new event. If upgrading an existing **PostgreSQL** deployment with photos, back up the database and images, then copy existing main and thumbnail objects to R2 before switching traffic. Migration `002_r2_photo_keys.js` preserves photo IDs and order, maps `<uuid>.webp` to `teams/<teamNumber>/<uuid>.webp` and `<uuid>-thumb.webp` to `teams/<teamNumber>/<uuid>_thumb.webp`; it cannot copy image bytes. For an old local-only event, import historical data separately if needed, or re-upload its photos through the dashboard.

## Event-day checklist

1. Power on Aiven if it's paused. Wake Render by opening `/api/health`, or upgrade it in advance. Confirm the health check and projector stream before attendees arrive.
2. At `/admin`, upload JPG, PNG, WebP, HEIC or HEIF photos (up to eight per batch, 10 MB each), reorder them, and verify the thumbnails and full-size images display. HEIC/HEIF uploads use the primary HEVC image and are converted to WebP for browser display.
3. Set the event title and a future deadline in **Asia/Phnom_Penh (UTC+7)**. Save, then select **Open voting**. If the deadline passed while voting was enabled, extending it reopens voting; if manually locked, select **Open voting** again.
4. Open `/projector` in full-screen mode. On a phone with Wi-Fi disabled, scan the QR, submit a partial ballot, and confirm scores update. Prefer rehearsal services. If you must rehearse against the live database, remove rehearsal ballots before real voting begins; the reset removes **all** ballots.
5. Print or display the QR and the Vercel URL. At the end, let the countdown expire or select **Lock voting**. Ties share a rank (e.g. `1, 1, 3`), so final results may show more than three teams.

One vote is enforced per browser token, not per person. Clearing both local storage and cookies, using a different browser, or opening an incognito profile can result in a new token. Retrying with the same token cannot add points.

### Admin removal API

The dashboard asks for confirmation before any of the menu actions below. The endpoints require an admin bearer token and return `204 No Content` on success. The vote actions do not change the deadline or open/closed setting.

| Method and path | Effect |
| --- | --- |
| `DELETE /api/admin/votes` | Removes every ballot and rating. All devices can vote again while voting is open. |
| `DELETE /api/admin/teams/:id/votes` | Removes only this team's ratings. Ballots with ratings for other teams remain; devices whose ballots became empty can vote again. |
| `DELETE /api/admin/teams/:id/photos` | Removes all photos from this team and attempts to delete their originals and thumbnails from R2. Votes are unaffected. |

## Verification

```sh
npm test -w server -- --test-name-pattern='competition ranks|one team is enough|exact deadline'
VITE_API_BASE_URL=https://your-service.onrender.com npm run build
```

The original HTTP integration test still targets the former database; the command above runs the unaffected unit tests. Run a deployed smoke check with a phone ballot over cellular, a public R2 image load, and a Render restart with an open projector tab.
