import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const options = process.argv.slice(2);
let validationTarget = '--all';
if (options.length) {
  if (options.length !== 4 || options[0] !== '--report' || options[2] !== '--baseline-reports' || !/^[a-z0-9-]+$/.test(options[1]))
    throw Error('Usage: build.mjs [--report <slug> --baseline-reports <active-reports-directory>]');
  validationTarget = options[1];
  const active = options[3], candidate = join(cwd, 'src/lib/data/reports');
  const names = dir => readdirSync(dir).filter(name => name.endsWith('.json')).sort();
  if (JSON.stringify(names(active)) !== JSON.stringify(names(candidate))) throw Error('Report inventory differs from active release');
  const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  for (const name of names(active)) if (name !== validationTarget + '.json' && hash(join(active,name)) !== hash(join(candidate,name)))
    throw Error('Unrelated report differs from active release: ' + name);
}
for (const [script,args,env] of [
  ['scripts/validate-site.mjs',[validationTarget],{}],
  ['scripts/build-search-index.mjs',[],{HEMA_INDEX_DIR:'.codex/private-index'}],
  ['node_modules/vite/bin/vite.js',['build'],{HEMA_SERVER_UI:'1',VITE_HEMA_SERVER:'1',BASE_PATH:''}],
  ['server/build-forms.mjs',[],{}],
  ['server/site-test.mjs',[],{}],
  ['server/public-preview-test.mjs',[],{}],
  ['server/submissions/submissions-test.mjs',[],{}],
  ['server/submissions/publication-test.mjs',[],{}],
  ['server/submissions/report-format-test.mjs',[],{}],
  ['server/submissions/material-policy-test.mjs',[],{}],
  ['server/submissions/remote-test.mjs',[],{}],
  ['server/submissions/vm-test.mjs',[],{}],
  ['server/submissions/media-transfer-test.mjs',[],{}],
  ['server/submissions/editorial-workflow-test.mjs',[],{}],
  ['server/submissions/editorial-api-test.mjs',[],{}],
  ['server/submissions/transcription-test.mjs',[],{}],
  ['server/submissions/audio-review-test.mjs',[],{}],
  ['server/submissions/asr-review-test.mjs',[],{}],
  ['server/owner-access-test.mjs',[],{}],
  ['server/password-admin-test.mjs',[],{}],
  ['server/metadata-test.mjs',[],{}]
]) {
  const result = spawnSync(process.execPath,[script,...args],{cwd,env:{...process.env,...env},stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
