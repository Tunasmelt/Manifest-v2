// FEAT-004 Neon Auth session for web server code (ADR-008). Imports no Firebase module.
import type { Profile } from "@manifest/types";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const neonSessionCookieName = "manifest_session";

export interface NeonAccount {
  uid: string;
  name?: string;
  token: string;
}

let verifier: { key: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function jwks(jwksUrl: string) {
  if (verifier?.key !== jwksUrl) verifier = { key: jwksUrl, keys: createRemoteJWKSet(new URL(jwksUrl)) };
  return verifier.keys;
}

export function sessionToken(request: Request): string | undefined {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (bearer) return bearer;
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === neonSessionCookieName && rest.length) {
      const value = decodeURIComponent(rest.join("="));
      return value || undefined;
    }
  }
  return undefined;
}

// Returns null without any network call when the request carries no session token.
export async function accountForRequest(request: Request): Promise<NeonAccount | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!jwksUrl || !baseUrl) return null;
  try {
    // Neon Auth tokens carry the Auth host origin as iss, without the base URL path (ISS-2).
    const issuer = new URL(baseUrl).origin;
    const { payload } = await jwtVerify(token, jwks(jwksUrl), {
      issuer, algorithms: ["EdDSA"], requiredClaims: ["exp", "sub"],
    });
    if (!payload.sub) return null;
    return typeof payload.name === "string" ? { uid: payload.sub, name: payload.name, token } : { uid: payload.sub, token };
  } catch {
    return null;
  }
}

// Reads the signed-in user's profile from the API, forwarding the Neon Auth access token.
export async function profileForAccount(account: NeonAccount): Promise<Profile | null> {
  const base = process.env.MANIFEST_API_URL;
  if (!base) throw new Error("MANIFEST_API_URL is not set.");
  const response = await fetch(new URL("/v1/me", base), {
    headers: { authorization: `Bearer ${account.token}` },
    cache: "no-store",
  });
  if (response.status === 401 || response.status === 404) return null;
  if (!response.ok) throw new Error(`The profile API answered ${response.status}.`);
  const { ProfileSchema } = await import("@manifest/types");
  const body = await response.json() as { data?: unknown };
  return ProfileSchema.parse(body.data);
}
