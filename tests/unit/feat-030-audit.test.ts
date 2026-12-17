import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { auditLockfile } from "../../scripts/audit-dependencies.mjs";

it("stops a repeated vulnerability page token instead of scanning forever", async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.end(JSON.stringify({ results: [{ next_page_token: "same-page" }] }));
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing fixture address");
  try {
    const result = await auditLockfile("lockfileVersion: '9.0'\npackages:\n  fixture@1.0.0:\n    resolution: {}\nsnapshots: {}\n", {
      baseURL: `http://127.0.0.1:${address.port}/v1/`, timeoutMs: 2000,
    });
    expect(result.status).toBe("incomplete");
    expect(result.error).toMatch(/pagination/i);
    expect(requests).toBeLessThanOrEqual(2);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
  }
});

it("reports invalid CLI arguments as incomplete with exit code two", () => {
  const run = spawnSync(process.execPath, [resolve("scripts/audit-dependencies.mjs"), "--unknown"], { encoding: "utf8", timeout: 5000 });
  expect(run.status).toBe(2);
  const report = JSON.parse(run.stdout);
  expect(report.status).toBe("incomplete");
  expect(report.error).toMatch(/usage/i);
});

it("fails closed for oversized responses and per-package error objects", async () => {
  let oversized = true;
  const server = createServer((_request, response) => {
    response.end(oversized ? JSON.stringify({ results: [{ padding: "x".repeat(8 * 1024 * 1024) }] }) : JSON.stringify({ results: [{ error: "Unavailable" }] }));
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing fixture address");
  try {
    for (const large of [true, false]) {
      oversized = large;
      const result = await auditLockfile("lockfileVersion: '9.0'\npackages:\n  fixture@1.0.0:\n    resolution: {}\nsnapshots: {}\n", {
        baseURL: `http://127.0.0.1:${address.port}/v1/`, timeoutMs: 2000,
      });
      expect(result.status).toBe("incomplete");
      expect(result.error).toMatch(large ? /8 MiB/ : /malformed/i);
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
  }
});
