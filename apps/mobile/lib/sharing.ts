import type { Document, Page } from "@manifest/types";
import { DbError } from "@manifest/db";
import type { CollaboratorRole, Collaborator, SharedDocument, NeonSharingCommand } from "@manifest/db/neon-editor";
export type { CollaboratorRole, Collaborator, SharedDocument } from "@manifest/db/neon-editor";
export type MobileSharingCommand = NeonSharingCommand;
export type SharingSend = (command: MobileSharingCommand) => Promise<Collaborator[] | Collaborator | { uid: string } | SharedDocument[]>;
type Opened = { document: Document; pages: Page[] };
type DraftOptions = { flush(): Promise<boolean>; open(): Promise<Opened> };
export async function mobileDraftLink(documentId: string, uid: string, origin: string, options: DraftOptions): Promise<string> {
  if (!await options.flush()) throw new DbError("Save your pending writing before sharing. Your draft is kept on this device.", "conflict");
  let base: URL;
  try { base = new URL(origin); } catch { throw new DbError("A valid reader origin is required.", "invalid"); }
  const loopback = base.hostname === "localhost" || base.hostname === "127.0.0.1" || base.hostname === "[::1]";
  if ((base.protocol !== "https:" && !(base.protocol === "http:" && loopback)) || base.username || base.password
    || base.pathname !== "/" || base.search || base.hash) throw new DbError("A secure reader origin is required.", "invalid");
  const { document } = await options.open();
  if (document.id !== documentId || !uid || document.ownerId !== uid || document.contentState !== "draft" || !document.draftToken) {
    throw new DbError("Only the author can share a current draft link. Move this document to draft first.", "forbidden");
  }
  const link = new URL(`/read/${encodeURIComponent(documentId)}`, base.toString());
  link.searchParams.set("token", document.draftToken);
  return link.toString();
}
export async function copyMobileDraftLink(documentId: string, uid: string, origin: string, options: DraftOptions & { copy(url: string): Promise<boolean> }): Promise<string> {
  const link = await mobileDraftLink(documentId, uid, origin, options);
  if (!await options.copy(link)) throw new DbError("Couldn't copy the draft link. Try again.", "unknown");
  return link;
}
export async function openMobileEditing(documentId: string, uid: string, options: { open(): Promise<Opened>; shared(): Promise<SharedDocument[]> }): Promise<Opened & { canManage: boolean }> {
  const opened = await options.open();
  if (!uid || opened.document.id !== documentId) throw new DbError("You cannot edit this document.", "forbidden");
  if (opened.document.ownerId === uid) return { ...opened, canManage: true };
  const documents = await options.shared();
  if (!documents.some(item => item.document.id === documentId && item.role === "editor")) {
    throw new DbError("Only the author or an invited editor can edit this document.", "forbidden");
  }
  return { ...opened, canManage: false };
}
export interface MobileSharingSnapshot {
  status: "loading" | "ready" | "error"; collaborators: Collaborator[]; username: string;
  role: CollaboratorRole; busy: boolean; error?: string; notice?: string;
}
export interface MobileSharingController {
  snapshot(): MobileSharingSnapshot;
  setUsername(value: string): void;
  setRole(value: CollaboratorRole): void;
  load(): Promise<boolean>;
  invite(): Promise<boolean>;
  revoke(uid: string): Promise<boolean>;
}
export function createMobileSharingController(documentId: string, send: SharingSend): MobileSharingController {
  const state: MobileSharingSnapshot = { status: "loading", collaborators: [], username: "", role: "viewer", busy: false };
  async function run(action: () => Promise<void>, loading = false) {
    if (state.busy) return false;
    state.busy = true;
    delete state.error; delete state.notice;
    if (loading) state.status = "loading";
    try { await action(); return true; }
    catch (failure) {
      if (loading) state.status = "error";
      state.error = failure instanceof DbError ? failure.message : loading
        ? "Couldn't load collaborators. Retry to check the current grants."
        : "Couldn't update collaborators. Your inputs are kept. Try again.";
      return false;
    } finally { state.busy = false; }
  }
  return {
    snapshot: () => ({ ...state, collaborators: state.collaborators.map(item => ({ ...item })) }),
    setUsername(value) { if (!state.busy) state.username = value; },
    setRole(value) { if (!state.busy && ["viewer", "commenter", "editor"].includes(value)) state.role = value; },
    load: () => run(async () => {
      const result = await send({ kind: "collaborators", documentId });
      if (!Array.isArray(result) || result.some(item => !("uid" in item) || !("username" in item) || !("role" in item))) {
        throw new DbError("Invalid collaborator response.", "unknown");
      }
      state.collaborators = result as Collaborator[];
      state.status = "ready";
    }, true),
    invite: () => run(async () => {
      const username = state.username.trim().toLowerCase();
      if (!username) throw new DbError("Enter a username to invite.", "invalid");
      const result = await send({ kind: "invite", documentId, username, role: state.role });
      if (Array.isArray(result) || !("username" in result) || !("role" in result)) throw new DbError("Invalid collaborator response.", "unknown");
      state.collaborators = [...state.collaborators.filter(item => item.uid !== result.uid), result];
      state.username = "";
      state.notice = "Collaborator saved.";
    }),
    revoke: uid => run(async () => {
      const result = await send({ kind: "revoke", documentId, collaboratorUid: uid });
      if (Array.isArray(result) || result.uid !== uid) throw new DbError("Invalid collaborator response.", "unknown");
      state.collaborators = state.collaborators.filter(item => item.uid !== uid);
      state.notice = "Collaborator revoked.";
    }),
  };
}
