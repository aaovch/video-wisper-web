import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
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

// При сборке на GitHub Pages для project-репозитория сайт живёт по адресу
// https://<user>.github.io/<repo>/ , поэтому нужен base = "/<repo>".
// Workflow выставляет BASE_PATH автоматически. Локально base пустой.
const base = process.env.BASE_PATH ?? '';
if (base && !base.startsWith('/')) throw new Error('BASE_PATH must start with /');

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

export default defineConfig({
	ssr: { noExternal: ['@ui-sdk/core'] },
	plugins: [
		workspaceRoot,
		...(process.env.HEMA_SERVER_UI ? [serverUi(), catalogCoverManifest()] : []),
		sveltekit({
			preprocess: vitePreprocess(),
			...(process.env.HEMA_SERVER_UI ? { files: { assets: 'server/public' }, outDir: '.svelte-kit-server' } : {}),
			adapter: adapter({
				pages: process.env.HEMA_SERVER_UI ? '.codex/server-ui' : 'build',
				assets: process.env.HEMA_SERVER_UI ? '.codex/server-ui' : 'build',
				fallback: process.env.HEMA_SERVER_UI ? 'shell.html' : undefined,
				// GitHub Pages гзипует ответы на лету и игнорирует заранее сжатые
				// .gz/.br-соседи, поэтому precompress только раздул бы артефакт.
				// Крупный static/search/index.json (~16 МБ) отдаётся уже сжатым хостом.
				precompress: false,
				strict: true
			}),
			paths: { base: base as '' | `/${string}` }
		})
	],
	// Workers have a separate Vite pipeline. Session-scoped catalog data must
	// stay injected at runtime here too, rather than embedding the static JSON.
	worker: { plugins: () => process.env.HEMA_SERVER_UI ? [serverUi()] : [] },
	test: {
		include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
		// Real-index suites each parse large shards; avoid memory/CPU contention.
		maxWorkers: 2
	}
});
