import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { setDocumentBookmark } from "../../functions/src/reader";

it("removes a stale bookmark without exposing a private document's count", async () => {
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? ""));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("The Firestore emulator is required.");
  }
  const app = initializeApp({ projectId: "demo-manifest-feat009-bookmark" }, "feat009-bookmark");
  const db = getFirestore(app);
  const id = randomUUID();
  const document = db.collection("documents").doc(id);
  const bookmark = db.collection("users").doc("reader").collection("bookmarks").doc(id);
  try {
    await document.set({ contentState: "private", ownerId: "author", bookmarkCount: 2 });
    await expect(setDocumentBookmark(db, "reader", id, false)).rejects.toMatchObject({ kind: "forbidden" });
    expect((await document.get()).get("bookmarkCount")).toBe(2);

    await bookmark.set({ documentId: id, readerCounted: true });
    await expect(setDocumentBookmark(db, "reader", id, false)).resolves.toEqual({ bookmarked: false, bookmarkCount: 0 });
    expect((await bookmark.get()).exists).toBe(false);
    expect((await document.get()).get("bookmarkCount")).toBe(1);
  } finally {
    await Promise.all([document.delete(), bookmark.delete()]);
    await deleteApp(app);
  }
});
