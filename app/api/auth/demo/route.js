import { NextResponse } from "next/server";
import { isGoogleConfigured, upsertUser, createSession, sessionCookie } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

// Local demo sign-in: lets the preview exercise account sync without Google keys.
export async function POST() {
  if (isGoogleConfigured()) {
    return NextResponse.json({ error: "demo_disabled" }, { status: 403 });
  }
  const user = upsertUser({
    id: "demo-user",
    email: "demo@fokus.local",
    name: "Demo User",
    picture: null,
    provider: "demo",
  });
  const session = createSession(user.id);
  const response = NextResponse.json({ ok: true, user });
  response.cookies.set(sessionCookie(session.token));
  return response;
}
