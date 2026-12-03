import { isClaimableUsername } from "@manifest/db/profiles";
import { POST } from "../../apps/web/app/api/auth/session/route";
import { expect, it } from "vitest";
import { sanitiseNext } from "../../apps/web/lib/auth-navigation";

it("retains internal routes and rejects ambiguous or off-site redirects", () => {
  expect(sanitiseNext("/studio?tab=drafts")).toBe("/studio?tab=drafts");
  expect(sanitiseNext("/\\example.test")).toBe("/explore");
  expect(sanitiseNext("//example.test")).toBe("/explore");
  expect(sanitiseNext("/\n/example.test")).toBe("/explore");
});

it("reserves internal and temporary names from onboarding claims", () => {
  expect(isClaimableUsername("writer_42")).toBe(true);
  expect(isClaimableUsername("user_test")).toBe(false);
  expect(isClaimableUsername("manifest")).toBe(false);
});

it("rejects cross-origin session exchanges before checking credentials", async () => {
  const response = await POST(new Request("http://localhost:3000/api/auth/session", {
    method: "POST",
    headers: { origin: "https://example.test", authorization: "Bearer invalid" },
  }));
  expect(response.status).toBe(403);
  expect(response.headers.has("set-cookie")).toBe(false);
});
