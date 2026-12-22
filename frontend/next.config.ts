import { resolve } from "node:path";
import type { NextConfig } from "next";

const appHost = (() => {
  try {
    return process.env.APP_URL ? new URL(process.env.APP_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return ["/", "/dashboard", "/dashboard-executivo", "/consulta-emendas"].map(source => ({
      source, headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
    }));
  },
  logging: { incomingRequests: false },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: { root: resolve(process.cwd(), "..") },
  allowedDevOrigins: [
    "**.run.app",
    "**.googleusercontent.com",
    "127.0.0.1",
    ...(appHost ? [appHost] : []),
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
