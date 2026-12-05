import type { Plugin } from 'vite';
import { serverUi } from './server/ui-build.mjs';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// svelte-check passes native Windows paths; SvelteKit compares the root with forward slashes.
const workspaceRoot: Plugin = {
	name: 'normalize-workspace-root',
	enforce: 'pre',
	config: {
		order: 'pre',
		handler(config) {
			if (process.platform === 'win32' && config.root) config.root = config.root.replaceAll('\\', '/');
		}
	}
};

export default defineConfig({
	ssr: { noExternal: ['@ui-sdk/core'] },
	plugins: [workspaceRoot, ...(process.env.HEMA_SERVER_UI ? [serverUi()] : []), sveltekit()],
	// Workers have a separate Vite pipeline. Session-scoped catalog data must
	// stay injected at runtime here too, rather than embedding the static JSON.
	worker: { plugins: () => process.env.HEMA_SERVER_UI ? [serverUi()] : [] },
	test: {
		include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
		// Real-index suites each parse large shards; avoid memory/CPU contention.
		maxWorkers: 2
	}
});
