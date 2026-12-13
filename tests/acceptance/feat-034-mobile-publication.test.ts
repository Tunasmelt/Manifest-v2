import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document, Page } from "@manifest/types";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";
import { publishScheduledDocuments } from "../../functions/neon/publish";
import { requestNeonEditor, type NeonEditorCommand } from "../../packages/db/src/neon-editor";
import { DbError } from "../../packages/db/src/errors";
import { changeMobilePublication, publicationTime, type MobilePublicationCommand, type NeonPublication } from "../../apps/mobile/lib/publication";
import { createCanvasPageEditor, type CanvasStorage } from "../../apps/mobile/lib/canvas-editor";

const databaseName = "manifest_feat034_test";
let pool: ReturnType<typeof createEditorPool>;
let auth: Awaited<ReturnType<typeof localAuth>>;
let server: Server;
let endpoint: string;
const received: string[] = [];
let unavailable = false;

beforeAll(async () => {
  // Never select a database from deployment credentials or environment variables.
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname = $1", [databaseName])).rowCount) {
      await admin.query(`create database ${databaseName}`);
    }
  } finally { await admin.end(); }
  pool = createEditorPool(`postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`);
  await pool.query("drop schema if exists manifest_editor cascade");
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8"));
  }
  auth = await localAuth();
  const handler = createNeonEditorHandler(pool, auth.verify);
  server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks).toString();
      received.push(JSON.parse(body).kind);
      // A real failed HTTP boundary, never a fabricated successful API response.
      if (unavailable) { response.writeHead(503).end(); return; }
      const headers = new Headers({ "content-type": "application/json" });
      if (request.headers.authorization) headers.set("authorization", request.headers.authorization);
      const result = await handler(new Request(endpoint + request.url, { method: "POST", headers, body }));
      response.writeHead(result.status, Object.fromEntries(result.headers.entries()));
      response.end(await result.text());
    } catch { response.writeHead(500).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await Promise.all([auth?.close(), pool?.end(), server && new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))]);
});

async function observed<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try { return { value: await promise }; } catch (error) { return { error }; }
}
function observedTime(date: string, time: string, now: number) {
  try { return { value: publicationTime(date, time, now), error: undefined as unknown }; }
  catch (error) { return { value: undefined, error }; }
}
async function rpc<T>(token: string, command: object): Promise<T> {
  // The existing runtime endpoint accepts publication commands; its shared union is extended by this slice.
  return await requestNeonEditor(endpoint, `Bearer ${token}`, command as NeonEditorCommand) as T;
}
async function fixture() {
  const actor = await auth.signIn();
  const created = await rpc<{ document: Document; page: Page }>(actor.token, { kind: "create", format: "portrait", typographyPreset: "journal" });
  const open = () => rpc<{ document: Document; pages: Page[] }>(actor.token, { kind: "open", documentId: created.document.id });
  const send = (command: MobilePublicationCommand) => rpc<NeonPublication>(actor.token, command);
  const change = (command: MobilePublicationCommand, flush = async () => true) => changeMobilePublication(command, { flush, send });
  return { ...actor, ...created, open, send, change };
}
async function acknowledged(promise: Promise<NeonPublication>) {
  const result = await observed(promise);
  expect(result.error, "a valid mobile publication action returns the server acknowledgement").toBeUndefined();
  expect(result.value).toBeDefined();
  return result.value!;
}
const publicationFields = (document: Document) => ({ contentState: document.contentState,
  publishedAt: document.publishedAt ?? null, scheduledPublishAt: document.scheduledPublishAt ?? null });

