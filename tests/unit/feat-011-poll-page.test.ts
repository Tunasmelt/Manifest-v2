import { afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createPoll, listPolls } from "../../functions/src/counters";

const app = initializeApp({ projectId: "demo-manifest-feat011-poll-page" }, "feat011-poll-page");
afterAll(() => deleteApp(app));

it("keeps a poll on its page when an author publishes and reorders the draft", async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Poll tests require a local Firestore emulator.");
  }
  const db = getFirestore(app);
  const document = db.collection("documents").doc(randomUUID());
  const page = document.collection("pages").doc(randomUUID());
  const otherPage = document.collection("pages").doc(randomUUID());

  try {
    await db.batch().create(document, { ownerId: "writer", contentState: "draft" })
      .create(page, { position: 0 }).create(otherPage, { position: 1 }).commit();
    const poll = await createPoll(db, "writer", {
      documentId: document.id, afterPageIndex: 0, question: "Which path?", options: ["River", "Hill"],
    });
    await expect(listPolls(db, document.id)).rejects.toMatchObject({ kind: "forbidden" });
    await db.batch().update(document, { contentState: "public" })
      .update(page, { position: 1 }).update(otherPage, { position: 0 }).commit();
    await expect(listPolls(db, document.id)).resolves.toMatchObject([{ id: poll.id, afterPageIndex: 1 }]);
  } finally {
    await db.recursiveDelete(document);
  }
});
