import type { Database } from "@manifest/db/types";
import { DocumentCard } from "@/components/explore/DocumentCard";

type Document = Pick<
  Database["public"]["Tables"]["documents"]["Row"],
  "id" | "title" | "format" | "word_count" | "page_count" | "cover_image_url" | "created_at" | "updated_at" | "content_state"
>;

export function DocumentGrid({ documents }: { documents: Document[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {documents.map((doc) => (
        <DocumentCard key={doc.id} document={doc} />
      ))}
    </div>
  );
}
