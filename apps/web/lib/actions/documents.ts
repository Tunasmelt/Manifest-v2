"use server";

import type { CanvasFormat, Page, TypographyPreset as ManifestTypographyPreset } from "@manifest/types";
import { redirect } from "next/navigation";
import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import { isNeonEditorPreview, webNeonEditor } from "@/lib/server/neon-editor";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";
import * as documents from "../../../../functions/src/documents";
import { savePageWithImageCleanup } from "../../../../functions/src/uploads";

function actionError(error: unknown) {
  const failure = DbError.from(error);
  return { error: failure.kind === "unknown" ? "Couldn't save your changes." : failure.message, kind: failure.kind };
}

type TypographyPreset = ManifestTypographyPreset;

// ─── Create ────────────────────────────────────────────────────────────────

export async function createDocument(format: CanvasFormat, typographyPreset: TypographyPreset = "novel") {
  const account = await currentAccount();
  if (!account) redirect("/login");
  let id: string;
  try {
    const { document } = await (isNeonEditorPreview()
      ? webNeonEditor(account, { kind: "create", format, typographyPreset })
      : documents.createDocument(firebaseDb(), account.uid, { format, typographyPreset }));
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
    if (isNeonEditorPreview()) {
      const updated = await webNeonEditor(account, { kind: "rename", documentId, title });
      return { ok: true, title: updated.title };
    }
    await documents.updateDocumentMetadata(firebaseDb(), account.uid, documentId, { title });
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Typography preset ─────────────────────────────────────────────────────

export async function updateTypographyPreset(
  documentId: string,
  preset: TypographyPreset
) {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    if (isNeonEditorPreview()) {
      await webNeonEditor(account, { kind: "typography", documentId, typographyPreset: preset });
    } else {
      await documents.updateDocumentMetadata(firebaseDb(), account.uid, documentId, { typographyPreset: preset });
    }
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Page content (called from autosave) ───────────────────────────────────

export async function savePageContent(
  pageId: string,
  content: unknown,
  wordCount: number,
  documentId: string,
  _position?: number,
  expectedUpdatedAt?: string,
  timeZone?: string,
): Promise<{ ok?: boolean; updatedAt?: string; error?: string; kind?: DbErrorKind }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    const blocks = (content as { blocks?: unknown } | null)?.blocks;
    if (isNeonEditorPreview()) {
      if (!expectedUpdatedAt) throw new DbError("The page revision is missing. Reopen the document.", "invalid");
      const page = await webNeonEditor(account, {
        kind: "save", documentId, pageId, blocks, expectedUpdatedAt, ...(timeZone && { timeZone }),
      });
      return { ok: true, updatedAt: page.updatedAt };
    }
    const page = await savePageWithImageCleanup(
      firebaseDb(), firebaseBucket(), account.uid, documentId, pageId, blocks, expectedUpdatedAt, timeZone,
    );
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
    const page = await (isNeonEditorPreview()
      ? webNeonEditor(account, { kind: "append", documentId })
      : documents.appendPage(firebaseDb(), account.uid, documentId));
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
  try {
    if (isNeonEditorPreview()) {
      if (!expectedUpdatedAt) return { error: "Reopen the document before deleting this page." };
      const { pages } = await webNeonEditor(account, { kind: "deletePage", documentId, pageId, expectedUpdatedAt });
      return { ok: true, pages };
    }
    await documents.deletePage(firebaseDb(), account.uid, documentId, pageId);
    return { ok: true };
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
    if (isNeonEditorPreview()) {
      const { pages } = await webNeonEditor(account, { kind: "reorder", documentId, pageIds: orderedPageIds });
      return { ok: true, pageIds: pages.map(({ id }) => id) };
    }
    await documents.reorderPages(firebaseDb(), account.uid, documentId, orderedPageIds);
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

// ─── Delete ────────────────────────────────────────────────────────────────

export async function deleteDocument(documentId: string) {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  try {
    await documents.deleteDocument(firebaseDb(), account.uid, documentId);
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function deletePreviewDocument(documentId: string, expectedUpdatedAt: string) {
  if (!isNeonEditorPreview()) return { error: "The document preview is unavailable." };
  const account = await currentAccount();
  if (!account) return { error: "Sign in to delete this document." };
  try {
    await webNeonEditor(account, { kind: "deleteDocument", documentId, expectedUpdatedAt });
    return { ok: true };
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't delete the document." : failure.message };
  }
}
