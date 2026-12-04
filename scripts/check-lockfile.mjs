#!/usr/bin/env node
// Lockfile gate (retro 2026-12-04, row 4).
// A change to pnpm-lock.yaml must come with a change to a package.json or pnpm-workspace.yaml,
// and the lockfile must match the manifests (pnpm install --frozen-lockfile).
// Usage: node scripts/check-lockfile.mjs            -> checks staged changes (pre-commit)
//        node scripts/check-lockfile.mjs --range A..B -> checks each commit in the range
import { execFileSync, spawnSync } from 'node:child_process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const LOCK = 'pnpm-lock.yaml';
const isManifest = f => f === 'pnpm-workspace.yaml' || f === 'package.json' || f.endsWith('/package.json');

function problem(files, label) {
  if (!files.includes(LOCK)) return null;
  if (files.some(isManifest)) return null;
  return `${label}: ${LOCK} changed but no package.json or pnpm-workspace.yaml did. Undo the lockfile churn (git restore --staged --worktree ${LOCK}) or commit it with the dependency change that caused it.`;
}

const i = process.argv.indexOf('--range');
const problems = [];
let lockTouched = false;
if (i > 0) {
  const range = process.argv[i + 1];
  for (const sha of git('rev-list', range).split('\n').filter(Boolean)) {
    const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).split('\n');
    lockTouched ||= files.includes(LOCK);
    const p = problem(files, sha.slice(0, 7));
    if (p) problems.push(p);
  }
} else {
  const files = git('diff', '--cached', '--name-only').split('\n');
  lockTouched = files.includes(LOCK);
  const p = problem(files, 'staged');
  if (p) problems.push(p);
}

if (lockTouched && !problems.length) {
  const res = spawnSync('pnpm', ['install', '--frozen-lockfile', '--lockfile-only', '--offline'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (res.status !== 0) problems.push(`${LOCK} does not match the package.json files:\n${(res.stdout || '') + (res.stderr || '')}`.trim());
}

if (problems.length) {
  console.error('[check-lockfile] ' + problems.join('\n[check-lockfile] '));
  process.exit(1);
}
