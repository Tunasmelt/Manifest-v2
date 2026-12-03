import { hasFirebaseDiscovery } from "@manifest/db/explore";
import { firebaseDb } from "@/lib/server/firebase";
import { publicDocument, publicDocuments } from "../../../functions/src/discovery";
import type { MetadataRoute } from "next";
import { createServerClient } from "@/lib/supabase/server";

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

  if (hasFirebaseDiscovery()) {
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

  const supabase = await createServerClient();

  // ── Dynamic: public documents ─────────────────────────────────────────────────
  const { data: docs } = await supabase
    .from("documents")
    .select("id, updated_at")
    .eq("content_state", "public")
    .order("updated_at", { ascending: false })
    .limit(5000);

  const docRoutes: MetadataRoute.Sitemap = (docs ?? []).map((d) => ({
    url:              `${BASE_URL}/read/${d.id}`,
    lastModified:     d.updated_at ? new Date(d.updated_at) : new Date(),
    changeFrequency:  "monthly",
    priority:         0.7,
  }));

  // ── Dynamic: public anthologies ───────────────────────────────────────────────
  const { data: anthologies } = await supabase
    .from("anthologies")
    .select("id, updated_at")
    .eq("content_state", "public")
    .order("updated_at", { ascending: false })
    .limit(2000);

  const anthologyRoutes: MetadataRoute.Sitemap = (anthologies ?? []).map((a) => ({
    url:              `${BASE_URL}/anthologies/${a.id}`,
    lastModified:     a.updated_at ? new Date(a.updated_at) : new Date(),
    changeFrequency:  "weekly",
    priority:         0.75,
  }));

  // ── Dynamic: collections (editorial, always public) ───────────────────────────
  const { data: collections } = await supabase
    .from("collections")
    .select("slug, created_at")
    .order("created_at", { ascending: false })
    .limit(500);

  const collectionRoutes: MetadataRoute.Sitemap = (collections ?? []).map((c) => ({
    url:              `${BASE_URL}/collections/${c.slug}`,
    lastModified:     c.created_at ? new Date(c.created_at) : new Date(),
    changeFrequency:  "weekly",
    priority:         0.8,
  }));

  // ── Dynamic: public profiles ──────────────────────────────────────────────────
  // Include profiles that have at least one public document
  const { data: profiles } = await supabase
    .from("profiles")
    .select("username, created_at")
    .order("created_at", { ascending: false })
    .limit(5000);

  const profileRoutes: MetadataRoute.Sitemap = (profiles ?? []).map((p) => ({
    url:              `${BASE_URL}/profile/${p.username}`,
    lastModified:     p.created_at ? new Date(p.created_at) : new Date(),
    changeFrequency:  "weekly",
    priority:         0.6,
  }));

  return [
    ...staticRoutes,
    ...collectionRoutes,
    ...anthologyRoutes,
    ...docRoutes,
    ...profileRoutes,
  ];
}
