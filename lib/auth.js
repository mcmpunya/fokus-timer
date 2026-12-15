import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import db from "./db";

export const SESSION_COOKIE = "fokus_session";
export const SESSION_DAYS = 30;

export function isGoogleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// The public origin of the app, used for OAuth redirect URIs and post-login
// redirects. Resolution order:
//   1. BASE_URL          — explicit, e.g. "https://fokus.example.com"
//   2. FOKUS_DOMAIN      — bare domain, gets an https:// prefix (compose flow)
//   3. X-Forwarded-Host / X-Forwarded-Proto headers from the reverse proxy
//   4. request origin    — whatever host the browser actually used
// Trailing slashes (and a path prefix in BASE_URL) are fine.
function stripTrailing(value) {
  return String(value).replace(/\/+$/, "");
}

function firstHeader(request, name) {
  const raw = request.headers.get(name);
  return raw ? raw.split(",")[0].trim() : "";
}

export function configuredBase() {
  if (process.env.BASE_URL) return stripTrailing(process.env.BASE_URL);
  if (process.env.FOKUS_DOMAIN) {
    const domain = stripTrailing(process.env.FOKUS_DOMAIN).replace(/^https?:\/\//, "");
    return `https://${domain}`;
  }
  return null;
}

function baseUrl(request) {
  const configured = configuredBase();
  if (configured) return configured;
  // Proxy-aware fallback: Caddy/nginx forward the original host and scheme.
  const host = firstHeader(request, "x-forwarded-host") || firstHeader(request, "host");
  const proto = firstHeader(request, "x-forwarded-proto");
  if (host && proto) return `${proto}://${host}`;
  return request.nextUrl.origin;
}

// The OAuth redirect URI sent to Google.
export function redirectUri(request) {
  if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI;
  return `${baseUrl(request)}/api/auth/callback`;
}

// Absolute URL back into the app (used for post-auth redirects). Honoring
// the public origin matters behind a reverse proxy: the OAuth flow comes back
// through the public origin, but request.url may only show the internal
// host (e.g. 0.0.0.0:3032) — redirecting there would land the user on the
// wrong origin, where the session cookie doesn't exist.
export function appUrl(request, path = "/") {
  const base = baseUrl(request);
  return new URL(`${base}/${String(path).replace(/^\//, "")}`);
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  db.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    expiresAt,
    now
  );
  return { token, expiresAt };
}

export async function getSessionUser() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.picture, u.provider, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`
    )
    .get(hashToken(token));
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(hashToken(token));
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    picture: row.picture,
    provider: row.provider,
  };
}

export function destroySession() {
  return cookies().then(async (store) => {
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) {
      db.prepare("DELETE FROM sessions WHERE id = ?").run(hashToken(token));
    }
    store.delete(SESSION_COOKIE);
  });
}

export function sessionCookie(token, { secure = false, maxAge = SESSION_DAYS * 24 * 60 * 60 } = {}) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge,
  };
}

export function upsertUser({ id, email, name, picture, provider }) {
  const now = Date.now();
  db.prepare(
    `INSERT INTO users (id, email, name, picture, provider, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name,
       picture = excluded.picture, provider = excluded.provider`
  ).run(id, email || null, name || null, picture || null, provider || "google", now);
  return db.prepare("SELECT id, email, name, picture, provider FROM users WHERE id = ?").get(id);
}
