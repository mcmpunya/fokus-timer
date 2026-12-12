// Runs once when the Next.js server process boots (dev or production).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startPushWorker } = await import("./lib/push.js");
  startPushWorker();
}
