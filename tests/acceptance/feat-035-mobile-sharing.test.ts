import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";
import { requestNeonEditor, type NeonEditorCommand } from "../../packages/db/src/neon-editor";
import { createCanvasPageEditor, type CanvasStorage } from "../../apps/mobile/lib/canvas-editor";
import {
  copyMobileDraftLink, createMobileSharingController, mobileDraftLink, openMobileEditing,
  type Collaborator, type CollaboratorRole, type MobileSharingController, type SharedDocument, type SharingSend,
} from "../../apps/mobile/lib/sharing";

const databaseName = "manifest_feat035_test";
type Actor = { uid: string; token: string; username: string };
type Opened = { document: Document; pages: Page[] };
let pool: ReturnType<typeof createEditorPool>;
let auth: Awaited<ReturnType<typeof localAuth>>;
let server: Server;
let endpoint: string;
let unavailable = false;
let inviteGate: { entered(): void; wait: Promise<void> } | undefined;
const received: { kind: string; username?: string }[] = [];

beforeAll(async () => {
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname=$1", [databaseName])).rowCount) {
      await admin.query(`create database ${databaseName}`);
    }
  } finally { await admin.end(); }
  pool = createEditorPool(`postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`);
  await pool.query("drop schema if exists manifest_editor cascade");
  await pool.query("drop schema if exists manifest cascade");
  await applyEditorMigration(pool, await readFile(new URL("../../functions/neon/migrations/0001-profiles.sql", import.meta.url), "utf8"));
  for (const file of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql", "006-collaborators.sql", "007-reader.sql", "008-discovery.sql", "009-interactions.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${file}`, import.meta.url), "utf8"));
  }
  auth = await localAuth();
  const handler = createNeonEditorHandler(pool, auth.verify);
  server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks).toString();
      const command = JSON.parse(body) as { kind: string; username?: string };
      received.push(command);
      if (unavailable) { response.writeHead(503).end(); return; }
      if (command.kind === "invite" && inviteGate) { inviteGate.entered(); await inviteGate.wait; }
      const headers = new Headers({ "content-type": "application/json" });
      if (request.headers.authorization) headers.set("authorization", request.headers.authorization);
      const answer = await handler(new Request(endpoint + request.url, { method: "POST", headers, body }));
      response.writeHead(answer.status, Object.fromEntries(answer.headers.entries()));
      response.end(await answer.text());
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
function observedSync<T>(run: () => T): { value?: T; error?: unknown } {
  try { return { value: run() }; } catch (error) { return { error }; }
}
async function acknowledged<T>(promise: Promise<T>) {
  const result = await observed(promise);
  expect(result.error, "valid mobile operation returns an acknowledgement").toBeUndefined();
  expect(result.value).toBeDefined();
  return result.value!;
}
function controller(documentId: string, actor: Actor): MobileSharingController {
  const result = observedSync(() => createMobileSharingController(documentId, send(actor)));
  expect(result.error, "mobile sharing exposes a usable controller").toBeUndefined();
  expect(result.value).toBeDefined();
  return result.value!;
}
async function actor(): Promise<Actor> {
  const signed = await auth.signIn();
  const username = "s" + randomUUID().replace(/-/g, "").slice(0, 18);
  await pool.query("insert into manifest.profiles(id,username,display_name) values($1,$2,$3)", [signed.uid, username, "Sharing review"]);
  return { ...signed, username };
}
async function rpc<T>(person: Actor, command: object): Promise<T> {
  return await requestNeonEditor(endpoint, "Bearer " + person.token, command as NeonEditorCommand) as T;
}
const send = (person: Actor): SharingSend => command => rpc(person, command);
const open = (person: Actor, documentId: string) => rpc<Opened>(person, { kind: "open", documentId });
const shared = (person: Actor) => rpc<SharedDocument[]>(person, { kind: "shared" });
const invite = (owner: Actor, documentId: string, person: Actor, role: CollaboratorRole) => rpc<Collaborator>(owner, { kind: "invite", documentId, username: person.username, role });
const revoke = (owner: Actor, documentId: string, person: Actor) => rpc(owner, { kind: "revoke", documentId, collaboratorUid: person.uid });
const content = (text: string): CanvasContent => ({ blocks: [{ id: "body", type: "text", x: 5, y: 5, width: 80, alignment: "left",
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }) }] });
const save = (person: Actor, page: Page, text: string) => rpc<Page>(person, { kind: "save", documentId: page.documentId, pageId: page.id,
  expectedUpdatedAt: page.updatedAt, blocks: content(text).blocks, timeZone: "UTC" });
async function fixture() {
  const owner = await actor();
  const created = await rpc<{ document: Document; page: Page }>(owner, { kind: "create", format: "portrait", typographyPreset: "journal" });
  const page = await save(owner, created.page, "Original shared writing");
  return { owner, document: created.document, page };
}
async function read(documentId: string, token?: string, person?: Actor) {
  return fetch(endpoint + "/editor/read", { method: "POST", headers: { "content-type": "application/json", ...(person && { authorization: "Bearer " + person.token }) },
    body: JSON.stringify({ documentId, ...(token !== undefined && { draftToken: token }) }) });
}
async function comment(person: Actor, documentId: string, pageId: string) {
  return fetch(endpoint + "/editor/interact", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + person.token },
    body: JSON.stringify({ kind: "addComment", documentId, pageId, blockId: "body", body: "A collaborator comment" }) });
}
const editing = (documentId: string, person: Actor) => openMobileEditing(documentId, person.uid, {
  open: () => open(person, documentId), shared: () => shared(person),
});
function memory(): CanvasStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return { values, async getItem(key) { return values.get(key) ?? null; }, async setItem(key, value) { values.set(key, value); }, async removeItem(key) { values.delete(key); } };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

it("[REQ-145.a] flushes and refreshes an owner's draft link for signed-out reading while rejecting wrong or out-of-state tokens", async () => {
  const f = await fixture();
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "draft" });
  const events: string[] = [];
  const link = await acknowledged(mobileDraftLink(f.document.id, f.owner.uid, "https://review.example", {
    flush: async () => { events.push("flush"); await save(f.owner, f.page, "Writing flushed before copying"); return true; },
    open: async () => { events.push("open"); return open(f.owner, f.document.id); },
  }));
  expect(events).toEqual(["flush", "open"]);
  const url = new URL(link);
  expect(url.origin).toBe("https://review.example");
  expect(url.pathname).toBe(`/read/${f.document.id}`);
  expect(url.searchParams.get("token")).toBe((await open(f.owner, f.document.id)).document.draftToken);
  expect(url.searchParams.size).toBe(1);
  const response = await read(f.document.id, url.searchParams.get("token")!);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.document).not.toHaveProperty("draftToken");
  expect(JSON.stringify(body.data.pages)).toContain("Writing flushed before copying");
  expect((await read(f.document.id, "wrong-token")).status).toBe(403);
  for (const state of ["public", "draft", "private"] as const) {
    await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: state });
    if (state === "draft") continue;
    expect((await read(f.document.id, url.searchParams.get("token")!)).status).toBe(403);
    expect((await observed(mobileDraftLink(f.document.id, f.owner.uid, "https://review.example", { flush: async () => true, open: () => open(f.owner, f.document.id) }))).error).toBeDefined();
  }
});

it("[REQ-146.a] manages actual grants through each role and revocation without leaking author tokens", async () => {
  const f = await fixture();
  const member = await actor();
  const c = controller(f.document.id, f.owner);
  expect(await c.load()).toBe(true);
  expect(c.snapshot()).toMatchObject({ status: "ready", collaborators: [] });
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "draft" });
  for (const role of ["viewer", "commenter", "editor"] as const) {
    const typed = `  ${member.username.toUpperCase()}  `;
    c.setUsername(typed); c.setRole(role);
    expect(await c.invite()).toBe(true);
    expect(c.snapshot().collaborators).toEqual([{ uid: member.uid, username: member.username, role }]);
    expect(received.filter(row => row.kind === "invite").at(-1)?.username).toBe(member.username);
    const list = await shared(member);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ document: { id: f.document.id }, role });
    expect(list[0]!.document).not.toHaveProperty("draftToken");
    const memberOpened = await open(member, f.document.id);
    expect(memberOpened.document).not.toHaveProperty("draftToken");
    expect((await read(f.document.id, undefined, member)).status).toBe(200);
    // Existing FEAT-011 policy: comments belong to public documents, independently of draft grants.
    expect((await comment(member, f.document.id, f.page.id)).status).toBe(403);
    const written = await observed(save(member, memberOpened.pages[0]!, `Writing by ${role}`));
    if (role === "editor") expect(written.value).toBeDefined();
    else expect(written.error).toMatchObject({ kind: "forbidden" });
    expect((await observed(rpc(member, { kind: "publication", documentId: f.document.id, nextState: "public" }))).error).toMatchObject({ kind: "forbidden" });
  }
  expect(await c.revoke(member.uid)).toBe(true);
  expect(c.snapshot().collaborators).toEqual([]);
  expect(await shared(member)).toEqual([]);
  expect((await read(f.document.id, undefined, member)).status).toBe(403);
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "public" });
  expect((await comment(member, f.document.id, f.page.id)).status).toBe(200);
  expect(await shared(member)).toEqual([]);
});

it("[REQ-147.a] opens only current mobile editors and preserves real conflicting or forbidden canvas work", async () => {
  const f = await fixture();
  const member = await actor();
  let ownerSharedReads = 0;
  const own = await acknowledged(openMobileEditing(f.document.id, f.owner.uid, {
    open: () => open(f.owner, f.document.id), shared: async () => { ownerSharedReads++; return shared(f.owner); },
  }));
  expect(own.canManage).toBe(true);
  expect(ownerSharedReads).toBe(0);
  for (const role of ["viewer", "commenter"] as const) {
    await invite(f.owner, f.document.id, member, role);
    expect((await observed(editing(f.document.id, member))).error).toMatchObject({ kind: "forbidden" });
  }
  await invite(f.owner, f.document.id, member, "editor");
  const opened = await acknowledged(editing(f.document.id, member));
  expect(opened.canManage).toBe(false);
  expect(opened.document).not.toHaveProperty("draftToken");
  const textSaved = await save(member, opened.pages[0]!, "Invited text edit");
  expect(JSON.stringify((await editing(f.document.id, member)).pages)).toContain("Invited text edit");
  const storage = memory();
  const options = { storage, uid: "neon:" + member.uid, documentId: f.document.id, page: textSaved,
    save: (blocks: CanvasContent["blocks"], expectedUpdatedAt: string) => rpc<Page>(member, { kind: "save", documentId: f.document.id, pageId: textSaved.id, blocks, expectedUpdatedAt, timeZone: "UTC" }) };
  const canvas = await createCanvasPageEditor(options);
  await canvas.edit(content("Invited canvas edit"));
  expect(await canvas.flush()).toBe(true);
  const latest = (await open(f.owner, f.document.id)).pages[0]!;
  await save(f.owner, latest, "Newer author revision");
  await canvas.edit(content("Conflicting editor writing"));
  expect(await canvas.flush()).toBe(false);
  expect(canvas.snapshot().status).toBe("conflict");
  expect(JSON.stringify(canvas.snapshot().content)).toContain("Conflicting editor writing");
  expect([...storage.values.values()].join()).toContain("Conflicting editor writing");
  await revoke(f.owner, f.document.id, member);
  expect((await observed(editing(f.document.id, member))).error).toBeDefined();
  expect(JSON.stringify((await open(f.owner, f.document.id)).pages)).toContain("Newer author revision");
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "draft" });
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "public" });
  expect((await open(member, f.document.id)).document.contentState).toBe("public");
  expect((await observed(editing(f.document.id, member))).error).toMatchObject({ kind: "forbidden" });
});

it("[EC-1] keeps acknowledged grants and retry input across real failures and blocks duplicate pending mutations", async () => {
  const f = await fixture();
  const member = await actor();
  const c = controller(f.document.id, f.owner);
  expect(await c.load()).toBe(true);
  c.setUsername(member.username); c.setRole("viewer");
  expect(await c.invite()).toBe(true);
  const before = c.snapshot().collaborators;
  c.setUsername("  Unknown_Sharing_User  "); c.setRole("commenter");
  expect(await c.invite()).toBe(false);
  expect(c.snapshot()).toMatchObject({ username: "  Unknown_Sharing_User  ", role: "commenter", collaborators: before, busy: false });
  expect(c.snapshot().error).toBeTruthy();
  unavailable = true;
  try {
    expect(await c.load()).toBe(false);
    expect(c.snapshot()).toMatchObject({ status: "error", collaborators: before });
    expect(await c.revoke(member.uid)).toBe(false);
    expect(c.snapshot().collaborators).toEqual(before);
  } finally { unavailable = false; }
  expect(await c.load()).toBe(true);
  c.setUsername(member.username); c.setRole("editor");
  const entered = deferred(); const release = deferred();
  inviteGate = { entered: entered.resolve, wait: release.promise };
  const count = received.filter(row => row.kind === "invite").length;
  const first = c.invite();
  try {
    await entered.promise;
    expect(c.snapshot().busy).toBe(true);
    expect(await c.invite()).toBe(false);
    expect(await c.revoke(member.uid)).toBe(false);
    expect(received.filter(row => row.kind === "invite")).toHaveLength(count + 1);
  } finally { inviteGate = undefined; release.resolve(); }
  expect(await first).toBe(true);
  expect(c.snapshot()).toMatchObject({ busy: false, collaborators: [{ uid: member.uid, username: member.username, role: "editor" }] });
  const outsider = await actor();
  const outsiderControl = controller(f.document.id, outsider);
  expect(await outsiderControl.load()).toBe(false);
  outsiderControl.setUsername(member.username);
  expect(await outsiderControl.invite()).toBe(false);
  expect(await outsiderControl.revoke(member.uid)).toBe(false);
  expect(await rpc<Collaborator[]>(f.owner, { kind: "collaborators", documentId: f.document.id })).toEqual([{ uid: member.uid, username: member.username, role: "editor" }]);
});

it("[EC-2] never copies before a successful flush or clipboard acknowledgement and retains revoked editor writing", async () => {
  const f = await fixture();
  await rpc(f.owner, { kind: "publication", documentId: f.document.id, nextState: "draft" });
  let flushed = 0; let opened = 0; let copied = 0;
  const failed = await observed(copyMobileDraftLink(f.document.id, f.owner.uid, "https://review.example", {
    flush: async () => { flushed++; return false; }, open: async () => { opened++; return open(f.owner, f.document.id); }, copy: async () => { copied++; return true; },
  }));
  expect(flushed, "copy first attempts to flush pending writing").toBe(1);
  expect(failed.error).toBeDefined(); expect(failed.value).toBeUndefined();
  expect({ opened, copied }).toEqual({ opened: 0, copied: 0 });
  const pending = deferred();
  const copy = observed(copyMobileDraftLink(f.document.id, f.owner.uid, "https://review.example", {
    flush: async () => { await pending.promise; return true; }, open: async () => { opened++; return open(f.owner, f.document.id); }, copy: async () => { copied++; return false; },
  }));
  await Promise.resolve();
  expect({ opened, copied }).toEqual({ opened: 0, copied: 0 });
  pending.resolve();
  const refusedClipboard = await copy;
  expect(refusedClipboard.error).toBeDefined(); expect(refusedClipboard.value).toBeUndefined();
  expect(copied).toBe(1);
  for (const origin of ["javascript:alert(1)", "http://review.example", "https://person:secret@review.example", "https://review.example/path", "https://review.example?x=1", "https://review.example#fragment"]) {
    let originCopies = 0;
    const result = await observed(copyMobileDraftLink(f.document.id, f.owner.uid, origin, {
      flush: async () => true, open: () => open(f.owner, f.document.id), copy: async () => { originCopies++; return true; },
    }));
    expect(result.error).toBeDefined(); expect(originCopies).toBe(0);
  }
  const rejectedClipboard = await observed(copyMobileDraftLink(f.document.id, f.owner.uid, "https://review.example", {
    flush: async () => true, open: () => open(f.owner, f.document.id), copy: async () => { throw new Error("Clipboard unavailable"); },
  }));
  expect(rejectedClipboard.error).toBeDefined(); expect(rejectedClipboard.value).toBeUndefined();
  let acknowledgedCopy: string | undefined;
  const copiedLink = await acknowledged(copyMobileDraftLink(f.document.id, f.owner.uid, "https://review.example", {
    flush: async () => true, open: () => open(f.owner, f.document.id), copy: async url => { acknowledgedCopy = url; return true; },
  }));
  expect(acknowledgedCopy).toBe(copiedLink);
  expect(new URL(copiedLink).searchParams.get("token")).toBe((await open(f.owner, f.document.id)).document.draftToken);
  const nonOwner = await actor();
  await invite(f.owner, f.document.id, nonOwner, "editor");
  expect((await observed(mobileDraftLink(f.document.id, nonOwner.uid, "https://review.example", { flush: async () => true, open: () => open(nonOwner, f.document.id) }))).error).toBeDefined();
  const editingPage = (await editing(f.document.id, nonOwner)).pages[0]!;
  const storage = memory();
  const editor = await createCanvasPageEditor({ storage, uid: "neon:" + nonOwner.uid, documentId: f.document.id, page: editingPage,
    save: (blocks, expectedUpdatedAt) => rpc<Page>(nonOwner, { kind: "save", documentId: f.document.id, pageId: editingPage.id, blocks, expectedUpdatedAt, timeZone: "UTC" }) });
  await editor.edit(content("Recoverable writing after revocation"));
  await revoke(f.owner, f.document.id, nonOwner);
  expect(await editor.flush()).toBe(false);
  expect(editor.snapshot().status).toBe("error");
  expect(JSON.stringify(editor.snapshot().content)).toContain("Recoverable writing after revocation");
  expect([...storage.values.values()].join()).toContain("Recoverable writing after revocation");
  expect(JSON.stringify((await open(f.owner, f.document.id)).pages)).toContain("Original shared writing");
});
