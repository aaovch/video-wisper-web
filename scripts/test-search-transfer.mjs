import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('.codex/search-transfer', { recursive: true });
for (const args of [
	['scripts/build-search-index.mjs'],
	['node_modules/vitest/vitest.mjs', 'run', 'src/lib/search-index-codec.test.ts',
		'src/lib/search-transport.test.ts', 'src/lib/search-resilience.test.ts', 'src/lib/search-transfer.test.ts']
]) {
	const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: {
		...process.env, SEARCH_TRANSFER_CHECK: '1',
		SEARCH_TRANSFER_OUTPUT: process.env.SEARCH_TRANSFER_OUTPUT ?? '.codex/search-transfer/parity.json'
	} });
	if (result.error) throw result.error;
	if (result.status !== 0) process.exit(result.status ?? 1);
}
