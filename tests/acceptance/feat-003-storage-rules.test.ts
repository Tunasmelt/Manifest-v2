import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { afterAll, beforeAll, expect, it } from "vitest";

const maximumBytes = 10 * 1024 * 1024;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lfoAAAAASUVORK5CYII=",
  "base64",
);

let environment: RulesTestEnvironment | undefined;

beforeAll(async () => {
  const [host, port] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199").split(":");
  environment = await initializeTestEnvironment({
    projectId: "demo-manifest-feat003-storage",
    storage: { host, port: Number(port), rules: await readFile("storage.rules", "utf8") },
  });
});

afterAll(async () => {
  await environment?.clearStorage();
  await environment?.cleanup();
});

it("[REQ-014.a] both Storage folders require the caller's UID, image content type and a size within 10 MiB", async () => {
  const owner = environment!.authenticatedContext("owner").storage();
  const signedOut = environment!.unauthenticatedContext().storage();
  const image = { contentType: "image/png" };
  const maximum = new Uint8Array(maximumBytes);
  maximum.set(png);
  const oversized = new Uint8Array(maximumBytes + 1);
  oversized.set(png);

  for (const root of ["document-images", "avatars"]) {
    await expect(owner.ref(`${root}/other/nested/image.png`).put(png, image))
      .rejects.toMatchObject({ code: "storage/unauthorized" });
    await expect(signedOut.ref(`${root}/owner/nested/image.png`).put(png, image))
      .rejects.toMatchObject({ code: "storage/unauthorized" });
    await expect(owner.ref(`${root}/owner/nested/large.png`).put(oversized, image))
      .rejects.toMatchObject({ code: "storage/unauthorized" });
    await expect(owner.ref(`${root}/owner/nested/document.txt`).put(Buffer.from("Plain text"), { contentType: "text/plain" }))
      .rejects.toMatchObject({ code: "storage/unauthorized" });
  }

  const imagePath = "document-images/owner/nested/image.png";
  const avatarPath = "avatars/owner/nested/image.png";
  await expect(owner.ref(imagePath).put(maximum, image)).resolves.toBeDefined();
  await expect(owner.ref(avatarPath).put(png, image)).resolves.toBeDefined();
  await expect(owner.ref(imagePath).getMetadata()).resolves.toMatchObject({ size: maximumBytes });
  await expect(signedOut.ref(imagePath).getMetadata()).rejects.toMatchObject({ code: "storage/unauthorized" });
  await expect(signedOut.ref(avatarPath).getMetadata()).resolves.toMatchObject({ contentType: "image/png" });
});
