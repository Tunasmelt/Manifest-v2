import { expect, it, vi } from "vitest";
import { sanitiseNext } from "../../apps/web/lib/auth-navigation";
import { middleware } from "../../apps/web/middleware";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";

vi.mock("../../apps/web/lib/server/auth", () => ({
  accountForRequest: async () => ({ uid: "local-author", token: "unit-only" }),
  profileForAccount: async () => { throw new Error("Sensitive upstream details"); },
}));

it("rejects canonical authentication destinations while retaining document query text", () => {
  for (const destination of ["/studio/../onboarding/username", "/%61uth/mobile", "/folder/%2e%2e/api/auth/token", "/%2foutside.example/login"]) {
    expect(sanitiseNext(destination), destination).toBe("/explore");
  }
  const destination = "/editor/example?note=a%2Fb&return=%2Flogin";
  expect(sanitiseNext(destination)).toBe(destination);
});

it("falls back when a return destination is not one string", () => {
  for (const value of [["/studio", "/create"], {}, 7]) {
    expect(sanitiseNext(value as never)).toBe("/explore");
  }
});

it("keeps a failed profile read private and retryable with the Neon editor configured", async () => {
  const previous = process.env.MANIFEST_NEON_EDITOR_URL;
  process.env.MANIFEST_NEON_EDITOR_URL = "http://127.0.0.1:1/editor";
  try {
    const response = await middleware(new NextRequest("https://manifest.example/create"));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await response.text()).not.toContain("Sensitive upstream details");
  } finally {
    if (previous === undefined) delete process.env.MANIFEST_NEON_EDITOR_URL;
    else process.env.MANIFEST_NEON_EDITOR_URL = previous;
  }
});
