import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { expect, it } from "vitest";

it("reserves managed public search metadata for trusted writers and leaves legacy title edits available", async () => {
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Discovery rules tests require a local emulator.");
  }
  const environment = await initializeTestEnvironment({
    projectId: "demo-manifest-feat010-search",
    firestore: {
      host: endpoint.hostname,
      port: Number(endpoint.port),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  try {
    const ownerId = "writer";
    const document = { ownerId, contentState: "public", title: "Bramble paths", searchTokens: ["bramble", "paths"] };
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await Promise.all([
        db.doc("documents/managed").set({ ...document, publishingManaged: true }),
        db.doc("documents/legacy").set(document),
      ]);
    });
    const db = environment.authenticatedContext(ownerId).firestore();
    const managed = db.doc("documents/managed");
    const denied = { code: "permission-denied" };
    await expect(managed.update({ searchTokens: ["manufactured"] })).rejects.toMatchObject(denied);
    await expect(managed.update({ title: "Stale index" })).rejects.toMatchObject(denied);
    await expect(managed.update({ excerpt: "Stale index" })).rejects.toMatchObject(denied);
    await expect(db.doc("documents/legacy").update({ title: "Copper lantern" })).resolves.toBeUndefined();
  } finally {
    try {
      await environment.clearFirestore();
    } finally {
      await environment.cleanup();
    }
  }
});
