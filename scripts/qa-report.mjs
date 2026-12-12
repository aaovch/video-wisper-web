import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { releaseInputs } from './release-inputs.mjs';

const args = process.argv.slice(2);
const target = args.find(arg => !arg.startsWith('--')) ?? '--all';
if (target !== '--all' && !/^[a-z0-9-]+$/.test(target)) throw Error('Invalid report slug');
if (args.some(arg => arg.startsWith('--') && !['--all', '--require-search-cards', '--static'].includes(arg))) {
 console.error('Unknown QA option'); process.exit(1);
}

const inputs = releaseInputs(process.cwd());
const receipt = { target, mode: args.includes('--static') ? 'static' : 'server', inputs, steps: [], ok: false };
mkdirSync('.codex/qa-report', { recursive: true });
const receiptPath = `.codex/qa-report/${target === '--all' ? 'all' : target}.json`;
const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
save();

// The primary deployment uses the authenticated server shell. Static builds
// remain available explicitly, including their separate prerender checks.
function run(script, ...args) {
	const env = { ...process.env };
	if (script.endsWith('/vite.js') && !process.argv.includes('--static')) {
		env.HEMA_SERVER_UI = '1'; env.VITE_HEMA_SERVER = '1'; env.BASE_PATH = '';
	} else {
		delete env.HEMA_SERVER_UI; delete env.VITE_HEMA_SERVER;
	}
	const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', env });
	receipt.steps.push({ script, args, exitCode: result.status, error: result.error?.message });
	save();
	if (result.error) {
		console.error(result.error.message);
		process.exit(1);
	}
	if (result.status !== 0) process.exit(result.status ?? 1);
}

// Surface every stale/invalid sidecar before the global index build. Missing
// optional cards remain explicit and do not require model availability.
run('scripts/search-enrichment/audit.mjs', '--all', '--summary');
if (args.includes('--require-search-cards')) run('scripts/search-enrichment/audit.mjs', target, '--require-complete');
run('scripts/build-search-index.mjs');
if (process.env.HEMA_RELEASE_BASELINE_INDEX) {
	if (target === '--all' || !process.env.HEMA_INDEX_DIR) throw Error('Release comparison requires a target report and HEMA_INDEX_DIR');
	run('scripts/compare-search-builds.mjs', process.env.HEMA_RELEASE_BASELINE_INDEX, process.env.HEMA_INDEX_DIR, target);
}
run('scripts/validate-site.mjs', target);
run('scripts/verify-search-index.mjs', target);
run('scripts/access-baseline.test.mjs');
run('node_modules/@sveltejs/kit/svelte-kit.js', 'sync');
run('node_modules/svelte-check/bin/svelte-check', '--tsconfig', './tsconfig.json');
// The index was built and verified above. Calling npm test would rebuild it in pretest.
run('node_modules/vitest/vitest.mjs', 'run');
run('node_modules/vite/bin/vite.js', 'build');
if (releaseInputs(process.cwd()).sha256 !== inputs.sha256) throw Error('Source changed during QA; rerun against a stable candidate');
receipt.ok = true;
save();
console.log(`QA receipt: ${receiptPath}`);
