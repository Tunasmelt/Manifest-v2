// FEAT-004 Neon Auth access token verification; see docs/features/FEAT-004.md.
import { DbError } from "@manifest/db/sql";
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface VerifiedUser {
  uid: string;
  name?: string;
}

export function createTokenVerifier(options: { jwksUrl: string; issuer: string }): (token: string) => Promise<VerifiedUser> {
  const keys = createRemoteJWKSet(new URL(options.jwksUrl));
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: options.issuer,
        algorithms: ["EdDSA"],
        requiredClaims: ["exp", "sub"],
      });
      const uid = payload.sub;
      if (!uid) throw new Error("The token has no subject.");
      return typeof payload.name === "string" && payload.name.trim()
        ? { uid, name: payload.name.trim() }
        : { uid };
    } catch {
      throw new DbError("The access token is not valid.", "forbidden");
    }
  };
}
