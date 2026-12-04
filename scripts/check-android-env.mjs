#!/usr/bin/env node
// Android build preflight (retro 2026-12-04, row 6).
// The Windows native build failed in CMake/Ninja on an object path past the Windows limit.
// Run before `pnpm --filter mobile android`: node scripts/check-android-env.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_ROOT = 60; // CMake object paths under node_modules/.pnpm add ~190 characters
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];

if (process.platform === 'win32') {
  let enabled = false;
  try {
    const out = execFileSync('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'LongPathsEnabled'], { encoding: 'utf8' });
    enabled = /LongPathsEnabled\s+REG_DWORD\s+0x1\b/.test(out);
  } catch {}
  if (!enabled) errors.push('Windows long paths are off. In an admin PowerShell: New-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force, then reboot.');
  if (root.length > MAX_ROOT) errors.push(`Repo path is ${root.length} characters (max ${MAX_ROOT}): ${root}. Build from a short drive: subst M: "${root}", then run from M:\\.`);
  if (/\s/.test(root)) warnings.push(`Repo path contains a space: ${root}. CMake and Ninja handle this poorly; a subst drive avoids it.`);
}

if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) errors.push('ANDROID_HOME is not set.');

const want = (() => { try { return fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim(); } catch { return null; } })();
const have = process.versions.node.split('.')[0];
if (want && want !== have) warnings.push(`Node ${have} is running; .nvmrc pins ${want}.`);

for (const w of warnings) console.warn(`[check-android-env] warn: ${w}`);
for (const e of errors) console.error(`[check-android-env] ${e}`);
if (errors.length) process.exit(1);
console.log('[check-android-env] ok');
