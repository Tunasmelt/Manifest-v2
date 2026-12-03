import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createDocument } from "@/lib/actions/documents";
import { FormatPicker } from "@/components/editor/FormatPicker";
import { TypographyPresetSchema, type CanvasFormat } from "@manifest/types";

export const metadata: Metadata = { title: "New document" };

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ preset?: string; failed?: string }> }) {
  const { preset, failed } = await searchParams;
  const parsed = TypographyPresetSchema.safeParse(preset);
  const typographyPreset = parsed.success ? parsed.data : "novel";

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
      </div>
    </div>
  );
}
