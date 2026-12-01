"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";
import { validateImageFile } from "@/lib/validate-image";

import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import { DbError } from "../../../../packages/db/src/errors";
import { MAX_IMAGE_BYTES, uploadZoneImage, type UploadedZoneImage } from "../../../../functions/src/uploads";

const BUCKET = "document-images";

/**
 * Uploads a file to Supabase Storage under the authenticated user's folder.
 * Returns the storage path (relative to bucket root) on success.
 */
export async function uploadImage(
  formData: FormData,
): Promise<({ path: string } & Partial<UploadedZoneImage>) | { error: string }> {
  const account = await currentAccount();
  if (account) {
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
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const file = formData.get("file") as File | null;
  const documentId = formData.get("documentId") as string | null;
  // Optional: previous storage path to delete after successful upload (replace flow)
  const replacePath = (formData.get("replacePath") as string | null) ?? null;

  if (!file || !documentId) return { error: "Missing file or documentId" };

  // Validate by sniffing actual file bytes — never trust the client-supplied
  // `file.type` / filename extension for something we serve back publicly.
  const validated = await validateImageFile(file, 10 * 1024 * 1024);
  if (!validated.ok) return { error: validated.error };

  const path = `${user.id}/${documentId}/${crypto.randomUUID()}.${validated.ext}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: validated.mime, upsert: false });

  if (error) return { error: error.message };

  // Clean up the old image after the new one is safely uploaded
  if (replacePath && replacePath.startsWith(`${user.id}/`)) {
    await supabase.storage.from(BUCKET).remove([replacePath]);
    // Non-fatal: if deletion fails we still return the new path
  }

  return { path };
}

/**
 * Returns the public URL for a storage path.
 * Images are served publicly — no signed URLs needed (bucket is public-read).
 */
export async function getImageUrl(path: string): Promise<string> {
  const supabase = await createServerClient();
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Deletes an image from storage.
 */
export async function deleteImage(path: string): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  // Ownership check: path must start with user's id
  if (!path.startsWith(`${user.id}/`)) return { error: "Not authorized" };

  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) return { error: error.message };

  return {};
}
