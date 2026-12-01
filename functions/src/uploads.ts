import type { Firestore } from "firebase-admin/firestore";
import type { getStorage } from "firebase-admin/storage";
import type { Page } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

export type Bucket = ReturnType<ReturnType<typeof getStorage>["bucket"]>;

export interface UploadedZoneImage {
  storagePath: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
}

export async function uploadZoneImage(
  _db: Firestore, _bucket: Bucket, _uid: string,
  _input: { documentId: string; pageId: string; bytes: Uint8Array },
): Promise<UploadedZoneImage> {
  throw new DbError("Image uploads are unimplemented.", "unknown");
}

export async function savePageWithImageCleanup(
  _db: Firestore, _bucket: Bucket, _uid: string, _documentId: string, _pageId: string,
  _blocks: unknown, _expectedUpdatedAt?: string,
): Promise<Page> {
  throw new DbError("Image cleanup is unimplemented.", "unknown");
}
