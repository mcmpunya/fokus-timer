import { NextResponse } from "next/server";
import db from "../../../../lib/db";
import { sendPush } from "../../../../lib/push";

export const dynamic = "force-dynamic";

// Sends one immediate push to the caller's subscription so the whole
// chain (browser subscription -> server -> push service -> service worker
// -> notification) can be verified with a single tap in Settings.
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

  const lang = body?.lang === "ms" ? "ms" : "en";

  const sub = db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?")
    .get(endpoint);
  if (!sub) {
    return NextResponse.json({ error: "not_subscribed" }, { status: 404 });
  }

  const result = await sendPush(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    { mode: "test", lang }
  );

  if (result.ok) return NextResponse.json({ ok: true });
  return NextResponse.json({ error: result.error || "send_failed" }, { status: 502 });
}
