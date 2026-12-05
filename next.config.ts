import type { NextConfig } from "next";

// Pages get a per-request nonce-based Content-Security-Policy from src/proxy.ts.
// These headers apply to every response.
const common = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const config: NextConfig = {
  poweredByHeader: false,
  // Lets phones on the LAN load dev-mode assets (only used by `npm run lan:dev`).
  allowedDevOrigins: process.env.LAN_HOST ? [process.env.LAN_HOST] : [],
  async headers() {
    return [
      { source: "/:path*", headers: common },
      // JSON only: nothing in an API response may load or run anything.
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }] },
    ];
  },
};

export default config;
