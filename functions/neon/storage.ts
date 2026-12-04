// FEAT-006 uploads in Neon Object Storage (ADR-008). Imports no Firebase module.
import { parseImageDimensions } from "../../packages/core/src";
import { DbError } from "../../packages/db/src/errors";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface StoredObject {
  bytes: Uint8Array;
  contentType: string;
}

export interface ObjectStore {
  put(bucket: string, key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(bucket: string, key: string): Promise<StoredObject | null>;
  delete(bucket: string, key: string): Promise<void>;
}

export interface SniffedImage {
  contentType: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
  width: number;
  height: number;
}

export const IMAGE_EXTENSIONS: Record<SniffedImage["contentType"], string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
};

const startsWith = (bytes: Uint8Array, ascii: string, offset = 0) =>
  bytes.length >= offset + ascii.length && [...ascii].every((char, index) => bytes[offset + index] === char.charCodeAt(0));

/** The image type and size read from the bytes, or null when they are not a JPEG, PNG, GIF or WebP image. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (startsWith(bytes, "GIF87a") || startsWith(bytes, "GIF89a")) {
    if (bytes.length < 10) return null;
    const width = bytes[6]! | (bytes[7]! << 8);
    const height = bytes[8]! | (bytes[9]! << 8);
    return width > 0 && height > 0 ? { contentType: "image/gif", width, height } : null;
  }
  const dimensions = parseImageDimensions(bytes);
  if (!dimensions) return null;
  const contentType = bytes[0] === 0xff ? "image/jpeg" : bytes[0] === 0x89 ? "image/png" : "image/webp";
  return { contentType, ...dimensions };
}

/** Reads a raw upload body, refusing an empty body or one over `limit` bytes without buffering past it. */
export async function readImageBody(request: Request, limit = MAX_IMAGE_BYTES): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) throw new DbError("Images must be 10 MiB or smaller.", "invalid");
  const reader = request.body?.getReader();
  if (!reader) throw new DbError("Send the image bytes as the request body.", "invalid");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new DbError("Images must be 10 MiB or smaller.", "invalid");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (size === 0) throw new DbError("Send the image bytes as the request body.", "invalid");
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Splits a `{bucket}/{key}` storage path. */
export function splitStoragePath(storagePath: string): { bucket: string; key: string } | null {
  const slash = storagePath.indexOf("/");
  if (slash <= 0 || slash === storagePath.length - 1) return null;
  return { bucket: storagePath.slice(0, slash), key: storagePath.slice(slash + 1) };
}

export interface S3Env {
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_ENDPOINT_URL_S3?: string;
  AWS_REGION?: string;
}

/** The branch's Neon Object Storage over `@aws-sdk/client-s3` with path-style addressing, or null without credentials. */
export function createS3ObjectStore(env: S3Env): ObjectStore | null {
  const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3, AWS_REGION } = env;
  if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !AWS_ENDPOINT_URL_S3) return null;

  let client: Promise<{ sdk: typeof import("@aws-sdk/client-s3"); client: import("@aws-sdk/client-s3").S3Client }> | undefined;
  const connect = () => client ??= import("@aws-sdk/client-s3").then((sdk) => ({
    sdk,
    client: new sdk.S3Client({
      endpoint: AWS_ENDPOINT_URL_S3,
      region: AWS_REGION || "us-east-1",
      forcePathStyle: true,
      credentials: { accessKeyId: AWS_ACCESS_KEY_ID, secretAccessKey: AWS_SECRET_ACCESS_KEY },
    }),
  }));

  return {
    async put(bucket, key, bytes, contentType) {
      const { sdk, client } = await connect();
      await client.send(new sdk.PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }));
    },
    async get(bucket, key) {
      const { sdk, client } = await connect();
      try {
        const object = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!object.Body) return null;
        return { bytes: await object.Body.transformToByteArray(), contentType: object.ContentType ?? "application/octet-stream" };
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404 || (error as { name?: string }).name === "NoSuchKey") return null;
        throw error;
      }
    },
    async delete(bucket, key) {
      const { sdk, client } = await connect();
      await client.send(new sdk.DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
