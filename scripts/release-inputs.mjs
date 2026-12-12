import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const required = ['package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json',
 'scripts/build-search-index.mjs', 'scripts/validate-site.mjs', 'server/ui-build.mjs',
 'src/lib/report-material-data.js', 'src/lib/data/reports', 'src/lib/data/transcripts',
 'src/lib/data/search-cards', 'review'];

export function releaseInputs(root) {
 const missing = required.filter(path => !existsSync(join(root, path)));
 if (missing.length) throw Error('Incomplete release source; restore the matching source bundle before QA: ' + missing.join(', '));
 const files = {};
 const add = path => { files[path] = createHash('sha256').update(readFileSync(join(root, path))).digest('hex'); };
 const visit = path => {
  for (const entry of readdirSync(join(root, path), { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
   const child = path + '/' + entry.name;
   if (entry.isDirectory()) visit(child);
   else if (entry.isFile() && child !== 'src/lib/data/report-meta.json') add(child);
  }
 };
 for (const path of ['package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json']) add(path);
 for (const path of ['src', 'scripts', 'server', 'review']) visit(path);
 return { sha256: createHash('sha256').update(JSON.stringify(files)).digest('hex'), files };
}
