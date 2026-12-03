import { firebaseDb } from "@/lib/server/firebase";
import { publicDocument, publicDocuments } from "../../../functions/src/discovery";
import type { MetadataRoute } from "next";

const BASE_URL = "https://manifest.so";

export const revalidate = 3600; // regenerate every hour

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

  const db = firebaseDb();
  const [docs, collections, anthologies] = await Promise.all([
    publicDocuments(db).limit(5000).get(),
    db.collection("collections").limit(500).get(),
    db.collection("anthologies").where("contentState", "==", "public").limit(2000).get(),
  ]);
  const profiles = new Map<string, Date>();
  const docRoutes: MetadataRoute.Sitemap = [];
  for (const row of docs.docs) {
    const document = publicDocument(row);
    if (!document) continue;
    const lastModified = new Date(document.updatedAt);
    const username = document.authorSummary?.username;
    if (username && !profiles.has(username)) profiles.set(username, lastModified);
    docRoutes.push({ url: BASE_URL + "/read/" + document.id, lastModified, changeFrequency: "monthly", priority: 0.7 });
  }
  const collectionRoutes: MetadataRoute.Sitemap = collections.docs
    .filter((row) => typeof row.get("title") === "string")
    .map(({ id }) => ({ url: BASE_URL + "/collections/" + encodeURIComponent(id), changeFrequency: "weekly", priority: 0.8 }));
  const profileRoutes: MetadataRoute.Sitemap = [...profiles].map(([username, lastModified]) => ({
    url: BASE_URL + "/profile/" + encodeURIComponent(username), lastModified, changeFrequency: "weekly", priority: 0.6,
  }));
  const anthologyRoutes: MetadataRoute.Sitemap = anthologies.docs.map(row => ({
    url: BASE_URL + "/anthologies/" + encodeURIComponent(row.id),
    lastModified: row.get("updatedAt"),
    changeFrequency: "weekly",
    priority: 0.75,
  }));
  return [...staticRoutes, ...collectionRoutes, ...docRoutes, ...profileRoutes, ...anthologyRoutes];
}
