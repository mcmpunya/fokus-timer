import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { isGoogleConfigured, redirectUri, appUrl } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

const SCOPES = ["openid", "email", "profile"];

export async function GET(request) {
  if (!isGoogleConfigured()) {
    return NextResponse.redirect(appUrl(request, "/?auth=unconfigured"));
  }

  const state = randomBytes(16).toString("hex");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "online");
  url.searchParams.set("prompt", "select_account");

  const response = NextResponse.redirect(url);
  response.cookies.set("fokus_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 600,
  });
  return response;
}
