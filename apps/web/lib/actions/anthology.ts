"use server";

import { redirect }        from "next/navigation";
import { revalidatePath }  from "next/cache";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { validateImageFile } from "@/lib/validate-image";

import { hasFirebaseDiscovery } from "@manifest/db/explore";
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

  if (hasFirebaseDiscovery()) return firebaseMutation(null, async (db, uid) => {
    const { id } = await anthologies.createAnthology(db, uid, opts);
    return { id };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("anthologies")
    .insert({ owner_id: user.id, title, tagline: opts.tagline?.trim() || null })
    .select("id")
    .single();

  if (error) return { error: error.message };
  revalidatePath("/studio/anthologies");
  return { id: data.id };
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

  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.updateAnthology(db, uid, anthologyId, opts);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const patch: { title?: string; tagline?: string | null; updated_at?: string } = {
    updated_at: new Date().toISOString(),
  };
  if (title !== undefined) patch.title   = title;
  if ("tagline" in opts)   patch.tagline = opts.tagline?.trim() || null;

  const { error } = await supabase
    .from("anthologies")
    .update(patch)
    .eq("id", anthologyId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  revalidatePath(`/anthologies/${anthologyId}`);
  revalidatePath("/studio/anthologies");
  return { ok: true };
}

// ── Publish state ─────────────────────────────────────────────────────────────

export async function setAnthologyState(
  anthologyId: string,
  state: "private" | "draft" | "public"
): Promise<{ ok: true } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.setAnthologyState(db, uid, anthologyId, state);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("anthologies")
    .update({ content_state: state, updated_at: new Date().toISOString() })
    .eq("id", anthologyId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  revalidatePath(`/anthologies/${anthologyId}`);
  revalidatePath("/studio/anthologies");
  return { ok: true };
}

// ── Delete ────────────────────────────────────────────────────────────────────

export async function deleteAnthology(
  anthologyId: string
): Promise<{ ok: true } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    const prefix = anthologies.anthologyCoverPrefix(uid, anthologyId);
    const previous = await anthologies.deleteAnthology(db, uid, anthologyId);
    const bucket = firebaseBucket();
    if (bucket) await removeCover(bucket, prefix, previous);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("anthologies")
    .delete()
    .eq("id", anthologyId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  revalidatePath("/studio/anthologies");
  return { ok: true };
}

// ── Entries ───────────────────────────────────────────────────────────────────

export async function addAnthologyEntry(
  anthologyId: string,
  documentId:  string,
  position:    number
): Promise<{ ok: true } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.addAnthologyEntry(db, uid, anthologyId, documentId, position);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Verify ownership of the anthology
  const { data: anth } = await supabase
    .from("anthologies")
    .select("owner_id")
    .eq("id", anthologyId)
    .single();

  if (!anth || anth.owner_id !== user.id) return { error: "Not authorised." };

  // Verify ownership of the document
  const { data: doc } = await supabase
    .from("documents")
    .select("owner_id")
    .eq("id", documentId)
    .single();

  if (!doc || doc.owner_id !== user.id) return { error: "You can only add your own documents." };

  const { error } = await supabase
    .from("anthology_entries")
    .insert({ anthology_id: anthologyId, document_id: documentId, position });

  if (error) {
    if (error.code === "23505") return { error: "That document is already in this anthology." };
    return { error: error.message };
  }

  revalidatePath(`/anthologies/${anthologyId}`);
  return { ok: true };
}

export async function removeAnthologyEntry(
  anthologyId: string,
  documentId:  string
): Promise<{ ok: true } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.removeAnthologyEntry(db, uid, anthologyId, documentId);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: anth } = await supabase
    .from("anthologies")
    .select("owner_id")
    .eq("id", anthologyId)
    .single();

  if (!anth || anth.owner_id !== user.id) return { error: "Not authorised." };

  const { error } = await supabase
    .from("anthology_entries")
    .delete()
    .eq("anthology_id", anthologyId)
    .eq("document_id", documentId);

  if (error) return { error: error.message };
  revalidatePath(`/anthologies/${anthologyId}`);
  return { ok: true };
}

