import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTokenVerifier } from "../../functions/neon/auth";

export async function localAuth() {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  const kid = randomUUID();
  const key = { ...await exportJWK(pair.publicKey), kid, alg: "EdDSA", use: "sig" };
  const server = createServer((request, response) => {
    if (request.url !== "/.well-known/jwks.json") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ keys: [key] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    verify: createTokenVerifier({ issuer, jwksUrl: issuer + "/.well-known/jwks.json" }),
    async signIn() {
      const uid = randomUUID();
      const token = await new SignJWT({}).setProtectedHeader({ alg: "EdDSA", kid })
        .setIssuer(issuer).setSubject(uid).setIssuedAt().setExpirationTime("10m").sign(pair.privateKey);
      return { uid, token };
    },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}
