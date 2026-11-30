export interface ImageDimensions {
  width: number;
  height: number;
}

const jpegFrameMarkers = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/** Read JPEG, PNG or WebP dimensions without decoding pixels. */
export function parseImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let dimensions: ImageDimensions | null = null;

  if (view.byteLength >= 2 && view.getUint16(0) === 0xffd8) {
    dimensions = parseJpeg(view);
  } else if (view.byteLength >= 8 &&
      view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    dimensions = parsePng(view);
  } else if (view.byteLength >= 12 &&
      view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    dimensions = parseWebp(view);
  }
  return dimensions && dimensions.width > 0 && dimensions.height > 0 ? dimensions : null;
}

function parsePng(view: DataView): ImageDimensions | null {
  // The 13-byte IHDR must be first. Each chunk also has a length, type, and CRC.
  if (view.byteLength < 33 || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) {
    return null;
  }

  for (let offset = 33; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset);
    const next = offset + 12 + length;
    if (next > view.byteLength) return null;
    if (view.getUint32(offset + 4) === 0x49454e44) { // IEND
      return length === 0 ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
    }
    offset = next;
  }
  return null;
}

function parseJpeg(view: DataView): ImageDimensions | null {
  let offset = 2; // SOI

  while (offset + 1 < view.byteLength) {
    if (view.getUint8(offset++) !== 0xff) return null;
    const marker = view.getUint8(offset);
    if (marker === 0xff) continue; // Fill bytes may precede a marker.
    offset++;
    if (marker === 0xd9 || marker === 0xda) return null; // End of image or start of scan.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > view.byteLength) return null;

    const length = view.getUint16(offset);
    const end = offset + length;
    if (length < 2 || end > view.byteLength) return null;
    if (jpegFrameMarkers.has(marker)) {
      if (length < 8) return null;
      // EOI should follow the frame. Search backward to allow bytes after the JPEG stream.
      for (let tail = view.byteLength - 2; tail >= end; tail--) {
        if (view.getUint16(tail) === 0xffd9) {
          return { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
        }
      }
      return null;
    }
    offset = end;
  }
  return null;
}

function parseWebp(view: DataView): ImageDimensions | null {
  if (view.byteLength < 20) return null;
  const riffEnd = 8 + view.getUint32(4, true);
  const chunkSize = view.getUint32(16, true);
  if (riffEnd > view.byteLength || 20 + chunkSize + (chunkSize % 2) > riffEnd) return null;

  switch (view.getUint32(12)) {
    case 0x56503820: // VP8, lossy
      if (chunkSize < 10 || view.getUint16(23) !== 0x9d01 || view.getUint8(25) !== 0x2a) return null;
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    case 0x5650384c: { // VP8L, lossless
      if (chunkSize < 5 || view.getUint8(20) !== 0x2f) return null;
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 0x56503858: // VP8X, extended
      if (chunkSize < 10) return null;
      return {
        width: 1 + view.getUint16(24, true) + (view.getUint8(26) << 16),
        height: 1 + view.getUint16(27, true) + (view.getUint8(29) << 16),
      };
    default:
      return null;
  }
}
