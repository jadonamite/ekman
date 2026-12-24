import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: root,
  // The dashboard reads the deployment file at request time.
  outputFileTracingIncludes: {
    "/treasury": ["../deployments/testnet.json"],
    "/example": ["../deployments/testnet.json"],
    "/treasury/balance": ["../deployments/testnet.json"],
    "/example/balance": ["../deployments/testnet.json"],
    "/api/treasury": ["../deployments/testnet.json"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
