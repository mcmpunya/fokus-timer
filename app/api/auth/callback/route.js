import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isGoogleConfigured, upsertUser, createSession, sessionCookie, redirectUri } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

function decodeIdToken(idToken) {
  const parts = String(idToken).split(".");
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function GET(request) {
  const failure = (reason) => NextResponse.redirect(new URL(`/?auth=${reason}`, request.url));

  if (!isGoogleConfigured()) return failure("unconfigured");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");
  if (error) return failure("denied");
  if (!code) return failure("missing_code");

  const store = await cookies();
  const expectedState = store.get("fokus_oauth_state")?.value;
  store.delete("fokus_oauth_state");
  if (!state || !expectedState || state !== expectedState) return failure("state");

  let tokens;
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri(request),
        grant_type: "authorization_code",
      }),
    });
    if (!response.ok) return failure("token");
    tokens = await response.json();
  } catch {
    return failure("token");
  }

  // The id_token arrives straight from Google's token endpoint over TLS, so
  // decoding its payload here is sufficient; no separate signature check needed.
  const profile = decodeIdToken(tokens.id_token);
  if (!profile) return failure("profile");

  const user = upsertUser({
    id: profile.sub,
    email: profile.email || null,
    name: profile.name || null,
    picture: profile.picture || null,
    provider: "google",
  });

  const session = createSession(user.id);
  const response = NextResponse.redirect(new URL("/?auth=ok", request.url));
  response.cookies.set(sessionCookie(session.token));
  return response;
}
