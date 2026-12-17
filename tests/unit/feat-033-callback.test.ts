import { expect, it } from "vitest";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";
import { middleware } from "../../apps/web/middleware";

it("refuses duplicate Google return verifiers before authentication", async () => {
  const request = new NextRequest("https://manifest.example/onboarding/username?neon_auth_session_verifier=one&neon_auth_session_verifier=two", {
    headers: { cookie: "__Secure-neon-auth.session_challenge=local-challenge" },
  });
  const response = await middleware(request);
  expect(response.status).toBe(400);
  expect(await response.text()).not.toContain("one");
});
