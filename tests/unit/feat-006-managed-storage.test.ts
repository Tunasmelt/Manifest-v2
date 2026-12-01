import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { expect, it } from "vitest";

it("reserves managed zone images and avatars for writes from the validation service", async () => {
  const endpoint = new URL("http://" + (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Storage rules tests require a local emulator.");
  }
  const environment = await initializeTestEnvironment({
    projectId: "demo-manifest-feat006-managed",
    storage: {
      host: endpoint.hostname,
      port: Number(endpoint.port),
      rules: await readFile(new URL("../../storage.rules", import.meta.url), "utf8"),
    },
  });
  try {
    const owner = environment.authenticatedContext("owner").storage();
    const spoofed = new TextEncoder().encode("This file only claims to be a PNG.");
    const metadata = { contentType: "image/png" };
    const paths = [
      "document-images/owner/00000000-0000-4000-8000-000000000001/page/image.png",
      "avatars/owner/managed/avatar.png",
    ];
    for (const path of paths) {
      const object = owner.ref(path);
      await expect(object.put(spoofed, metadata)).rejects.toMatchObject({ code: "storage/unauthorized" });
      await environment.withSecurityRulesDisabled(async (admin) => {
        await admin.storage().ref(path).put(new Uint8Array([1]), metadata);
      });
      await expect(object.getMetadata()).resolves.toMatchObject({ contentType: "image/png" });
      await expect(object.put(spoofed, metadata)).rejects.toMatchObject({ code: "storage/unauthorized" });
      await expect(object.delete()).rejects.toMatchObject({ code: "storage/unauthorized" });
    }
  } finally {
    await environment.clearStorage();
    await environment.cleanup();
  }
});
