// Runs once when the Next.js server process boots (dev or production).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startPushWorker } = await import("./lib/push.js");
  startPushWorker();

  // Surface the public origin at boot. It only matters for QStash (Upstash
  // calls POST /api/push/fire back into the app), but a wrong BASE_URL is the
  // #1 reason scheduled pushes never arrive — the app looks healthy while
  // Upstash cannot reach it. This line makes the effective value visible in
  // `docker compose logs app` immediately.
  const { configuredBase } = await import("./lib/env.js");
  const base = configuredBase();
  console.log(
    `[fokus] base URL: ${base || "not set — QStash inactive, internal scheduler runs"}`
  );
}
