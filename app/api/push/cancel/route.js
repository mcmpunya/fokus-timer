import { NextResponse } from "next/server";
import { cancelAlarmEvents } from "../../../../lib/push";

export const dynamic = "force-dynamic";

// Drops the pending alarm for a device, including the QStash message when
// the external scheduler owns it.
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

  const cancelled = await cancelAlarmEvents(endpoint);
  return NextResponse.json({ ok: true, cancelled });
}
