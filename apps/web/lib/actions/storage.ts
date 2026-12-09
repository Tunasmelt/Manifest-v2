"use server";

// FEAT-006 image zone uploads: forwards the bytes to the Neon editor (ADR-008). Imports no Firebase module.
import { currentAccount } from "@/lib/server/auth";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type UploadedZoneImage = { storagePath: string; imageWidth: number; imageHeight: number };

export async function uploadImage(formData: FormData): Promise<UploadedZoneImage | { error: string }> {
  const account = await currentAccount();
  if (!account) return { error: "Sign in to upload images." };
  const file = formData.get("file");
  const documentId = formData.get("documentId");
  const pageId = formData.get("pageId");
  if (!(file instanceof File) || typeof documentId !== "string" || typeof pageId !== "string") {
    return { error: "Choose an image and page." };
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return { error: "Image must be 10 MB or smaller." };
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) return { error: "Image storage is unavailable." };

  const url = new URL("/editor/images", endpoint);
  url.search = new URLSearchParams({ documentId, pageId }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${account.token}`, "content-type": "application/octet-stream" },
      body: await file.arrayBuffer(),
      cache: "no-store",
    });
  } catch {
    return { error: "Couldn't reach image storage." };
  }
  const payload = await response.json().catch(() => null) as { data?: UploadedZoneImage; error?: unknown } | null;
  if (!response.ok || !payload?.data) {
    if (response.status === 400) return { error: "Upload a JPEG, PNG, GIF or WebP image of 10 MB or less." };
    if (response.status === 401 || response.status === 403) return { error: "You cannot add images to this document." };
    return { error: "Couldn't upload the image." };
  }
  return payload.data;
}
