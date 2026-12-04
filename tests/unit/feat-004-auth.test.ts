import { isClaimableUsername } from "@manifest/db/profiles";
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
