import { expect, it } from "vitest";
import { createGoogleSignIn } from "../../apps/mobile/lib/google-auth";
import { createNeonAuth } from "../../apps/mobile/lib/neon-auth";
import { mobileGoogleCallback } from "../../apps/web/lib/auth/mobile-callback";

it("rejects an untrusted callback configuration before contacting Auth", async () => {
  let starts = 0;
  const google = createGoogleSignIn({
    auth: {
      async beginGoogle() { starts++; return { url: "https://auth.example/init", challenge: "challenge" }; },
      async completeGoogle() { throw new Error("No exchange expected"); },
    },
    callbackUrl: "http://untrusted.example/auth/mobile",
    randomState: () => "a7".repeat(24),
    async openSession() { throw new Error("No browser expected"); },
  });
  await expect(google.signIn()).rejects.toThrow(/callback/i);
  expect(starts).toBe(0);
});

it("does not relay a verifier alongside a provider error", () => {
  const response = mobileGoogleCallback(new Request(`https://manifest.example/auth/mobile?state=${"ab".repeat(24)}&neon_auth_session_verifier=opaque&error=access_denied&error_description=private-details`));
  expect(response.status).toBe(303);
  const target = new URL(response.headers.get("location")!);
  expect(target.searchParams.get("error")).toBe("sign-in-failed");
  expect(target.searchParams.has("neon_auth_session_verifier")).toBe(false);
  expect(target.toString()).not.toContain("private-details");
});

it("binds OAuth start to the configured trusted web Origin", async () => {
  const auth = createNeonAuth({
    baseUrl: "https://auth.example/neondb/auth", origin: "https://manifest.example",
    store: {
      async getItemAsync() { return null; },
      async setItemAsync() { throw new Error("No session expected"); },
      async deleteItemAsync() {},
    },
    async fetch() { throw new Error("No network expected"); },
  });
  await expect(auth.beginGoogle(`https://untrusted.example/auth/mobile?state=${"ab".repeat(24)}`)).rejects.toThrow(/callback/i);
});
