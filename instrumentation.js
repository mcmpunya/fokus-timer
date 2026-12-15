// Runs once when the Next.js server process boots (dev or production).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startPushWorker } = await import("./lib/push.js");
  startPushWorker();

  // Surface the OAuth base at boot: the #1 login issue in Docker is a
  // BASE_URL/FOKUS_DOMAIN that never reached the container, and this line
  // makes it visible in `docker compose logs app` immediately.
  const { configuredBase } = await import("./lib/auth.js");
  const base = configuredBase();
  console.log(`[auth] base URL: ${base || "not set — using proxy headers / request host"}`);
}
