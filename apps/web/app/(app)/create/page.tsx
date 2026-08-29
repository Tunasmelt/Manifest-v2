import type { Metadata } from "next";
import { createDocument } from "@/lib/actions/documents";
import { FormatPicker } from "@/components/editor/FormatPicker";

export const metadata: Metadata = { title: "New document" };

export default function CreatePage() {
  return (
    <div className="min-h-[calc(100vh-56px)] flex flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-10 text-center">
          <h1 className="text-2xl font-medium text-ink">Choose a format</h1>
          <p className="mt-2 text-sm text-muted">
            Pick once — format is locked after you start writing.
          </p>
        </div>
        <FormatPicker createDocument={createDocument} />
      </div>
    </div>
  );
}
