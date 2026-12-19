import { NextResponse } from "next/server";
import db from "../../../../lib/db";
import { verifyQstashRequest, isQstashConfigured } from "../../../../lib/qstash";
import { configuredBase } from "../../../../lib/env";
import { deliverAlarmEvent } from "../../../../lib/push";

export const dynamic = "force-dynamic";

// Called by Upstash QStash at the scheduled moment. The Upstash-Signature JWT
// must verify against our signing keys (iss, exp, destination URL, and the
// hashed body claim), and the event row must still be pending — if the user
// replaced/stopped the timer meanwhile, or the internal worker already took
// the event over (QStash late by >90s), this is a logged no-op.
export async function POST(request) {
  if (!isQstashConfigured()) {
    return NextResponse.json({ error: "qstash_not_configured" }, { status: 404 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("upstash-signature");
  const expectedUrl = `${configuredBase()}/api/push/fire`;
  if (!verifyQstashRequest(rawBody, signature, expectedUrl)) {
    console.warn(
      `[qstash] fire callback REJECTED (signature check failed) — has signature: ${Boolean(signature)}`
    );
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let body = null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const eventId = Number(body?.eventId);
  const event = Number.isFinite(eventId)
    ? db.prepare("SELECT * FROM push_events WHERE id = ?").get(eventId)
    : null;
  if (!event || event.sent) {
    // Stopped/snoozed/replaced, or already fired by the internal takeover.
    // Acknowledge with 200 so QStash stops retrying.
    console.log(
      `[push] qstash fire for event=${eventId}: ${event ? "already handled" : "no pending row (stopped/replaced)"} — skipping`
    );
    return NextResponse.json({ ok: true, skipped: true });
  }

  const result = await deliverAlarmEvent(event, "qstash");
  if (result.ok || result.gone) return NextResponse.json({ ok: true });
  // 502 makes QStash retry (Upstash-Retries) — a transient push-service error
  // shouldn't lose the alarm.
  return NextResponse.json({ error: result.error || "send_failed" }, { status: 502 });
}
