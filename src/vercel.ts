// Entry point for Vercel Functions (Node.js runtime), bundled to dist/vercel.js and
// re-exported by api/index.mjs. vercel.json rewrites every path to that function and
// passes the original path in the __path query parameter, which is restored here so
// the shared web-standard handler sees the request as the client sent it.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { waitUntil } from '@vercel/functions';
import { analyticsFromEnv, createApp } from './http.ts';
import { gunzipText, Library } from './library.ts';
import type { LibraryCore } from './types.ts';
import { usageFromEnv } from './usage.ts';

const dataDir = path.join(process.cwd(), 'data');

async function loadFull(): Promise<Library> {
  const index = await readFile(path.join(dataDir, 'index.json.gz'));
  const search = await readFile(path.join(dataDir, 'search.json.gz')).catch(() => undefined);
  return Library.fromGzip(index, search);
}

// Loaded once per instance; concurrent first requests share the same promise. An instance
// starts from the small core file and loads the sections when a tool first needs them: the
// free plan allows 4 hours of CPU, and connections, health checks, and pages never read them.
const app = (async () => {
  const core = JSON.parse(await gunzipText(await readFile(path.join(dataDir, 'core.json.gz')))) as LibraryCore;
  const lib = Library.lazy(core, loadFull);
  return createApp(lib, {
    verifyPath: process.env.VERIFY_PATH,
    verifyToken: process.env.VERIFY_TOKEN,
    usage: usageFromEnv(process.env),
    waitUntil,
    ...analyticsFromEnv(process.env),
    // The maintainer's dashboard sync (docs/DASHBOARD.md) reads /stats.json with its
    // GitHub OIDC token; no other caller can.
    statsOidc: {
      repository: process.env.STATS_OIDC_REPOSITORY ?? 'mikenguyen13/research-methods-mcp',
      workflow: '.github/workflows/stats.yml@refs/heads/main',
    },
  });
})();

function restorePath(req: Request): Request {
  const url = new URL(req.url);
  const original = url.searchParams.get('__path');
  if (original === null) return req;
  url.searchParams.delete('__path');
  url.pathname = original.startsWith('/') ? original : `/${original}`;
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(url, {
    method: req.method,
    headers: req.headers,
    body: hasBody ? req.body : undefined,
    signal: req.signal,
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit);
}

export async function handle(req: Request): Promise<Response> {
  return (await app)(restorePath(req));
}
