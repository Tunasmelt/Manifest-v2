import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditorShell } from "@/components/editor/EditorShell";
import { currentAccount } from "@/lib/server/auth";
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";
import type { FlowDoc, Page, TrayPhoto } from "@manifest/types";

// FEAT-005/FEAT-017: the editor opens documents through the Neon editor only. The full canvas
// (text, image zone, quote, highlight) is on; EditorShell keeps later Phase 8 features hidden.
// FEAT-007: publishing is on, through the Neon editor's publication commands.

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const account = await currentAccount();
  if (!account) return { title: "Editor · Manifest" };
  const result = await loadEditor(id);
  return { title: result.document.title };
}

export default async function EditorPage({ params }: Props) {
  const { id } = await params;

  const account = await currentAccount();
  if (!account) redirect("/login");
  const { document, pages } = await loadEditor(id);
  const isOwner = document.ownerId === account.uid;
  // FEAT-008: only the owner manages collaborators; a failed list hides the controls.
  const collaborators = isOwner
    ? await webNeonEditor({ kind: "collaborators", documentId: document.id }).catch(() => null)
    : null;
  // FEAT-046: owners and editors edit flow pages; viewers and commenters read them. Only the owner has the photo tray.
  const role = isOwner ? "owner" : await sharedRole(document.id);
  const canEdit = role === "owner" || role === "editor";
  return (
    <EditorShell
      key={`${account.uid}:${id}`}
      viewerUid={"neon:" + account.uid}
      document={{
        id: document.id,
        title: document.title,
        format: document.format,
        typography_preset: document.typographyPreset,
      }}
      initialPages={pages}
      collaborators={collaborators}
      flow={{ actions: { saveFlow, trayList, trayUpload, trayRemove }, canEdit, isOwner }}
      publication={isOwner ? {
        contentState: document.contentState,
        draftToken: document.draftToken ?? null,
        scheduledPublishAt: document.scheduledPublishAt ?? null,
        publishedAt: document.publishedAt ?? null,
      } : null}
    />
  );
}

async function sharedRole(documentId: string) {
  // A failed list reads as the least role: flow pages open read-only.
  const shared = await webNeonEditor({ kind: "shared" }).catch(() => null);
  return shared?.find((entry) => entry.document.id === documentId)?.role ?? "viewer";
}

function failure(error: unknown) {
  const failed = DbError.from(error);
  return { error: failed.kind === "unknown" ? "Couldn't save your changes." : failed.message, kind: failed.kind };
}

// FEAT-046 server actions: flow saves and the photo tray, through the Neon editor (ADR-008).
async function saveFlow(documentId: string, pageId: string, flow: FlowDoc, expectedUpdatedAt: string, timeZone?: string) {
  "use server";
  try {
    if (!expectedUpdatedAt) throw new DbError("The page revision is missing. Reopen the document.", "invalid");
    const page = await webNeonEditor({ kind: "save", documentId, pageId, flow, expectedUpdatedAt, ...(timeZone && { timeZone }) } as never) as Page;
    return { updatedAt: page.updatedAt };
  } catch (error) {
    return failure(error);
  }
}

async function trayList(documentId: string) {
  "use server";
  try {
    const photos = await webNeonEditor({ kind: "trayList", documentId } as never) as TrayPhoto[];
    return { photos };
  } catch (error) {
    return failure(error);
  }
}

async function trayRemove(documentId: string, storagePath: string) {
  "use server";
  try {
    await webNeonEditor({ kind: "trayRemove", documentId, storagePath } as never);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

async function trayUpload(formData: FormData) {
  "use server";
  const account = await currentAccount();
  if (!account) return { error: "Sign in to add photos." };
  const file = formData.get("file");
  const documentId = formData.get("documentId");
  if (!(file instanceof Blob) || typeof documentId !== "string") return { error: "Choose a photo to add." };
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) return { error: "Image storage is unavailable." };
  const url = new URL("/editor/images", endpoint);
  url.search = new URLSearchParams({ documentId, target: "tray" }).toString();
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${account.token}`, "content-type": "application/octet-stream" },
      body: await file.arrayBuffer(),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null) as { data?: { storagePath?: string }; error?: string } | null;
    if (!response.ok || !payload?.data?.storagePath) return { error: payload?.error ?? "Couldn't add the photo." };
    return { storagePath: payload.data.storagePath };
  } catch {
    return { error: "Couldn't reach image storage." };
  }
}

async function loadEditor(id: string) {
  try {
    return await webNeonEditor({ kind: "open", documentId: id });
  } catch (error) {
    if (error instanceof DbError && ["forbidden", "not-found", "invalid", "conflict"].includes(error.kind)) notFound();
    throw error;
  }
}
