import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { DocumentGrid } from "@/components/profile/DocumentGrid";
import { OwnerDocumentList } from "@/components/profile/OwnerDocumentList";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const supabase = await createServerClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar_url, bio")
    .eq("username", username)
    .single();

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

  const publicDocs = documents?.filter((d) => d.content_state === "public") ?? [];
  const draftDocs  = documents?.filter((d) => d.content_state === "draft")   ?? [];
  const privateDocs = documents?.filter((d) => d.content_state === "private") ?? [];

  return (
    <main className="max-w-3xl mx-auto px-6 py-12">
      <ProfileHeader
        profile={profile}
        isOwner={isOwner}
        isAuthenticated={!!currentUser}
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
