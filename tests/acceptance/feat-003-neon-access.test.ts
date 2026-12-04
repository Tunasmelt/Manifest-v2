import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

// FEAT-003 Neon access contract (ADR-008). Pure checks: no emulator, no database.
// The access policy is imported inside each test so a missing module fails per test on an assertion.

type Role = "viewer" | "commenter" | "editor";
type ContentState = "private" | "draft" | "public";
interface AccessDocument {
  ownerId: string;
  contentState: ContentState;
  collaborators?: Record<string, Role>;
}

const OWNER = "owner-uid";
const VIEWER = "viewer-uid";
const COMMENTER = "commenter-uid";
const EDITOR = "editor-uid";
const STRANGER = "stranger-uid";
const MIB = 1024 * 1024;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AccessModule = Record<string, any>;

async function accessPolicy(name: string): Promise<(...args: unknown[]) => unknown> {
  let policy: AccessModule | undefined;
  try {
    policy = (await import("../../functions/neon/access")) as AccessModule;
  } catch {
    policy = undefined;
  }
  expect(policy, "functions/neon/access.ts must exist and load").toBeDefined();
  expect(policy?.[name], `functions/neon/access.ts must export ${name}`).toBeTypeOf("function");
  return policy![name];
}

function document(contentState: ContentState): AccessDocument {
  return { ownerId: OWNER, contentState, collaborators: { [VIEWER]: "viewer", [COMMENTER]: "commenter", [EDITOR]: "editor" } };
}

// A decision is allowed when it is true, `{ ok: true }`, or grants both read and write.
function decision(result: unknown): "allow" | "deny" | "unknown" {
  if (typeof result === "boolean") return result ? "allow" : "deny";
  if (result && typeof result === "object") {
    const value = result as Record<string, unknown>;
    if ("ok" in value) {
      if (value.ok === true) return "allow";
      if (value.ok === false) return typeof value.reason === "string" && value.reason.length > 0 ? "deny" : "unknown";
    }
    if ("read" in value || "write" in value) {
      if (value.read === true && value.write === true) return "allow";
      if (value.read === false && value.write === false) return "deny";
    }
  }
  return "unknown";
}

const STATES: ContentState[] = ["private", "draft", "public"];
const NONE = { read: false, comment: false, write: false, manage: false };
const READ_ONLY = { read: true, comment: false, write: false, manage: false };

const ACCESS_TABLE: Array<{ caller: string; uid: string | null; expected: (state: ContentState) => Partial<typeof NONE> }> = [
  { caller: "signed out", uid: null, expected: (state) => (state === "public" ? READ_ONLY : NONE) },
  { caller: "stranger", uid: STRANGER, expected: (state) => (state === "public" ? READ_ONLY : NONE) },
  { caller: "owner", uid: OWNER, expected: () => ({ read: true, write: true, manage: true }) },
  { caller: "viewer", uid: VIEWER, expected: () => READ_ONLY },
  { caller: "commenter", uid: COMMENTER, expected: () => ({ read: true, comment: true, write: false, manage: false }) },
  { caller: "editor", uid: EDITOR, expected: () => ({ read: true, write: true, manage: false }) },
];

describe("[REQ-098.a] documentAccess decides read, comment, write and manage for every role", () => {
  for (const { caller, uid, expected } of ACCESS_TABLE) {
    for (const state of STATES) {
      it(`[REQ-098.a] ${caller} on a ${state} document`, async () => {
        const documentAccess = await accessPolicy("documentAccess");
        const access = documentAccess(document(state), uid) as Record<string, unknown>;
        expect(access).toMatchObject(expected(state));
      });
    }
  }

  it("[REQ-098.a] a collaborator removed from the map loses read access to a draft", async () => {
    const documentAccess = await accessPolicy("documentAccess");
    const removed: AccessDocument = { ownerId: OWNER, contentState: "draft", collaborators: { [EDITOR]: "editor" } };
    expect(documentAccess(removed, VIEWER)).toMatchObject(NONE);
    expect(documentAccess({ ownerId: OWNER, contentState: "draft" }, EDITOR)).toMatchObject(NONE);
  });
});

