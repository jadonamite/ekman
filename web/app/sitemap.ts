import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:4310";
  const lastModified = new Date("2026-12-22T00:00:00Z");

  return [
    { url: `${base}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/treasury`, lastModified, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/terms`, lastModified, changeFrequency: "monthly", priority: 0.3 },
    { url: `${base}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.3 },
    { url: `${base}/cookies`, lastModified, changeFrequency: "monthly", priority: 0.3 },
  ];
}
