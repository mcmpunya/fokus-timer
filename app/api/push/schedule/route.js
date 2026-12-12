import { NextResponse } from "next/server";
import db from "../../../../lib/db";

export const dynamic = "force-dynamic";

const MODES = new Set(["focus", "short", "long"]);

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
  const endAt = Number(body?.endAt);
  const now = Date.now();
  if (!Number.isFinite(endAt) || endAt < now - 60000 || endAt > now + 86400000) {
    return NextResponse.json({ error: "invalid_end_at" }, { status: 400 });
  }

  // One pending event per device at a time: replacing cancels the previous.
  // node:sqlite is synchronous, so the pair below cannot interleave in-process.
  db.prepare("DELETE FROM push_events WHERE endpoint = ? AND sent = 0").run(endpoint);
  db.prepare(
    "INSERT INTO push_events (endpoint, end_at, mode, lang, attempts, sent, created_at) VALUES (?, ?, ?, ?, 0, 0, ?)"
  ).run(endpoint, Math.round(endAt), mode, lang, now);

  return NextResponse.json({ ok: true });
}
