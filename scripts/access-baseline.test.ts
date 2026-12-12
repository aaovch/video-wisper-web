import { execFileSync } from 'node:child_process';
import { it } from 'vitest';

it('rejects changes to shared and externally managed access grants', () => {
 execFileSync(process.execPath, ['scripts/access-baseline.test.mjs'], { stdio: 'pipe' });
});
