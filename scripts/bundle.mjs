// Bundles the Node entry points into dependency-free files, so `npx -y
// research-methods-mcp` installs nothing but this package.

import { chmod, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
  logLevel: 'warning',
  banner: {
    js: "#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
};

await build({ ...common, entryPoints: ['src/stdio.ts'], outfile: 'dist/stdio.js' });
await build({ ...common, entryPoints: ['src/node-http.ts'], outfile: 'dist/http.js' });
await build({ ...common, entryPoints: ['src/vercel.ts'], outfile: 'dist/vercel.js' });
// The index without its sections, which the hosted function starts from (see src/vercel.ts).
// Derived on every build, so it cannot fall behind data/index.json.gz.
const { records, ...core } = JSON.parse(gunzipSync(await readFile('data/index.json.gz')).toString());
await writeFile('data/core.json.gz', gzipSync(JSON.stringify({ ...core, sections: records.length })));

await chmod('dist/stdio.js', 0o755);
await chmod('dist/http.js', 0o755);
console.log('built dist/stdio.js, dist/http.js, dist/vercel.js, and data/core.json.gz');
