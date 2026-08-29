// Server-side image validation by magic bytes — the browser-supplied
// `File.type` (and file extension) are client-controlled and trivially
// spoofed, so neither is trustworthy on its own for anything we then
// serve back publicly from Storage. This sniffs the actual file signature.

const SIGNATURES: { mime: string; ext: string; bytes: number[]; offset?: number }[] = [
  { mime: "image/jpeg", ext: "jpg",  bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/png",  ext: "png",  bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/gif",  ext: "gif",  bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: "image/webp", ext: "webp", bytes: [0x52, 0x49, 0x46, 0x46], offset: 0 }, // "RIFF"; WEBP check below
];

export type ImageValidationResult =
  | { ok: true; mime: string; ext: string }
  | { ok: false; error: string };

/**
 * Confirms `file` is really one of the supported image formats by reading
 * its first bytes, and enforces a size ceiling. Returns the *sniffed*
 * mime/extension to use for storage — never trust the caller-supplied ones.
 */
export async function validateImageFile(
  file: File,
  maxBytes: number
): Promise<ImageValidationResult> {
  if (file.size === 0) return { ok: false, error: "File is empty." };
  if (file.size > maxBytes) {
    return { ok: false, error: `Image must be under ${Math.floor(maxBytes / (1024 * 1024))} MB.` };
  }

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  for (const sig of SIGNATURES) {
    const start = sig.offset ?? 0;
    const matches = sig.bytes.every((b, i) => head[start + i] === b);
    if (!matches) continue;

    if (sig.mime === "image/webp") {
      // RIFF container also covers WAV/AVI — confirm the "WEBP" tag at byte 8.
      const isWebp =
        head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
      if (!isWebp) continue;
    }

    return { ok: true, mime: sig.mime, ext: sig.ext };
  }

  return { ok: false, error: "File must be a JPEG, PNG, GIF, or WebP image." };
}
