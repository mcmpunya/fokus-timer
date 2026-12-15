const CACHE = "fokus-shell-v3";
const PRECACHE = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];

// Notification copy used when a push arrives while the app is closed.
const COPY = {
  en: {
    focus: { title: "Focus session complete", body: "Great work. Time for a break." },
    break: { title: "Break over", body: "Time to get back to focus." },
    test: { title: "Fokus test notification", body: "Push is working! Session alerts will reach this device." },
  },
  ms: {
    focus: { title: "Sesi fokus selesai", body: "Kerja bagus. Masa untuk rehat." },
    break: { title: "Rehat tamat", body: "Masa untuk kembali fokus." },
    test: { title: "Notifikasi ujian Fokus", body: "Push berfungsi! Amaran sesi akan sampai ke peranti ini." },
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
        data: { url: "/" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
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
