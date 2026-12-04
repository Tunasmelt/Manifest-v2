// FEAT-004 profile API and FEAT-006 avatars; see docs/features/FEAT-004.md and FEAT-006.md. Imports no Firebase module.
import { randomUUID } from "node:crypto";
import { DbError, type DbErrorKind } from "@manifest/db/sql";
import type { Profile } from "@manifest/types";
import type { Pool } from "pg";
import { storageUploadAllowed } from "./access";
import type { VerifiedUser } from "./auth";
import { claimUsername, ensureProfile, saveInterests, setAvatarUrl } from "./profiles";
import { IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, readImageBody, sniffImage, type ObjectStore } from "./storage";

const maxBodyBytes = 64 * 1024;
const statusFor: Record<DbErrorKind, number> = {
  invalid: 400, forbidden: 403, "not-found": 404, conflict: 409, network: 503, unknown: 500,
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBodyBytes) throw new DbError("The request body is too large.", "invalid");
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBodyBytes) throw new DbError("The request body is too large.", "invalid");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new DbError("The request body is not JSON.", "invalid");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new DbError("The request body must be a JSON object.", "invalid");
  }
  return body as Record<string, unknown>;
}

const AVATAR_BUCKET = "avatars";

// PUT /v1/me/avatar: raw bytes, type read from the bytes, stored at avatars/{uid}/{random}.{ext}.
async function putAvatar(
  pool: Pool, store: ObjectStore, avatarBaseUrl: string, user: VerifiedUser, request: Request,
): Promise<Response | Profile> {
  let bytes: Uint8Array;
  try {
    bytes = await readImageBody(request, MAX_IMAGE_BYTES);
  } catch {
    return json(400, { error: "Send a JPEG, PNG, GIF or WebP image of 10 MiB or less." });
  }
  const image = sniffImage(bytes);
  if (!image) return json(400, { error: "Upload a JPEG, PNG, GIF or WebP image." });
  const key = `${user.uid}/${randomUUID()}.${IMAGE_EXTENSIONS[image.contentType]}`;
  const decision = storageUploadAllowed(
    { path: `${AVATAR_BUCKET}/${key}`, contentType: image.contentType, size: bytes.byteLength }, user.uid,
  );
  if (!decision.ok) return json(400, { error: decision.reason });

  await ensureProfile(pool, user);
  await store.put(AVATAR_BUCKET, key, bytes, image.contentType);
  let result: Awaited<ReturnType<typeof setAvatarUrl>>;
  try {
    result = await setAvatarUrl(pool, user.uid, `${avatarBaseUrl}/${key}`);
  } catch (error) {
    await store.delete(AVATAR_BUCKET, key).catch(() => undefined);
    throw error;
  }
  const prefix = `${avatarBaseUrl}/`;
  const previousKey = result.previous?.startsWith(prefix) ? result.previous.slice(prefix.length) : null;
  if (previousKey && previousKey !== key && previousKey.startsWith(`${user.uid}/`)) {
    await store.delete(AVATAR_BUCKET, previousKey).catch(() => console.error("A previous avatar could not be deleted."));
  }
  return result.profile;
}

export function createApiHandler(options: {
  pool: Pool;
  verify: (token: string) => Promise<VerifiedUser>;
  /** Neon Object Storage; without it (or avatarBaseUrl) PUT /v1/me/avatar answers 503. */
  store?: ObjectStore;
  /** Public path-style URL of the avatars bucket, without a trailing slash. */
  avatarBaseUrl?: string;
}) {
  const { pool, verify, store } = options;
  const avatarBaseUrl = options.avatarBaseUrl?.replace(/\/+$/, "");
  return async (request: Request): Promise<Response> => {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    let user: VerifiedUser;
    try {
      if (!token) throw new Error("missing token");
      user = await verify(token);
    } catch {
      return json(401, { error: "Authentication required." });
    }

    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    const route = `${request.method} ${path}`;
    try {
      let profile: Profile;
      switch (route) {
        case "GET /v1/me":
          profile = await ensureProfile(pool, user);
          break;
        case "PUT /v1/me/username": {
          const body = await readJson(request);
          await ensureProfile(pool, user);
          profile = await claimUsername(pool, user.uid, body.username);
          break;
        }
        case "PUT /v1/me/interests": {
          const body = await readJson(request);
          await ensureProfile(pool, user);
          profile = await saveInterests(pool, user.uid, body.interests);
          break;
        }
        case "PUT /v1/me/avatar": {
          if (!store || !avatarBaseUrl) return json(503, { error: "Avatar storage is unavailable." });
          const result = await putAvatar(pool, store, avatarBaseUrl, user, request);
          if (result instanceof Response) return result;
          profile = result;
          break;
        }
        default:
          return ["/v1/me", "/v1/me/username", "/v1/me/interests", "/v1/me/avatar"].includes(path)
            ? json(405, { error: "Method not allowed." })
            : json(404, { error: "Not found." });
      }
      return json(200, { data: profile });
    } catch (error) {
      const failure = DbError.from(error);
      const status = statusFor[failure.kind];
      return json(status, { error: status === 500 ? "Something went wrong." : failure.message });
    }
  };
}