export async function reorderAnthologyEntries(
  anthologyId:       string,
  orderedDocumentIds: string[]
): Promise<{ ok: true } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.reorderAnthologyEntries(db, uid, anthologyId, orderedDocumentIds);
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: anth } = await supabase
    .from("anthologies")
    .select("owner_id")
    .eq("id", anthologyId)
    .single();

  if (!anth || anth.owner_id !== user.id) return { error: "Not authorised." };

  // Upsert each entry with its new position
  const updates = orderedDocumentIds.map((docId, idx) => ({
    anthology_id: anthologyId,
    document_id:  docId,
    position:     idx,
  }));

  const { error } = await supabase
    .from("anthology_entries")
    .upsert(updates, { onConflict: "anthology_id,document_id" });

  if (error) return { error: error.message };
  revalidatePath(`/anthologies/${anthologyId}`);
  return { ok: true };
}

// ── Cover image upload ────────────────────────────────────────────────────────

export async function uploadAnthologyCover(
  formData: FormData,
  anthologyId: string
): Promise<{ url: string } | { error: string }> {
  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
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

  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) redirect("/login");

  // Verify ownership
  const { data: anth } = await supabase
    .from("anthologies")
    .select("owner_id, cover_image_url")
    .eq("id", anthologyId)
    .single();

  if (!anth || anth.owner_id !== user.id) return { error: "Not authorised." };

  const file = formData.get("file") as File | null;
  if (!file) return { error: "No file provided." };

  const validated = await validateImageFile(file, 10 * 1024 * 1024);
  if (!validated.ok) return { error: validated.error };

  const path = `${user.id}/anthologies/${anthologyId}/cover.${validated.ext}`;

  // Upsert — overwrites the old cover if the extension matches, otherwise leaves it
  const { error: uploadErr } = await supabase.storage
    .from("document-images")
    .upload(path, file, { contentType: validated.mime, upsert: true });

  if (uploadErr) return { error: uploadErr.message };

  const { data: urlData } = supabase.storage
    .from("document-images")
    .getPublicUrl(path);

  const publicUrl = urlData.publicUrl;

  // Persist the URL on the anthology row
  const { error: updateErr } = await supabase
    .from("anthologies")
    .update({ cover_image_url: publicUrl, updated_at: new Date().toISOString() })
    .eq("id", anthologyId)
    .eq("owner_id", user.id);

  if (updateErr) return { error: updateErr.message };

  revalidatePath(`/anthologies/${anthologyId}`);
  revalidatePath("/studio/anthologies");
  return { url: publicUrl };
}

export async function updateEntryNote(
  anthologyId:  string,
  documentId:   string,
  chapterTitle: string | null,
  chapterNote:  string | null
): Promise<{ ok: true } | { error: string }> {
  if ((chapterTitle?.length ?? 0) > 120)  return { error: "Chapter title too long (max 120)." };
  if ((chapterNote?.length  ?? 0) > 500)  return { error: "Chapter note too long (max 500)." };

  if (hasFirebaseDiscovery()) return firebaseMutation(anthologyId, async (db, uid) => {
    await anthologies.updateAnthologyEntry(db, uid, anthologyId, documentId, { chapterTitle, chapterNote });
    return { ok: true as const };
  });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: anth } = await supabase
    .from("anthologies")
    .select("owner_id")
    .eq("id", anthologyId)
    .single();

  if (!anth || anth.owner_id !== user.id) return { error: "Not authorised." };

  const { error } = await supabase
    .from("anthology_entries")
    .update({ chapter_title: chapterTitle || null, chapter_note: chapterNote || null })
    .eq("anthology_id", anthologyId)
    .eq("document_id",  documentId);

  if (error) return { error: error.message };
  revalidatePath(`/anthologies/${anthologyId}`);
  return { ok: true };
}
