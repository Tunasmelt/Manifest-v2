import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { createDocument } from "../../functions/src/documents";
import { scheduleDocumentPublish, transitionDocument } from "../../functions/src/publish";

it("reserves managed publication for the author through the trusted service", async () => {
  const projectId = "demo-manifest-feat007-managed";
  const ownerId = "owner";
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Publication rules tests require a local emulator.");
  }
  const environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: endpoint.hostname,
      port: Number(endpoint.port),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  const admin = initializeApp({ projectId }, projectId);
  try {
    const db = getFirestore(admin);
    const { document } = await createDocument(db, ownerId, { format: "square", typographyPreset: "journal" });
    const direct = environment.authenticatedContext(ownerId).firestore().doc("documents/" + document.id);
    const future = new Date(Date.now() + 60_000).toISOString();
    await expect(direct.update({ contentState: "draft" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(direct.update({ scheduledPublishAt: future })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(transitionDocument(db, "other-user", document.id, "draft")).rejects.toMatchObject({ kind: "forbidden" });
    await expect(scheduleDocumentPublish(db, ownerId, document.id, future)).resolves.toMatchObject({
      contentState: "draft",
      scheduledPublishAt: future,
    });
    await expect(direct.update({ contentState: "public" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(transitionDocument(db, ownerId, document.id, "public")).resolves.toMatchObject({
      contentState: "public",
      scheduledPublishAt: null,
      publishedAt: expect.any(String),
    });
    await expect(direct.update({ publishedAt: future })).rejects.toMatchObject({ code: "permission-denied" });
  } finally {
    try {
      await environment.clearFirestore();
    } finally {
      await Promise.all([environment.cleanup(), deleteApp(admin)]);
    }
  }
});
