import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createEditorPool, createNeonEditorHandler } from "./editor";

const { DATABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST, MANIFEST_NEON_WEB_SECRET,
  MANIFEST_NEON_RUNTIME_DATABASE_URL } = process.env;
const connectionString = MANIFEST_NEON_RUNTIME_DATABASE_URL ?? DATABASE_URL;

if (!connectionString || !FIREBASE_PROJECT_ID) throw new Error("The Neon editor requires a database and Firebase project.");
if (FIREBASE_AUTH_EMULATOR_HOST && (!FIREBASE_PROJECT_ID.startsWith("demo-") ||
    !/^(127\.0\.0\.1|localhost):\d+$/.test(FIREBASE_AUTH_EMULATOR_HOST))) {
  throw new Error("The Auth emulator requires a demo project and a loopback host.");
}
if (MANIFEST_NEON_WEB_SECRET !== undefined && Buffer.byteLength(MANIFEST_NEON_WEB_SECRET) < 32) {
  throw new Error("The Neon editor requires a web signing secret of at least 32 bytes.");
}

const auth = getAuth(initializeApp({ projectId: FIREBASE_PROJECT_ID }, "neon-editor"));
const pool = createEditorPool(connectionString);

export default {
  fetch: createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token), MANIFEST_NEON_WEB_SECRET),
};
