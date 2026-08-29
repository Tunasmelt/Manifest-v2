"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Database } from "@manifest/db/types";
import { DocumentCard } from "@/components/explore/DocumentCard";
import { deleteDocument } from "@/lib/actions/documents";

type Document = Pick<
  Database["public"]["Tables"]["documents"]["Row"],
  "id" | "title" | "format" | "word_count" | "page_count" | "cover_image_url" | "created_at" | "updated_at" | "content_state"
>;

type Props = {
  publicDocs: Document[];
  draftDocs: Document[];
  privateDocs: Document[];
};

export function OwnerDocumentList({ publicDocs, draftDocs, privateDocs }: Props) {
  const total = publicDocs.length + draftDocs.length + privateDocs.length;

  if (total === 0) {
    return (
      <div
        className="mt-10 flex flex-col items-center gap-4 py-16 rounded-2xl text-center"
        style={{ border: "1px dashed #332C25" }}
      >
        <p className="text-paper-muted text-sm">You haven&apos;t written anything yet.</p>
        <a
          href="/create"
          className="px-4 py-2 text-sm font-medium rounded-lg transition-colors"
          style={{ background: "#D4A24C", color: "#14110F" }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "#A8803B")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "#D4A24C")}
        >
          Start writing
        </a>
      </div>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-10">
      <Section label="Published" docs={publicDocs} emptyText="Nothing published yet." />
      <Section label="Drafts" docs={draftDocs} emptyText="No drafts." />
      <Section label="Private" docs={privateDocs} emptyText="No private documents." />
    </div>
  );
}

function Section({ label, docs, emptyText }: { label: string; docs: Document[]; emptyText: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleDelete(doc: Document) {
    if (!confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    startTransition(async () => {
      const result = await deleteDocument(doc.id);
      if (result.error) {
        alert(`Failed to delete: ${result.error}`);
      } else {
        router.refresh(); // re-fetch the page data
      }
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-medium text-paper-muted uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.12em" }}>
          {label}
          <span className="ml-2 text-paper-soft">{docs.length}</span>
        </h3>
      </div>

      {docs.length === 0 ? (
        <p className="text-muted/50 text-sm">{emptyText}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {docs.map((doc) => (
            <div key={doc.id} className="relative group">
              <DocumentCard document={doc} />
              {/* Edit + Delete — revealed on hover */}
              <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <a
                  href={`/editor/${doc.id}`}
                  className="px-2.5 py-1 text-xs rounded-lg transition-colors"
                  style={{ background: "rgba(20,17,15,0.85)", color: "#C4BBA9", border: "0.5px solid #332C25" }}
                >
                  Edit
                </a>
                <button
                  onClick={() => handleDelete(doc)}
                  disabled={isPending}
                  className="px-2.5 py-1 text-xs rounded-lg transition-colors disabled:opacity-50"
                  style={{ background: "rgba(199,90,58,0.75)", color: "#F2EDE3" }}
                  title="Delete document"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
