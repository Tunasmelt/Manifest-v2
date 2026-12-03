import { afterAll, beforeAll, expect, it } from "vitest";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createAnthology, readAnthology, setAnthologyState } from "../../functions/src/anthologies";

let app: App;
let db: Firestore;
beforeAll(() => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error("Local Firestore emulator required");
  app = initializeApp({ projectId: "demo-feat012-rollback-unit" }, "feat012-rollback-unit");
  db = getFirestore(app);
});

afterAll(async () => {
  if (app) await deleteApp(app);
});

it("rolls a published anthology back through draft before making it private", async () => {
  const owner = "author";
  const { id } = await createAnthology(db, owner, { title: "A short volume" });
  await expect(setAnthologyState(db, owner, id, "public")).rejects.toMatchObject({ kind: "invalid" });
  await setAnthologyState(db, owner, id, "draft");
  await setAnthologyState(db, owner, id, "public");
  await expect(readAnthology(db, id)).resolves.toMatchObject({ contentState: "public" });
  await setAnthologyState(db, owner, id, "draft");
  await expect(readAnthology(db, id)).rejects.toMatchObject({ kind: "not-found" });
  await setAnthologyState(db, owner, id, "private");
  await expect(readAnthology(db, id, owner)).resolves.toMatchObject({ contentState: "private" });
});
