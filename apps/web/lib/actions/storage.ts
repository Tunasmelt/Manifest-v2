"use server";

import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import { DbError } from "../../../../packages/db/src/errors";
import { MAX_IMAGE_BYTES, uploadZoneImage, type UploadedZoneImage } from "../../../../functions/src/uploads";

export async function uploadImage(
  formData: FormData,
): Promise<({ path: string } & UploadedZoneImage) | { error: string }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  const file = formData.get("file");
  const documentId = formData.get("documentId");
  const pageId = formData.get("pageId");
  if (!(file instanceof File) || typeof documentId !== "string" || typeof pageId !== "string") {
    return { error: "Choose an image and page." };
  }
  if (file.size > MAX_IMAGE_BYTES) return { error: "Image must be 10 MB or smaller." };
  try {
    const bucket = firebaseBucket();
    if (!bucket) return { error: "Image storage is unavailable." };
    const image = await uploadZoneImage(firebaseDb(), bucket, account.uid, {
      documentId, pageId, bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return { ...image, path: image.storagePath };
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't upload the image." : failure.message };
  }
}
