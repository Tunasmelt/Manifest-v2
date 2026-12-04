// FEAT-017 Neon editor entry, authenticated by Neon Auth (FEAT-004, ADR-008). Imports no Firebase module.
import { createTokenVerifier } from "./auth";
import { createEditorPool, createNeonEditorHandler } from "./editor";

const { DATABASE_URL, MANIFEST_NEON_RUNTIME_DATABASE_URL, NEON_AUTH_JWKS_URL, NEON_AUTH_BASE_URL } = process.env;
const connectionString = MANIFEST_NEON_RUNTIME_DATABASE_URL ?? DATABASE_URL;

if (!connectionString || !NEON_AUTH_JWKS_URL || !NEON_AUTH_BASE_URL) {
  throw new Error("The Neon editor requires a database URL, NEON_AUTH_JWKS_URL and NEON_AUTH_BASE_URL.");
}

// Neon Auth tokens carry the Auth host origin as iss, not the full base URL.
const verify = createTokenVerifier({ jwksUrl: NEON_AUTH_JWKS_URL, issuer: new URL(NEON_AUTH_BASE_URL).origin });
const pool = createEditorPool(connectionString);

export default {
  fetch: createNeonEditorHandler(pool, verify),
};
