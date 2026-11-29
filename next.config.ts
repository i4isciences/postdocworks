import type { NextConfig } from "next";
import path from "node:path";
import { config } from "dotenv";

config({ path: path.join(process.cwd(), "app", "doc2postdoc", ".env"), override: false });

const appUrl = (process.env.D2P_APP_URL || "https://doc2postdoc.org").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "euusmimokvzlfjorwwau.supabase.co" }],
  },
  // the sign-in email templates are read by the two routes that send those emails
  outputFileTracingIncludes: {
    "/api/credentials/submit": ["./supabase/templates/*.html"],
    "/api/doc2postdoc/auth": ["./supabase/templates/*.html"],
  },
  // Once eyewee.id points at this app, eyewee.id/<ID> goes to that member's public page.
  async redirects() {
    const memberIds = ["eyewee.id", "www.eyewee.id"].map((host) => ({
      source: "/:code([A-Za-z0-9-]{8,16})",
      has: [{ type: "host" as const, value: host }],
      destination: `${appUrl}/id/:code`,
      permanent: false,
    }));
    // pages this site no longer has
    return [...memberIds, ...["/waitlist", "/doc2postdoc"].map((source) => ({ source, destination: "/", permanent: false }))];
  },
  poweredByHeader: false,
  async headers() {
    const everywhere = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // no other site may put these pages in a frame
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
      // the microphone is for Hold to talk, on this site only
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
      { key: "Strict-Transport-Security", value: "max-age=63072000" },
    ];
    return [
      { source: "/:path*", headers: everywhere },
      { source: "/id/:code", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
