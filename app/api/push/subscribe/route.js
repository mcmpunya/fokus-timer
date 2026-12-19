import { NextResponse } from "next/server";
import db from "../../../../lib/db";
import { isValidLocalUserId } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

function asString(value) {
  return typeof value === "string" ? value : "";
}

export async function POST(request) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const endpoint = asString(body?.endpoint);
  const p256dh = asString(body?.keys?.p256dh ?? body?.p256dh);
  const auth = asString(body?.keys?.auth ?? body?.auth);

  if (!endpoint.startsWith("https://") || endpoint.length > 2048) {
    return NextResponse.json({ error: "invalid_endpoint" }, { status: 400 });
  }
  if (!p256dh || p256dh.length > 512 || !auth || auth.length > 512) {
    return NextResponse.json({ error: "invalid_keys" }, { status: 400 });
  }

  // Optional local account id (no sign-in): associated with the subscription
  // so the server knows which installation owns it.
  const userId = isValidLocalUserId(body?.userId) ? body.userId : null;

  db.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
       user_id = excluded.user_id`
  ).run(endpoint, p256dh, auth, userId, Date.now());

  return NextResponse.json({ ok: true });
}
