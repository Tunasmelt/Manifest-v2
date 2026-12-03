import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { DbError } from "@manifest/db";
import { claimUsername, readProfile, saveProfileInterests } from "@manifest/db/profiles";
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp, type App } from "firebase-admin/app";
import { getAuth as getAdminAuth, type Auth as AdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore, type Firestore as AdminFirestore } from "firebase-admin/firestore";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { POST } from "../../apps/web/app/api/auth/session/route";
import { middleware } from "../../apps/web/middleware";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";
import { provisionProfile } from "../../functions/src/auth";

const authProjectId = "demo-manifest";
const profileProjectId = "demo-manifest-feat004";
const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const origin = "http://localhost:3000";
const password = "local-emulator-test-only";

let environment: RulesTestEnvironment;
let profileAdminApp: App;
let authAdminApp: App;
let authClientApp: FirebaseApp;
let adminAuth: AdminAuth;
let adminDb: AdminFirestore;
const authUsers = new Set<string>();

function localEndpoint(address: string) {
  const url = new URL("http://" + address);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || !url.port) {
    throw new Error("Auth acceptance tests require local emulator endpoints");
  }
  return { host: url.hostname, port: Number(url.port) };
}

beforeAll(async () => {
  localEndpoint(authEmulator);
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", authEmulator);
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", firestoreEmulator);
  vi.stubEnv("GCLOUD_PROJECT", authProjectId);
  vi.stubEnv("FIREBASE_PROJECT_ID", authProjectId);
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", authProjectId);

  environment = await initializeTestEnvironment({
    projectId: profileProjectId,
    firestore: {
      ...localEndpoint(firestoreEmulator),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  profileAdminApp = initializeAdminApp({ projectId: profileProjectId }, "feat004-profile-admin");
  authAdminApp = initializeAdminApp({ projectId: authProjectId }, "feat004-auth-admin");
  authClientApp = initializeApp({ projectId: authProjectId, apiKey: "demo-key" }, "feat004-auth-client");
  adminDb = getAdminFirestore(profileAdminApp);
  adminAuth = getAdminAuth(authAdminApp);
  connectAuthEmulator(getAuth(authClientApp), "http://" + authEmulator, { disableWarnings: true });
});

afterEach(async () => {
  await environment?.clearFirestore();
  if (authUsers.size) {
    await adminAuth.deleteUsers([...authUsers]);
    authUsers.clear();
  }
});

afterAll(async () => {
  if (authClientApp) await deleteApp(authClientApp);
  if (authAdminApp) await deleteAdminApp(authAdminApp);
  if (profileAdminApp) await deleteAdminApp(profileAdminApp);
  await environment?.cleanup();
  vi.unstubAllEnvs();
});

function profileFor(uid: string, username: string) {
  return {
    id: uid,
    username,
    displayName: "Sample Writer",
    createdAt: "2026-01-01T00:00:00.000Z",
    interests: null,
  };
}

async function seedProfile(uid: string, username: string): Promise<Firestore> {
  const batch = adminDb.batch();
  batch.set(adminDb.doc("users/" + uid), profileFor(uid, username));
  batch.set(adminDb.doc("usernames/" + username), { uid });
  await batch.commit();
  return environment.authenticatedContext(uid).firestore() as unknown as Firestore;
}

async function createAuthUser() {
  const user = await adminAuth.createUser({
    email: randomUUID() + "@example.test",
    password,
    displayName: "Emulator Writer",
  });
  authUsers.add(user.uid);
  return user;
}

async function exchangeSession() {
  const user = await createAuthUser();
  const credential = await signInWithEmailAndPassword(getAuth(authClientApp), user.email!, password);
  const token = await credential.user.getIdToken();
  const response = await POST(new Request(origin + "/api/auth/session", {
    method: "POST",
    headers: { origin, authorization: "Bearer " + token },
  }));
  return { response, uid: user.uid };
}

async function outcome(operation: () => Promise<unknown>) {
  try {
    await operation();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      kind: error instanceof DbError ? error.kind : undefined,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

function expectLoginRedirect(response: Response) {
  expect(response.status).toBeGreaterThanOrEqual(300);
  expect(response.status).toBeLessThan(400);
  const location = new URL(response.headers.get("location") ?? "/", origin);
  expect(location.origin).toBe(origin);
  expect(location.pathname).toBe("/login");
  expect(location.searchParams.get("next")).toBe("/studio?tab=drafts&order=recent");
}

it("[REQ-015.a] provisions a profile and temporary username for a new Auth user", async () => {
  const user = await createAuthUser();
  const created = await outcome(() => provisionProfile(user, adminDb));
  expect(created).toEqual({ ok: true });
  const profile = await adminDb.doc("users/" + user.uid).get();
  expect(profile.data()).toMatchObject({
    id: user.uid,
    username: expect.stringMatching(/^user_[a-z0-9_]+$/),
    displayName: "Emulator Writer",
  });
  const username = profile.get("username") as string;
  expect((await adminDb.doc("usernames/" + username).get()).data()).toEqual({ uid: user.uid });
  await provisionProfile(user, adminDb);
  expect((await adminDb.doc("users/" + user.uid).get()).get("username")).toBe(username);
});

it("[REQ-016.a] a username claim sets the profile and releases the temporary reservation", async () => {
  const db = await seedProfile("alice", "user_alice");
  expect(await outcome(() => claimUsername(db, "alice", "alice_writes"))).toEqual({ ok: true });
  expect((await readProfile(db, "alice")).username).toBe("alice_writes");
  expect((await adminDb.doc("usernames/alice_writes").get()).data()).toEqual({ uid: "alice" });
  expect((await adminDb.doc("usernames/user_alice").get()).exists).toBe(false);
});

it("[REQ-016.b] a taken username reports a conflict and preserves both profiles", async () => {
  const db = await seedProfile("alice", "user_alice");
  await seedProfile("bob", "writers_club");
  expect(await outcome(() => claimUsername(db, "alice", "writers_club"))).toMatchObject({
    ok: false,
    kind: "conflict",
  });
  expect((await adminDb.doc("users/alice").get()).get("username")).toBe("user_alice");
  expect((await adminDb.doc("usernames/writers_club").get()).data()).toEqual({ uid: "bob" });
  expect((await adminDb.doc("usernames/user_alice").get()).data()).toEqual({ uid: "alice" });
});

it("[REQ-016.c] saved interests are read back on the profile", async () => {
  const db = await seedProfile("alice", "alice_writes");
  const interests = ["fiction", "poetry"];
  expect(await outcome(() => saveProfileInterests(db, "alice", interests))).toEqual({ ok: true });
  expect(await readProfile(db, "alice")).toMatchObject({ interests });
});

it("[REQ-017.a] an emulator ID token is exchanged for an HTTP-only session cookie", async () => {
  const { response, uid } = await exchangeSession();
  expect(response.ok).toBe(true);
  const header = response.headers.get("set-cookie") ?? "";
  expect(header).toMatch(/(?:^|,\s*)__session=[^;]+/);
  expect(header).toMatch(/(?:^|;\s*)HttpOnly(?:;|$)/i);
  const cookie = header.match(/(?:^|,\s*)__session=([^;]+)/)?.[1] ?? "";
  expect(await adminAuth.verifySessionCookie(decodeURIComponent(cookie))).toMatchObject({ uid });
});

it("[REQ-017.b] a signed-out app request is redirected with the original path and query", async () => {
  const request = new NextRequest(origin + "/studio?tab=drafts&order=recent");
  expectLoginRedirect(await middleware(request));
});

it("[EC-1] concurrent claims have one winner and preserve the losing profile", async () => {
  const dbs = await Promise.all([seedProfile("alice", "user_alice"), seedProfile("bob", "user_bob")]);
  const claims = await Promise.all(
    ["alice", "bob"].map((uid, index) => outcome(() => claimUsername(dbs[index], uid, "shared_pen"))),
  );
  expect(claims.filter((claim) => claim.ok)).toHaveLength(1);
  expect(claims.find((claim) => !claim.ok)).toMatchObject({ kind: "conflict" });
  const winner = claims[0].ok ? "alice" : "bob";
  const loser = winner === "alice" ? "bob" : "alice";
  expect((await adminDb.doc("usernames/shared_pen").get()).data()).toEqual({ uid: winner });
  expect((await adminDb.doc("usernames/user_" + winner).get()).exists).toBe(false);
  expect((await adminDb.doc("users/" + loser).get()).get("username")).toBe("user_" + loser);
});

it("[EC-2] malformed and expired session cookies are treated as signed out", async () => {
  const appUrl = origin + "/studio?tab=drafts&order=recent";
  const invalid = new NextRequest(appUrl, { headers: { cookie: "__session=not-a-session" } });
  expectLoginRedirect(await middleware(invalid));

  const { response } = await exchangeSession();
  expect(response.ok).toBe(true);
  const cookie = response.headers.get("set-cookie")?.match(/(?:^|,\s*)__session=([^;]+)/)?.[1] ?? "";
  expect(cookie).not.toBe("");
  const session = await adminAuth.verifySessionCookie(decodeURIComponent(cookie));
  vi.setSystemTime(new Date((session.exp + 60) * 1000));
  try {
    const expired = new NextRequest(appUrl, { headers: { cookie: "__session=" + cookie } });
    expectLoginRedirect(await middleware(expired));
  } finally {
    vi.useRealTimers();
  }
});
