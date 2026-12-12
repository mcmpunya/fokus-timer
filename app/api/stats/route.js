import { NextResponse } from "next/server";
import { getSessionUser } from "../../../lib/auth";
import db from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = db
    .prepare("SELECT date, sessions, focus_minutes FROM daily_stats WHERE user_id = ? ORDER BY date")
    .all(user.id);
  return NextResponse.json({
    days: rows.map((row) => ({
      date: row.date,
      sessions: Number(row.sessions) || 0,
      focusMinutes: Number(row.focus_minutes) || 0,
    })),
  });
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

  const date = String(body?.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "invalid_date" }, { status: 400 });
  }
  const sessions = Math.max(0, Math.min(1000, Math.floor(Number(body?.sessions) || 0)));
  const focusMinutes = Math.max(0, Math.min(24000, Math.floor(Number(body?.focusMinutes) || 0)));

  db.prepare(
    `INSERT INTO daily_stats (user_id, date, sessions, focus_minutes) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET
       sessions = MAX(sessions, excluded.sessions),
       focus_minutes = MAX(focus_minutes, excluded.focus_minutes)`
  ).run(user.id, date, sessions, focusMinutes);

  return NextResponse.json({ ok: true });
}