describe("[REQ-098.b] documentChangeAllowed guards owner, collaborators and content state", () => {
  const draft = document("draft");
  const cases: Array<{ name: string; before: AccessDocument; after: AccessDocument; uid: string | null; expected: "allow" | "deny" }> = [
    { name: "the owner cannot change the owner", before: draft, after: { ...draft, ownerId: STRANGER }, uid: OWNER, expected: "deny" },
    { name: "an editor cannot change the owner", before: draft, after: { ...draft, ownerId: EDITOR }, uid: EDITOR, expected: "deny" },
    { name: "a stranger cannot change the owner", before: draft, after: { ...draft, ownerId: STRANGER }, uid: STRANGER, expected: "deny" },
    { name: "a signed-out caller cannot change the owner", before: draft, after: { ...draft, ownerId: STRANGER }, uid: null, expected: "deny" },
    { name: "the owner changes collaborators", before: draft, after: { ...draft, collaborators: { [VIEWER]: "editor" } }, uid: OWNER, expected: "allow" },
    { name: "an editor cannot change collaborators", before: draft, after: { ...draft, collaborators: { ...draft.collaborators, [STRANGER]: "editor" } }, uid: EDITOR, expected: "deny" },
    { name: "a viewer cannot change collaborators", before: draft, after: { ...draft, collaborators: { ...draft.collaborators, [VIEWER]: "editor" } }, uid: VIEWER, expected: "deny" },
    { name: "a stranger cannot change collaborators", before: draft, after: { ...draft, collaborators: { [STRANGER]: "editor" } }, uid: STRANGER, expected: "deny" },
    { name: "the owner moves private to draft", before: document("private"), after: document("draft"), uid: OWNER, expected: "allow" },
    { name: "the owner moves draft to public", before: document("draft"), after: document("public"), uid: OWNER, expected: "allow" },
    { name: "the owner moves public to draft", before: document("public"), after: document("draft"), uid: OWNER, expected: "allow" },
    { name: "the owner moves draft to private", before: document("draft"), after: document("private"), uid: OWNER, expected: "allow" },
    { name: "the owner cannot move private to public without draft", before: document("private"), after: document("public"), uid: OWNER, expected: "deny" },
    { name: "an editor cannot change content state", before: document("draft"), after: document("public"), uid: EDITOR, expected: "deny" },
    { name: "a commenter cannot change content state", before: document("private"), after: document("draft"), uid: COMMENTER, expected: "deny" },
    { name: "a stranger cannot change content state", before: document("draft"), after: document("public"), uid: STRANGER, expected: "deny" },
    { name: "an editor keeps owner, collaborators and content state", before: draft, after: document("draft"), uid: EDITOR, expected: "allow" },
    { name: "the owner keeps owner, collaborators and content state", before: draft, after: document("draft"), uid: OWNER, expected: "allow" },
  ];

  for (const { name, before, after, uid, expected } of cases) {
    it(`[REQ-098.b] ${name}`, async () => {
      const documentChangeAllowed = await accessPolicy("documentChangeAllowed");
      expect(decision(documentChangeAllowed(before, after, uid))).toBe(expected);
    });
  }
});

describe("[REQ-098.c] ownRecordAccess and writingSessionChangeAllowed", () => {
  const records: Array<{ name: string; recordUserId: string; uid: string | null; expected: "allow" | "deny" }> = [
    { name: "the record's own user", recordUserId: OWNER, uid: OWNER, expected: "allow" },
    { name: "another user", recordUserId: OWNER, uid: STRANGER, expected: "deny" },
    { name: "a signed-out caller", recordUserId: OWNER, uid: null, expected: "deny" },
    { name: "an empty user ID", recordUserId: "", uid: "", expected: "deny" },
  ];
  for (const { name, recordUserId, uid, expected } of records) {
    it(`[REQ-098.c] ownRecordAccess for ${name}`, async () => {
      const ownRecordAccess = await accessPolicy("ownRecordAccess");
      expect(decision(ownRecordAccess(recordUserId, uid))).toBe(expected);
    });
  }

  const sessions: Array<{ previous: number; next: number; expected: "allow" | "deny" }> = [
    { previous: 0, next: 0, expected: "allow" },
    { previous: 10, next: 10, expected: "allow" },
    { previous: 10, next: 25, expected: "allow" },
    { previous: 10, next: 9, expected: "deny" },
    { previous: 10, next: 0, expected: "deny" },
    { previous: 0, next: -1, expected: "deny" },
    { previous: 0, next: 1.5, expected: "deny" },
    { previous: 0, next: Number.NaN, expected: "deny" },
    { previous: 0, next: Number.POSITIVE_INFINITY, expected: "deny" },
  ];
  for (const { previous, next, expected } of sessions) {
    it(`[REQ-098.c] writing-session word count ${previous} to ${next}`, async () => {
      const writingSessionChangeAllowed = await accessPolicy("writingSessionChangeAllowed");
      expect(decision(writingSessionChangeAllowed(previous, next))).toBe(expected);
    });
  }
});

