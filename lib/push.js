import { generateVAPIDKeys, sendNotification } from "web-push";
import db from "./db";

// ── VAPID keys ────────────────────────────────────────────────────────────────
// Priority: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY env > app_config table >
// generate once and persist, so the keypair survives restarts.

export function getVapidKeys() {
  if (globalThis.__fokusVapid) return globalThis.__fokusVapid;

  let keys = null;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    const rows = db
      .prepare("SELECT key, value FROM app_config WHERE key IN ('vapid_public','vapid_private')")
      .all();
    const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    if (map.vapid_public && map.vapid_private) {
      keys = { publicKey: map.vapid_public, privateKey: map.vapid_private };
    }
  }

  if (!keys) {
    const generated = generateVAPIDKeys();
    keys = { publicKey: generated.publicKey, privateKey: generated.privateKey };
    const insert = db.prepare("INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)");
    insert.run("vapid_public", keys.publicKey);
    insert.run("vapid_private", keys.privateKey);
    console.log("[push] generated and stored a new VAPID keypair");
  }

  globalThis.__fokusVapid = keys;
  return keys;
}

function pushOptions() {
  const { publicKey, privateKey } = getVapidKeys();
  return {
    vapidDetails: {
      subject: process.env.VAPID_SUBJECT || "mailto:dev@fokus.local",
      publicKey,
      privateKey,
    },
    TTL: 24 * 60 * 60, // seconds: keep the message at the push service for a day
  };
}

// ── Sending ───────────────────────────────────────────────────────────────────
export async function sendPush(subscription, payload) {
  try {
    await sendNotification(subscription, JSON.stringify(payload), pushOptions());
    return { ok: true };
  } catch (error) {
    const status = error && error.statusCode;
    if (status === 404 || status === 410) {
      // The subscription is gone (user revoked permission / uninstalled).
      db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(subscription.endpoint);
      db.prepare("DELETE FROM push_events WHERE endpoint = ?").run(subscription.endpoint);
      return { ok: false, gone: true };
    }
    return { ok: false, error: status || "send_failed" };
  }
}

// ── Scheduler worker ──────────────────────────────────────────────────────────
// The web app only runs while it is open; sessions must fire when it is closed,
// so the server owns the schedule and pushes at the right moment.

const TICK_MS = 5000;
const MAX_ATTEMPTS = 3;

function tick() {
  try {
    const now = Date.now();

    // Give up on events that failed too many times.
    db.prepare("UPDATE push_events SET sent = 1 WHERE sent = 0 AND attempts >= ?").run(MAX_ATTEMPTS);

    const due = db
      .prepare(
        "SELECT * FROM push_events WHERE sent = 0 AND end_at <= ? AND attempts < ? ORDER BY end_at LIMIT 50"
      )
      .all(now, MAX_ATTEMPTS);

    for (const event of due) {
      db.prepare("UPDATE push_events SET attempts = attempts + 1 WHERE id = ?").run(event.id);
      const sub = db
        .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?")
        .get(event.endpoint);
      if (!sub) {
        db.prepare("UPDATE push_events SET sent = 1 WHERE id = ?").run(event.id);
        continue;
      }
      sendPush(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        { mode: event.mode, lang: event.lang }
      )
        .then((result) => {
          if (result.ok || result.gone) {
            db.prepare("UPDATE push_events SET sent = 1 WHERE id = ?").run(event.id);
          } else {
            console.log(`[push] delivery failed (event ${event.id}): ${result.error}`);
          }
        })
        .catch(() => {});
    }

    // Purge anything older than a day.
    db.prepare("DELETE FROM push_events WHERE created_at < ?").run(now - 86400000);
  } catch (error) {
    console.error("[push] tick failed:", error);
  }
}

export function startPushWorker() {
  if (globalThis.__fokusPushWorker) return;
  getVapidKeys();
  globalThis.__fokusPushWorker = true;
  const id = setInterval(tick, TICK_MS);
  if (typeof id === "object" && "unref" in id) id.unref?.();
  tick();
  console.log(`[push] worker started (every ${TICK_MS / 1000}s)`);
}
