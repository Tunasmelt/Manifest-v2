import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client, Pool } from "pg";
import { expect, it } from "vitest";
import { buildFunctions } from "../../scripts/build-neon-functions.mjs";
import { migrateReview } from "../../scripts/migrate-neon-review.mjs";

const branch = { id: "br-local-feat032", name: "review-feat-032", isDefault: false };
const databaseName = "manifest_feat032_test";
const connectionString = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;

it("[REQ-139.a] clean deployment artifacts import independently and reject signed-out writes before database access", async () => {
  const output = mkdtempSync(join(tmpdir(), "manifest-feat032-artifacts-"));
  try {
    await buildFunctions(output);
    for (const slug of ["profile", "editor", "publish"]) {
      expect(existsSync(join(output, slug, "index.mjs")), `${slug} deployment artifact`).toBe(true);
    }
    for (const name of ["0001-profiles.sql", "0002-avatars.sql"]) {
      expect(readFileSync(join(output, "profile", "migrations", name), "utf8"))
        .toBe(readFileSync(resolve("functions/neon/migrations", name), "utf8"));
    }
    // Execute the actual self-contained artifacts outside the workspace module resolver.
    // A listening loopback socket detects even an attempted startup/mutation connection.
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { createServer } from 'node:net';
      let connections = 0;
      const server = createServer(socket => { connections++; socket.destroy(); });
      await new Promise(done => server.listen(0, '127.0.0.1', done));
      process.env.DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:' + server.address().port + '/unused';
      process.env.NEON_AUTH_BASE_URL = 'https://auth.invalid/neondb/auth';
      process.env.NEON_AUTH_JWKS_URL = 'https://auth.invalid/neondb/auth/.well-known/jwks.json';
      try {
        const profile = (await import(${JSON.stringify(pathToFileURL(join(output, "profile/index.mjs")).href)})).default;
        const editor = (await import(${JSON.stringify(pathToFileURL(join(output, "editor/index.mjs")).href)})).default;
        const publish = (await import(${JSON.stringify(pathToFileURL(join(output, "publish/index.mjs")).href)})).default;
        const profileResponse = await profile.fetch(new Request('https://review.invalid/v1/me/username', {
          method: 'PUT', body: JSON.stringify({username:'review_writer'})
        }));
        const editorResponse = await editor.fetch(new Request('https://review.invalid/editor', {
          method: 'POST', body: JSON.stringify({kind:'create',title:'Review'})
        }));
        await new Promise(done => setTimeout(done, 50));
        console.log(JSON.stringify({profile:profileResponse.status, editor:editorResponse.status,
          publish:typeof publish.fetch, connections}));
      } finally { await new Promise(done => server.close(done)); }
    `], { cwd: output, encoding: "utf8", timeout: 15_000, env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
    } });
    expect(child.error?.message ?? null, child.stderr).toBeNull();
    expect(child.status, child.stderr).toBe(0);
    expect(JSON.parse(child.stdout.trim())).toEqual({ profile: 401, editor: 401, publish: "function", connections: 0 });
  } finally { rmSync(output, { recursive: true, force: true }); }
}, 60_000);

it("[REQ-139.b] review migrations initialize usable local tables and record unchanged checksums exactly once", async () => {
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname=$1", [databaseName])).rowCount) {
      await admin.query(`create database ${databaseName}`);
    }
  } finally { await admin.end(); }
  const pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 5000 });
  try {
    await pool.query("drop schema if exists manifest_editor cascade");
    await pool.query("drop schema if exists manifest cascade");
    await pool.query("drop schema if exists manifest_meta cascade");
    const expected = ["functions/neon/migrations", "functions/neon"].flatMap(directory =>
      readdirSync(directory).filter(name => name.endsWith(".sql")).map(name => ({
        name, checksum: createHash("sha256").update(readFileSync(join(directory, name), "utf8").replace(/\r\n/g, "\n")).digest("hex"),
      }))).sort((a, b) => a.name.localeCompare(b.name));
    expect(expected).toHaveLength(13);
    const applied = await migrateReview(pool, branch);
    expect(applied).toHaveLength(13);
    expect([...applied].sort()).toEqual(expected.map(file => file.name).sort());
    expect((await pool.query("select name, checksum from manifest_meta.migrations order by name")).rows).toEqual(expected);
    expect(await migrateReview(pool, branch)).toEqual([]);
    for (const table of ["manifest.profiles", "manifest_editor.documents", "manifest_editor.images", "manifest_editor.polls", "manifest_editor.anthologies"]) {
      expect((await pool.query(`select count(*)::int as count from ${table}`)).rows).toEqual([{ count: 0 }]);
    }
    await pool.query("insert into manifest.profiles (id,username,display_name) values ('review-author','review_author','Review Author')");
    expect((await pool.query("select display_name from manifest.profiles where id='review-author'")).rows)
      .toEqual([{ display_name: "Review Author" }]);
    await pool.query("update manifest_meta.migrations set checksum='changed' where name=$1", [expected[0].name]);
    await expect(migrateReview(pool, branch)).rejects.toThrow(/changed|checksum/i);
  } finally { await pool.end(); }
}, 60_000);

it("[EC-1] migration refuses a default, unidentified or unrelated branch before acquiring a connection", async () => {
  let connections = 0;
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 1000 });
  pool.connect = async () => { connections++; throw new Error("Unsafe branch reached database connection"); };
  try {
    for (const invalid of [
      { ...branch, isDefault: true },
      { ...branch, id: "" },
      { ...branch, id: "   " },
      { ...branch, name: "main" },
      { ...branch, name: "review-feat-032-other" },
      { id: branch.id, name: branch.name },
    ]) {
      await expect(migrateReview(pool, invalid)).rejects.toThrow(/review|branch|default/i);
      expect(connections).toBe(0);
    }
  } finally { await pool.end(); }
});
