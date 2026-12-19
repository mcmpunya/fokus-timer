// Public-origin resolution shared by the OAuth flow and the QStash scheduler.
// Kept dependency-free so it can be imported from anywhere (routes,
// instrumentation, workers) without pulling in request-only modules.

function stripTrailing(value) {
  return String(value).replace(/\/+$/, "");
}

// The public origin from env, or null when not configured.
//   BASE_URL     — explicit, e.g. "https://fokus.example.com"
//   FOKUS_DOMAIN — bare domain, gets an https:// prefix
export function configuredBase() {
  if (process.env.BASE_URL) return stripTrailing(process.env.BASE_URL);
  if (process.env.FOKUS_DOMAIN) {
    const domain = stripTrailing(process.env.FOKUS_DOMAIN).replace(/^https?:\/\//, "");
    return `https://${domain}`;
  }
  return null;
}
