"use client";

import { useState, useTransition } from "react";
import type { Database } from "@manifest/db/types";
import { toggleFollow } from "@/lib/actions/profile";

type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "id" | "username" | "display_name" | "avatar_url" | "bio">;

type Props = {
  profile:        Profile;
  isOwner:        boolean;
  isAuthenticated: boolean;
  documentCount:  number;
  followerCount:  number;
  followingCount: number;
  initialIsFollowing: boolean;
};

export function ProfileHeader({
  profile,
  isOwner,
  isAuthenticated,
  documentCount,
  followerCount,
  followingCount,
  initialIsFollowing,
}: Props) {
  const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
  const [followers,   setFollowers]   = useState(followerCount);
  const [pending,     startTransition] = useTransition();
  const [error,       setError]        = useState<string | null>(null);

  function handleFollow() {
    setError(null);
    startTransition(async () => {
      const result = await toggleFollow(profile.id, profile.username, !isFollowing);
      if ("error" in result) {
        setError(result.error);
      } else {
        setIsFollowing(result.following);
        setFollowers((count) => result.followerCount ?? count + (result.following ? 1 : -1));
      }
    });
  }

  return (
    <div className="flex items-start gap-5">
      {/* Avatar */}
      <div
        className="w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden"
        style={{ background: "#26211C", border: "1.5px solid #332C25" }}
      >
        {profile.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt={profile.display_name}
            className="w-full h-full object-cover"
          />
        ) : (
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontStyle:  "italic",
              fontSize:   24,
              color:      "#8A8275",
              userSelect: "none",
            }}
          >
            {profile.display_name[0]?.toUpperCase()}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        {/* Name row + follow button */}
        <div className="flex items-center gap-3 flex-wrap">
          <h1
            className="text-xl truncate"
            style={{ fontFamily: "var(--font-serif)", fontWeight: 400, color: "#F2EDE3" }}
          >
            {profile.display_name}
          </h1>

          {/* Follow button — visible to authenticated non-owners */}
          {!isOwner && isAuthenticated && (
            <button
              onClick={handleFollow}
              disabled={pending}
              style={{
                padding:     "4px 14px",
                borderRadius: 20,
                fontSize:    12,
                fontFamily:  "var(--font-sans)",
                fontWeight:  500,
                cursor:      pending ? "wait" : "pointer",
                border:      isFollowing ? "1px solid #332C25" : "1px solid #D4A24C",
                background:  isFollowing ? "transparent" : "rgba(212,162,76,0.12)",
                color:       isFollowing ? "#8A8275" : "#D4A24C",
                transition:  "all 0.15s",
                opacity:     pending ? 0.6 : 1,
                whiteSpace:  "nowrap",
              }}
            >
              {pending ? "…" : isFollowing ? "Following" : "Follow"}
            </button>
          )}
        </div>

        <p className="text-sm text-paper-muted mt-0.5">@{profile.username}</p>

        {profile.bio && (
          <p
            className="mt-3 text-sm leading-relaxed max-w-md"
            style={{ color: "#C4BBA9" }}
          >
            {profile.bio}
          </p>
        )}

        {error && (
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C75A3A", marginTop: 6 }}>
            {error}
          </p>
        )}

        {/* Stats row */}
        <div className="mt-3 flex items-center gap-4 flex-wrap">
          <span className="text-sm text-paper-muted">
            <strong className="text-paper-dim font-medium">{documentCount}</strong>{" "}
            {documentCount === 1 ? "piece" : "pieces"}
          </span>

          <span className="text-sm text-paper-muted">
            <strong className="text-paper-dim font-medium">{followers}</strong>{" "}
            {followers === 1 ? "follower" : "followers"}
          </span>

          <span className="text-sm text-paper-muted">
            <strong className="text-paper-dim font-medium">{followingCount}</strong>{" "}
            following
          </span>

          {isOwner && (
            <a
              href="/settings/profile"
              className="text-sm transition-colors"
              style={{ color: "#D4A24C" }}
            >
              Edit profile
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
