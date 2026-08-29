// Mirrors apps/web/components/editor/canvas/ImageZoneBlock.tsx's storageUrl —
// the "document-images" bucket is public-read, so this is a deterministic
// URL, not a signed one.
const SUPABASE_URL = process.env["EXPO_PUBLIC_SUPABASE_URL"]!;
const BUCKET = "document-images";

export function documentImageUrl(storagePath: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}
