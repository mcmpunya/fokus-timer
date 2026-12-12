import { NextResponse } from "next/server";
import { getSessionUser } from "../../../lib/auth";
import db from "../../../lib/db";
import { normalizeSettings } from "../../../lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const row = db.prepare("SELECT json FROM settings WHERE user_id = ?").get(user.id);
  let settings = null;
  if (row) {
    try {
      settings = normalizeSettings(JSON.parse(row.json));
    } catch {
      settings = null;
    }
  }
  return NextResponse.json({ settings });
}

export async function PUT(request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const settings = normalizeSettings(body && body.settings);
  db.prepare(
    `INSERT INTO settings (user_id, json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`
  ).run(user.id, JSON.stringify(settings), Date.now());

  return NextResponse.json({ ok: true, settings });
}
