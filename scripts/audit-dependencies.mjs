// Exact-version OSV scan. No dependency-graph expansion or lockfile mutation.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const MAX_BYTES = 8 * 1024 * 1024;

function inventory(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) throw Error('Lockfile is missing or exceeds 8 MiB');
  const lines = text.replace(/\r/g, '').split('\n');
  if (!lines.some(line => /^lockfileVersion: (?:'9\.0'|"9\.0"|9\.0)\s*$/.test(line))) throw Error('Unsupported lockfile version; expected pnpm 9.0');
  const start = lines.indexOf('packages:');
  if (start < 0) throw Error('Missing package inventory');
  const packages = new Map();
  for (const line of lines.slice(start + 1)) {
    if (/^[^\s#]/.test(line)) break;
    if (!/^  \S/.test(line)) continue;
    const key = /^  (.+):\s*(?:\{\})?\s*$/.exec(line)?.[1];
    const unquoted = key?.startsWith("'") && key.endsWith("'") ? key.slice(1, -1) : key;
    const entry = /^(\@?[a-z0-9._~-]+(?:\/[a-z0-9._~-]+)?)@(\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?(?:\+[a-z0-9.-]+)?)$/i.exec(unquoted ?? '');
    if (!entry || (entry[1].startsWith('@') !== entry[1].includes('/'))) throw Error(`Unrecognized lockfile package entry: ${line.trim()}`);
    packages.set(unquoted, { name: entry[1], version: entry[2], vulnerabilities: [] });
    if (packages.size > 20_000) throw Error('Package inventory exceeds 20000 entries');
  }
  if (!packages.size) throw Error('Empty package inventory');
  return [...packages.values()];
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let report;
  let output;
  let lockfileSHA256;
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--output' || !args[1] || args[1].startsWith('--'))) {
      throw Error('Usage: node scripts/audit-dependencies.mjs [--output path]');
    }
    output = args[1];
    const lockText = readFileSync('pnpm-lock.yaml', 'utf8');
    lockfileSHA256 = createHash('sha256').update(lockText).digest('hex');
    report = await auditLockfile(lockText);
  } catch (error) {
    report = { status: 'incomplete', packages: [], error: error instanceof Error ? error.message : String(error) };
  }
  const result = { ...report, source: 'https://api.osv.dev/v1/', scannedAt: new Date().toISOString(), lockfileSHA256 };
  let json = JSON.stringify(result, null, 2) + '\n';
  if (output) {
    try { writeFileSync(output, json); }
    catch (error) {
      result.status = 'incomplete';
      result.error = `Audit report could not be written: ${error.message}`;
      json = JSON.stringify(result, null, 2) + '\n';
    }
  }
  process.stdout.write(json);
  process.exitCode = result.status === 'incomplete' ? 2 : result.packages.some(entry => entry.vulnerabilities.length) ? 1 : 0;
}

async function responseJSON(response, budget) {
  if (!response.ok) throw Error(`OSV HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > MAX_BYTES) throw Error('OSV response exceeds 8 MiB');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    budget.remaining -= chunk.byteLength;
    if (bytes > MAX_BYTES) throw Error('OSV response exceeds 8 MiB');
    if (budget.remaining < 0) throw Error('OSV responses exceed total 8 MiB budget');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function auditLockfile(lockText, { baseURL = 'https://api.osv.dev/v1/', timeoutMs = 180_000 } = {}) {
  let packages = [];
  try {
    packages = inventory(lockText);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 180_000) throw Error('Audit timeout must be 1–180000 ms');
    const signal = AbortSignal.timeout(timeoutMs);
    const budget = { remaining: MAX_BYTES };
    let requests = 0;
    for (let offset = 0; offset < packages.length; offset += 100) {
      let pending = packages.slice(offset, offset + 100).map(entry => ({ entry, token: undefined, seen: new Set() }));
      while (pending.length) {
        signal.throwIfAborted();
        if (++requests > 1000) throw Error('OSV request limit exceeded');
        const response = await fetch(new URL('querybatch', baseURL), {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal,
          body: JSON.stringify({ queries: pending.map(({ entry, token }) => ({
            package: { ecosystem: 'npm', name: entry.name }, version: entry.version,
            ...(token === undefined ? {} : { page_token: token }),
          })) }),
        });
        const body = await responseJSON(response, budget);
        if (!Array.isArray(body?.results) || body.results.length !== pending.length) throw Error('Malformed OSV response cardinality');
        const next = [];
        for (let index = 0; index < pending.length; index++) {
          const result = body.results[index];
          const query = pending[index];
          if (!result || typeof result !== 'object' || Array.isArray(result)
            || Object.keys(result).some(key => !['vulns', 'next_page_token'].includes(key))
            || ('vulns' in result && !Array.isArray(result.vulns))) throw Error('Malformed OSV result');
          for (const vulnerability of result.vulns ?? []) {
            if (!vulnerability || typeof vulnerability.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,255}$/i.test(vulnerability.id)) throw Error('Malformed OSV vulnerability ID');
            if (!query.entry.vulnerabilities.includes(vulnerability.id)) query.entry.vulnerabilities.push(vulnerability.id);
          }
          if (result.next_page_token !== undefined) {
            const token = result.next_page_token;
            if (typeof token !== 'string' || !token || token.length > 4096 || query.seen.has(token)) throw Error('Malformed or repeated OSV pagination token');
            query.seen.add(token);
            next.push({ ...query, token });
          }
        }
        pending = next;
      }
    }
    return { status: 'complete', packages };
  } catch (error) {
    return { status: 'incomplete', packages, error: error instanceof Error ? error.message : String(error) };
  }
}
