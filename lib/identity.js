// Client-side local identity — replaces Google sign-in.
// Each installation generates a random "local_…" id once and keeps it in
// localStorage. API sync calls (settings, stats, push subscription) send it
// in the x-fokus-user header, and the server keys the data by it. No account,
// no password, no sign-in: the browser storage is the account.

const IDENTITY_KEY = "fokus.user.v1";
const ID_PATTERN = /^local_[A-Za-z0-9_-]{8,64}$/;

// Storage can be unavailable (private mode); keep one id per page session so
// syncs still work for as long as the tab lives.
let sessionFallback = null;

function randomId() {
  if (typeof window === "undefined") return "";
  const crypto = window.crypto || window.msCrypto;
  if (crypto?.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Load this installation's account id, creating it on first use.
export function localUserId() {
  if (typeof window === "undefined") return null;
  try {
    let id = window.localStorage.getItem(IDENTITY_KEY);
    if (id && ID_PATTERN.test(id)) return id;
    id = `local_${randomId()}`;
    window.localStorage.setItem(IDENTITY_KEY, id);
    return id;
  } catch {
    if (!sessionFallback) sessionFallback = `local_${randomId()}`;
    return sessionFallback;
  }
}

// Header name shared by every syncing fetch; mirrors lib/auth.js on the server.
export const USER_HEADER = "x-fokus-user";

// Standard headers for JSON sync calls carrying the local identity.
export function identityHeaders(extra = {}) {
  const id = localUserId();
  const headers = { ...extra };
  if (id) headers[USER_HEADER] = id;
  return headers;
}
