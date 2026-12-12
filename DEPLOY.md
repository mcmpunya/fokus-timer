# Deploying Fokus externally

Fokus is a single long-running Node process: Next.js serves the UI/API,
SQLite (`data/fokus.db`) stores settings/stats/subscriptions, and an
in-process scheduler delivers web push when sessions end. That means it needs
a **persistent filesystem and an always-on process** — a plain VPS or any
container platform with a volume. It is *not* a fit for serverless
(Vercel/Lambda): the filesystem is wiped between requests and the push
scheduler cannot keep running.

## 1. Web push requirements (read this first)

Push only works from a **secure context**. The service worker and
`pushManager` are silently unavailable otherwise:

| Origin | Service worker + push |
| --- | --- |
| `http://localhost` / `http://127.0.0.1` (any port) | works |
| `https://anything` | works |
| `http://0.0.0.0:3032`, `http://192.168.x.x:3032`, `http://myhost:3032` | **does not work** |

This is the usual reason "it doesn't work": the app is opened via `0.0.0.0`
or a LAN IP. Use `http://localhost:3032` on the same machine, or deploy
behind HTTPS.

Other requirements:

- **iOS Safari (16.4+)**: notifications only work when Fokus is installed to
  the home screen (Share → Add to Home Screen), then opened from that icon.
- **Desktop**: the push arrives while the browser is running (tab closed is
  fine). If the browser process is fully quit, delivery pauses until it
  reopens — that is a platform limitation, not a bug.
- **VAPID keys must be stable.** They are generated once and stored in the
  database. If you wipe `data/fokus.db`, every existing subscription stops
  working (users must toggle Notifications off/on). Keep the DB volume, or
  pin keys via `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` env vars.

## 2. Testing web push

1. Open Fokus on `http://localhost:PORT` or your HTTPS URL.
2. Settings → Notifications → on. Accept the browser permission prompt.
   (If it says "blocked": click the lock icon in the address bar →
   Notifications → Allow, then reload.)
3. Settings → **Send test notification** → a system notification must pop up
   within a second or two. This verifies the full chain:
   browser subscription → server → push service → service worker → OS.
4. Real session test: start a focus session (set it to 1 minute in
   Settings), switch tabs or minimize the window. The notification fires at
   session end even with the tab closed — the server sends it.

Testing from a phone without deploying:

- **Android + USB**: `adb reverse tcp:3000 tcp:3000`, then open
  `http://localhost:3000` in the phone's browser — it hits your computer and
  counts as a secure context.
- **Tunnel**: `cloudflared tunnel --url http://localhost:3000` (or ngrok)
  gives you an `https://…` URL that works for push from any device.
  Push itself needs no extra config; only Google sign-in would need
  `BASE_URL` set to the tunnel URL and the redirect URI registered.

## 3. Docker + Caddy on a VPS (recommended)

Files included: `Dockerfile`, `docker-compose.yml`, `Caddyfile`.
Caddy handles HTTPS certificates automatically (Let's Encrypt).

```bash
# on a fresh server with Docker installed
git clone <your-repo> fokus && cd fokus

cat > .env <<'EOF'
FOKUS_DOMAIN=fokus.example.com
GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
EOF

docker compose up -d --build
```

Before that, in Google Cloud Console → Credentials → OAuth client:

1. Authorised JavaScript origin: `https://fokus.example.com`
2. Authorised redirect URI: `https://fokus.example.com/api/auth/callback`
   (= `BASE_URL` + `/api/auth/callback` — compose sets `BASE_URL` already)

Notes:

- Data lives in the `fokus-data` volume (SQLite DB with VAPID keys inside).
  Back it up: `docker compose exec app cat /app/data/fokus.db > backup.db`
  (stop the app first for a consistent copy).
- Update: `git pull && docker compose up -d --build`.
- Logs: `docker compose logs -f app` (look for `[push] worker started`).

## 4. Container platforms (Railway / Render / Fly.io)

Works well — they run long-lived containers:

- Create a service from this repo (Dockerfile is detected automatically).
- Add a **persistent volume** mounted at `/app/data`.
- Set env vars: `BASE_URL=https://<your-app-url>`, Google keys,
  optionally `VAPID_*`.
- Make sure the platform does not sleep the service on idle (Render free
  tier spins down — that kills push scheduling; paid tier or a
  cron ping `/api/push/key` every minute as a cheap workaround).

## 5. Without Docker (any server with Node 22.5+)

```bash
npm ci
npm run build
BASE_URL=https://fokus.example.com npm start   # serves on :3000
```

Put Caddy or nginx in front for TLS. The smallest possible Caddyfile:

```
fokus.example.com {
    reverse_proxy localhost:3000
}
```

## 6. Environment variables

See `.env.example` for the full list. The important ones for external
hosting:

| Variable | Purpose |
| --- | --- |
| `BASE_URL` | Public origin; used for the Google OAuth redirect URI. **Must match what the browser sees.** |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in (omit → demo account). |
| `GOOGLE_REDIRECT_URI` | Full redirect URI override; wins over `BASE_URL`. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Fixed push keys (recommended when deploying fresh, so DB resets don't break subscriptions). Generate with `npx web-push generate-vapid-keys`. |
| `FOKUS_DB` | SQLite path (default `./data/fokus.db`, `/app/data/fokus.db` in Docker). |
