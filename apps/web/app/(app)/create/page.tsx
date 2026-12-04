import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createDocument } from "@/lib/actions/documents";
import { DeletePreviewDocumentButton } from "@/components/editor/DeletePreviewDocumentButton";
import { FormatPicker } from "@/components/editor/FormatPicker";
import { currentAccount } from "@/lib/server/firebase";
import { isNeonEditorPreview, webNeonEditor } from "@/lib/server/neon-editor";
import type { NeonDocumentCursor } from "@manifest/db/neon-editor";
import { TypographyPresetSchema, type CanvasFormat } from "@manifest/types";

export const metadata: Metadata = { title: "New document" };

type CreateSearch = { preset?: string; failed?: string; updatedAt?: string; documentId?: string };

const updateDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

function previewPageHref(preset: string, cursor?: NeonDocumentCursor) {
  const query = new URLSearchParams({ preset });
  if (cursor) {
    query.set("updatedAt", cursor.updatedAt);
    query.set("documentId", cursor.id);
  }
  return `/create?${query}`;
}

export default async function CreatePage({ searchParams }: { searchParams: Promise<CreateSearch> }) {
  const { preset, failed, updatedAt, documentId } = await searchParams;
  const parsed = TypographyPresetSchema.safeParse(preset);
  const typographyPreset = parsed.success ? parsed.data : "novel";
  const preview = isNeonEditorPreview();
  const cursor = typeof updatedAt === "string" && typeof documentId === "string"
    ? { updatedAt, id: documentId }
    : undefined;
  const account = preview ? await currentAccount() : null;
  if (preview && !account) redirect("/login?next=/create");
  const documents = account
    ? await webNeonEditor(account, { kind: "list", ...(cursor && { cursor }) }).catch(() => null)
    : null;

  async function create(format: CanvasFormat) {
    "use server";
    const result = await createDocument(format, typographyPreset);
    if (result?.error) redirect(`/create?preset=${typographyPreset}&failed=1`);
  }

  return (
    <div className="min-h-[calc(100vh-56px)] flex flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-10 text-center">
          <h1 className="text-2xl font-medium text-ink">Choose a format</h1>
          <p className="mt-2 text-sm text-muted">The format is locked when the first page is created.</p>
        </div>
        <div className="mb-6 flex flex-wrap justify-center gap-2" aria-label="Typography">
          {TypographyPresetSchema.options.map((option) => (
            <Link
              key={option}
              href={`/create?preset=${option}`}
              aria-current={typographyPreset === option ? "true" : undefined}
              className={`rounded-lg border px-3 py-2 text-sm capitalize ${typographyPreset === option ? "border-accent text-accent" : "border-border text-muted"}`}
            >
              {option}
            </Link>
          ))}
        </div>
        {failed === "1" && <p role="alert" className="mb-4 text-center text-sm text-accent">Could not create the document. Try again.</p>}
        <FormatPicker createDocument={create} />
        {preview && (
          <section aria-labelledby="preview-documents" className="mt-10">
            <h2 id="preview-documents" className="mb-3 text-lg font-medium text-ink">Preview documents</h2>
            {!documents && (
              <p role="alert" className="text-sm text-accent">
                Could not load preview documents. <Link href={previewPageHref(typographyPreset)} className="underline">Try again</Link>
              </p>
            )}
            {documents?.items.length === 0 && (
              <p className="text-sm text-muted">{cursor ? "No more preview documents." : "No preview documents yet."}</p>
            )}
            {documents && documents.items.length > 0 && (
              <ul className="space-y-2">
                {documents.items.map((document) => (
                  <li key={document.id} className="flex items-center gap-2 rounded-lg border border-border pr-2">
                    <Link href={`/editor/${document.id}`} className="min-w-0 flex-1 rounded-lg px-4 py-3 hover:bg-paper-warm">
                      <span className="block break-words font-medium text-ink">{document.title}</span>
                      <span className="text-sm text-muted">
                        {document.pageCount} {document.pageCount === 1 ? "page" : "pages"} · <time dateTime={document.updatedAt}>{updateDate.format(new Date(document.updatedAt))} UTC</time>
                      </span>
                    </Link>
                    <DeletePreviewDocumentButton documentId={document.id} title={document.title} updatedAt={document.updatedAt} />
                  </li>
                ))}
              </ul>
            )}
            {documents && (cursor || documents.nextCursor) && (
              <nav aria-label="Preview document pages" className="mt-3 flex gap-4 text-sm text-accent">
                {cursor && <Link href={previewPageHref(typographyPreset)}>Back to recent documents</Link>}
                {documents.nextCursor && <Link href={previewPageHref(typographyPreset, documents.nextCursor)}>Load more documents</Link>}
              </nav>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
