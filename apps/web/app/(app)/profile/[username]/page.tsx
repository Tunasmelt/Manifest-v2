import { cache } from "react";
import { discoveryCard, hasFirebaseDiscovery } from "@manifest/db/explore";
import { DocumentSchema, ProfileSchema } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { publicDocument } from "../../../../../../functions/src/discovery";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { DocumentGrid } from "@/components/profile/DocumentGrid";
import { OwnerDocumentList } from "@/components/profile/OwnerDocumentList";

type Props = { params: Promise<{ username: string }> };

const firebaseProfile = cache(async (username: string) => {
  if (!ProfileSchema.shape.username.safeParse(username).success) return null;
  const db = firebaseDb();
  const reservation = await db.collection("usernames").doc(username).get();
  const uid = reservation.get("uid");
  const profile = typeof uid === "string"
    ? await db.collection("users").doc(uid).get()
    : (await db.collection("users").where("username", "==", username).limit(1).get()).docs[0];
  const parsed = ProfileSchema.safeParse(profile && { ...profile.data(), id: profile.id });
  if (!parsed.success || parsed.data.username !== username) return null;
  const data = parsed.data;
  return {
    id: data.id, username: data.username, display_name: data.displayName,
    avatar_url: data.avatarUrl ?? null, bio: data.bio ?? null,
    followerCount: data.followerCount ?? 0, followingCount: data.followingCount ?? 0,
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const profile = hasFirebaseDiscovery()
    ? await firebaseProfile(username)
    : (await (await createServerClient()).from("profiles").select("display_name, avatar_url, bio").eq("username", username).single()).data;

  const displayName  = profile?.display_name ?? username;
  const title        = `${displayName} (@${username})`;
  const description  = profile?.bio ?? `Read ${displayName}'s writing on Manifest.`;
  const images       = profile?.avatar_url
    ? [{ url: profile.avatar_url, width: 400, height: 400, alt: displayName }]
    : [];

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "profile",
      ...(images.length > 0 ? { images } : {}),
    },
    twitter: {
      card: "summary",
      title,
      description,
      ...(images[0] ? { images: [images[0].url] } : {}),
    },
  };
}

export default async function ProfilePage({ params }: Props) {
  const { username } = await params;
  if (hasFirebaseDiscovery()) {
    const [profile, account] = await Promise.all([firebaseProfile(username), currentAccount()]);
    if (!profile) notFound();
    const db = firebaseDb();
    const isOwner = account?.uid === profile.id;
    const owned = db.collection("documents").where("ownerId", "==", profile.id);
    const [rows, follow] = await Promise.all([
      isOwner ? owned.orderBy("updatedAt", "desc").get()
        : owned.where("contentState", "==", "public").orderBy("publishedAt", "desc").get(),
      account && !isOwner ? db.collection("users").doc(account.uid).collection("following").doc(profile.id).get() : null,
    ]);
    const documents = rows.docs.flatMap((row) => {
      if (!isOwner) {
        const document = publicDocument(row);
        return document ? [discoveryCard(document)] : [];
      }
      if (row.get("deleting")) return [];
      const parsed = DocumentSchema.safeParse({ ...row.data(), id: row.id });
      return parsed.success ? [discoveryCard(parsed.data)] : [];
    });
    return renderProfile(profile, documents, isOwner, !!account, profile.followerCount, profile.followingCount, !!follow?.exists);
  }

  const supabase = await createServerClient();
  const currentUser = await getUser();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", username)
    .single();

  if (error || !profile) notFound();

  const isOwner = currentUser?.id === profile.id;

  // Follower / following counts + current viewer's follow state — run in parallel
  const [
    { count: followerCount },
    { count: followingCount },
    { data: followRow },
  ] = await Promise.all([
    supabase
      .from("follows")
      .select("*", { count: "exact", head: true })
      .eq("following_id", profile.id),
    supabase
      .from("follows")
      .select("*", { count: "exact", head: true })
      .eq("follower_id", profile.id),
    currentUser && !isOwner
      ? supabase
          .from("follows")
          .select("follower_id")
          .eq("follower_id", currentUser.id)
          .eq("following_id", profile.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const initialIsFollowing = !!followRow;

  // Owner sees all states; visitors see only public
  let query = supabase
    .from("documents")
    .select("id, title, format, word_count, page_count, cover_image_url, created_at, updated_at, content_state")
    .eq("owner_id", profile.id)
    .order("updated_at", { ascending: false });

  if (!isOwner) {
    query = query.eq("content_state", "public");
  }

  const { data: documents } = await query;

  return renderProfile(profile, documents ?? [], isOwner, !!currentUser, followerCount ?? 0, followingCount ?? 0, initialIsFollowing);
}

function renderProfile(
  profile: React.ComponentProps<typeof ProfileHeader>["profile"],
  documents: React.ComponentProps<typeof DocumentGrid>["documents"],
  isOwner: boolean,
  isAuthenticated: boolean,
  followerCount: number,
  followingCount: number,
  initialIsFollowing: boolean,
) {
  const publicDocs = documents?.filter((d) => d.content_state === "public") ?? [];
  const draftDocs  = documents?.filter((d) => d.content_state === "draft")   ?? [];
  const privateDocs = documents?.filter((d) => d.content_state === "private") ?? [];

  return (
    <main className="max-w-3xl mx-auto px-6 py-12">
      <ProfileHeader
        profile={profile}
        isOwner={isOwner}
        isAuthenticated={isAuthenticated}
        documentCount={publicDocs.length}
        followerCount={followerCount ?? 0}
        followingCount={followingCount ?? 0}
        initialIsFollowing={initialIsFollowing}
      />

      {/* Owner-only: quick-create CTA */}
      {isOwner && (
        <div className="mt-8 flex items-center justify-between">
          <h2
            className="text-sm font-medium uppercase tracking-wider"
            style={{ fontFamily: "var(--font-mono)", color: "#8A8275", letterSpacing: "0.12em" }}
          >
            Your writing
          </h2>
          <a
            href="/create"
            className="text-sm font-medium transition-colors hover:text-[#A8803B]"
            style={{ color: "#D4A24C" }}
          >
            + New document
          </a>
        </div>
      )}

      {/* Published */}
      {!isOwner && (
        <h2
          className="mt-10 text-sm font-medium uppercase tracking-wider mb-5"
          style={{ fontFamily: "var(--font-mono)", color: "#8A8275", letterSpacing: "0.12em" }}
        >
          Published
        </h2>
      )}

      {isOwner ? (
        <OwnerDocumentList
          publicDocs={publicDocs}
          draftDocs={draftDocs}
          privateDocs={privateDocs}
        />
      ) : publicDocs.length > 0 ? (
        <div className="mt-5">
          <DocumentGrid documents={publicDocs} />
        </div>
      ) : (
        <p className="mt-5 text-paper-muted text-sm">Nothing published yet.</p>
      )}
    </main>
  );
}
