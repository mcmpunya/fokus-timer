const CACHE = "fokus-shell-v4";
const PRECACHE = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];

// Notification copy used when a push arrives while the app is closed.
const COPY = {
  en: {
    focus: { title: "Focus session complete", body: "Great work. Time for a break." },
    break: { title: "Break over", body: "Time to get back to focus." },
    test: { title: "Fokus test notification", body: "Push is working! Session alerts will reach this device." },
    snooze: "Snooze 5 min",
    stop: "Stop",
  },
  ms: {
    focus: { title: "Sesi fokus selesai", body: "Kerja bagus. Masa untuk rehat." },
    break: { title: "Rehat tamat", body: "Masa untuk kembali fokus." },
    test: { title: "Notifikasi ujian Fokus", body: "Push berfungsi! Amaran sesi akan sampai ke peranti ini." },
    snooze: "Tunda 5 min",
    stop: "Henti",
  },
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.endsWith(".png") || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

// ── Web Push ──────────────────────────────────────────────────────────────────
// The server's scheduler sends the session-ending push; it wakes this worker
// even when the app is closed, so the notification fires on time.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const mode = data.mode === "short" || data.mode === "long" || data.mode === "test" ? data.mode : "focus";
  const kind = mode === "test" ? "test" : mode === "focus" ? "focus" : "break";
  const lang = data.lang === "ms" ? "ms" : "en";
  const copy = (COPY[lang] || COPY.en)[kind];
  // The user's "Repeating alarm" preference, forwarded when snoozing so the
  // snoozed alarm re-rings the same way as the original one.
  const repeats = data.rep === true;

  event.waitUntil(
    (async () => {
      // If the app is open and visible it already handles completion itself
      // (chime + toast); only notify when nobody is looking. Test pushes
      // always show, so the button can verify delivery.
      if (mode !== "test") {
        const windows = await self.clients.matchAll({ type: "window" });
        const visible = windows.some((client) => client.visibilityState === "visible");
        if (visible) return;
      }
      const strings = COPY[lang] || COPY.en;
      const isTest = mode === "test";
      await self.registration.showNotification(copy.title, {
        body: copy.body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: "fokus-session",
        renotify: true, // re-sound when a new session-end replaces an undismissed alert
        requireInteraction: true, // stays in the shade until tapped or dismissed
        vibrate: mode === "focus" ? [140, 70, 140] : [90, 60, 90],
        timestamp: Date.now(),
        silent: false, // system notification sound: the only sound that works while closed
        // Real-alarm behaviour: Snooze re-rings in 5 min, Stop silences it
        // (and cancels the server-side repeats). Test pushes skip the actions.
        ...(isTest
          ? {}
          : { actions: [{ action: "snooze", title: strings.snooze }, { action: "stop", title: strings.stop }] }),
        data: {
          url: "/",
          endpoint: data.endpoint || "",
          mode: mode === "test" ? "focus" : mode,
          lang,
          snoozeable: !isTest,
          rep: !isTest && repeats,
        },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};

  // Snooze: re-schedule the same alarm five minutes out, no app switch.
  if (event.action === "snooze" && data.endpoint && data.snoozeable) {
    event.notification.close();
    event.waitUntil(
      fetch("/api/push/snooze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: data.endpoint, mode: data.mode, lang: data.lang, repeat: data.rep === true }),
      }).catch(() => {})
    );
    return;
  }

  // Stop: silence this alarm and drop the remaining server-side repeats,
  // so it doesn't ring again a minute later.
  if (event.action === "stop" && data.endpoint) {
    event.notification.close();
    event.waitUntil(
      fetch("/api/push/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: data.endpoint }),
      }).catch(() => {})
    );
    return;
  }

  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("/");
    })()
  );
});
