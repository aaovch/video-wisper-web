import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const target = args.find(arg => !arg.startsWith('--')) ?? '--all';
if (args.some(arg => arg.startsWith('--') && !['--all', '--require-search-cards'].includes(arg))) {
 console.error('Unknown QA option'); process.exit(1);
}

function run(script, ...args) {
	const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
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
run('scripts/validate-site.mjs', target);
run('scripts/verify-search-index.mjs', target);
run('node_modules/@sveltejs/kit/svelte-kit.js', 'sync');
run('node_modules/svelte-check/bin/svelte-check', '--tsconfig', './tsconfig.json');
// The index was built and verified above. Calling npm test would rebuild it in pretest.
run('node_modules/vitest/vitest.mjs', 'run');
run('node_modules/vite/bin/vite.js', 'build');
