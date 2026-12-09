import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { ContentState, Document, Page } from "@manifest/types";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-011 ISS-1 (ADR-008, Phase 8 step 12): comments, polls and votes run on Postgres
// through functions/neon/009-interactions.sql, functions/neon/interactions.ts and POST /editor/interact.
// The Firebase checks in feat-011-comments-polls.test.ts stay until FEAT-025.

// The editor's loopback test database, shared with FEAT-017, FEAT-006 to FEAT-010; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat011-run-key";

interface Actor {
  uid: string;
  token: string;
}

interface Person extends Actor {
  username: string;
  displayName: string;
}

interface Comment {
  id: string;
  blockId: string;
  body: string;
  createdAt: string;
  userId: string;
  author: { username: string; displayName: string; avatarUrl?: string };
}

interface Poll {
  id: string;
  afterPageIndex: number;
  question: string;
  options: { id: string; label: string; votes: number }[];
  myVotedOption: string | null;
}

interface Counts {
  commentCount: number;
  pollVoteCount: number;
}

interface Readable {
  documentId: string;
  pageId: string;
  blockId: string;
}

type Pool = ReturnType<typeof createEditorPool>;

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let pool: Pool | undefined;
let handler: (request: Request) => Promise<Response>;
let interactionMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon comments and polls acceptance tests require the dedicated loopback Postgres test database.");
  }

  const pair = await generateKeyPair("EdDSA", { extractable: true });
  signingKey = pair.privateKey;
  const publicJwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" };
  jwksServer = createServer((request, response) => {
    if (request.url === "/.well-known/jwks.json") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((done) => jwksServer!.listen(0, "127.0.0.1", done));
  issuer = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}`;
  const verify = createTokenVerifier({ jwksUrl: `${issuer}/.well-known/jwks.json`, issuer });

  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  await pool.query("drop schema if exists manifest cascade");
  for (const filename of ["0001-profiles.sql", "0002-avatars.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/migrations/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  for (const filename of [
    "001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql",
    "006-collaborators.sql", "007-reader.sql", "008-discovery.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let interactionSql: string | undefined;
  try {
    interactionSql = await readFile(new URL("../../functions/neon/009-interactions.sql", import.meta.url), "utf8");
  } catch {
    interactionSql = undefined; // Planned; each interaction test asserts it was applied.
  }
  if (interactionSql !== undefined) {
    await applyEditorMigration(pool, interactionSql);
    interactionMigration = true;
  }
  handler = createNeonEditorHandler(pool, verify);
}, 120_000);

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

function interactionTables() {
  expect(interactionMigration, "functions/neon/009-interactions.sql is applied").toBe(true);
}

const word = (letter = "w") => letter + randomBytes(10).toString("hex");

async function signIn(): Promise<Actor> {
  const uid = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "EdDSA", kid })
    .setIssuer(issuer)
    .setSubject(uid)
    .setIssuedAt(now - 5)
    .setExpirationTime(now + 600)
    .sign(signingKey);
  return { uid, token };
}

// A signed-in user with a manifest.profiles row and a chosen username.
async function person(displayName = "River Reader"): Promise<Person> {
  const actor = await signIn();
  const username = word("u");
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, username, displayName],
  );
  return { ...actor, username, displayName };
}

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

function interact(body: object, actor?: Actor | "invalid"): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor === "invalid") headers.set("authorization", "Bearer not-a-session");
  else if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor/interact", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect({ status: response.status, kind: payload.kind }).toEqual({ status, kind });
}

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<unknown>(await command({ kind: "publication", documentId, nextState }, actor));

// An author's one-page document with one text block, in the given state, through the editor's commands.
async function authored(author: Actor, state: ContentState = "public"): Promise<Readable> {
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, author));
  const blockId = randomUUID();
  const page = created.page;
  await successful<unknown>(await command({
    kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
    blocks: [{
      type: "text", id: blockId, x: 24, y: 32, width: 320, alignment: "left",
      content: JSON.stringify({
        type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We stopped to watch the river." }] }],
      }),
    }],
  }, author));
  if (state !== "private") await publication(author, created.document.id, "draft");
  if (state === "public") await publication(author, created.document.id, "public");
  return { documentId: created.document.id, pageId: page.id, blockId };
}

const addComment = (actor: Actor | undefined, at: Readable, body: string) =>
  interact({ kind: "addComment", ...at, body }, actor);

const comments = async (at: Readable, actor?: Actor | "invalid") =>
  successful<Comment[]>(await interact({ kind: "comments", documentId: at.documentId, pageId: at.pageId }, actor));

const counts = async (documentId: string, actor?: Actor | "invalid") =>
  successful<Counts>(await interact({ kind: "counts", documentId }, actor));

const pollInput = {
  afterPageIndex: 0,
  question: "Which path should we take?",
  options: ["Along the river", "Over the hill"],
};

const createPoll = (actor: Actor | undefined, documentId: string) =>
  interact({ kind: "createPoll", documentId, ...pollInput }, actor);

const polls = async (documentId: string, actor?: Actor | "invalid") =>
  successful<Poll[]>(await interact({ kind: "polls", documentId }, actor));

const vote = (actor: Actor | undefined, documentId: string, pollId: string, optionId: string | null) =>
  interact({ kind: "vote", documentId, pollId, optionId }, actor);

it("[REQ-048.a] a comment on a public document is listed with the commenter's username", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person("River Reader");
  const at = await authored(author);
  const body = "The last sentence stayed with me.";

  const added = await successful<Comment>(await addComment(reader, at, `  ${body}  `));
  expect(added).toMatchObject({
    blockId: at.blockId, body, userId: reader.uid,
    author: { username: reader.username, displayName: "River Reader" },
  });
  expect(await comments(at)).toMatchObject([{
    id: added.id, blockId: at.blockId, body, userId: reader.uid,
    author: { username: reader.username, displayName: "River Reader" },
  }]);
});

it("[REQ-048.b] a comment over 500 characters or on a private document is rejected", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const at = await authored(author);

  await failed(await addComment(reader, at, "x".repeat(501)), 400, "invalid");
  await failed(await addComment(reader, at, "   "), 400, "invalid");
  expect(await successful<Comment>(await addComment(reader, at, "x".repeat(500)))).toMatchObject({ body: "x".repeat(500) });
  expect(await comments(at), "only the 500-character comment was kept").toHaveLength(1);

  const hidden = await authored(author, "private");
  await failed(await addComment(reader, hidden, "A note on a private page."), 403, "forbidden");
  const draft = await authored(author, "draft");
  await failed(await addComment(reader, draft, "A note on a draft."), 403, "forbidden");
  const { rows } = await pool!.query<{ count: string }>(
    "select count(*) from manifest_editor.comments where document_id = any($1::uuid[])",
    [[hidden.documentId, draft.documentId]],
  );
  expect(Number(rows[0]?.count), "no comment stored on a non-public document").toBe(0);
});

it("[REQ-049.a] adding and deleting a comment moves the document's comment count up and down", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const other = await person();
  const at = await authored(author);

  expect(await counts(at.documentId)).toMatchObject({ commentCount: 0 });
  const first = await successful<Comment>(await addComment(reader, at, "First note."));
  expect(await counts(at.documentId)).toMatchObject({ commentCount: 1 });
  await successful<Comment>(await addComment(other, at, "Second note."));
  expect(await counts(at.documentId)).toMatchObject({ commentCount: 2 });

  expect(await successful<null>(await interact({ kind: "deleteComment", documentId: at.documentId, commentId: first.id }, reader)))
    .toBeNull();
  expect(await counts(at.documentId)).toMatchObject({ commentCount: 1 });
  // Deleting a comment that is already gone changes nothing.
  await interact({ kind: "deleteComment", documentId: at.documentId, commentId: first.id }, reader);
  expect(await counts(at.documentId)).toMatchObject({ commentCount: 1 });
  expect((await comments(at)).map(({ body }) => body)).toEqual(["Second note."]);
});

it("[REQ-050.a] only the document's author can add a poll", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const at = await authored(author);

  await failed(await createPoll(reader, at.documentId), 403, "forbidden");
  expect(await polls(at.documentId), "the refused poll was not added").toEqual([]);

  const created = await successful<Poll>(await createPoll(author, at.documentId));
  expect(created).toMatchObject({
    afterPageIndex: 0,
    question: pollInput.question,
    options: pollInput.options.map((label) => ({ label, votes: 0 })),
    myVotedOption: null,
  });
  expect(await polls(at.documentId)).toMatchObject([{ id: created.id, question: pollInput.question }]);

  // Before publication too, but still only by the author.
  const draft = await authored(author, "draft");
  await failed(await createPoll(reader, draft.documentId), 403, "forbidden");
  expect(await successful<Poll>(await createPoll(author, draft.documentId))).toMatchObject({ question: pollInput.question });
});

it("[REQ-051.a] changing a vote moves one from the old option to the new one; tallies never double-count", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const other = await person();
  const at = await authored(author);
  const created = await successful<Poll>(await createPoll(author, at.documentId));
  const [river, hill] = created.options as [Poll["options"][number], Poll["options"][number]];
  const cast = (actor: Actor, optionId: string | null) => vote(actor, at.documentId, created.id, optionId);
  const totals = (riverVotes: number, hillVotes: number, myVotedOption: string | null) => ({
    id: created.id,
    options: [{ id: river.id, votes: riverVotes }, { id: hill.id, votes: hillVotes }],
    myVotedOption,
  });

  const twice = await Promise.all([cast(reader, river.id), cast(reader, river.id)]);
  for (const response of twice) await successful<Poll>(response);
  expect(await successful<Poll>(await cast(reader, river.id)), "voting again changes nothing").toMatchObject(totals(1, 0, river.id));
  expect(await successful<Poll>(await cast(other, hill.id))).toMatchObject(totals(1, 1, hill.id));
  expect(await polls(at.documentId, reader)).toMatchObject([totals(1, 1, river.id)]);
  expect(await counts(at.documentId)).toMatchObject({ pollVoteCount: 2 });

  expect(await successful<Poll>(await cast(reader, hill.id)), "the vote moves").toMatchObject(totals(0, 2, hill.id));
  expect(await polls(at.documentId)).toMatchObject([totals(0, 2, null)]);
  expect(await counts(at.documentId)).toMatchObject({ pollVoteCount: 2 });

  expect(await successful<Poll>(await cast(reader, null)), "retracted").toMatchObject(totals(0, 1, null));
  expect(await polls(at.documentId, other)).toMatchObject([totals(0, 1, hill.id)]);
  expect(await counts(at.documentId)).toMatchObject({ pollVoteCount: 1 });

  // An option of another poll is refused and moves no tally.
  const second = await successful<Poll>(await createPoll(author, at.documentId));
  await failed(await cast(other, second.options[0]!.id), 400, "invalid");
  expect((await polls(at.documentId, other)).find(({ id }) => id === created.id)).toMatchObject(totals(0, 1, hill.id));
});

it("[EC-1] another user cannot delete someone else's comment", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const other = await person();
  const at = await authored(author);
  const added = await successful<Comment>(await addComment(reader, at, "Mine to keep."));

  await failed(await interact({ kind: "deleteComment", documentId: at.documentId, commentId: added.id }, other), 403, "forbidden");
  await failed(await interact({ kind: "deleteComment", documentId: at.documentId, commentId: added.id }, author), 403, "forbidden");
  expect(await comments(at)).toMatchObject([{ id: added.id, userId: reader.uid }]);
  expect(await counts(at.documentId)).toMatchObject({ commentCount: 1 });
});

it("[ISS-1] signed out, comments, polls and counts answer; commenting, deleting, adding a poll and voting need a session", async () => {
  interactionTables();
  const author = await person("River Writer");
  const reader = await person();
  const at = await authored(author);
  const added = await successful<Comment>(await addComment(reader, at, "Seen from outside."));
  const created = await successful<Poll>(await createPoll(author, at.documentId));
  await successful<Poll>(await vote(reader, at.documentId, created.id, created.options[0]!.id));

  for (const session of [undefined, "invalid"] as const) {
    const label = session ?? "no session";
    expect(await comments(at, session), label).toMatchObject([{ id: added.id, author: { username: reader.username } }]);
    expect(await polls(at.documentId, session), label).toMatchObject([{ id: created.id, myVotedOption: null }]);
    expect(await counts(at.documentId, session), label).toEqual({ commentCount: 1, pollVoteCount: 1 });
  }
  await failed(await addComment(undefined, at, "Signed out."), 401, "forbidden");
  await failed(await interact({ kind: "deleteComment", documentId: at.documentId, commentId: added.id }), 401, "forbidden");
  await failed(await createPoll(undefined, at.documentId), 401, "forbidden");
  await failed(await vote(undefined, at.documentId, created.id, created.options[1]!.id), 401, "forbidden");
  await failed(await interact({ kind: "addComment", ...at, body: "Bad session." }, "invalid"), 401, "forbidden");
  expect(await counts(at.documentId), "signed-out writes changed nothing").toEqual({ commentCount: 1, pollVoteCount: 1 });
});

it("[ISS-1] a document written on Neon keeps its polls on their page after a reorder, and comments, polls and counts of a private document are refused", async () => {
  interactionTables();
  const author = await person("River Writer");
  const at = await authored(author, "draft");
  const second = await successful<Page>(await command({ kind: "append", documentId: at.documentId }, author));
  const created = await successful<Poll>(await interact({
    kind: "createPoll", documentId: at.documentId, ...pollInput, afterPageIndex: 1,
  }, author));
  expect(created).toMatchObject({ afterPageIndex: 1 });
  await successful<unknown>(await command({ kind: "reorder", documentId: at.documentId, pageIds: [second.id, at.pageId] }, author));
  await publication(author, at.documentId, "public");
  expect(await polls(at.documentId), "the poll moved with its page").toMatchObject([{ id: created.id, afterPageIndex: 0 }]);

  await failed(await interact({
    kind: "createPoll", documentId: at.documentId, ...pollInput, afterPageIndex: 7,
  }, author), 404, "not-found");

  const hidden = await authored(author, "private");
  await failed(await interact({ kind: "comments", documentId: hidden.documentId, pageId: hidden.pageId }), 403, "forbidden");
  await failed(await interact({ kind: "polls", documentId: hidden.documentId }), 403, "forbidden");
  await failed(await interact({ kind: "counts", documentId: hidden.documentId }), 403, "forbidden");
  await failed(await interact({ kind: "counts", documentId: randomUUID() }), 404, "not-found");
});

// Imports an interaction client file must not make for the comments, polls and votes it now gets from Neon.
it("[ISS-1] the web comment, poll and vote routes, web reader polls and the mobile comments sheet and reader use /editor/interact and no Firebase for them", async () => {
  const anyFirebase = { firebase: true, modules: ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"] };
  const webNeon = "apps/web/lib/server/neon-editor";
  const mobileNeon = "apps/mobile/lib/neon-editor";
  const files: { path: string; app: "web" | "mobile" | "none"; firebase?: boolean; modules?: string[]; neon?: string }[] = [
    { path: "functions/neon/interactions.ts", app: "none", ...anyFirebase },
    { path: "packages/db/src/interactions.ts", app: "none", ...anyFirebase },
    { path: "apps/web/app/api/comments/route.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/api/polls/route.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/api/polls/[pollId]/vote/route.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/mobile/components/reader/CommentsSheet.tsx", app: "mobile", ...anyFirebase, neon: mobileNeon },
    // The web reader page's anthology read stays on Firebase until Phase 8 step 13 (FEAT-012).
    { path: "apps/web/app/(reader)/read/[id]/page.tsx", app: "web", neon: webNeon },
    { path: "apps/mobile/app/read/[id].tsx", app: "mobile", neon: mobileNeon },
  ];
  const interactionModules = ["functions/src/counters"];
  const statement = /\b(import|export)\s+(type\s+)?([^;]*?)\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  const typeOnly = (typeKeyword: string | undefined, clause: string | undefined) => {
    if (typeKeyword) return true;
    const named = clause?.trim().match(/^\{([^}]*)\}$/);
    if (!named) return false;
    const names = named[1]!.split(",").map((name) => name.trim()).filter(Boolean);
    return names.length > 0 && names.every((name) => name.startsWith("type "));
  };
  const firebasePackage = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin|-functions)?(?:\/|$))/.test(specifier);
  const within = (target: string, module: string) => {
    const base = resolve(repoRoot, module);
    return target === base || target.startsWith(base + ".") || !relative(base, target).startsWith("..");
  };

  const missing: string[] = [];
  const offending: string[] = [];
  const notNeon: string[] = [];
  for (const entry of files) {
    const file = resolve(repoRoot, entry.path);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      missing.push(entry.path);
      continue;
    }
    // The Firebase interaction callable, by name, and its client helper.
    if (/["']readerInteractions["']/.test(text)) offending.push(`${entry.path}: readerInteractions callable`);
    if (/\bsendReaderInteraction\b/.test(text)) offending.push(`${entry.path}: sendReaderInteraction`);
    let usesNeon = false;
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/") && entry.app !== "none") target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const typeImport = match[4] !== undefined && typeOnly(match[2], match[3]);
      if (!typeImport && entry.neon && target !== undefined && within(target, entry.neon)) usesNeon = true;
      if (typeImport) continue;
      const bad = (target !== undefined && interactionModules.some((module) => within(target!, module))) ||
        (entry.firebase === true && firebasePackage(specifier)) ||
        (target !== undefined && (entry.modules ?? []).some((module) => within(target!, module)));
      if (bad) offending.push(`${entry.path}: ${specifier}`);
    }
    if (entry.neon && !usesNeon) notNeon.push(`${entry.path}: ${entry.neon}`);
  }
  for (const client of ["apps/web/lib/server/neon-editor.ts", "apps/mobile/lib/neon-editor.ts"]) {
    const text = await readFile(resolve(repoRoot, client), "utf8").catch(() => "");
    if (!text.includes("/editor/interact")) notNeon.push(`${client}: /editor/interact`);
  }
  expect({ missing, offending, notNeon }).toEqual({ missing: [], offending: [], notNeon: [] });
});
