import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { readDraftToken } from "../../functions/src/drafts";
import { inviteCollaborator } from "../../functions/src/collaborators";

it("moves the author's existing draft token to a client-inaccessible record", async () => {
  const projectId = "demo-manifest-feat008-token";
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Draft token rules tests require a local emulator.");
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
    const id = randomUUID();
    const token = randomUUID();
    const ref = db.collection("documents").doc(id);
    await ref.set({ ownerId: "author", contentState: "draft", collaborators: { guest: "viewer" }, draftToken: token });
    await expect(readDraftToken(db, "author", id)).resolves.toBe(token);
    await expect(readDraftToken(db, "author", id)).resolves.toBe(token);

    const guest = environment.authenticatedContext("guest").firestore();
    expect((await guest.doc(ref.path).get({ source: "server" })).get("draftToken")).toBeUndefined();
    await expect(guest.doc(ref.path + "/private/sharing").get({ source: "server" }))
      .rejects.toMatchObject({ code: "permission-denied" });
    await expect(environment.authenticatedContext("author").firestore()
      .doc(ref.path + "/private/sharing").get({ source: "server" }))
      .rejects.toMatchObject({ code: "permission-denied" });

    const second = db.collection("documents").doc(randomUUID());
    await second.set({ ownerId: "author", contentState: "draft", draftToken: token });
    await db.collection("users").doc("guest").set({ username: "guest" });
    await db.collection("usernames").doc("guest").set({ uid: "guest" });
    await inviteCollaborator(db, "author", second.id, "guest", "viewer");
    const invited = await environment.authenticatedContext("guest").firestore()
      .doc(second.path).get({ source: "server" });
    expect(invited.get("draftToken")).toBeUndefined();
    await expect(readDraftToken(db, "author", second.id)).resolves.toBe(token);

  } finally {
    try {
      await environment.clearFirestore();
    } finally {
      await Promise.all([environment.cleanup(), deleteApp(admin)]);
    }
  }
});
