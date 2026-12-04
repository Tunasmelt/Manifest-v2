import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, ContentState, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-008 ISS-1 (ADR-008, Phase 8 step 9): draft links and collaborators run on Postgres through
// functions/neon/006-collaborators.sql, functions/neon/sharing.ts, the Neon editor's sharing commands
// and POST /editor/read.

// The editor's loopback test database, shared with FEAT-017, FEAT-006 and FEAT-007; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

type Role = "viewer" | "commenter" | "editor";

interface Actor {
  uid: string;
  token: string;
}

interface Collaborator {
  uid: string;
  username: string;
  role: Role;
}

interface Publication {
  contentState: ContentState;
  draftToken: string | null;
}

interface Opened {
  document: Document;
  pages: Page[];
}

type Pool = ReturnType<typeof createEditorPool>;

const authUsers: string[] = [];
let app: App | undefined;
let pool: Pool | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;
let collaboratorsMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon sharing acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon sharing acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon sharing acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat008-neon-sharing-auth");
  const auth = getAuth(app);
  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  await pool.query("drop schema if exists manifest cascade");
  const profilesSql = await readFile(new URL("../../functions/neon/migrations/0001-profiles.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, profilesSql);
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let collaboratorsSql: string | undefined;
  try {
    collaboratorsSql = await readFile(new URL("../../functions/neon/006-collaborators.sql", import.meta.url), "utf8");
  } catch {
    collaboratorsSql = undefined; // Planned; each test asserts it was applied.
  }
  if (collaboratorsSql !== undefined) {
    await applyEditorMigration(pool, collaboratorsSql);
    collaboratorsMigration = true;
  }
  handler = createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token));
});

afterAll(async () => {
  try {
    if (app && authUsers.length) await getAuth(app).deleteUsers(authUsers);
  } finally {
    await Promise.all([app && deleteApp(app), pool?.end()]);
  }
});

function sharing() {
  expect(collaboratorsMigration, "functions/neon/006-collaborators.sql is applied").toBe(true);
}

async function signIn(): Promise<Actor> {
  const response = await fetch(new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat008-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  if (!response.ok) throw new Error(`Firebase Auth emulator signup returned ${response.status}.`);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  authUsers.push(localId);
  return { uid: localId, token: idToken };
}

// A signed-in person with a username in manifest.profiles, so they can be invited.
async function person(): Promise<Actor & { username: string }> {
  const actor = await signIn();
  const username = "w" + randomUUID().replace(/-/g, "").slice(0, 20);
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, username, "Invited writer"],
  );
  return { ...actor, username };
}

