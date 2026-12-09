// FEAT-004 Neon Auth session for web server code (ADR-008). Imports no Firebase module.
import type { Profile } from "@manifest/types";
import { createRemoteJWKSet, jwtVerify } from "jose";

// Set by the Neon Auth route handler (`app/api/auth/[...path]`).
export const neonSessionCookieName = "__Secure-neon-auth.session_token";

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

export function hasNeonSessionCookie(cookieHeader: string | null | undefined): boolean {
  return (cookieHeader ?? "").split(";").some((part) => {
    const [name, ...rest] = part.trim().split("=");
    return name === neonSessionCookieName && rest.join("=").length > 0;
  });
}

function bearerToken(request: Request): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
}

// Asks Neon Auth for an access token for the session cookie of the current request.
async function neonAuthToken(): Promise<string | undefined> {
  const { auth } = await import("../auth/server");
  // The server proxy mounts GET /token, but its client type leaves `token` as unknown.
  const result = await (auth as unknown as { token(): Promise<{ data: unknown }> }).token();
  const token = (result.data as { token?: unknown } | null)?.token;
  return typeof token === "string" && token ? token : undefined;
}

// Returns null without any network call when the request has no Bearer token and no Neon Auth session cookie.
export async function accountForRequest(request: Request): Promise<NeonAccount | null> {
  let token = bearerToken(request);
  if (!token && !hasNeonSessionCookie(request.headers.get("cookie"))) return null;
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!jwksUrl || !baseUrl) return null;
  try {
    token ??= await neonAuthToken();
    if (!token) return null;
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

// The signed-in account for the current Server Component, Server Action or Route Handler.
export async function currentAccount(): Promise<NeonAccount | null> {
  const { headers } = await import("next/headers");
  const incoming = await headers();
  const forwarded = new Headers();
  for (const name of ["authorization", "cookie"]) {
    const value = incoming.get(name);
    if (value) forwarded.set(name, value);
  }
  return accountForRequest(new Request("http://localhost/", { headers: forwarded }));
}

async function callProfileApi(account: NeonAccount, path: string, init: { method: "GET" | "PUT"; body?: unknown }) {
  const base = process.env.MANIFEST_API_URL;
  if (!base) throw new Error("MANIFEST_API_URL is not set.");
  const headers: Record<string, string> = { authorization: `Bearer ${account.token}` };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return fetch(new URL(path, base), {
    method: init.method,
    headers,
    body: init.body === undefined ? null : JSON.stringify(init.body),
    cache: "no-store",
  });
}

async function parseProfile(response: Response): Promise<Profile> {
  const { ProfileSchema } = await import("@manifest/types");
  const body = await response.json() as { data?: unknown };
  return ProfileSchema.parse(body.data);
}

// Reads the signed-in user's profile from the API, forwarding the Neon Auth access token.
export async function profileForAccount(account: NeonAccount): Promise<Profile | null> {
  const response = await callProfileApi(account, "/v1/me", { method: "GET" });
  if (response.status === 401 || response.status === 404) return null;
  if (!response.ok) throw new Error(`The profile API answered ${response.status}.`);
  return parseProfile(response);
}

export type ProfileUpdate =
  | { ok: true; profile: Profile }
  | { ok: false; status: number; error: string };

// Writes `PUT /v1/me/username` or `PUT /v1/me/interests` for the signed-in user.
export async function updateProfile(
  account: NeonAccount, path: "/v1/me/username" | "/v1/me/interests", body: Record<string, unknown>,
): Promise<ProfileUpdate> {
  const response = await callProfileApi(account, path, { method: "PUT", body });
  if (response.ok) return { ok: true, profile: await parseProfile(response) };
  const failure = await response.json().catch(() => null) as { error?: unknown } | null;
  return {
    ok: false,
    status: response.status,
    error: typeof failure?.error === "string" ? failure.error : `The profile API answered ${response.status}.`,
  };
}
