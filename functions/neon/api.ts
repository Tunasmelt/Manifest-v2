// FEAT-004 profile API. Stub until the feature is built; see docs/features/FEAT-004.md.
import type { Pool } from "pg";
import type { VerifiedUser } from "./auth";

export function createApiHandler(_options: { pool: Pool; verify: (token: string) => Promise<VerifiedUser> }) {
  return async (_request: Request): Promise<Response> => {
    throw new Error("FEAT-004 is not built yet.");
  };
}
