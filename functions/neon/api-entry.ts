// FEAT-004 Neon Function entry for the profile API (ADR-008). Imports no Firebase module.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyMigrations } from "@manifest/db/sql";
import { Pool } from "pg";
import { createApiHandler } from "./api";
import { createTokenVerifier } from "./auth";

const { DATABASE_URL, NEON_AUTH_JWKS_URL, NEON_AUTH_BASE_URL } = process.env;
if (!DATABASE_URL || !NEON_AUTH_JWKS_URL || !NEON_AUTH_BASE_URL) {
  throw new Error("The profile API requires DATABASE_URL, NEON_AUTH_JWKS_URL and NEON_AUTH_BASE_URL.");
}

const pool = new Pool({ connectionString: DATABASE_URL });
const migrationsDir = resolve(dirname(fileURLToPath(import.meta.url)), "migrations");
// Neon Auth tokens carry the Auth host origin as iss (ISS-2).
const verify = createTokenVerifier({ jwksUrl: NEON_AUTH_JWKS_URL, issuer: new URL(NEON_AUTH_BASE_URL).origin });
const handler = createApiHandler({ pool, verify });
const ready = applyMigrations(pool, migrationsDir);

export default {
  async fetch(request: Request): Promise<Response> {
    await ready;
    return handler(request);
  },
};
