import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

// Starts the Firebase emulators (auth, firestore, storage) for project
// demo-manifest unless they are already running, and stops them afterwards.
export const PROJECT_ID = 'demo-manifest';
const PORTS = { auth: 9099, firestore: 8080, storage: 9199 };

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

async function allOpen(): Promise<boolean> {
  const states = await Promise.all(Object.values(PORTS).map(portOpen));
  return states.every(Boolean);
}

let child: ChildProcess | undefined;

export async function setup(): Promise<void> {
  process.env.GCLOUD_PROJECT ??= PROJECT_ID;
  process.env.FIRESTORE_EMULATOR_HOST ??= `127.0.0.1:${PORTS.firestore}`;
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= `127.0.0.1:${PORTS.auth}`;
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= `127.0.0.1:${PORTS.storage}`;

  if (await allOpen()) return;

  const cli = path.resolve('node_modules/firebase-tools/lib/bin/firebase.js');
  child = spawn(
    process.execPath,
    [cli, 'emulators:start', '--project', PROJECT_ID, '--only', 'auth,firestore,storage'],
    { stdio: 'ignore', env: process.env },
  );

  const deadline = Date.now() + 110_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Firebase emulators exited early with code ${child.exitCode}`);
    if (await allOpen()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error('Firebase emulators did not start within 110s');
}

export async function teardown(): Promise<void> {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    // Signals don't reach the Java emulator children on Windows; kill the whole tree.
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    return;
  }
  const exited = new Promise((r) => child?.once('exit', r));
  child.kill('SIGINT');
  await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}
