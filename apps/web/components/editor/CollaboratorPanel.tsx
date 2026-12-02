"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { invite, revoke } from "@/lib/actions/collaborators";
import type { CollaboratorRole } from "@manifest/db/collaborators";

type Collaborator = { uid: string; username: string; role: CollaboratorRole };

export function CollaboratorPanel({ documentId, initial }: { documentId: string; initial: Collaborator[] }) {
  const titleId = useId();
  const roleLabelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [collaborators, setCollaborators] = useState(initial);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<CollaboratorRole>("viewer");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await invite(documentId, username, role);
      if (!result.collaborator) {
        setError(result.error ?? "Could not invite this collaborator.");
        return;
      }
      const collaborator = result.collaborator;
      setCollaborators((current) => [...current.filter(({ uid }) => uid !== collaborator.uid), collaborator]);
      setUsername("");
    });
  }

  function remove(uid: string) {
    setError(null);
    startTransition(async () => {
      const result = await revoke(documentId, uid);
      if (!result.ok) {
        setError(result.error ?? "Could not revoke this collaborator.");
        return;
      }
      setCollaborators((current) => current.filter((collaborator) => collaborator.uid !== uid));
    });
  }

  return (
    <>
      <button type="button" className="rounded border border-border px-2 py-1 text-xs text-muted"
        onClick={() => dialog.current?.showModal()}>Collaborators</button>
      <dialog ref={dialog} aria-labelledby={titleId}
        className="m-auto max-h-[calc(100vh-2rem)] w-[min(26rem,calc(100%-2rem))] rounded-xl border border-border bg-ink2 p-5 text-paper backdrop:bg-black/60">
        <header className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="font-medium">Collaborators</h2>
          <button type="button" className="text-sm text-muted" onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Username
            <input value={username} onChange={(event) => setUsername(event.target.value)} required maxLength={30}
              className="rounded border border-border bg-ink p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span id={roleLabelId}>Role</span>
            <select aria-labelledby={roleLabelId} value={role} onChange={(event) => setRole(event.target.value as CollaboratorRole)}
              className="rounded border border-border bg-ink p-2">
              <option value="viewer">Viewer</option>
              <option value="commenter">Commenter</option>
              <option value="editor">Editor</option>
            </select>
          </label>
          <button type="submit" disabled={isPending} className="self-start rounded bg-accent px-4 py-2 text-sm text-ink">Invite</button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
        <ul className="mt-4 divide-y divide-border">
          {collaborators.map(({ uid, username, role }) => (
            <li key={uid} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>{username} · {role}</span>
              <button type="button" disabled={isPending} aria-label={"Revoke " + username}
                className="text-muted" onClick={() => remove(uid)}>Revoke</button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
