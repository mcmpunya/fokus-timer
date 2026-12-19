import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { configuredBase } from "./env";

// ── QStash (Upstash) external scheduler ───────────────────────────────────────
// When configured, session-end alarms are published as one-shot QStash
// messages. Upstash calls POST /api/push/fire at the scheduled second, so
// alarms fire even across app restarts — no in-process interval needed.
//
// Requires (all of these, or QStash stays off and the internal scheduler runs):
//   QSTASH_TOKEN                — for publishing / cancelling
//   QSTASH_CURRENT_SIGNING_KEY — to verify the callback signature
//   QSTASH_NEXT_SIGNING_KEY    — rotation key, optional but recommended
// Plus a public origin (BASE_URL or FOKUS_DOMAIN) so QStash can reach us.
//
// Safety net: the internal worker takes over any QStash-owned event that is
// still pending ~90s after it was due (see lib/push.js), so a broken public
// origin or an exhausted QStash retry never loses an alarm silently.

const API = "https://qstash.upstash.io/v2";

export function isQstashConfigured() {
  return Boolean(
    process.env.QSTASH_TOKEN &&
      (process.env.QSTASH_CURRENT_SIGNING_KEY || process.env.QSTASH_NEXT_SIGNING_KEY) &&
      configuredBase()
  );
}

function signingKeys() {
  return [process.env.QSTASH_CURRENT_SIGNING_KEY, process.env.QSTASH_NEXT_SIGNING_KEY].filter(Boolean);
}

// ── Publishing ────────────────────────────────────────────────────────────────

// Schedule delivery of `payload` to our /api/push/fire endpoint at
// `notBeforeMs` (epoch milliseconds). Returns the QStash message id, or
// null on any failure — the caller then keeps the internal fallback.
export async function scheduleAlarm(payload, notBeforeMs) {
  if (!isQstashConfigured()) return null;
  const target = `${configuredBase()}/api/push/fire`;
  try {
    const response = await fetch(`${API}/publish/${target}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.QSTASH_TOKEN}`,
        "Content-Type": "application/json",
        "Upstash-Not-Before": String(Math.floor(notBeforeMs / 1000)),
        "Upstash-Retries": "3",
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.log(
        `[qstash] publish failed (${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}) — falling back to internal scheduler`
      );
      return null;
    }
    const data = await response.json().catch(() => ({}));
    const messageId = data.messageId || null;
    console.log(`[qstash] published ${messageId || "?"} → fires ${new Date(notBeforeMs).toISOString()}`);
    return messageId;
  } catch (error) {
    console.log(`[qstash] publish error: ${error?.message || error} — falling back to internal scheduler`);
    return null;
  }
}

// Cancel a scheduled (not yet delivered) QStash message.
export async function cancelAlarm(messageId) {
  if (!process.env.QSTASH_TOKEN || !messageId) return false;
  try {
    const response = await fetch(`${API}/messages/${encodeURIComponent(messageId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.QSTASH_TOKEN}` },
    });
    if (!response.ok && response.status !== 404) {
      console.log(`[qstash] cancel ${messageId} responded ${response.status}`);
    }
    return response.ok;
  } catch (error) {
    console.log(`[qstash] cancel error: ${error?.message || error}`);
    return false;
  }
}

// ── Callback verification ──────────────────────────────────────────────────────
// QStash signs every delivery with a JWT in the "Upstash-Signature" header.
// The JWT is HS256-signed with the account's signing key — the same strings
// this server holds as QSTASH_CURRENT_SIGNING_KEY / QSTASH_NEXT_SIGNING_KEY —
// and its payload carries (per Upstash docs):
//   iss "Upstash"            sub <destination URL>
//   exp / nbf timestamps     body = base64url(SHA-256(raw request body))
// The body claim is the *hash* of the body, unpadded; both key variants are
// accepted (rotation), and during rotation Upstash may send several
// comma-joined signatures — any one that verifies is enough.

function sha256Base64url(text) {
  return createHash("sha256").update(text).digest("base64url").replace(/=+$/, "");
}

function hmacBase64url(text, key) {
  return createHmac("sha256", key).update(text).digest("base64url");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifyQstashRequest(rawBody, signatureHeader, expectedUrl) {
  const tokens = String(signatureHeader || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!tokens.length || !signingKeys().length) return false;

  const bodyHash = sha256Base64url(rawBody);
  const nowSeconds = Date.now() / 1000;

  for (const token of tokens) {
    const parts = token.split(".");
    if (parts.length !== 3) continue;
    const [head, payload, digest] = parts;

    let signed = false;
    for (const key of signingKeys()) {
      if (safeEqual(digest, hmacBase64url(`${head}.${payload}`, key))) {
        signed = true;
        break;
      }
    }
    if (!signed) continue;

    try {
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      if (claims.iss !== "Upstash") continue;
      // Small tolerance for clock skew between Upstash and this server.
      if (!Number.isFinite(claims.exp) || nowSeconds > claims.exp + 5) continue;
      if (Number.isFinite(claims.nbf) && nowSeconds < claims.nbf - 5) continue;
      if (expectedUrl && typeof claims.sub === "string" && claims.sub !== expectedUrl) continue;
      if (typeof claims.body === "string") {
        if (!safeEqual(String(claims.body).replace(/=+$/, ""), bodyHash)) continue;
      }
      return true;
    } catch {
      continue;
    }
  }
  return false;
}