function post(path: string, body: object, bearer?: string): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (bearer) headers.set("authorization", `Bearer ${bearer}`);
  return handler(new Request(`http://localhost${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
}

const command = (body: object, actor?: Actor) => post("/editor", body, actor?.token);
const read = (body: object, bearer?: string) => post("/editor/read", body, bearer);

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json() as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect({ status: response.status, kind: payload.kind }).toEqual({ status, kind });
}

async function create(actor: Actor): Promise<Opened> {
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, actor),
  );
  return { document: created.document, pages: [created.page] };
}

const open = async (actor: Actor, documentId: string) =>
  successful<Opened>(await command({ kind: "open", documentId }, actor));

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<Publication>(await command({ kind: "publication", documentId, nextState }, actor));

const invite = (actor: Actor, documentId: string, username: string, role: Role) =>
  command({ kind: "invite", documentId, username, role }, actor);

const collaborators = async (actor: Actor, documentId: string) =>
  successful<Collaborator[]>(await command({ kind: "collaborators", documentId }, actor));

const shared = async (actor: Actor) =>
  successful<{ document: Document; role: Role }[]>(await command({ kind: "shared" }, actor));

function pageContent(text: string): CanvasContent {
  return { blocks: [{
    type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  }] };
}

const save = (actor: Actor, page: Page, text: string) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, blocks: pageContent(text).blocks,
  expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
}, actor);

const byUid = (list: Collaborator[]) => [...list].sort((left, right) => left.uid.localeCompare(right.uid));

it("[REQ-031.a] a document's first move to draft sets a draft token that later moves keep and that opens the draft", async () => {
  sharing();
  const author = await signIn();
  const { document } = await create(author);

  const first = await publication(author, document.id, "draft");
  expect(first.contentState).toBe("draft");
  expect(typeof first.draftToken).toBe("string");
  expect(first.draftToken!.length).toBeGreaterThan(0);
  const token = first.draftToken!;

  expect(await publication(author, document.id, "public")).toMatchObject({ contentState: "public", draftToken: token });
  expect(await publication(author, document.id, "draft")).toMatchObject({ contentState: "draft", draftToken: token });
  expect(await publication(author, document.id, "private")).toMatchObject({ contentState: "private", draftToken: token });
  expect(await publication(author, document.id, "draft")).toMatchObject({ contentState: "draft", draftToken: token });

  const opened = await successful<Opened>(await read({ documentId: document.id, draftToken: token }));
  expect(opened.document).toMatchObject({ id: document.id, contentState: "draft" });
});

it("[REQ-032.a] a signed-out reader with the right draft token gets the draft's pages; a wrong token is forbidden", async () => {
  sharing();
  const author = await signIn();
  const { document } = await create(author);
  await successful<Page>(await command({ kind: "append", documentId: document.id }, author));
  const { draftToken } = await publication(author, document.id, "draft");
  const authorView = await open(author, document.id);

  const opened = await successful<Opened>(await read({ documentId: document.id, draftToken }));
  expect(opened.document).toMatchObject({ id: document.id, contentState: "draft", pageCount: 2 });
  expect(opened.pages.map((page) => [page.id, page.position])).toEqual(
    authorView.pages.map((page) => [page.id, page.position]),
  );
  expect(opened.pages.map((page) => page.position)).toEqual([0, 1]);

  // An invalid session is treated as signed out, so the token alone decides.
  await successful<Opened>(await read({ documentId: document.id, draftToken }, "not-a-valid-session"));

  await failed(await read({ documentId: document.id, draftToken: randomUUID() }), 403, "forbidden");
  await failed(await read({ documentId: document.id }), 403, "forbidden");
  await failed(await read({ documentId: document.id, draftToken: randomUUID() }, "not-a-valid-session"), 403, "forbidden");
});

it("[REQ-033.a] inviting an existing username adds a collaborator with the chosen role; an editor can save and a viewer cannot", async () => {
  sharing();
  const author = await signIn();
  const editor = await person();
  const viewer = await person();
  const { document } = await create(author);

  expect(await successful<Collaborator>(await invite(author, document.id, `  ${editor.username.toUpperCase()} `, "editor")))
    .toEqual({ uid: editor.uid, username: editor.username, role: "editor" });
  expect(await successful<Collaborator>(await invite(author, document.id, viewer.username, "commenter")))
    .toEqual({ uid: viewer.uid, username: viewer.username, role: "commenter" });
  // Inviting again changes the role.
  expect(await successful<Collaborator>(await invite(author, document.id, viewer.username, "viewer")))
    .toEqual({ uid: viewer.uid, username: viewer.username, role: "viewer" });

  expect(byUid(await collaborators(author, document.id))).toEqual(byUid([
    { uid: editor.uid, username: editor.username, role: "editor" },
    { uid: viewer.uid, username: viewer.username, role: "viewer" },
  ]));

  const editorView = await open(editor, document.id);
  expect(editorView.document).toMatchObject({ id: document.id, contentState: "private" });
  await successful<Page>(await save(editor, editorView.pages[0]!, "Written by a collaborator"));

  const viewerView = await open(viewer, document.id);
  expect(viewerView.document.id).toBe(document.id);
  await failed(await save(viewer, viewerView.pages[0]!, "Not allowed"), 403, "forbidden");

  // Only the owner manages collaborators, deletes or publishes.
  const outsider = await person();
  await failed(await invite(editor, document.id, outsider.username, "viewer"), 403, "forbidden");
  await failed(await command({ kind: "collaborators", documentId: document.id }, editor), 403, "forbidden");
  await failed(await command({ kind: "publication", documentId: document.id, nextState: "draft" }, editor), 403, "forbidden");
  await failed(await invite(author, document.id, (await person()).username, "owner" as Role), 400, "invalid");
});

it("[REQ-033.b] revoking a collaborator removes them from the map and ends their access", async () => {
  sharing();
  const author = await signIn();
  const editor = await person();
  const viewer = await person();
  const { document } = await create(author);
  await successful<Collaborator>(await invite(author, document.id, editor.username, "editor"));
  await successful<Collaborator>(await invite(author, document.id, viewer.username, "viewer"));

  await successful(await command({ kind: "revoke", documentId: document.id, collaboratorUid: editor.uid }, author));
  expect(await collaborators(author, document.id)).toEqual([{ uid: viewer.uid, username: viewer.username, role: "viewer" }]);
  await failed(await command({ kind: "open", documentId: document.id }, editor), 403, "forbidden");
  expect(await shared(editor)).toEqual([]);

  // A collaborator cannot revoke anyone.
  await failed(await command({ kind: "revoke", documentId: document.id, collaboratorUid: viewer.uid }, viewer), 403, "forbidden");
  expect(await collaborators(author, document.id)).toHaveLength(1);
});

it("[REQ-034.a] a collaborator's shared list holds only documents shared with them, and their list stays their own", async () => {
  sharing();
  const author = await signIn();
  const collaborator = await person();
  const older = (await create(author)).document;
  const newer = (await create(author)).document;
  const unshared = (await create(author)).document;
  const own = (await create(collaborator)).document;

  await successful<Collaborator>(await invite(author, older.id, collaborator.username, "viewer"));
  await successful<Collaborator>(await invite(author, newer.id, collaborator.username, "editor"));
  // Renaming makes `newer` the most recently updated shared document.
  await successful<Document>(await command({ kind: "rename", documentId: newer.id, title: "Shared and renamed" }, author));

  const list = await shared(collaborator);
  expect(list.map(({ document, role }) => [document.id, role])).toEqual([[newer.id, "editor"], [older.id, "viewer"]]);
  expect(list.map(({ document }) => document.id)).not.toContain(unshared.id);

  const ownList = await successful<{ items: Document[] }>(await command({ kind: "list" }, collaborator));
  expect(ownList.items.map((document) => document.id)).toEqual([own.id]);
  expect(await shared(author)).toEqual([]);
});

it("[EC-1] [ISS-2] a draft token stops working once the document is public or private again", async () => {
  sharing();
  const author = await signIn();
  const { document } = await create(author);
  const { draftToken } = await publication(author, document.id, "draft");
  await successful<Opened>(await read({ documentId: document.id, draftToken }));

  await publication(author, document.id, "public");
  await failed(await read({ documentId: document.id, draftToken }), 403, "forbidden");
  // A public document opens for anyone without a token.
  expect((await successful<Opened>(await read({ documentId: document.id }))).document.contentState).toBe("public");

  // REQ-027: public goes back to draft before private.
  await publication(author, document.id, "draft");
  await successful<Opened>(await read({ documentId: document.id, draftToken }));
  await publication(author, document.id, "private");
  await failed(await read({ documentId: document.id, draftToken }), 403, "forbidden");
  await failed(await read({ documentId: document.id }), 403, "forbidden");

  await publication(author, document.id, "draft");
  await successful<Opened>(await read({ documentId: document.id, draftToken }));
});

it("[EC-2] inviting an unknown username fails with not-found", async () => {
  sharing();
  const author = await signIn();
  const { document } = await create(author);

  await failed(await invite(author, document.id, "nobody_" + randomUUID().replace(/-/g, "").slice(0, 16), "viewer"), 404, "not-found");
  expect(await collaborators(author, document.id)).toEqual([]);
});

it("[ISS-1] no read by a collaborator or a draft-link reader carries the draft token", async () => {
  sharing();
  const author = await signIn();
  const collaborator = await person();
  const { document } = await create(author);
  const { draftToken } = await publication(author, document.id, "draft");
  expect(typeof draftToken).toBe("string");
  await successful<Collaborator>(await invite(author, document.id, collaborator.username, "editor"));

  const results: unknown[] = [
    await open(collaborator, document.id),
    await shared(collaborator),
    await successful<Opened>(await read({ documentId: document.id }, collaborator.token)),
    await successful<Opened>(await read({ documentId: document.id, draftToken })),
  ];
  for (const result of results) {
    const text = JSON.stringify(result);
    expect(text).not.toContain(draftToken!);
    expect(text).not.toContain("draftToken");
  }
});

// Imports a client file must not make for the document, collaborator and shared reads it now makes on Neon.
it("[ISS-1] the sharing module and the reader, collaborator and library clients use no Firebase for these reads", async () => {
  const sharingModules = ["functions/src/drafts", "functions/src/collaborators", "packages/db/src/collaborators", "packages/db/src/documents"];
  const sharingPackages = ["@manifest/db/collaborators", "@manifest/db/documents"];
  const anyFirebase = { firebase: true, modules: ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"] };
  const files: { path: string; app: "web" | "mobile" | "none"; firebase?: boolean; modules?: string[] }[] = [
    { path: "functions/neon/sharing.ts", app: "none", ...anyFirebase },
    { path: "apps/web/lib/actions/collaborators.ts", app: "web", ...anyFirebase },
    { path: "apps/web/components/editor/CollaboratorPanel.tsx", app: "web", ...anyFirebase },
    { path: "apps/web/app/(app)/studio/page.tsx", app: "web" },
    { path: "apps/web/app/(reader)/read/[id]/page.tsx", app: "web" },
    { path: "apps/mobile/app/read/[id].tsx", app: "mobile" },
    { path: "apps/mobile/app/(tabs)/library/index.tsx", app: "mobile", ...anyFirebase },
  ];
  const statement = /\b(import|export)\s+(type\s+)?([^;]*?)\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  const typeOnly = (typeKeyword: string | undefined, clause: string | undefined) => {
    if (typeKeyword) return true;
    const named = clause?.trim().match(/^\{([^}]*)\}$/);
    if (!named) return false;
    const names = named[1]!.split(",").map((name) => name.trim()).filter(Boolean);
    return names.length > 0 && names.every((name) => name.startsWith("type "));
  };
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const firebasePackage = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin|-functions)?(?:\/|$))/.test(specifier);
  const within = (target: string, module: string) => {
    const base = resolve(repoRoot, module);
    return target === base || target.startsWith(base + ".") || !relative(base, target).startsWith("..");
  };

  const missing: string[] = [];
  const offending: string[] = [];
  for (const entry of files) {
    const file = resolve(repoRoot, entry.path);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      missing.push(entry.path);
      continue;
    }
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      if (match[4] !== undefined && typeOnly(match[2], match[3])) continue;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/") && entry.app !== "none") target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const bad = sharingPackages.some((name) => specifier === name || specifier.startsWith(name + "/")) ||
        (target !== undefined && sharingModules.some((module) => within(target!, module))) ||
        (entry.firebase === true && firebasePackage(specifier)) ||
        (target !== undefined && (entry.modules ?? []).some((module) => within(target!, module)));
      if (bad) offending.push(`${show(file)}: ${specifier}`);
    }
  }
  expect({ missing, offending }).toEqual({ missing: [], offending: [] });
});
