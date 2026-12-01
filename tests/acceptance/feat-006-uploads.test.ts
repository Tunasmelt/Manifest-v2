import { randomUUID } from "node:crypto";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { afterAll, beforeAll, expect, it } from "vitest";
import { uploadAvatar } from "../../functions/src/avatars";
import { createDocument } from "../../functions/src/documents";
import { savePageWithImageCleanup, uploadZoneImage, type Bucket } from "../../functions/src/uploads";

const projectId = "demo-manifest-feat006";
const ownerId = "feat006-owner";
const otherId = "feat006-other";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFUlEQVR4nGP4z8DAAMIM//9Dif//AUbOB/nCQpIkAAAAAElFTkSuQmCC",
  "base64",
);
const zone = { type: "image" as const, id: "image-zone", x: 5, y: 15, width: 40, height: 25 };
const documentOptions = { format: "portrait" as const, typographyPreset: "journal" as const };

let environment: RulesTestEnvironment | undefined;
let adminApp: App | undefined;
let db: Firestore;
let bucket: Bucket;

function localEndpoint(value: string | undefined, fallback: string) {
  const endpoint = new URL("http://" + (value ?? fallback));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Upload acceptance tests require local Firebase emulators.");
  }
  return { host: endpoint.hostname, port: Number(endpoint.port) };
}

beforeAll(async () => {
  const firestore = localEndpoint(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  const storage = localEndpoint(process.env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
  environment = await initializeTestEnvironment({ projectId, firestore, storage });
  adminApp = initializeApp({ projectId, storageBucket: projectId + ".appspot.com" }, "feat006-admin");
  db = getFirestore(adminApp);
  bucket = getStorage(adminApp).bucket();
});

afterAll(async () => {
  try {
    await environment?.clearFirestore();
    await environment?.clearStorage();
  } finally {
    await environment?.cleanup();
    if (adminApp) await deleteApp(adminApp);
  }
});

it("[REQ-024.a] a PNG is stored in the author's folder and the image zone records its URL and intrinsic dimensions", async () => {
  const { document, page } = await createDocument(db, ownerId, documentOptions);
  const upload = uploadZoneImage(db, bucket, ownerId, {
    documentId: document.id,
    pageId: page.id,
    bytes: png,
  });

  await expect(upload).resolves.toMatchObject({
    storagePath: expect.stringMatching(/^document-images\/feat006-owner\//),
    imageUrl: expect.stringMatching(/^https?:\/\//),
    imageWidth: 2,
    imageHeight: 3,
  });
  const image = await upload;
  const object = bucket.file(image.storagePath);
  const [metadata] = await object.getMetadata();
  expect(metadata.contentType).toBe("image/png");
  const [storedBytes] = await object.download();
  expect(storedBytes.equals(png)).toBe(true);

  await savePageWithImageCleanup(db, bucket, ownerId, document.id, page.id, [{ ...zone, ...image }], page.updatedAt);
  const saved = await db.doc("documents/" + document.id + "/pages/" + page.id).get();
  expect(saved.get("content.blocks")).toEqual([{ ...zone, ...image }]);
});

it("[REQ-025.a] avatar upload updates the profile and every authored document's author summary", async () => {
  const author = { username: "feat006_writer", displayName: "Upload writer" };
  const previousAvatar = "https://example.test/previous-avatar.png";
  const profile = db.doc("users/" + ownerId);
  await profile.set({ ...author, id: ownerId, avatarUrl: previousAvatar, createdAt: new Date().toISOString() });
  const first = await createDocument(db, ownerId, documentOptions);
  const second = await createDocument(db, ownerId, documentOptions);
  const other = await createDocument(db, otherId, documentOptions);
  const firstRef = db.doc("documents/" + first.document.id);
  const secondRef = db.doc("documents/" + second.document.id);
  const otherRef = db.doc("documents/" + other.document.id);
  const otherSummary = { username: "another_writer", displayName: "Another writer", avatarUrl: previousAvatar };
  await firstRef.update({ authorSummary: { ...author, avatarUrl: previousAvatar } });
  await otherRef.update({ authorSummary: otherSummary });

  const upload = uploadAvatar(db, bucket, ownerId, png);
  await expect(upload).resolves.toMatchObject({ url: expect.stringMatching(/^https?:\/\//) });
  const { url } = await upload;
  expect(url).not.toBe(previousAvatar);
  const [objects] = await bucket.getFiles({ prefix: "avatars/" + ownerId + "/" });
  const storedAvatars = await Promise.all(objects.map(async (object) => (await object.download())[0]));
  expect(storedAvatars.some((stored) => stored.equals(png))).toBe(true);

  const [savedProfile, savedFirst, savedSecond, savedOther] = await db.getAll(profile, firstRef, secondRef, otherRef);
  expect(savedProfile.get("avatarUrl")).toBe(url);
  for (const saved of [savedFirst, savedSecond]) {
    expect(saved.get("authorSummary")).toMatchObject({ ...author, avatarUrl: url });
  }
  expect(savedOther.get("authorSummary")).toEqual(otherSummary);
});

it("[REQ-026.a] text bytes named as a PNG are rejected before an image is stored", async () => {
  const { document, page } = await createDocument(db, ownerId, documentOptions);
  const file = new File(["This is plain text."], "sample.png", { type: "image/png" });

  await expect(uploadZoneImage(db, bucket, ownerId, {
    documentId: document.id,
    pageId: page.id,
    bytes: new Uint8Array(await file.arrayBuffer()),
  })).rejects.toMatchObject({ kind: "invalid" });

  const [objects] = await bucket.getFiles({ prefix: "document-images/" + ownerId + "/" + document.id + "/" });
  expect(objects).toHaveLength(0);
});

it("[EC-1] removing the last image zone reference deletes its saved Storage object", async () => {
  const { document, page } = await createDocument(db, ownerId, documentOptions);
  const storagePath = "document-images/" + ownerId + "/" + document.id + "/" + page.id + "/" + randomUUID() + ".png";
  const object = bucket.file(storagePath);
  await object.save(png, { resumable: false, metadata: { contentType: "image/png" } });
  const ref = db.doc("documents/" + document.id + "/pages/" + page.id);
  await ref.update({ "content.blocks": [{
    ...zone,
    storagePath,
    imageUrl: "http://127.0.0.1:9199/v0/b/" + bucket.name + "/o/" + encodeURIComponent(storagePath) + "?alt=media",
    imageWidth: 2,
    imageHeight: 3,
  }] });
  expect(await object.exists()).toEqual([true]);

  const removal = savePageWithImageCleanup(db, bucket, ownerId, document.id, page.id, [], page.updatedAt);
  await expect(removal).resolves.toMatchObject({ id: page.id, content: { blocks: [] } });
  expect((await ref.get()).get("content.blocks")).toEqual([]);
  expect(await object.exists()).toEqual([false]);
});
