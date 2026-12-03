import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { readDocumentForReader } from "../../functions/src/drafts";
import {
  listHighlights,
  readReadingProgress,
  saveHighlight,
  saveReadingProgress,
  setDocumentBookmark,
  type HighlightInput,
} from "../../functions/src/reader";
import { readerPaperTones } from "../../packages/config/theme";
import type { Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat009";
const authorUid = "feat009-author";
const readerUid = "feat009-reader";
const documentId = "00000000-0000-4000-8000-000000000009";
const pageIds = [
  "00000000-0000-4000-8000-000000000091",
  "00000000-0000-4000-8000-000000000092",
  "00000000-0000-4000-8000-000000000093",
];
const timestamp = "2026-01-01T12:00:00.000Z";
const prefix = "🌲 The trail passes ";
const quote = "the blue gate";
const originalText = prefix + quote + " at dusk.";
const highlight: HighlightInput = {
  documentId,
  pageId: pageIds[0]!,
  blockId: "main-text",
  quote,
  startOffset: prefix.length,
  endOffset: (prefix + quote).length,
  color: "green",
};

let environment: RulesTestEnvironment;
let admin: App;
let db: Firestore;

beforeAll(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = emulatorHost && new URL("http://" + emulatorHost);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Reader acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: endpoint.hostname, port: Number(endpoint.port) },
  });
  admin = initializeApp({ projectId }, projectId);
  db = getFirestore(admin);
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await Promise.all([environment?.cleanup(), admin && deleteApp(admin)]);
});

function textBlock(id: string, text: string) {
  return {
    id, type: "text" as const, x: 12, y: 40, width: 470, alignment: "left" as const,
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  };
}

async function seedDocument() {
  const ref = db.collection("documents").doc(documentId);
  const document: Document = {
    id: documentId, ownerId: authorUid, title: "The trail", format: "portrait",
    typographyPreset: "journal", contentState: "public", wordCount: 14, pageCount: pageIds.length,
    createdAt: timestamp, updatedAt: timestamp,
  };
  const pages: Page[] = pageIds.map((id, position) => ({
    id, documentId, position, createdAt: timestamp, updatedAt: timestamp,
    content: { blocks: position === 0
      ? [textBlock(highlight.blockId, originalText), textBlock("another-block", "An old note mentions " + quote + ".")]
      : [textBlock("another-page", "The trail continues.")] },
  }));
  const batch = db.batch();
  batch.set(ref, { ...document, bookmarkCount: 0 });
  for (const page of pages) batch.set(ref.collection("pages").doc(page.id), page);
  await batch.commit();
  return ref;
}

async function saveSelection() {
  const result = saveHighlight(db, readerUid, highlight);
  await expect(result).resolves.toMatchObject({ id: expect.any(String) });
  return result;
}

it("[REQ-035.a] reloading a highlight preserves the colour, quote, block and offsets", async () => {
  await seedDocument();
  const saved = await saveSelection();
  await expect(listHighlights(db, readerUid, documentId)).resolves.toEqual([
    expect.objectContaining({ ...highlight, id: saved.id }),
  ]);
});

it("[REQ-036.a] a highlight follows its quote after text is inserted before it", async () => {
  const ref = await seedDocument();
  const saved = await saveSelection();
  const insertion = "⛰️ Higher up, ";
  const page = ref.collection("pages").doc(highlight.pageId);
  await page.update("content.blocks", [
    textBlock(highlight.blockId, insertion + originalText),
    textBlock("another-block", "An old note mentions " + quote + "."),
  ]);
  await expect(listHighlights(db, readerUid, documentId)).resolves.toEqual([
    expect.objectContaining({
      id: saved.id, blockId: highlight.blockId, quote,
      anchor: { startOffset: highlight.startOffset + insertion.length, endOffset: highlight.endOffset + insertion.length },
    }),
  ]);
});

it("[REQ-036.b] deleting the quote from its block leaves the highlight unanchored", async () => {
  const ref = await seedDocument();
  const saved = await saveSelection();
  await ref.collection("pages").doc(highlight.pageId).update("content.blocks", [
    textBlock(highlight.blockId, prefix + "the empty field at dusk."),
    textBlock("another-block", "An old note mentions " + quote + "."),
  ]);
  await expect(listHighlights(db, readerUid, documentId)).resolves.toEqual([
    expect.objectContaining({ id: saved.id, blockId: highlight.blockId, quote, anchor: null }),
  ]);
});

it("[REQ-037.a] saving the same bookmark twice counts it once and removing it lowers the count", async () => {
  const ref = await seedDocument();
  const bookmarks = db.collection("users").doc(readerUid).collection("bookmarks");
  await expect(setDocumentBookmark(db, readerUid, documentId, true))
    .resolves.toEqual({ bookmarked: true, bookmarkCount: 1 });
  await expect(setDocumentBookmark(db, readerUid, documentId, true))
    .resolves.toEqual({ bookmarked: true, bookmarkCount: 1 });
  expect((await bookmarks.get()).docs.map((bookmark) => bookmark.id)).toEqual([documentId]);
  expect((await ref.get()).get("bookmarkCount")).toBe(1);

  await expect(setDocumentBookmark(db, readerUid, documentId, false))
    .resolves.toEqual({ bookmarked: false, bookmarkCount: 0 });
  expect((await bookmarks.get()).empty).toBe(true);
  expect((await ref.get()).get("bookmarkCount")).toBe(0);
});

it("[REQ-038.a] a reader resumes on page 3 after saving progress there", async () => {
  await seedDocument();
  await expect(saveReadingProgress(db, readerUid, documentId, 3)).resolves.toBeUndefined();
  await expect(readReadingProgress(db, readerUid, documentId)).resolves.toBe(3);
});

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const toLinear = (offset: number) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(1) + 0.7152 * toLinear(3) + 0.0722 * toLinear(5);
}

it("[REQ-039.a] all five paper tones have a text contrast ratio of at least 4.5 to 1", () => {
  const names = ["cream", "sepia", "paper", "night", "truedark"] as const;
  for (const name of names) {
    const { bg, fg } = readerPaperTones[name];
    const background = luminance(bg);
    const foreground = luminance(fg);
    const ratio = (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
    expect.soft(ratio, name).toBeGreaterThanOrEqual(4.5);
  }
});

it("[EC-1] saving a highlight with an empty quote is invalid", async () => {
  await seedDocument();
  await expect(saveHighlight(db, readerUid, { ...highlight, quote: "" }))
    .rejects.toMatchObject({ kind: "invalid" });
});

it("[EC-2] a signed-out reader can read a public document and cannot highlight or bookmark it", async () => {
  await seedDocument();
  await expect(readDocumentForReader(db, documentId)).resolves.toMatchObject({
    document: { id: documentId, contentState: "public" },
    pages: pageIds.map((id) => ({ id })),
  });
  await Promise.all([
    expect.soft(saveHighlight(db, null, highlight)).rejects.toMatchObject({ kind: "forbidden" }),
    expect.soft(setDocumentBookmark(db, null, documentId, true)).rejects.toMatchObject({ kind: "forbidden" }),
  ]);
});
