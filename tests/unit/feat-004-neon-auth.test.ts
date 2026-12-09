import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { expect, it, vi } from "vitest";
import { createTokenVerifier } from "../../functions/neon/auth";
import { accountForRequest } from "../../apps/web/lib/server/auth";
import { createApiHandler } from "../../functions/neon/api";

it("treats a web request without a Neon Auth session as signed out and rejects a bad one", async () => {
  expect(await accountForRequest(new Request("http://localhost:3000/studio"))).toBeNull();
  process.env.NEON_AUTH_JWKS_URL = "http://127.0.0.1:1/jwks";
  process.env.NEON_AUTH_BASE_URL = "http://127.0.0.1:1";
  try {
    expect(await accountForRequest(new Request("http://localhost:3000/studio", {
      headers: { cookie: "manifest_session=not-a-token" },
    }))).toBeNull();
  } finally {
    delete process.env.NEON_AUTH_JWKS_URL;
    delete process.env.NEON_AUTH_BASE_URL;
  }
});
import { temporaryUsername } from "../../functions/neon/profiles";

it("answers 401 without a valid token and 400 for oversized or non-JSON bodies", async () => {
  const pool = { connect: async () => { throw new Error("no database"); }, query: async () => { throw new Error("no database"); } };
  const handler = createApiHandler({
    pool: pool as never,
    verify: async (token) => {
      if (token !== "good") throw Object.assign(new Error("bad"), { kind: "forbidden" });
      return { uid: "u1" };
    },
  });
  const call = (headers: Record<string, string>, body?: string) =>
    handler(new Request("http://localhost/v1/me/interests", { method: "PUT", headers, body }));
  expect((await call({})).status).toBe(401);
  expect((await call({ authorization: "Bearer bad" })).status).toBe(401);
  expect((await call({ authorization: "Bearer good" }, "{nope")).status).toBe(400);
  expect((await call({ authorization: "Bearer good" }, JSON.stringify({ interests: ["x".repeat(70_000)] }))).status).toBe(400);
});

it("derives a stable temporary username from the user ID", () => {
  expect(temporaryUsername("u1")).toMatch(/^user_[0-9a-f]{24}$/);
  expect(temporaryUsername("u1")).toBe(temporaryUsername("u1"));
  expect(temporaryUsername("u1")).not.toBe(temporaryUsername("u2"));
});

it("verifies tokens against the remote JWKS and issuer and rejects others as forbidden", async () => {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "unit", alg: "EdDSA" };
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const verify = createTokenVerifier({ jwksUrl: `${base}/jwks`, issuer: base });
  const sign = (claims: Record<string, unknown>, exp: boolean, issuer = base) => {
    const jwt = new SignJWT(claims).setProtectedHeader({ alg: "EdDSA", kid: "unit" }).setIssuer(issuer).setSubject("u1");
    return (exp ? jwt.setExpirationTime("5m") : jwt).sign(pair.privateKey);
  };
  try {
    expect(await verify(await sign({ name: "Ada" }, true))).toEqual({ uid: "u1", name: "Ada" });
    expect(await verify(await sign({}, true))).toEqual({ uid: "u1" });
    await expect(verify(await sign({}, false))).rejects.toMatchObject({ kind: "forbidden" });
    await expect(verify(await sign({}, true, "http://other"))).rejects.toMatchObject({ kind: "forbidden" });
    await expect(verify("not-a-token")).rejects.toMatchObject({ kind: "forbidden" });
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});

it("signs a web request out without any network call when it has no Bearer and no session cookie", async () => {
  process.env.NEON_AUTH_JWKS_URL = "http://127.0.0.1:1/jwks";
  process.env.NEON_AUTH_BASE_URL = "http://127.0.0.1:1/neondb/auth";
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  try {
    expect(await accountForRequest(new Request("http://localhost:3000/studio", { headers: { cookie: "theme=dark" } }))).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
    delete process.env.NEON_AUTH_JWKS_URL;
    delete process.env.NEON_AUTH_BASE_URL;
  }
});

it("verifies web tokens against the origin of NEON_AUTH_BASE_URL as issuer", async () => {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "web", alg: "EdDSA" };
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.NEON_AUTH_JWKS_URL = `${origin}/jwks`;
  process.env.NEON_AUTH_BASE_URL = `${origin}/neondb/auth`;
  const bearer = async (issuer: string) => new Request("http://localhost:3000/studio", {
    headers: {
      authorization: `Bearer ${await new SignJWT({}).setProtectedHeader({ alg: "EdDSA", kid: "web" })
        .setIssuer(issuer).setSubject("u1").setExpirationTime("5m").sign(pair.privateKey)}`,
    },
  });
  try {
    expect((await accountForRequest(await bearer(origin)))?.uid).toBe("u1");
    expect(await accountForRequest(await bearer(`${origin}/neondb/auth`))).toBeNull();
    expect(await accountForRequest(await bearer("http://127.0.0.1:1"))).toBeNull();
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    delete process.env.NEON_AUTH_JWKS_URL;
    delete process.env.NEON_AUTH_BASE_URL;
  }
});
