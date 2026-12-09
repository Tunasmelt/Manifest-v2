import { cache } from "react";
import { discoveryCard } from "@manifest/db/explore";
import { ProfileSchema, type Document } from "@manifest/types";
import { currentAccount } from "@/lib/server/auth";
import { webNeonDiscover, webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { DocumentGrid } from "@/components/profile/DocumentGrid";
import { OwnerDocumentList } from "@/components/profile/OwnerDocumentList";

type Props = { params: Promise<{ username: string }> };

const neonProfile = cache(async (username: string) => {
  if (!ProfileSchema.shape.username.safeParse(username).success) return null;
  let view;
  try {
    view = await webNeonDiscover({ kind: "profile", username });
  } catch (error) {
    if (error instanceof DbError && error.kind === "not-found") return null;
    throw error;
  }
  const { profile } = view;
  return {
    id: profile.id, username: profile.username, display_name: profile.displayName,
    avatar_url: profile.avatarUrl ?? null, bio: null as string | null,
    followerCount: view.followerCount, followingCount: view.followingCount, following: view.following === true,
  };
});

// The owner's own documents in every state, through the editor's list command.
async function ownDocuments() {
  const documents: Document[] = [];
  let cursor: { updatedAt: string; id: string } | null | undefined;
  for (let page = 0; page < 10; page++) {
    const result = await webNeonEditor({ kind: "list", ...(cursor ? { cursor } : {}) });
    documents.push(...result.items);
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return documents;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const profile = await neonProfile(username);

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
  const [profile, account] = await Promise.all([neonProfile(username), currentAccount().catch(() => null)]);
  if (!profile) notFound();
  const isOwner = account?.uid === profile.id;
  const documents = isOwner
    ? (await ownDocuments()).map(discoveryCard)
    : (await webNeonDiscover({ kind: "explore", ownerId: profile.id, pageSize: 100 })).items.map(discoveryCard);
  return renderProfile(profile, documents, isOwner, !!account, profile.followerCount, profile.followingCount, profile.following);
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
