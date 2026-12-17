import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";
import { auditLockfile } from "../../scripts/audit-dependencies.mjs";

const root = process.cwd();
const mobile = resolve(root, "apps/mobile");
const mobileRequire = createRequire(resolve(mobile, "package.json"));

function lockfile(entries: string[]): string {
  return `lockfileVersion: '9.0'\n\nimporters:\n  .:\n    dependencies: {}\n\npackages:\n${entries.map(entry => `  '${entry}':\n    resolution: {integrity: synthetic}`).join("\n")}\n\nsnapshots:\n  not-an-inventory-package@9.9.9: {}\n`;
}

async function protocol(handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>) {
  const server = createServer((request, response) => { void handler(request, response); });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback fixture port");
  return {
    baseURL: `http://127.0.0.1:${address.port}/v1/`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
    },
  };
}

async function requestJSON(request: IncomingMessage): Promise<{ queries: { package: { name: string; ecosystem: string }; version: string; page_token?: string }[] }> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

it("[REQ-134.a] Reader and canvas block editing lint without errors under the existing rules", () => {
  // The resolver also reads process.cwd(), so run the unmodified CLI in the app directory.
  const run = spawnSync(process.execPath, [resolve(dirname(mobileRequire.resolve("eslint/package.json")), "bin/eslint.js"),
    resolve(mobile, "app/read/[id].tsx"),
    resolve(mobile, "components/editor/canvas/CanvasBlockSheet.tsx"),
    "--format", "json",
  ], { cwd: mobile, encoding: "utf8", timeout: 45_000, maxBuffer: 2 * 1024 * 1024 });
  if (run.error || run.status === 2) throw new Error(`ESLint could not run: ${run.error?.message ?? run.stderr}`);
  const results = JSON.parse(run.stdout);
  const errors = results.flatMap((result: { filePath: string; messages: { severity: number; ruleId: string; message: string }[] }) =>
    result.messages.filter(message => message.severity === 2).map(message => `${result.filePath}: ${message.ruleId}: ${message.message}`));
  expect(errors).toEqual([]);
}, 60_000);

it("[REQ-135.a] audits exact locked npm versions in bounded batches and combines vulnerability pages", async () => {
  const entries = ["@manifest-example/scoped@1.2.3", "@manifest-example/scoped@2.0.0", ...Array.from({ length: 101 }, (_, i) => `fixture-package-${i}@1.0.0`)];
  const input = lockfile([...entries, entries[0]]);
  const lockBefore = readFileSync(resolve(root, "pnpm-lock.yaml"), "utf8");
  const manifestBefore = readFileSync(resolve(root, "package.json"), "utf8");
  const queries: { package: { name: string; ecosystem: string }; version: string; page_token?: string }[] = [];
  const batchSizes: number[] = [];
  const fixture = await protocol(async (request, response) => {
    expect(request.method).toBe("POST");
    expect(request.url).toBe("/v1/querybatch");
    const body = await requestJSON(request);
    batchSizes.push(body.queries.length);
    queries.push(...body.queries);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ results: body.queries.map(query => {
      if (query.package.name === "@manifest-example/scoped" && query.version === "1.2.3") {
        return query.page_token === "second-page"
          ? { vulns: [{ id: "GHSA-fixture-second" }] }
          : { vulns: [{ id: "GHSA-fixture-first" }], next_page_token: "second-page" };
      }
      return {};
    }) }));
  });
  try {
    const result = await auditLockfile(input, { baseURL: fixture.baseURL, timeoutMs: 10_000 });
    expect(result.status).toBe("complete");
    expect(result.packages).toHaveLength(103);
    const actual = result.packages.map((entry: { name: string; version: string }) => `${entry.name}@${entry.version}`).sort();
    expect(actual).toEqual(entries.slice().sort());
    expect(result.packages.find((entry: { name: string; version: string }) => entry.name === "@manifest-example/scoped" && entry.version === "1.2.3")?.vulnerabilities.slice().sort())
      .toEqual(["GHSA-fixture-first", "GHSA-fixture-second"]);
    expect(result.packages.find((entry: { name: string; version: string }) => entry.name === "@manifest-example/scoped" && entry.version === "2.0.0")?.vulnerabilities).toEqual([]);
    expect(batchSizes.length).toBeGreaterThanOrEqual(3);
    expect(batchSizes.every(size => size > 0 && size <= 100)).toBe(true);
    expect(queries.every(query => query.package.ecosystem === "npm")).toBe(true);
    expect(queries.filter(query => !query.page_token)).toHaveLength(103);
    expect(readFileSync(resolve(root, "pnpm-lock.yaml"), "utf8")).toBe(lockBefore);
    expect(readFileSync(resolve(root, "package.json"), "utf8")).toBe(manifestBefore);
  } finally { await fixture.close(); }
});

it("[EC-1] unavailable, timed out and malformed vulnerability responses cannot report a clean audit", async () => {
  const failures = [
    (_request: IncomingMessage, response: ServerResponse) => { response.statusCode = 503; response.end("Unavailable"); },
    (_request: IncomingMessage, response: ServerResponse) => { response.end("not-json"); },
    (_request: IncomingMessage, response: ServerResponse) => { response.end(JSON.stringify({ results: [] })); },
    (_request: IncomingMessage, response: ServerResponse) => { response.end(JSON.stringify({ results: [{ vulns: [{ id: null }] }] })); },
    (_request: IncomingMessage, _response: ServerResponse) => { /* Deliberately no response: the audit must enforce its deadline. */ },
  ];
  for (const handler of failures) {
    const fixture = await protocol(handler);
    try {
      const result = await auditLockfile(lockfile(["fixture-package@1.0.0"]), { baseURL: fixture.baseURL, timeoutMs: 100 });
      expect(result.status).toBe("incomplete");
      expect(result.error).toEqual(expect.any(String));
      expect(result.error.length).toBeGreaterThan(0);
    } finally { await fixture.close(); }
  }
});

it("[EC-2] unsupported or unrecognized package inventories cannot silently reduce audit coverage", async () => {
  const requests: string[] = [];
  const fixture = await protocol((request, response) => {
    requests.push(request.url ?? "");
    response.end(JSON.stringify({ results: [{}] }));
  });
  try {
    for (const input of ["", lockfile([]), lockfile(["fixture@1.0.0"]).replace("'9.0'", "'8.0'"), lockfile(["fixture@1.0.0", "unrecognized-package-key"])]) {
      const result = await auditLockfile(input, { baseURL: fixture.baseURL, timeoutMs: 1000 });
      expect(result.status).toBe("incomplete");
      expect(result.error).toEqual(expect.any(String));
      expect(result.error.length).toBeGreaterThan(0);
    }
    expect(requests).toEqual([]);
  } finally { await fixture.close(); }
});
