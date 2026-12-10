import type { Plugin } from 'vite';
import { serverUi } from './server/ui-build.mjs';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// Expose the same fingerprinted catalog artwork to the server metadata renderer.
function catalogCoverManifest(): Plugin {
 return {
  name: 'catalog-cover-manifest',
  generateBundle(_, bundle) {
   const covers: Record<string, string> = {};
   for (const asset of Object.values(bundle)) {
    if (asset.type !== 'asset') continue;
    for (const original of asset.originalFileNames) {
     const source = original.replaceAll('\\', '/');
     if (/catalog-covers\/[\w-]+\.jpg$/.test(source)) covers[source.split('/').pop()!.slice(0, -4)] = '/' + asset.fileName;
    }
   }
   const fonts: Record<string, string> = {};
   for (const asset of Object.values(bundle)) {
    const match = /\/pt-serif-(cyrillic|latin)-400-normal\.[\w-]+\.woff2$/.exec(asset.fileName);
    if (match) fonts[match[1]] = '/' + asset.fileName;
   }
   if (fonts.cyrillic && fonts.latin) this.emitFile({ type: 'asset', fileName: '_app/collection-fonts.json', source: JSON.stringify(fonts) });
   if (Object.keys(covers).length) this.emitFile({ type: 'asset', fileName: '_app/collection-covers.json', source: JSON.stringify(covers) });
  }
 };
}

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
	plugins: [workspaceRoot, ...(process.env.HEMA_SERVER_UI ? [serverUi(), catalogCoverManifest()] : []), sveltekit()],
	// Workers have a separate Vite pipeline. Session-scoped catalog data must
	// stay injected at runtime here too, rather than embedding the static JSON.
	worker: { plugins: () => process.env.HEMA_SERVER_UI ? [serverUi()] : [] },
	test: {
		include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
		// Real-index suites each parse large shards; avoid memory/CPU contention.
		maxWorkers: 2
	}
});
