import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { getStorage } from "firebase-admin/storage";
import { parseImageDimensions } from "../../packages/core/src";
import { DbError } from "../../packages/db/src/errors";
import type { CanvasContent, Page } from "../../packages/types/src/document";
import { readEditableDocument, savePageBlocks } from "./documents";

export type Bucket = ReturnType<ReturnType<typeof getStorage>["bucket"]>;

export interface UploadedZoneImage {
  storagePath: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
}

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function validateBytes(bytes: Uint8Array, maxBytes: number) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > maxBytes) {
    throw new DbError("Image must be between 1 byte and " + maxBytes / (1024 * 1024) + " MB.", "invalid");
  }
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, 12));
  const dimensions = parseImageDimensions(bytes);
  if (dimensions && head[0] === 0xff && head[1] === 0xd8) {
    return { ...dimensions, mime: "image/jpeg", extension: "jpg" };
  }
  if (dimensions && head[0] === 0x89) {
    return { ...dimensions, mime: "image/png", extension: "png" };
  }
  if (dimensions && head.toString("ascii", 8, 12) === "WEBP") {
    return { ...dimensions, mime: "image/webp", extension: "webp" };
  }
  if (bytes.length >= 15 && /^GIF8[79]a$/.test(head.toString("latin1", 0, 6)) && bytes.at(-1) === 0x3b) {
    const width = head.readUInt16LE(6);
    const height = head.readUInt16LE(8);
    if (width && height) return { width, height, mime: "image/gif", extension: "gif" };
  }
  throw new DbError("File must be a valid JPEG, PNG, GIF, or WebP image.", "invalid");
}

function downloadUrl(bucket: Bucket, storagePath: string, token: string): string {
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  const origin = emulator ? "http://" + emulator : "https://firebasestorage.googleapis.com";
  const url = new URL("/v0/b/" + bucket.name + "/o/" + encodeURIComponent(storagePath), origin);
  url.searchParams.set("alt", "media");
  url.searchParams.set("token", token);
  return url.toString();
}

export async function storeImage(bucket: Bucket, prefix: string, bytes: Uint8Array, maxBytes: number): Promise<UploadedZoneImage> {
  const { width, height, mime, extension } = validateBytes(bytes, maxBytes);
  const storagePath = prefix + randomUUID() + "." + extension;
  const object = bucket.file(storagePath);
  const token = randomUUID();
  await object.save(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {
    resumable: false,
    preconditionOpts: { ifGenerationMatch: 0 },
    metadata: {
      contentType: mime,
      metadata: { firebaseStorageDownloadTokens: token, imageWidth: String(width), imageHeight: String(height) },
    },
  });
  const imageUrl = downloadUrl(bucket, storagePath, token);
  return { storagePath, imageUrl, imageWidth: width, imageHeight: height };
}

function imagePrefix(ownerId: string, documentId: string, pageId: string): string {
  if (!ownerId || ownerId.includes("/")) throw new DbError("Invalid author ID.", "invalid");
  return ["document-images", ownerId, documentId, pageId, ""].join("/");
}

function managedFile(path: string, prefix: string): boolean {
  return path.startsWith(prefix)
    && /^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/.test(path.slice(prefix.length));
}

function imagePaths(content: CanvasContent): Set<string> {
  return new Set(content.blocks.flatMap((block) => block.type === "image" && block.storagePath ? [block.storagePath] : []));
}

export async function uploadZoneImage(
  db: Firestore, bucket: Bucket, uid: string,
  input: { documentId: string; pageId: string; bytes: Uint8Array },
): Promise<UploadedZoneImage> {
  const { document, pages } = await readEditableDocument(db, uid, input.documentId);
  if (!pages.some((page) => page.id === input.pageId)) throw new DbError("Page not found.", "not-found");
  return storeImage(bucket, imagePrefix(document.ownerId, document.id, input.pageId), input.bytes, MAX_IMAGE_BYTES);
}

export async function savePageWithImageCleanup(
  db: Firestore, bucket: Bucket | undefined, uid: string, documentId: string, pageId: string,
  blocks: unknown, expectedUpdatedAt?: string, timeZone?: string,
): Promise<Page> {
  let removed: string[] = [];
  const page = await savePageBlocks(db, uid, documentId, pageId, blocks, expectedUpdatedAt, async (document, original, content) => {
    const prefix = imagePrefix(document.ownerId, documentId, pageId);
    const previous = imagePaths(original.content);
    const next = imagePaths(content);
    removed = [...previous].filter((path) => managedFile(path, prefix) && !next.has(path));

    if (!bucket && removed.length) throw new DbError("Image storage is unavailable.", "network");

    for (const block of content.blocks) {
      if (block.type !== "image") continue;
      const { storagePath, imageUrl, imageWidth, imageHeight } = block;
      if (!imageUrl && !storagePath?.startsWith("document-images/") && imageWidth === undefined && imageHeight === undefined) continue;
      if (!storagePath || !managedFile(storagePath, prefix)) throw new DbError("Image does not belong to this page.", "invalid");
      const unchanged = original.content.blocks.some((old) => old.type === "image" &&
        old.storagePath === storagePath && old.imageUrl === imageUrl && old.imageWidth === imageWidth && old.imageHeight === imageHeight);
      if (unchanged) continue;
      if (!bucket) throw new DbError("Image storage is unavailable.", "network");
      const object = bucket.file(storagePath);
      const [metadata] = await object.getMetadata().catch((error: unknown) => {
        if ((error as { code?: number }).code === 404) throw new DbError("Upload an image before attaching it.", "invalid");
        throw error;
      });
      const token = metadata.metadata?.firebaseStorageDownloadTokens;
      if (typeof token !== "string" || !imageUrl || imageWidth === undefined || imageHeight === undefined ||
          metadata.metadata?.imageWidth !== String(imageWidth) || metadata.metadata?.imageHeight !== String(imageHeight) ||
          imageUrl !== downloadUrl(bucket, storagePath, token)) {
        throw new DbError("Invalid uploaded image metadata.", "invalid");
      }
    }
  }, timeZone === undefined ? undefined : { timeZone });
  if (bucket && removed.length) {
    // A subsequent edit may have been saved before cleanup starts. Keep any paths it still references.
    try {
      const ref = db.collection("documents").doc(documentId).collection("pages").doc(pageId);
      const latest = await ref.get();
      const referenced = imagePaths(latest.get("content") ?? page.content);
      const results = await Promise.allSettled(removed
        .filter((path) => !referenced.has(path))
        .map((path) => bucket.file(path).delete({ ignoreNotFound: true })));
      if (results.some(({ status }) => status === "rejected")) console.error("Could not remove some detached document images", { documentId, pageId });
    } catch {
      console.error("Could not look up detached document images", { documentId, pageId });
    }
  }
  return page;
}
