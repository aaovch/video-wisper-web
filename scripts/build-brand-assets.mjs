// Optional offline export. Source is an unpacked copy of the artist's Drive folder.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sharp = createRequire(new URL('../.codex/art/package.json', import.meta.url))('sharp');
const root = fileURLToPath(new URL('../static/', import.meta.url));
const file = name => join(root, name);
const asset = name => file('artwork/' + name + '.webp');

async function exportArt(source) {
	const png = name => sharp(join(source, name + '.png'));
	mkdirSync(file('artwork'), { recursive: true });
	for (const [id, desktop, phone] of [
		['hares', 'шапка копия', 'для телефона 1'],
		['fencers', 'шапка  2', 'для телефона'],
		['buckler', 'шапка  3', 'для телефона 2']
	]) {
		for (const [name, width, suffix] of [[desktop, 2500, ''], [desktop, 1500, '-small'], [phone, 1080, '-phone']]) {
			await png(name).resize(width).webp({ quality: 88, effort: 6, smartSubsample: true }).toFile(asset(id + suffix));
		}
	}
	for (const [id, name, width] of [
		['wordmark-light', 'лого с фирм шрифтом черный текст', 820],
		['wordmark-dark', 'лого с принтом белый текст', 820],
		['reader', 'лого без фона пнг', 384]
	]) {
		await png(name).trim({ threshold: 8 }).resize(width).webp({ lossless: true, effort: 6 }).toFile(asset(id));
	}
	const icons = {
		rapier: 'рапира', book: 'книга, иконка истории мб', fitness: 'иконка фехтовальщик офп мб типа присел',
		longsword: 'мдлинный меч', buckler: 'меч баклер', katana: 'катана', scroll: 'свиток историчность', sabre: 'сабля'
	};
	for (const [id, name] of Object.entries(icons)) {
		for (const [theme, folder] of [['light', 'черные'], ['dark', 'иконки белые']]) {
			await png(join(folder, name)).webp({ lossless: true, effort: 6 }).toFile(asset(id + '-' + theme));
		}
	}
}

if (process.argv[2]) await exportArt(resolve(process.argv[2]));

// Rasterisation uses a supersampled viewport, so select the drawing before resizing.
const favicon = readFileSync(file('favicon.svg'), 'utf8');
const tab = Buffer.from(favicon.replace(/<style>[\s\S]*?<\/style>/, '<style>.detail{display:none}</style>'));
const detail = Buffer.from(favicon.replace(/<style>[\s\S]*?<\/style>/, '<style>.small{display:none}</style>'));
// The installed app keeps its original high guard illustration.
const app = readFileSync(new URL('./high-guard.svg', import.meta.url));
const icon = size => sharp(size < 48 ? tab : size === 48 ? detail : app, { density: 144 }).resize(size, size);
for (const [size, name] of [[32, 'favicon-32x32'], [180, 'apple-touch-icon'], [192, 'icon-192'], [512, 'icon-512']]) {
	const output = icon(size);
	if (size === 180) output.flatten({ background: '#fff4d6' });
	await output.png().toFile(file(name + '.png'));
}

// ICO directory entries point to individual PNGs so small tabs have a native 16px image.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(size => icon(size).png().toBuffer()));
const directory = Buffer.alloc(6 + sizes.length * 16);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
for (const [index, png] of images.entries()) {
	const entry = 6 + index * 16;
	directory[entry] = directory[entry + 1] = sizes[index];
	directory.writeUInt16LE(1, entry + 4);
	directory.writeUInt16LE(32, entry + 6);
	directory.writeUInt32LE(png.length, entry + 8);
	directory.writeUInt32LE(offset, entry + 12);
	offset += png.length;
}
writeFileSync(file('favicon.ico'), Buffer.concat([directory, ...images]));


// The social card uses the full-size original, independent of the small browser icons.
// Without the artist's folder, keep the exported PNG intact.
async function exportSocialPreview(source) {
	const color = '#92371f';
	const ornament = name => readFileSync(file('artwork/' + name + '.svg'), 'utf8')
		.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').replaceAll('black', color);
	const frame = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
		<defs>
			<radialGradient id="paper" r="72%">
				<stop stop-color="#fff5d9"/><stop offset="1" stop-color="#deb87c"/>
			</radialGradient>
			<g id="corner" fill="${color}" transform="scale(2.45)">${ornament('corner')}</g>
			<g id="finial" fill="${color}">${ornament('fleuron')}</g>
			<path id="star" fill="${color}" d="M0 -27 Q2 -3 17 0 Q2 3 0 27 Q-2 3 -17 0 Q-2 -3 0 -27"/>
		</defs>
		<rect width="1200" height="630" fill="url(#paper)"/>
		<g stroke="${color}" stroke-width="2" fill="none">
			<path d="M138 32H460M740 32H1062M138 598H460M740 598H1062M32 138V492M1168 138V492"/>
			<circle cx="600" cy="315" r="227" stroke="#ad6524"/>
		</g>
		<circle cx="600" cy="315" r="216" fill="#d88b28"/>
		<use href="#corner" x="30" y="30"/>
		<use href="#corner" x="30" y="30" transform="translate(1200 0) scale(-1 1)"/>
		<use href="#corner" x="30" y="30" transform="translate(0 630) scale(1 -1)"/>
		<use href="#corner" x="30" y="30" transform="translate(1200 630) scale(-1 -1)"/>
		<use href="#finial" transform="translate(460 11) scale(1.4)"/>
		<use href="#finial" transform="translate(460 619) scale(1.4 -1.4)"/>
		<use href="#star" x="245" y="215"/><use href="#star" x="994" y="378"/>
		<use href="#star" transform="translate(303 166) scale(.52)"/>
		<use href="#star" transform="translate(949 432) scale(.52)"/>
	</svg>`);
	const cat = await sharp(join(source, 'лого без фона пнг.png')).trim({ threshold: 8 })
		.resize(722).png().toBuffer();
	await sharp(frame, { density: 144 }).resize(1200).composite([
		{ input: cat, gravity: 'centre' }
	]).png({ palette: true, colours: 160, dither: 0, effort: 9, compressionLevel: 9 }).toFile(file('social-preview-v2.png'));
}

if (process.argv[2]) await exportSocialPreview(resolve(process.argv[2]));
