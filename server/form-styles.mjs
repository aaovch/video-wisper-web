import { existsSync, readFileSync } from 'node:fs';

// tokens.css names the PT Serif files relative to itself; server pages need the hashed build paths instead.
const fontManifest = new URL('../.codex/server-ui/_app/collection-fonts.json', import.meta.url);
const fonts = existsSync(fontManifest) ? JSON.parse(readFileSync(fontManifest, 'utf8')) : {};
const tokens = readFileSync(new URL('../src/lib/styles/tokens.css', import.meta.url), 'utf8')
  .replace(/url\(\.\/collection-fonts\/pt-serif-(cyrillic|latin)-400-normal\.woff2\)/g, (match, subset) => fonts[subset] ? `url(${fonts[subset]})` : match);
const layout = readFileSync(new URL('./submissions/style.css', import.meta.url), 'utf8');

const header = readFileSync(new URL('../src/lib/styles/archive-header.css', import.meta.url), 'utf8');

const manuscript = readFileSync(new URL('../src/lib/styles/manuscript.css', import.meta.url), 'utf8');
export const formStyles = [tokens, layout, header, manuscript].join('\n');