it("[REQ-143.a] flushes writing before publication and preserves first publication across rollback and reopening", async () => {
  const f = await fixture();
  const blocks = [{ id: "writing", type: "text", x: 5, y: 5, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Pending mobile writing survives publication" }] }] }) }];
  received.length = 0;
  const draft = await acknowledged(f.change({ kind: "publication", documentId: f.document.id, nextState: "draft" }, async () => {
    await rpc<Page>(f.token, { kind: "save", documentId: f.document.id, pageId: f.page.id,
      blocks, expectedUpdatedAt: f.page.updatedAt, timeZone: "UTC" });
    return true;
  }));
  expect(received).toEqual(["save", "publication"]);
  expect(draft).toMatchObject({ contentState: "draft", publishedAt: null, scheduledPublishAt: null });
  expect(draft.draftToken).toEqual(expect.any(String));
  expect((await f.open()).pages[0].content.blocks).toEqual(blocks);
  const first = await acknowledged(f.change({ kind: "publication", documentId: f.document.id, nextState: "public" }));
  expect(first.publishedAt).toEqual(expect.any(String));
  expect(publicationFields((await f.open()).document)).toEqual({ contentState: "public", publishedAt: first.publishedAt, scheduledPublishAt: null });
  for (const nextState of ["draft", "private", "draft", "public"] as const) {
    const result = await acknowledged(f.change({ kind: "publication", documentId: f.document.id, nextState }));
    expect(result).toMatchObject({ contentState: nextState, publishedAt: first.publishedAt });
    const reopened = await f.open();
    expect(reopened.document.contentState).toBe(nextState);
    expect(reopened.document.publishedAt).toBe(first.publishedAt);
    expect(reopened.pages[0].content.blocks).toEqual(blocks);
  }
});

it("[REQ-144.a] converts device wall times across date boundaries and schedules, cancels and delivers with publication history", async () => {
  const originalTZ = process.env.TZ;
  let publishAt: string;
  try {
    for (const [zone, date, time, expected] of [
      ["Asia/Dubai", "2030-01-01", "00:15", "2029-12-31T20:15:00.000Z"],
      ["America/Los_Angeles", "2030-01-01", "23:45", "2030-01-02T07:45:00.000Z"],
    ]) {
      process.env.TZ = zone;
      const result = observedTime(date, time, Date.parse("2029-01-01T00:00:00Z"));
      expect(result.error, "valid device date/time resolves to a future instant").toBeUndefined();
      expect(result.value).toBe(expected);
    }
    process.env.TZ = "Asia/Dubai";
    publishAt = publicationTime("2030-01-01", "00:15", Date.parse("2029-01-01T00:00:00Z"));
  } finally { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; }
  const f = await fixture();
  const schedule = () => acknowledged(f.change({ kind: "schedulePublish", documentId: f.document.id, publishAt }));
  expect(await schedule()).toMatchObject({ contentState: "draft", scheduledPublishAt: publishAt, publishedAt: null });
  expect((await f.open()).document.scheduledPublishAt).toBe(publishAt);
  expect(await acknowledged(f.change({ kind: "cancelSchedule", documentId: f.document.id }))).toMatchObject({ contentState: "draft", scheduledPublishAt: null });
  expect(publicationFields((await f.open()).document)).toEqual({ contentState: "draft", scheduledPublishAt: null, publishedAt: null });
  await schedule();
  expect(await publishScheduledDocuments(pool, new Date(Date.parse(publishAt) - 1))).toBe(0);
  expect(await publishScheduledDocuments(pool, new Date(publishAt))).toBe(1);
  const first = (await f.open()).document.publishedAt;
  expect(first).toBe(publishAt);
  await acknowledged(f.change({ kind: "publication", documentId: f.document.id, nextState: "draft" }));
  publishAt = "2030-01-02T20:15:00.000Z";
  await schedule();
  expect(await publishScheduledDocuments(pool, new Date(publishAt))).toBe(1);
  expect(publicationFields((await f.open()).document)).toEqual({ contentState: "public", scheduledPublishAt: null, publishedAt: first });
  expect(await publishScheduledDocuments(pool, new Date(publishAt))).toBe(0);
});

it("[EC-1] blocks publication on failed, conflicting or pending saves and propagates failed HTTP mutations without a false acknowledgement", async () => {
  const f = await fixture();
  const command = { kind: "publication", documentId: f.document.id, nextState: "draft" } as const;
  const values = new Map<string, string>();
  const storage: CanvasStorage = { async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); }, async removeItem(key) { values.delete(key); } };
  const editor = await createCanvasPageEditor({ uid: f.uid, documentId: f.document.id, page: f.page, storage,
    save: (blocks, expectedUpdatedAt) => rpc<Page>(f.token, { kind: "save", documentId: f.document.id,
      pageId: f.page.id, blocks, expectedUpdatedAt, timeZone: "UTC" }) });
  const writing = { blocks: [{ id: "recoverable", type: "text" as const, x: 5, y: 5, width: 80, alignment: "left" as const,
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Unsaved mobile writing retained for retry" }] }] }) }] };
  await editor.edit(writing);
  let flushCalls = 0;
  received.length = 0;
  const failed = await observed(f.change(command, async () => { flushCalls++; return false; }));
  expect(flushCalls, "publication first attempts to flush the pending writing").toBe(1);
  expect(failed.error).toMatchObject({ name: "DbError" });
  expect(failed.value).toBeUndefined();
  expect(received).toEqual([]);
  unavailable = true;
  try {
    const saveFailure = await observed(f.change(command, () => editor.flush()));
    expect(saveFailure.error).toBeDefined();
    expect(saveFailure.value).toBeUndefined();
  } finally { unavailable = false; }
  expect(received).toEqual(["save"]);
  expect(editor.snapshot()).toMatchObject({ content: writing, status: "error" });
  expect([...values.values()].map(value => JSON.parse(value).content)).toEqual([writing]);
  // A second device saves first, leaving this editor's revision stale.
  await rpc<Page>(f.token, { kind: "save", documentId: f.document.id, pageId: f.page.id,
    blocks: writing.blocks, expectedUpdatedAt: f.page.updatedAt, timeZone: "UTC" });
  received.length = 0;
  const staleSave = await observed(f.change(command, () => editor.flush()));
  expect(staleSave.error).toBeDefined();
  expect(received).toEqual(["save"]);
  expect(editor.snapshot()).toMatchObject({ content: writing, status: "conflict" });
  expect([...values.values()].map(value => JSON.parse(value).content)).toEqual([writing]);
  received.length = 0;
  const conflict = new DbError("The page was changed on another device", "conflict");
  expect((await observed(f.change(command, async () => { throw conflict; }))).error).toBe(conflict);
  expect(received).toEqual([]);
  let settle!: (saved: boolean) => void;
  let started!: () => void;
  const flushStarted = new Promise<void>(resolve => { started = resolve; });
  const pending = observed(f.change(command, () => { started(); return new Promise(resolve => { settle = resolve; }); }));
  await flushStarted;
  const requestsWhileSaving = [...received];
  settle(false);
  const pendingResult = await pending;
  expect(requestsWhileSaving).toEqual([]);
  expect(pendingResult.error).toBeDefined();
  expect(received).toEqual([]);
  expect(publicationFields((await f.open()).document)).toEqual({ contentState: "private", scheduledPublishAt: null, publishedAt: null });
  unavailable = true;
  let transportFailure: Awaited<ReturnType<typeof observed<NeonPublication>>>;
  try { transportFailure = await observed(f.change(command)); } finally { unavailable = false; }
  expect(transportFailure!.error).toMatchObject({ name: "DbError", kind: "network" });
  expect(transportFailure!.value).toBeUndefined();
  expect(editor.snapshot().content).toEqual(writing);
  expect([...values.values()].map(value => JSON.parse(value).content)).toEqual([writing]);
  expect((await f.open()).document.contentState).toBe("private");
});

it("[EC-2] rejects invalid transitions, other authors and invalid or nonexistent local scheduling times without changing publication", async () => {
  const f = await fixture();
  const invalid = await observed(f.change({ kind: "publication", documentId: f.document.id, nextState: "public" }));
  expect(invalid.error, "the actual API rejects private-to-public after a successful flush").toMatchObject({ name: "DbError", kind: "invalid" });
  expect(invalid.value).toBeUndefined();
  expect((await f.open()).document.contentState).toBe("private");
  const other = await auth.signIn();
  for (const command of [
    { kind: "publication", documentId: f.document.id, nextState: "draft" },
    { kind: "schedulePublish", documentId: f.document.id, publishAt: "2030-01-01T00:00:00.000Z" },
    { kind: "cancelSchedule", documentId: f.document.id },
  ] as MobilePublicationCommand[]) {
    const result = await observed(changeMobilePublication(command, { flush: async () => true, send: cmd => rpc<NeonPublication>(other.token, cmd) }));
    expect(result.error).toMatchObject({ name: "DbError", kind: "forbidden" });
    expect(publicationFields((await f.open()).document)).toEqual({ contentState: "private", publishedAt: null, scheduledPublishAt: null });
  }
  const originalTZ = process.env.TZ;
  received.length = 0;
  try {
    process.env.TZ = "America/New_York";
    const now = Date.parse("2029-01-01T00:00:00Z");
    expect(observedTime("2030-03-10", "03:30", now).value).toBe("2030-03-10T07:30:00.000Z");
    for (const [date, time] of [["2030-02-30", "12:00"], ["2030-02-29", "12:00"], ["2030-13-01", "12:00"],
      ["2030-01-01", "24:00"], ["2030-01-01", "12:60"], ["2030-03-10", "02:30"], ["", "12:00"]]) {
      expect(observedTime(date, time, now).error, `${date} ${time} must not normalize to another wall time`).toBeDefined();
    }
    process.env.TZ = "UTC";
    for (const instant of [Date.parse("2030-01-01T12:00:00Z"), Date.parse("2030-01-01T12:00:00Z") + 1]) {
      expect(observedTime("2030-01-01", "12:00", instant).error).toBeDefined();
    }
    process.env.TZ = "America/New_York";
    expect(observedTime("2030-11-03", "01:30", now).value).toBe("2030-11-03T05:30:00.000Z");
    expect(received, "invalid local input never submits a scheduling request").toEqual([]);
  } finally { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; }
});
