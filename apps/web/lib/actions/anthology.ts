"use server";

// FEAT-012 (ADR-008, Phase 8 step 13): anthology actions through the Neon editor's POST /editor/anthology
// and POST /editor/images?anthologyId=. Imports no Firebase module.
import { redirect }        from "next/navigation";
import { revalidatePath }  from "next/cache";

import { currentAccount } from "@/lib/server/auth";
import { webNeonAnthology, webNeonAnthologyCover } from "@/lib/server/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

async function neonMutation<T extends object>(
  anthologyId: string | null, mutate: () => Promise<T>,
): Promise<T | { error: string }> {
  const account = await currentAccount();
  if (!account) redirect("/login");
  try {
    const result = await mutate();
    revalidatePath("/studio/anthologies");
    if (anthologyId) revalidatePath("/anthologies/" + anthologyId);
    return result;
  } catch (error) {
    if (error instanceof DbError) return { error: error.message };
    console.error("Anthology update failed");
    return { error: "Could not save this anthology. Try again." };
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

  return neonMutation(null, async () => {
    const { id } = await webNeonAnthology({ kind: "createAnthology", title, ...(opts.tagline && { tagline: opts.tagline }) });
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

  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({
      kind: "updateAnthology", anthologyId,
      ...(title !== undefined && { title }), ...(opts.tagline !== undefined && { tagline: opts.tagline }),
    });
    return { ok: true as const };
  });
}

// ── Publish state ─────────────────────────────────────────────────────────────

export async function setAnthologyState(
  anthologyId: string,
  state: "private" | "draft" | "public"
): Promise<{ ok: true } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "anthologyState", anthologyId, state });
    return { ok: true as const };
  });
}

// ── Delete ────────────────────────────────────────────────────────────────────

// The Neon editor deletes the cover object after the anthology is deleted.
export async function deleteAnthology(
  anthologyId: string
): Promise<{ ok: true } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "deleteAnthology", anthologyId });
    return { ok: true as const };
  });
}

// ── Entries ───────────────────────────────────────────────────────────────────

export async function addAnthologyEntry(
  anthologyId: string,
  documentId:  string,
  position:    number
): Promise<{ ok: true } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "addEntry", anthologyId, documentId, position });
    return { ok: true as const };
  });
}

export async function removeAnthologyEntry(
  anthologyId: string,
  documentId:  string
): Promise<{ ok: true } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "removeEntry", anthologyId, documentId });
    return { ok: true as const };
  });
}

export async function reorderAnthologyEntries(
  anthologyId:       string,
  orderedDocumentIds: string[]
): Promise<{ ok: true } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "reorderEntries", anthologyId, documentIds: orderedDocumentIds });
    return { ok: true as const };
  });
}

// ── Cover image upload ────────────────────────────────────────────────────────

// The Neon editor stores the cover, sets it and deletes the previous cover object.
export async function uploadAnthologyCover(
  formData: FormData,
  anthologyId: string
): Promise<{ url: string } | { error: string }> {
  return neonMutation(anthologyId, async () => {
    const file = formData.get("file");
    if (!(file instanceof File)) throw new DbError("No file provided.", "invalid");
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) throw new DbError("Image must be at most 10 MB.", "invalid");
    const cover = await webNeonAnthologyCover(anthologyId, await file.arrayBuffer());
    return { url: cover.coverImageUrl };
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

  return neonMutation(anthologyId, async () => {
    await webNeonAnthology({ kind: "updateEntry", anthologyId, documentId, chapterTitle, chapterNote });
    return { ok: true as const };
  });
}
