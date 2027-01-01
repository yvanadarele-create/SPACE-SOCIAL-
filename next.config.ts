import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.VERCEL ? undefined : "standalone",
  poweredByHeader: false,
  outputFileTracingIncludes: { "/**": ["./content/legal/**", "./drizzle/**"] },
  serverExternalPackages: ["pg", "sharp"],
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  async headers() {
    // Camera and microphone stay switched off everywhere except in the room of a booked session. The later entry wins.
    const room = { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" };
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }, ...["", "/fr"].map((l) => ({ source: `${l}/bookings/:id/room`, headers: [room] }))];
  },
};
export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
