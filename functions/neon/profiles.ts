// FEAT-004 profiles in Postgres; see docs/features/FEAT-004.md.
import { createHash } from "node:crypto";
import { DbError, readRow, withTransaction, type Queryable, type RowSchema } from "@manifest/db/sql";
import type { Profile } from "@manifest/types";
import type { Pool } from "pg";
import type { VerifiedUser } from "./auth";

const reserved = new Set(["admin", "manifest", "support", "help", "api", "www", "static", "explore", "create", "read", "editor"]);
const temporaryPattern = /^user_[0-9a-f]{24}$/;
const columns = "id, username, display_name, interests, avatar_url, created_at";

export function temporaryUsername(uid: string): string {
  return "user_" + createHash("sha256").update(uid, "utf8").digest("hex").slice(0, 24);
}

export function isClaimableUsername(username: unknown): username is string {
  return typeof username === "string" && /^[a-z0-9_]{3,30}$/.test(username) &&
    !username.startsWith("user_") && !reserved.has(username);
}

const profileRow: RowSchema<Profile> = {
  safeParse(input) {
    const row = input as {
      id?: unknown; username?: unknown; display_name?: unknown; interests?: unknown; avatar_url?: unknown; created_at?: unknown;
    };
    const interests = row.interests;
    if (typeof row.id !== "string" || typeof row.username !== "string" || typeof row.display_name !== "string" ||
        !(row.created_at instanceof Date) || !(row.avatar_url == null || typeof row.avatar_url === "string") ||
        !(interests === null || (Array.isArray(interests) && interests.every((item) => typeof item === "string")))) {
      return { success: false, error: { message: "The profile row is malformed." } };
    }
    return {
      success: true,
      data: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        interests: interests as string[] | null,
        ...(typeof row.avatar_url === "string" ? { avatarUrl: row.avatar_url } : {}),
        createdAt: row.created_at.toISOString(),
      },
    };
  },
};

export async function ensureProfile(client: Queryable, user: VerifiedUser): Promise<Profile> {
  const displayName = user.name?.trim().slice(0, 60) || "New writer";
  try {
    await client.query(
      "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3) on conflict do nothing",
      [user.uid, temporaryUsername(user.uid), displayName]);
  } catch (error) {
    throw DbError.from(error);
  }
  return readRow(client, profileRow, `select ${columns} from manifest.profiles where id = $1`, [user.uid]);
}

export async function claimUsername(pool: Pick<Pool, "connect">, uid: string, username: unknown): Promise<Profile> {
  if (!isClaimableUsername(username)) throw new DbError("The username is not allowed.", "invalid");
  return withTransaction(pool, async (client) => {
    const current = await readRow(client, profileRow,
      `select ${columns} from manifest.profiles where id = $1 for update`, [uid]);
    if (!temporaryPattern.test(current.username)) throw new DbError("The username is already chosen.", "conflict");
    return readRow(client, profileRow,
      `update manifest.profiles set username = $2 where id = $1 returning ${columns}`, [uid, username]);
  });
}

/** Sets the avatar URL and returns the profile with the URL it replaced. */
export async function setAvatarUrl(
  pool: Pick<Pool, "connect">, uid: string, avatarUrl: string,
): Promise<{ profile: Profile; previous: string | null }> {
  return withTransaction(pool, async (client) => {
    const current = await readRow(client, profileRow,
      `select ${columns} from manifest.profiles where id = $1 for update`, [uid]);
    const profile = await readRow(client, profileRow,
      `update manifest.profiles set avatar_url = $2 where id = $1 returning ${columns}`, [uid, avatarUrl]);
    return { profile, previous: current.avatarUrl ?? null };
  });
}

export async function saveInterests(client: Queryable, uid: string, interests: unknown): Promise<Profile> {
  if (!Array.isArray(interests) || interests.length > 50 ||
      !interests.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 60)) {
    throw new DbError("Interests must be a list of short names.", "invalid");
  }
  const unique = [...new Set(interests.map((item: string) => item.trim()))];
  return readRow(client, profileRow,
    `update manifest.profiles set interests = $2::text[] where id = $1 returning ${columns}`, [uid, unique]);
}
