// Mirrors apps/web/components/editor/canvas/ImageZoneBlock.tsx's storageUrl —
// the "document-images" bucket is public-read, so this is a deterministic
// URL, not a signed one.
const SUPABASE_URL = process.env["EXPO_PUBLIC_SUPABASE_URL"]!;
const BUCKET = "document-images";

export function documentImageUrl(storagePath: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}

export function mobileMediaUrl(url: string): string {
  const host = process.env.EXPO_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST;
  if (!process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.startsWith("demo-") || !host || !/^[A-Za-z0-9.-]+:\d+$/.test(host)) {
    return url;
  }
  return url.replace(/^http:\/\/(?:127\.0\.0\.1|localhost):\d+(?=\/v0\/b\/)/, "http://" + host);
}