describe("[REQ-099.a] storageUploadAllowed", () => {
  const upload = (path: string, contentType = "image/jpeg", size = 1024) => ({ path, contentType, size });
  const cases: Array<{ name: string; file: ReturnType<typeof upload>; uid: string | null; expected: "allow" | "deny" }> = [
    { name: "JPEG document image", file: upload(`document-images/${OWNER}/photo.jpg`), uid: OWNER, expected: "allow" },
    { name: "PNG avatar", file: upload(`avatars/${OWNER}/me.png`, "image/png"), uid: OWNER, expected: "allow" },
    { name: "GIF document image", file: upload(`document-images/${OWNER}/a.gif`, "image/gif"), uid: OWNER, expected: "allow" },
    { name: "WebP avatar", file: upload(`avatars/${OWNER}/me.webp`, "image/webp"), uid: OWNER, expected: "allow" },
    { name: "exactly 10 MiB", file: upload(`document-images/${OWNER}/big.jpg`, "image/jpeg", 10 * MIB), uid: OWNER, expected: "allow" },
    { name: "a signed-out caller", file: upload(`document-images/${OWNER}/photo.jpg`), uid: null, expected: "deny" },
    { name: "another user's document-images folder", file: upload(`document-images/${STRANGER}/photo.jpg`), uid: OWNER, expected: "deny" },
    { name: "another user's avatars folder", file: upload(`avatars/${STRANGER}/me.png`, "image/png"), uid: OWNER, expected: "deny" },
    { name: "any other folder", file: upload(`uploads/${OWNER}/photo.jpg`), uid: OWNER, expected: "deny" },
    { name: "a path with ..", file: upload(`document-images/${OWNER}/../${STRANGER}/photo.jpg`), uid: OWNER, expected: "deny" },
    { name: "an empty name", file: upload(`document-images/${OWNER}/`), uid: OWNER, expected: "deny" },
    { name: "a file over 10 MiB", file: upload(`document-images/${OWNER}/big.jpg`, "image/jpeg", 10 * MIB + 1), uid: OWNER, expected: "deny" },
    { name: "an empty file", file: upload(`document-images/${OWNER}/empty.jpg`, "image/jpeg", 0), uid: OWNER, expected: "deny" },
    { name: "an SVG", file: upload(`document-images/${OWNER}/a.svg`, "image/svg+xml"), uid: OWNER, expected: "deny" },
    { name: "a PDF", file: upload(`document-images/${OWNER}/a.pdf`, "application/pdf"), uid: OWNER, expected: "deny" },
    { name: "plain text", file: upload(`avatars/${OWNER}/a.txt`, "text/plain"), uid: OWNER, expected: "deny" },
  ];
  for (const { name, file, uid, expected } of cases) {
    it(`[REQ-099.a] ${expected === "allow" ? "accepts" : "rejects"} ${name}`, async () => {
      const storageUploadAllowed = await accessPolicy("storageUploadAllowed");
      expect(decision(storageUploadAllowed(file, uid))).toBe(expected);
    });
  }
});

describe("[ISS-1] the Neon editor decides access through the shared access policy", () => {
  it("[ISS-1] functions/neon/editor.ts imports ./access and compares no owner ID with the caller inline", async () => {
    const source = await readFile(new URL("../../functions/neon/editor.ts", import.meta.url), "utf8");
    const importsAccess = /from\s+["']\.\/access(?:\.ts)?["']/.test(source);
    const inlineOwnerCheck = source.match(/\b(?:owner_id|ownerId)\b\s*(?:!==?|===?)[^\n]*|[^\n]*(?:!==?|===?)\s*[\w.?]*\b(?:owner_id|ownerId)\b/)?.[0] ?? null;
    expect(importsAccess, "editor.ts must import ./access").toBe(true);
    expect(inlineOwnerCheck, "editor.ts must not compare an owner ID with the caller inline").toBeNull();
  });
});
