"use server";

import { redirect }        from "next/navigation";
import { revalidatePath }  from "next/cache";

import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import type { Firestore } from "firebase-admin/firestore";
import * as anthologies from "../../../../functions/src/anthologies";
import { MAX_IMAGE_BYTES, storeImage, type Bucket } from "../../../../functions/src/uploads";
import { DbError } from "../../../../packages/db/src/errors";

async function firebaseMutation<T extends object>(
  anthologyId: string | null, mutate: (db: Firestore, uid: string) => Promise<T>,
): Promise<T | { error: string }> {
  const account = await currentAccount();
  if (!account) redirect("/login");
  try {
    const result = await mutate(firebaseDb(), account.uid);
    revalidatePath("/studio/anthologies");
    if (anthologyId) revalidatePath("/anthologies/" + anthologyId);
    return result;
  } catch (error) {
    if (error instanceof DbError) return { error: error.message };
    console.error("Anthology update failed", error);
    return { error: "Could not save this anthology. Try again." };
  }
}

async function removeCover(bucket: Bucket, prefix: string, path?: string): Promise<void> {
  if (!path || !path.startsWith(prefix)) return;
  try {
    await bucket.file(path).delete({ ignoreNotFound: true });
  } catch (error) {
    console.error("Anthology cover cleanup failed", error);
  }
}

// ── Create ────────────────────────────────────────────────────────────────────

export async function createAnthology(
  opts: { title: string; tagline?: string }
): Promise<{ id: string } | { error: string }> {
  const title = opts.title.trim();
  if (!title)              return { error: "Title is required." };
  if (title.length > 120)  return { error: "Title must be 120 characters or fewer." };
  if ((opts.tagline?.length ?? 0) > 300) return { error: "Tagline must be 300 characters or fewer." };

  return firebaseMutation(null, async (db, uid) => {
    const { id } = await anthologies.createAnthology(db, uid, opts);
    return { id };
  });
}

// ── Update metadata ───────────────────────────────────────────────────────────

export async function updateAnthology(
  anthologyId: string,
  opts: { title?: string; tagline?: string | null }
): Promise<{ ok: true } | { error: string }> {
  const title = opts.title?.trim();
  if (title !== undefined && !title)             return { error: "Title cannot be empty." };
  if ((title?.length ?? 0) > 120)                return { error: "Title must be 120 characters or fewer." };
  if ((opts.tagline?.length ?? 0) > 300)         return { error: "Tagline must be 300 characters or fewer." };

  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.updateAnthology(db, uid, anthologyId, opts);
    return { ok: true as const };
  });
}

// ── Publish state ─────────────────────────────────────────────────────────────

export async function setAnthologyState(
  anthologyId: string,
  state: "private" | "draft" | "public"
): Promise<{ ok: true } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.setAnthologyState(db, uid, anthologyId, state);
    return { ok: true as const };
  });
}

// ── Delete ────────────────────────────────────────────────────────────────────

export async function deleteAnthology(
  anthologyId: string
): Promise<{ ok: true } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    const prefix = anthologies.anthologyCoverPrefix(uid, anthologyId);
    const previous = await anthologies.deleteAnthology(db, uid, anthologyId);
    const bucket = firebaseBucket();
    if (bucket) await removeCover(bucket, prefix, previous);
    return { ok: true as const };
  });
}

// ── Entries ───────────────────────────────────────────────────────────────────

export async function addAnthologyEntry(
  anthologyId: string,
  documentId:  string,
  position:    number
): Promise<{ ok: true } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.addAnthologyEntry(db, uid, anthologyId, documentId, position);
    return { ok: true as const };
  });
}

export async function removeAnthologyEntry(
  anthologyId: string,
  documentId:  string
): Promise<{ ok: true } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.removeAnthologyEntry(db, uid, anthologyId, documentId);
    return { ok: true as const };
  });
}

export async function reorderAnthologyEntries(
  anthologyId:       string,
  orderedDocumentIds: string[]
): Promise<{ ok: true } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.reorderAnthologyEntries(db, uid, anthologyId, orderedDocumentIds);
    return { ok: true as const };
  });
}

// ── Cover image upload ────────────────────────────────────────────────────────

export async function uploadAnthologyCover(
  formData: FormData,
  anthologyId: string
): Promise<{ url: string } | { error: string }> {
  return firebaseMutation(anthologyId, async (db, uid) => {
    const prefix = anthologies.anthologyCoverPrefix(uid, anthologyId);
    const anthology = await anthologies.readAnthology(db, anthologyId, uid);
    if (anthology.ownerId !== uid) throw new DbError("You cannot manage this anthology.", "forbidden");
    const file = formData.get("file");
    if (!(file instanceof File)) throw new DbError("No file provided.", "invalid");
    if (file.size > MAX_IMAGE_BYTES) throw new DbError("Image must be at most 10 MB.", "invalid");
    const bucket = firebaseBucket();
    if (!bucket) return { error: "Cover storage is unavailable." };
    const image = await storeImage(bucket, prefix, new Uint8Array(await file.arrayBuffer()), MAX_IMAGE_BYTES);
    let previous: string | undefined;
    try {
      previous = await anthologies.setAnthologyCover(db, uid, anthologyId, image);
    } catch (error) {
      await removeCover(bucket, prefix, image.storagePath);
      throw error;
    }
    await removeCover(bucket, prefix, previous);
    return { url: image.imageUrl };
  });
}

export async function updateEntryNote(
  anthologyId:  string,
  documentId:   string,
  chapterTitle: string | null,
  chapterNote:  string | null
): Promise<{ ok: true } | { error: string }> {
  if ((chapterTitle?.length ?? 0) > 120)  return { error: "Chapter title too long (max 120)." };
  if ((chapterNote?.length  ?? 0) > 500)  return { error: "Chapter note too long (max 500)." };

  return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.updateAnthologyEntry(db, uid, anthologyId, documentId, { chapterTitle, chapterNote });
    return { ok: true as const };
  });
}
