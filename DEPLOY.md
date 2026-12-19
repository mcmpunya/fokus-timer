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
  gives you an `https://…` URL that works for push from any device. Set it as
  `BASE_URL` if you also want QStash to schedule alarms from the tunnel.

## 3. Docker + Caddy on a VPS (recommended)

Files included: `Dockerfile`, `docker-compose.yml`, `Caddyfile`.
Caddy handles HTTPS certificates automatically (Let's Encrypt).

```bash
# on a fresh server with Docker installed
git clone <your-repo> fokus && cd fokus

cat > .env <<'EOF'
FOKUS_DOMAIN=fokus.example.com
# optional — external alarm scheduler via Upstash QStash:
# QSTASH_TOKEN=...
# QSTASH_CURRENT_SIGNING_KEY=...
# QSTASH_NEXT_SIGNING_KEY=...
EOF

docker compose up -d --build
```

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
- Set env vars: `BASE_URL=https://<your-app-url>`, optionally `QSTASH_*`
  and `VAPID_*`.
- Make sure the platform does not sleep the service on idle (Render free
  tier spins down — that kills push scheduling; paid tier or a
  cron ping `/api/push/key` every minute as a cheap workaround).

## 5. Vercel (serverless — limited)

The app builds and runs on Vercel, with one big caveat: the platform mounts
the project read-only, so `lib/db.js` automatically falls back to an
ephemeral SQLite copy in `/tmp` (you'll see one
`[fokus] cannot open ... falling back to ephemeral` line at boot). What that
means in practice:

- Settings/stats sync works while an instance stays warm, but **every cold
  start begins from an empty database** — synced data disappears, push
  subscriptions are lost and VAPID keys are regenerated, so the alarm push
  stops until notifications are toggled off/on again.
- QStash scheduling itself is stateless, but delivery depends on the
  subscription rows above, so it suffers the same resets.
- Fine for trying the app out or a demo. For real daily use (accounts that
  keep their history, alarms that keep working) use the Docker/VPS flow in
  section 3, or an external database.

## 6. Without Docker (any server with Node 22.5+)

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

## 7. Accounts and data sync (no sign-in)

There is no login any more. Each browser installation owns a random
`local_…` account id, generated once and kept in `localStorage`; the app
sends it as the `x-fokus-user` header on sync requests, and the server keys
settings, stats and push subscriptions by it.

- The id is a UUID — 122 bits of entropy — so guessing another
  installation's account is not practical. It is identification, not
  authentication: anyone who obtains the id can read/write that account's
  synced data. Fine for a personal deployment; don't expose one instance to
  untrusted users.
- Settings and stats always live in `localStorage` first; the server copy is
  a mirror. Clearing site data removes the account id (a fresh one is
  created on next launch — the server copy stays, orphaned).
- Clearing `data/fokus.db` (or the `fokus-data` volume) resets accounts,
  synced data **and** VAPID keys (push subscriptions stop working until
  users re-enable notifications).
- The public origin is still logged at boot:
  ```bash
  docker compose logs app | grep "fokus"
  # [fokus] base URL: https://fokus.example.com     <- QStash callbacks land here
  # [fokus] base URL: not set — QStash inactive, internal scheduler runs
  ```

## 8. Android: alarm sound and getting the app back

What happens when a session ends on Android depends on the app state:

| State | What fires |
| --- | --- |
| App open, screen on | In-app chime + toast (screen stays on via wake lock while a session runs) |
| Screen off / app in background | Server-sent push → system notification with sound + vibration |
| Browser fully stopped by the OS | The push waits at the push service; it shows as soon as Chrome reconnects |

A web app cannot force itself to the foreground — Android only allows that
for native apps. The closest equivalent is a **heads-up notification**:
it slides over whatever you're doing, plays the alarm sound, and tapping it
focuses or reopens Fokus (the service worker does this on `notificationclick`).
The timer state survives because it is persisted with a timestamp, so the
app comes back showing the correct remaining time.

To make it behave like a real alarm on Android:

1. **Install Fokus to the home screen** and open it from there (notifications
   and push work best from the installed PWA).
2. **Give the site's notification channel high importance**: Android
   Settings → Apps → Chrome (or your browser) → Notifications → find the
   Fokus/site entry → allow, set to *Urgent/Heads-up*, pick a loud alarm
   sound, enable lock-screen display. (This channel is created the first
   time the site sends a notification — trigger one with *Send test
   notification* first.)
3. **Exempt the browser from battery optimization**: Settings → Apps →
   Chrome → Battery → *Unrestricted*. Otherwise Android may delay the push
   that sounds the alarm.
4. Test with *Send test notification* in Settings, then run a 1-minute
   focus session with the screen off.

Wake lock note: while a session runs and Fokus is on screen, the app keeps
the display awake so the chime can play on time; lock the phone and the
lock is released automatically — the push notification takes over.

## 9. QStash (Upstash) as the external alarm scheduler

By default alarms are delivered by a built-in interval worker in the app
process. That is fine for a single always-on container, but an external
scheduler is more robust across restarts and scaling.

Set these in `.env` to switch to QStash:

```
QSTASH_TOKEN=...
QSTASH_CURRENT_SIGNING_KEY=...
QSTASH_NEXT_SIGNING_KEY=
BASE_URL=https://fokus.example.com   # or FOKUS_DOMAIN — QStash must be able to reach the app
```

How it works:

- Starting a session publishes a one-shot QStash message
  (`Upstash-Not-Before` = session end) targeted at `POST /api/push/fire`.
- At the scheduled second, Upstash calls that endpoint. The call is
  verified via the HS256 `Upstash-Signature` JWT — issuer must be
  "Upstash", the token must be unexpired, the `sub` claim must match the
  fire URL, and the `body` claim must equal `base64url(SHA-256(body))`.
  Anything unsigned or tampered is rejected with 401.
- If the push send fails transiently, the endpoint returns 502 and QStash
  retries (`Upstash-Retries: 3`).
- Re-scheduling or stopping a timer cancels the pending QStash message too,
  so a replaced session never rings late.
- **Safety net:** if the QStash callback never lands (unreachable origin,
  exhausted retries, rejected signature), the internal worker takes the
  event over ~90s after it was due. An alarm is never lost silently.
- With *Repeating alarm* enabled, a closed app hears the alarm again every
  minute (up to twice more) until the notification's **Stop** is tapped;
  **Snooze** re-arms it 5 minutes later.

Notes:

- QStash only activates with a public origin: local `npm run dev` keeps
  using the internal scheduler (Upstash cannot reach `localhost`).
- Verify the active mode in the logs (`docker compose logs app`):
  `/api/push/schedule` answers with `"scheduler": "qstash"` or `"internal"`.
- Free QStash tier is more than enough for personal use.

### Troubleshooting: the timer push didn't fire

Watch the app logs while a session runs. What you see tells you where it
broke:

| Log line at timer start | Meaning |
| --- | --- |
| `[push] alarm scheduled: event=… scheduler=internal` | Internal worker owns it — no QStash env or publish failed (reason logged right above). |
| `[push] alarm scheduled: event=… scheduler=qstash <id>` | Upstash owns it — the public origin must be reachable from the internet. |

| Log line around the end time | Meaning |
| --- | --- |
| *(nothing at all)* + `scheduler=qstash` | Upstash never reached the app: check that `BASE_URL` really is publicly reachable (open `https://your-domain/api/push/fire` — it must answer `404 qstash_not_configured`/`401`, not a proxy error). |
| `[qstash] fire callback REJECTED` | The request arrived but the signature failed: verify `QSTASH_CURRENT_SIGNING_KEY` matches the Upstash console exactly (both keys are long random strings). |
| `[push] event=…: QStash callback Ns overdue — internal takeover` | Upstash missed, the app fired it itself — alarm delivered, just late. |
| `[push] event=…: delivered` | The push left the server. If nothing showed on the phone: check the site's notification channel is set to *Urgent* on Android, and that the app is subscribed (Settings → *Send test notification*). |
| `[push] event=…: FAILED (…)` | The push service rejected the send — 404/410 means the subscription died; re-enable notifications in the app. |
| `attempts >= 3` give-up | Three send attempts failed; the event row is closed. Check network/DNS out of the container. |

## 10. Environment variables

See `.env.example` for the full list. The important ones for external
hosting:

| Variable | Purpose |
| --- | --- |
| `BASE_URL` | Public origin; required for QStash callbacks to reach the app. **Must match what the browser sees.** |
| `QSTASH_TOKEN` / `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY` | External alarm scheduler via Upstash (optional; needs `BASE_URL`/`FOKUS_DOMAIN`). |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Fixed push keys (recommended when deploying fresh, so DB resets don't break subscriptions). Generate with `npx web-push generate-vapid-keys`. |
| `FOKUS_DB` | SQLite path (default `./data/fokus.db`, `/app/data/fokus.db` in Docker). |
