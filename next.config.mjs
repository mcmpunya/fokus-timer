/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The preview gateway sends a different Host header; allow dev assets from any origin.
  allowedDevOrigins: ["fokus-local.alwadykitchen.biz"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
