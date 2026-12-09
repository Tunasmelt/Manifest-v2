import type { SessionUser } from "./neon-auth";

const APP_URI = "manifest://auth/google";
const STATE = /^[a-f0-9]{32,128}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{1,4096}$/;

export function createGoogleSignIn(options: {
  auth: {
    beginGoogle(callbackURL: string): Promise<{ url: string; challenge: string }>;
    completeGoogle(verifier: string, challenge: string): Promise<SessionUser>;
  };
  callbackUrl: string;
  randomState(): string;
  openSession(url: string, redirectUri: string): Promise<{ type: string; url?: string }>;
}) {
  let busy = false;
  return {
    async signIn(): Promise<SessionUser | null> {
      if (busy) throw new Error("Google sign-in is already in progress.");
      busy = true;
      try {
        const callback = new URL(options.callbackUrl);
        const development = ["localhost", "127.0.0.1", "10.0.2.2", "[::1]"].includes(callback.hostname);
        if ((callback.protocol !== "https:" && !(callback.protocol === "http:" && development)) ||
            callback.username || callback.password || callback.pathname !== "/auth/mobile" || callback.search || callback.hash) {
          throw new Error("The Google sign-in callback is not configured correctly.");
        }
        const state = options.randomState();
        if (!STATE.test(state)) throw new Error("Google sign-in could not create a secure state.");
        callback.searchParams.set("state", state);
        const attempt = await options.auth.beginGoogle(callback.toString());
        const result = await options.openSession(attempt.url, APP_URI);
        if (result.type === "cancel" || result.type === "dismiss") return null;
        if (result.type !== "success" || !result.url) throw new Error("Google sign-in did not complete. Please try again.");
        const returned = new URL(result.url);
        if (returned.protocol !== "manifest:" || returned.hostname !== "auth" || returned.pathname !== "/google" ||
            returned.port || returned.username || returned.password || returned.hash ||
            returned.searchParams.getAll("state").length !== 1 || returned.searchParams.get("state") !== state ||
            returned.searchParams.getAll("neon_auth_session_verifier").length !== 1 || returned.searchParams.has("error")) {
          throw new Error("Google sign-in returned an invalid callback. Please try again.");
        }
        const verifier = returned.searchParams.get("neon_auth_session_verifier")!;
        if (!VERIFIER.test(verifier)) throw new Error("Google sign-in returned an invalid verifier.");
        return await options.auth.completeGoogle(verifier, attempt.challenge);
      } finally {
        busy = false;
      }
    },
  };
}
