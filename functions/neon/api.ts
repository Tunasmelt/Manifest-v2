// FEAT-004 profile API; see docs/features/FEAT-004.md.
import { DbError, type DbErrorKind } from "@manifest/db/sql";
import type { Profile } from "@manifest/types";
import type { Pool } from "pg";
import type { VerifiedUser } from "./auth";
import { claimUsername, ensureProfile, saveInterests } from "./profiles";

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

export function createApiHandler(options: { pool: Pool; verify: (token: string) => Promise<VerifiedUser> }) {
  const { pool, verify } = options;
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
        default:
          return ["/v1/me", "/v1/me/username", "/v1/me/interests"].includes(path)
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
