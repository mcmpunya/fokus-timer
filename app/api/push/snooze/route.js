import { NextResponse } from "next/server";
import { scheduleAlarmEvent, ALARM_REPEATS } from "../../../../lib/push";

export const dynamic = "force-dynamic";

const MODES = new Set(["focus", "short", "long"]);
const SNOOZE_MS = 5 * 60 * 1000;

// Called from the notification's "Snooze 5 min" action (service worker) or
// from the in-app alarm overlay. Re-schedules the same alarm five minutes
// from now through whatever scheduler is active (QStash if configured,
// otherwise the internal worker).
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
  const mode = MODES.has(body?.mode) ? body.mode : "focus";
  const lang = body?.lang === "ms" ? "ms" : "en";

  // Keep the repeating-alarm preference from the snoozing device: the
  // service worker forwards it from the push payload, the app from settings.
  const repeat = body?.repeat ? ALARM_REPEATS : 0;

  const { eventId, qstashId } = await scheduleAlarmEvent({
    endpoint,
    mode,
    lang,
    endAt: Date.now() + SNOOZE_MS,
    repeat,
  });

  return NextResponse.json({ ok: true, minutes: SNOOZE_MS / 60000, eventId, scheduler: qstashId ? "qstash" : "internal" });
}
