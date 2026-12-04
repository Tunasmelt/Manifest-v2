import { accessToken } from "./neon-auth";

export function mobileMediaUrl(url: string): string {
  const host = process.env.EXPO_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST;
  if (!process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.startsWith("demo-") || !host || !/^[A-Za-z0-9.-]+:\d+$/.test(host)) {
    return url;
  }
  return url.replace(/^http:\/\/(?:127\.0\.0\.1|localhost):\d+(?=\/v0\/b\/)/, "http://" + host);
}

/**
 * FEAT-006: reads a document image from the Neon editor (`EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL`
 * `/editor/images/{storagePath}`) with the Neon Auth access token. Null when it cannot be read.
 */
export async function documentImageBytes(storagePath: string): Promise<Uint8Array | null> {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  const token = endpoint ? await accessToken() : null;
  if (!endpoint || !token) return null;
  const path = storagePath.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(new URL(`/editor/images/${path}`, endpoint).toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  return new Uint8Array(await response.arrayBuffer());
}
