import { spawnSync } from 'node:child_process';

// Explicit diagnostic against a growing corpus. Keep every original threshold
// and nonzero status visible; this is not the frozen experiment's release gate.
const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run',
 'src/lib/search-quality.test.ts', 'scripts/search-enrichment/rollout-quality.test.ts',
 'scripts/search-enrichment/passage-quality.test.ts', 'scripts/search-enrichment/source-links-quality.test.ts'], {
 stdio: 'inherit', env: { ...process.env, HEMA_RESEARCH_FULL_CATALOG: '1' }
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
