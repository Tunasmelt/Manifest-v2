"use server";

import type { CanvasFormat, Page, TypographyPreset } from "@manifest/types";
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/server/auth";
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";

// FEAT-017: every document action goes through the Neon editor only (ADR-008).

function actionError(error: unknown) {
  const failure = DbError.from(error);
  return { error: failure.kind === "unknown" ? "Couldn't save your changes." : failure.message, kind: failure.kind };
}

// ─── Create ────────────────────────────────────────────────────────────────

export async function createDocument(format: CanvasFormat, typographyPreset: TypographyPreset = "novel") {
  const account = await currentAccount();
  if (!account) redirect("/login");
  let id: string;
  try {
    const { document } = await webNeonEditor({ kind: "create", format, typographyPreset });
    id = document.id;
  } catch (error) {
    return actionError(error);
  }
  redirect(`/editor/${id}`);
}

// ─── Title ─────────────────────────────────────────────────────────────────

export async function updateDocumentTitle(documentId: string, title: string) {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    const updated = await webNeonEditor({ kind: "rename", documentId, title });
    return { ok: true, title: updated.title };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Typography preset ─────────────────────────────────────────────────────

export async function updateTypographyPreset(documentId: string, preset: TypographyPreset) {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    await webNeonEditor({ kind: "typography", documentId, typographyPreset: preset });
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Page content (called from autosave) ───────────────────────────────────

export async function savePageContent(
  pageId: string,
  content: unknown,
  _wordCount: number,
  documentId: string,
  _position?: number,
  expectedUpdatedAt?: string,
  timeZone?: string,
  replaceFlow?: boolean,
): Promise<{ ok?: boolean; updatedAt?: string; error?: string; kind?: DbErrorKind }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    if (!expectedUpdatedAt) throw new DbError("The page revision is missing. Reopen the document.", "invalid");
    const blocks = (content as { blocks?: unknown } | null)?.blocks;
    const page = await webNeonEditor({
      kind: "save", documentId, pageId, blocks, expectedUpdatedAt,
      ...(timeZone && { timeZone }),
      // FEAT-048: only the Undo of a flow conversion may put blocks back over flow content.
      ...(replaceFlow && { replaceFlow: true as const }),
    });
    return { ok: true, updatedAt: page.updatedAt };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Page management ───────────────────────────────────────────────────────

export async function appendDocumentPage(documentId: string, _position: number): Promise<{ page?: Pick<Page, "id" | "position" | "content"> & { updatedAt?: string }; error?: string }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    const page = await webNeonEditor({ kind: "append", documentId });
    return { page };
  } catch (error) {
    return actionError(error);
  }
}

export async function deletePage(
  pageId: string, documentId: string, expectedUpdatedAt?: string,
): Promise<{ ok?: boolean; pages?: Page[]; error?: string; kind?: DbErrorKind }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  if (!expectedUpdatedAt) return { error: "Reopen the document before deleting this page." };
  try {
    const { pages } = await webNeonEditor({ kind: "deletePage", documentId, pageId, expectedUpdatedAt });
    return { ok: true, pages };
  } catch (error) {
    return actionError(error);
  }
}

export async function reorderPagePositions(
  documentId: string,
  orderedPageIds: string[],
): Promise<{ ok?: boolean; pageIds?: string[]; error?: string; kind?: DbErrorKind }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    const { pages } = await webNeonEditor({ kind: "reorder", documentId, pageIds: orderedPageIds });
    return { ok: true, pageIds: pages.map(({ id }) => id) };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Delete ────────────────────────────────────────────────────────────────

// Deletes the document at its current revision (callers without a loaded revision).
export async function deleteDocument(documentId: string) {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    const { document } = await webNeonEditor({ kind: "open", documentId });
    await webNeonEditor({ kind: "deleteDocument", documentId, expectedUpdatedAt: document.updatedAt });
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deletePreviewDocument(documentId: string, expectedUpdatedAt: string) {
  const account = await currentAccount();
  if (!account) return { error: "Sign in to delete this document." };
  try {
    await webNeonEditor({ kind: "deleteDocument", documentId, expectedUpdatedAt });
    return { ok: true };
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't delete the document." : failure.message };
  }
}
