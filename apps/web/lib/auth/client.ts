// FEAT-004 Neon Auth browser client; talks to `/api/auth/*` on this origin (ADR-008).
import { createAuthClient } from "@neon/auth/next";

export const authClient = createAuthClient();
