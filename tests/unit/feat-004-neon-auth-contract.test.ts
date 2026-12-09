// FEAT-004 contract checks: shapes captured from the real Neon Auth service (tests/contract/neon-auth).
// Hand-written stand-ins hid ISS-2 and two misread errors, so these read only captured shapes.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountForRequest } from "../../apps/web/lib/server/auth";
import { authErrorText as webErrorText } from "../../apps/web/lib/auth/errors";
import { createTokenVerifier } from "../../functions/neon/auth";
import { authErrorText as mobileErrorText, SESSION_COOKIE, sessionCookieFrom } from "../../apps/mobile/lib/neon-auth";

const dir = new URL("../contract/neon-auth/", import.meta.url);

function fixture<T>(name: string): T {
  const [first, ...rest] = readFileSync(new URL(name, dir), "utf8").split(/\r?\n/);
  if (!/^captured-from: \S.* \d{4}-\d{2}-\d{2}$/.test(first ?? "")) throw new Error(`${name} has no captured-from line`);
  return JSON.parse(rest.join("\n")) as T;
}

type Body = { status: number; body: { code: string; message: string } };
type Thrown = { thrown: Record<string, unknown> };

describe("fixtures", () => {
  it("hold no tokens, cookies, passwords or emails", () => {
    for (const name of ["sign-up-ok.txt", "sign-up-set-cookie.txt", "token-claims.txt", "client-wrong-password.txt",
      "client-existing-email.txt", "sign-in-wrong-password.txt", "sign-up-existing-email.txt", "sign-in-invalid-email.txt"]) {
      const text = readFileSync(new URL(name, dir), "utf8");
      expect(text, name).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
      expect(text, name).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
      expect(text, name).not.toMatch(/session_token=[^<;]/);
    }
  });
});

describe("error text on captured errors", () => {
  const cases: Array<[string, unknown, string]> = [
    ["server wrong password", fixture<Body>("sign-in-wrong-password.txt").body, "Wrong email or password."],
    ["server existing email", fixture<Body>("sign-up-existing-email.txt").body, "An account with this email already exists."],
    ["client thrown wrong password", fixture<Thrown>("client-wrong-password.txt").thrown, "Wrong email or password."],
    ["client thrown existing email", fixture<Thrown>("client-existing-email.txt").thrown, "An account with this email already exists."],
    ["server unknown error keeps its message", fixture<Body>("sign-in-invalid-email.txt").body, "Invalid email"],
  ];
  for (const [label, failure, text] of cases) {
    it(`web: ${label}`, () => expect(webErrorText(failure, "Fallback.")).toBe(text));
    it(`mobile: ${label}`, () => expect(mobileErrorText(failure, "Fallback.")).toBe(text));
  }
});

describe("mobile session cookie", () => {
  it("extracts the signed session cookie from the captured set-cookie header", () => {
    const { setCookie } = fixture<{ setCookie: string[] }>("sign-up-set-cookie.txt");
    const header = setCookie.join(", ");
    expect(sessionCookieFrom(header)).toBe(`${SESSION_COOKIE}=<token>.<signature>`);
  });
});

describe("token claims shape", () => {
  const { header, payload } = fixture<{ header: { alg: string }; payload: Record<string, unknown> }>("token-claims.txt");
  let jwksUrl = "";
  let origin = "";
  let sign: (claims: Record<string, unknown>) => Promise<string>;
  let close: () => void;

  beforeAll(async () => {
    const pair = await generateKeyPair("EdDSA", { extractable: true });
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: "contract", alg: "EdDSA" };
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    jwksUrl = `${origin}/jwks`;
    close = () => server.close();
    sign = (claims) => new SignJWT(claims).setProtectedHeader({ alg: header.alg, kid: "contract" }).sign(pair.privateKey);
  });
  afterAll(() => close());

  // The captured payload with this run's issuer and fresh times; everything else as Neon Auth sends it.
  const claims = () => {
    const now = Math.floor(Date.now() / 1000);
    const lifetime = Number(payload.exp) - Number(payload.iat);
    return { ...payload, sub: "user-1", id: "user-1", iss: origin, aud: origin, iat: now, exp: now + lifetime };
  };

  it("is EdDSA with a 15-minute lifetime and the Auth origin as iss and aud", () => {
    expect(header.alg).toBe("EdDSA");
    expect(Number(payload.exp) - Number(payload.iat)).toBe(900);
    expect(new URL(String(payload.iss)).pathname).toBe("/");
    expect(payload.aud).toBe(payload.iss);
  });

  it("is accepted by web accountForRequest with NEON_AUTH_BASE_URL set to origin plus path", async () => {
    const saved = { base: process.env.NEON_AUTH_BASE_URL, jwks: process.env.NEON_AUTH_JWKS_URL };
    process.env.NEON_AUTH_BASE_URL = `${origin}/neondb/auth`;
    process.env.NEON_AUTH_JWKS_URL = jwksUrl;
    try {
      const token = await sign(claims());
      const account = await accountForRequest(new Request("http://localhost:3000/studio", { headers: { authorization: `Bearer ${token}` } }));
      expect(account?.uid).toBe("user-1");
      expect(account?.name).toBe(payload.name);
    } finally {
      for (const [key, value] of [["NEON_AUTH_BASE_URL", saved.base], ["NEON_AUTH_JWKS_URL", saved.jwks]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("is accepted by the API token verifier with the Auth origin as issuer", async () => {
    const verify = createTokenVerifier({ jwksUrl, issuer: origin });
    await expect(verify(await sign(claims()))).resolves.toMatchObject({ uid: "user-1", name: payload.name });
  });
});
