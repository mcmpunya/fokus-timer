import { NextResponse } from "next/server";
import { scheduleAlarmEvent, ALARM_REPEATS } from "../../../../lib/push";

export const dynamic = "force-dynamic";

// Registers the session-end alarm: one pending event per device — inserting
// replaces (and cancels) the previous one. QStash is used when configured.
export async function POST(request) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint.startsWith("https://")) {
    return NextResponse.json({ error: "invalid_endpoint" }, { status: 400 });
  }

  const mode = ["focus", "short", "long"].includes(body?.mode) ? body.mode : "focus";
  const lang = body?.lang === "ms" ? "ms" : "en";
  const endAt = Number(body?.endAt);
  const now = Date.now();
  if (!Number.isFinite(endAt) || endAt < now - 60000 || endAt > now + 86400000) {
    return NextResponse.json({ error: "invalid_end_at" }, { status: 400 });
  }

  // Real-alarm behaviour is opt-in per device: the client sends its
  // "Repeating alarm" setting so a closed app re-rings only when wanted.
  const repeat = body?.repeat ? ALARM_REPEATS : 0;

  const { eventId, qstashId } = await scheduleAlarmEvent({ endpoint, mode, lang, endAt, repeat });

  return NextResponse.json({ ok: true, eventId, scheduler: qstashId ? "qstash" : "internal" });
}
