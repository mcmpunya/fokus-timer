import { generateVAPIDKeys, sendNotification } from "web-push";
import db from "./db";
import { scheduleAlarm, cancelAlarm, isQstashConfigured } from "./qstash";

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
// The payload always carries the endpoint so the service worker can offer
// snooze/stop (it needs to tell the server which device to re-schedule).

export async function sendPush(subscription, payload) {
  try {
    await sendNotification(
      subscription,
      JSON.stringify({ ...payload, endpoint: subscription.endpoint }),
      pushOptions()
    );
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

export async function pushToEndpoint(endpoint, payload) {
  const sub = db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?")
    .get(endpoint);
  if (!sub) return { ok: false, gone: true };
  return sendPush({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
}

// ── Alarm scheduling ──────────────────────────────────────────────────────────
// One pending alarm per device: inserting replaces anything still pending.
// QStash (external scheduler) is used when configured; the delivery moment
// then belongs to Upstash, and the internal worker skips qstash_id rows —
// except when they are overdue by more than QSTASH_TAKEOVER_MS, in which case
// it takes over so a broken public origin never loses an alarm silently.

const TICK_MS = 5000;
const MAX_ATTEMPTS = 3;
const QSTASH_TAKEOVER_MS = 90_000;
// Real-alarm behaviour: a closed app hears the alarm again every minute,
// at most this many extra times, unless the user stops or snoozes it.
export const ALARM_REPEATS = 2;
const ALARM_REPEAT_GAP_MS = 60_000;

export async function scheduleAlarmEvent({ endpoint, mode, lang, endAt, repeat = ALARM_REPEATS }) {
  // Drop anything still pending for this device — including its QStash
  // message, otherwise a replaced timer's callback could still ring later.
  const stale = db
    .prepare("SELECT id, qstash_id FROM push_events WHERE endpoint = ? AND sent = 0")
    .all(endpoint);
  db.prepare("DELETE FROM push_events WHERE endpoint = ? AND sent = 0").run(endpoint);
  for (const row of stale) {
    if (row.qstash_id) await cancelAlarm(row.qstash_id);
  }

  const result = db
    .prepare(
      "INSERT INTO push_events (endpoint, end_at, mode, lang, attempts, sent, created_at, qstash_id, repeat) VALUES (?, ?, ?, ?, 0, 0, ?, NULL, ?)"
    )
    .run(endpoint, Math.round(endAt), mode, lang, Date.now(), repeat);
  const eventId = Number(result.lastInsertRowid);

  let qstashId = null;
  if (isQstashConfigured()) {
    qstashId = await scheduleAlarm({ eventId, endpoint, mode, lang }, endAt);
    if (qstashId) {
      db.prepare("UPDATE push_events SET qstash_id = ? WHERE id = ?").run(qstashId, eventId);
    }
  }

  console.log(
    `[push] alarm scheduled: event=${eventId} mode=${mode} scheduler=${qstashId ? `qstash ${qstashId}` : "internal"} fires=${new Date(endAt).toISOString()} repeat=${repeat}`
  );
  return { eventId, qstashId };
}

export async function cancelAlarmEvents(endpoint) {
  const pending = db
    .prepare("SELECT id, qstash_id FROM push_events WHERE endpoint = ? AND sent = 0")
    .all(endpoint);
  db.prepare("DELETE FROM push_events WHERE endpoint = ? AND sent = 0").run(endpoint);
  const { cancelAlarm: cancel } = await import("./qstash");
  for (const event of pending) {
    if (event.qstash_id) await cancel(event.qstash_id);
  }
  if (pending.length) {
    console.log(`[push] cancelled ${pending.length} pending alarm(s) for …${endpoint.slice(-14)}`);
  }
  return pending.length;
}

// ── Delivery ──────────────────────────────────────────────────────────────────
// Shared by the internal worker and the QStash callback. The row is claimed
// atomically (attempts++ only when still unsent), so whichever path gets
// there first fires the alarm and the other becomes a logged no-op.

export async function deliverAlarmEvent(event, via) {
  const claim = db
    .prepare("UPDATE push_events SET attempts = attempts + 1 WHERE id = ? AND sent = 0")
    .run(event.id);
  if (!claim.changes) return { ok: true, alreadyHandled: true };

  let result;
  try {
    result = await pushToEndpoint(event.endpoint, {
      mode: event.mode,
      lang: event.lang,
      rep: Number(event.repeat) > 0, // the service worker re-schedules with it
    });
  } catch (error) {
    console.error(`[push] event=${event.id} via=${via} threw:`, error?.message || error);
    return { ok: false, error: "send_failed" };
  }

  if (result.ok || result.gone) {
    db.prepare("UPDATE push_events SET sent = 1 WHERE id = ?").run(event.id);
  }

  const repeats = Number(event.repeat) > 0 ? Number(event.repeat) : 0;
  if (result.ok && repeats > 0) {
    try {
      await scheduleAlarmEvent({
        endpoint: event.endpoint,
        mode: event.mode,
        lang: event.lang,
        endAt: Date.now() + ALARM_REPEAT_GAP_MS,
        repeat: repeats - 1,
      });
    } catch (error) {
      console.error(`[push] arming repeat for event=${event.id} failed:`, error?.message || error);
    }
  }

  if (result.gone) {
    console.log(`[push] event=${event.id} via=${via}: subscription gone — cleaned up`);
  } else {
    console.log(
      `[push] event=${event.id} via=${via}: ${result.ok ? "delivered" : `FAILED (${result.error})`}` +
        (result.ok && repeats > 0 ? ` — rings again in ${ALARM_REPEAT_GAP_MS / 1000}s unless stopped` : "")
    );
  }
  return result;
}

// ── Internal fallback scheduler ───────────────────────────────────────────────
// Owns every event without a qstash_id, and takes over QStash-owned events
// that are more than QSTASH_TAKEOVER_MS overdue (callback never landed:
// unreachable origin, rejected signature, exhausted retries).

function tick() {
  try {
    const now = Date.now();

    // Give up on events that failed too many times.
    db.prepare("UPDATE push_events SET sent = 1 WHERE sent = 0 AND attempts >= ?").run(MAX_ATTEMPTS);

    const due = db
      .prepare(
        `SELECT * FROM push_events
         WHERE sent = 0 AND end_at <= ? AND attempts < ?
           AND (qstash_id IS NULL OR end_at <= ?)
         ORDER BY end_at LIMIT 50`
      )
      .all(now, MAX_ATTEMPTS, now - QSTASH_TAKEOVER_MS);

    for (const event of due) {
      const via = event.qstash_id ? "takeover" : "internal";
      if (event.qstash_id) {
        console.log(
          `[push] event=${event.id}: QStash callback ${Math.round((now - event.end_at) / 1000)}s overdue — internal takeover`
        );
      }
      deliverAlarmEvent(event, via).catch(() => {});
    }

    // Purge anything older than a day.
    db.prepare("DELETE FROM push_events WHERE created_at < ?").run(now - 86400000);
  } catch (error) {
    console.error("[push] tick failed:", error);
  }
}

export function startPushWorker() {
  if (globalThis.__fokusPushWorker) return;
  try {
    getVapidKeys();
  } catch (error) {
    // The worker must survive a flaky first read; sends will surface the error.
    console.error("[push] VAPID init failed:", error?.message || error);
  }
  globalThis.__fokusPushWorker = true;
  const id = setInterval(tick, TICK_MS);
  if (typeof id === "object" && "unref" in id) id.unref?.();
  tick();
  console.log(`[push] worker started (every ${TICK_MS / 1000}s)`);
}
