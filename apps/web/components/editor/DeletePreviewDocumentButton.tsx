"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deletePreviewDocument } from "@/lib/actions/documents";

type Props = { documentId: string; title: string; updatedAt: string };

export function DeletePreviewDocumentButton({ documentId, title, updatedAt }: Props) {
  const router = useRouter();
  const deleting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function remove() {
    if (deleting.current || !window.confirm(`Permanently delete “${title}” and all its pages?`)) return;
    deleting.current = true;
    setPending(true);
    setError(undefined);

    try {
      const result = await deletePreviewDocument(documentId, updatedAt);
      if (result.ok) {
        router.refresh();
        return;
      }
      setError(result.error);
    } catch {
      setError("Couldn't delete the document. Try again.");
    }
    deleting.current = false;
    setPending(false);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label={`Delete ${title}`}
        disabled={pending}
        onClick={() => void remove()}
        className="rounded px-3 py-2 text-sm text-accent hover:underline disabled:opacity-60"
      >
        {pending ? "Deleting…" : "Delete"}
      </button>
      {error && <p role="alert" className="max-w-48 text-right text-sm text-accent">{error}</p>}
    </div>
  );
}
