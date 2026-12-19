import db from "./db";

// ── Local identity (no sign-in) ───────────────────────────────────────────────
// Google OAuth is gone. Each installation owns a random "local_…" id kept in
// the browser's localStorage (see lib/identity.js) and sends it with every
// syncing request in the x-fokus-user header. Routes resolve the caller with
// localUser(request) and key settings/stats/push subscriptions by that id.
//
// This is identification, not authentication: the id is 122+ bits of random
// entropy (a UUID), so guessing another installation's account is not
// practical, but anyone who obtains the id can read/write that account's
// synced data. Intended for a personal or trusted deployment.

export const USER_HEADER = "x-fokus-user";

const ID_PATTERN = /^local_[A-Za-z0-9_-]{8,64}$/;

export function isValidLocalUserId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

// The calling installation's user, or null when the header is missing/invalid.
export function localUser(request) {
  const value = request?.headers?.get?.(USER_HEADER) || "";
  if (!isValidLocalUserId(value)) return null;
  const row = db.prepare("SELECT id FROM users WHERE id = ?").get(value);
  if (!row) {
    db.prepare(
      `INSERT INTO users (id, email, name, picture, provider, created_at)
       VALUES (?, NULL, NULL, NULL, 'local', ?)
       ON CONFLICT(id) DO NOTHING`
    ).run(value, Date.now());
  }
  return { id: value, provider: "local" };
}
