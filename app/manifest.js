export default function manifest() {
  return {
    name: "Fokus — Pomodoro Timer",
    short_name: "Fokus",
    description:
      "A calm pomodoro timer with gentle sounds, daily stats, and settings that stay in sync on your device.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f0e9",
    theme_color: "#e0532c",
    lang: "en",
    dir: "ltr",
    categories: ["productivity", "lifestyle"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
