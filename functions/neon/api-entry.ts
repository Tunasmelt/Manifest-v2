// FEAT-004 Neon Function entry for the profile API (ADR-008). Imports no Firebase module.
import { Pool } from "pg";
import { createApiHandler } from "./api";
import { createTokenVerifier } from "./auth";
import { createS3ObjectStore } from "./storage";

const { DATABASE_URL, NEON_AUTH_JWKS_URL, NEON_AUTH_BASE_URL } = process.env;
if (!DATABASE_URL || !NEON_AUTH_JWKS_URL || !NEON_AUTH_BASE_URL) {
  throw new Error("The profile API requires DATABASE_URL, NEON_AUTH_JWKS_URL and NEON_AUTH_BASE_URL.");
}

const pool = new Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
pool.on("error", () => console.error("An idle profile database connection failed."));
// Neon Auth tokens carry the Auth host origin as iss (ISS-2).
const verify = createTokenVerifier({ jwksUrl: NEON_AUTH_JWKS_URL, issuer: new URL(NEON_AUTH_BASE_URL).origin });
// FEAT-006: avatars in Neon Object Storage; the public URL is the path-style URL of the avatars bucket.
const store = createS3ObjectStore(process.env) ?? undefined;
const avatarBaseUrl = process.env.AWS_ENDPOINT_URL_S3
  ? `${process.env.AWS_ENDPOINT_URL_S3.replace(/\/+$/, "")}/avatars`
  : undefined;
const handler = createApiHandler({ pool, verify, store, avatarBaseUrl });
// Apply migrations explicitly before deployment; signed-out requests never acquire a connection.
export default { fetch: handler };
