// FEAT-010 (ADR-008): public documents, collections and profiles come from the Neon editor's /editor/discover.
import type { DiscoveryCursor, DiscoveryPage } from "@manifest/db/explore";
import { webNeonDiscover } from "@/lib/server/neon-editor";
import type { MetadataRoute } from "next";

const BASE_URL = "https://manifest.so";
const MAX_DOCUMENTS = 5000;

// Discover public content at request time; builds need no running API.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ── Static routes ────────────────────────────────────────────────────────────
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url:              `${BASE_URL}/`,
      lastModified:     new Date(),
      changeFrequency:  "weekly",
      priority:         1.0,
    },
    {
      url:              `${BASE_URL}/explore`,
      lastModified:     new Date(),
      changeFrequency:  "hourly",
      priority:         0.9,
    },
  ];

  const profiles = new Map<string, Date>();
  const docRoutes: MetadataRoute.Sitemap = [];
  let cursor: DiscoveryCursor | null = null;
  do {
    const page: DiscoveryPage = await webNeonDiscover({ kind: "explore", pageSize: 100, ...(cursor ? { cursor } : {}) });
    for (const document of page.items) {
      const lastModified = new Date(document.updatedAt);
      const username = document.authorSummary.username;
      if (username && !profiles.has(username)) profiles.set(username, lastModified);
      docRoutes.push({ url: BASE_URL + "/read/" + document.id, lastModified, changeFrequency: "monthly", priority: 0.7 });
    }
    cursor = page.nextCursor;
  } while (cursor && docRoutes.length < MAX_DOCUMENTS);

  const collections = await webNeonDiscover({ kind: "collections" });
  const collectionRoutes: MetadataRoute.Sitemap = collections.map(({ slug }) => ({
    url: BASE_URL + "/collections/" + encodeURIComponent(slug), changeFrequency: "weekly", priority: 0.8,
  }));
  const profileRoutes: MetadataRoute.Sitemap = [...profiles].map(([username, lastModified]) => ({
    url: BASE_URL + "/profile/" + encodeURIComponent(username), lastModified, changeFrequency: "weekly", priority: 0.6,
  }));
  return [...staticRoutes, ...collectionRoutes, ...docRoutes, ...profileRoutes];
}
