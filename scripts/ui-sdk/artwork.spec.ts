import { expect, test } from '@playwright/test';

for (const [width, path, expected] of [
	[320, '/', 'hares-phone'],
	[390, '/?catalog=records', 'fencers-phone'],
	[520, '/?art=buckler', 'buckler-phone'],
	[768, '/?art=buckler', 'buckler-small'],
	[1440, '/?catalog=records', 'fencers-small'],
	[1366, '/?art=unknown', 'hares-small']
] as const) {
	test(`catalog uses the artist's ${expected} at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		const requested = new Set<string>();
		page.on('request', req => {
			if (/\/artwork\/(hares|buckler|fencers)(-phone|-small)?\.webp$/.test(req.url())) {
				requested.add(new URL(req.url()).pathname);
			}
		});
		await page.goto(path);
		const banner = page.locator('#main-content .catalog-banner img');
		await expect(banner).toBeInViewport();
		await banner.evaluate(img => (img as HTMLImageElement).decode());
		expect([...requested]).toEqual(['/artwork/' + expected + '.webp']);
		const box = (await banner.boundingBox())!;
		expect(box.width / box.height).toBeCloseTo(width < 600 ? 1.5 : 5, 2);
		await expect(page.locator('.search-dock input')).toBeInViewport();
		await expect(page.locator('.record-row, .catalog-grid .collection').first()).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	});
}

test('the header and drawings follow the saved theme, keeping text labels and filter behavior', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/');
	const logo = page.locator('header .wordmark');
	await expect(logo).toHaveAccessibleName('HEMA-архив');
	const image = () => logo.evaluate(el => getComputedStyle(el, '::before').backgroundImage);
	expect(await image()).toContain('wordmark-light.webp');
	await page.getByRole('button', { name: 'Тёмная тема' }).click();
	expect(await image()).toContain('wordmark-dark.webp');
	await page.reload();
	await expect(logo).toBeVisible();
	expect(await image()).toContain('wordmark-dark.webp');
	await page.locator('[data-group=weapons]').click();
	const menu = page.locator('.filter-menu');
	await expect(menu.locator('[data-artwork]')).toHaveCount(5);
	await expect(menu.locator('[data-artwork=sabre]')).toHaveCSS('background-image', /sabre-dark\.webp/);
	const sabre = menu.getByRole('checkbox', { name: 'Сабля' });
	await expect(sabre).toBeInViewport({ ratio: 1 });
	await sabre.click();
	await expect(sabre).toBeChecked();
	await page.keyboard.press('Escape');
	await expect(page.locator('[data-group=weapons]')).toBeFocused();
	await page.getByRole('link', { name: 'Записи', exact: true }).click();
	await expect(page.locator('.catalog-banner img')).toHaveAttribute('src', '/artwork/fencers.webp');
	expect(new URL(page.url()).searchParams.get('filter.weapons')).toBe('Сабля');
	await page.locator('.search-dock input').fill('сабля');
	await expect(page.locator('.result-list li').first()).toBeVisible();
});

test('the server supplies the matching banner and working catalog before scripts', async ({ browser, baseURL }) => {
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: {width: 390, height: 844} });
	try {
		await page.goto('/?art=buckler');
		await expect(page.locator('#public-report-html picture img')).toHaveAttribute('src', '/artwork/buckler.webp');
		await expect(page.locator('.initial-card').first()).toBeInViewport();
	} finally {
		await page.close();
	}
});

test('paper, binding and ink switch together without shifting controls or text', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 890 });
	await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
	await page.goto('/collections/usoltsev-dmitriy/');
	const heading = page.locator('.heading-copy h1');
	await expect(heading).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const before = await heading.boundingBox();
	const palette = () => page.evaluate(() => {
		const root = getComputedStyle(document.documentElement);
		const color = (name: string) => root.getPropertyValue('--' + name).trim();
		const luminance = (hex: string) => hex.slice(1).match(/../g)!.map(c => parseInt(c, 16) / 255)
			.map(c => c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
			.reduce((total, channel, i) => total + channel * [0.2126, 0.7152, 0.0722][i], 0);
		const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
		const contrast = ['paper', 'surface', 'paper-2'].flatMap(bg =>
			['ink', 'ink-soft', 'ink-faint', 'rubric', 'accent-ink'].map(fg => ratio(luminance(color(bg)), luminance(color(fg)))));
		return { paper: color('paper'), min: Math.min(...contrast), binding: getComputedStyle(document.body).backgroundImage };
	});
	const day = await palette();
	expect(day.binding).toContain('binding.svg');
	expect(day.min).toBeGreaterThanOrEqual(4.5);
	await page.getByRole('button', { name: 'Тёмная тема' }).click();
	const night = await palette();
	expect(night.paper).not.toBe(day.paper);
	expect(night.min).toBeGreaterThanOrEqual(4.5);
	expect(await heading.boundingBox()).toEqual(before);
	for (const tag of await page.locator('meta[name=theme-color]').all()) await expect(tag).toHaveAttribute('content', night.paper);
	await page.goto('/submit/');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await palette()).toEqual(night);
});

test('the binding leaves small screens and forced-colors mode hides the decoration', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const header = page.getByRole('banner').first();
	await expect(header).toBeVisible();
	const ornament = () => header.evaluate(el => getComputedStyle(el, '::after').maskImage);
	expect(await ornament()).toContain('fleuron.svg');
	await expect(page.locator('body')).toHaveCSS('background-image', 'none');
	await page.emulateMedia({ forcedColors: 'active' });
	await expect.poll(ornament).toBe('none');
	await expect(header.getByRole('link', { name: 'Коллекции' })).toBeVisible();
});

for (const [width, colorScheme, deviceScaleFactor] of [[320, 'dark', 3], [1366, 'light', 1]] as const) {
	test(`weapon drawings follow the selected filter to the video at ${width}px`, async ({ browser, baseURL }) => {
		const page = await browser.newPage({ baseURL, viewport: { width, height: 844 }, colorScheme, deviceScaleFactor });
		try {
			await page.goto('/');
			const card = page.locator('.catalog-grid a[href*="ovchinnikov-lectures"]');
			await expect(card.locator('.card-weapons [data-artwork]')).toHaveCount(2);
			if (width < 840) await page.locator('.library-toggle').click();
			await page.locator('[data-group=weapons]').click();
			const menu = page.locator('.filter-menu');
			for (const id of ['longsword', 'katana', 'buckler', 'rapier', 'sabre']) {
				const icon = menu.locator(`[data-artwork="${id}"]`);
				await expect(icon).toHaveCSS('background-image', new RegExp(id + '-' + colorScheme + '[.]webp'));
				expect(await icon.evaluate(async el => {
					const img = new Image();
					img.src = getComputedStyle(el).backgroundImage.slice(5, -2);
					await img.decode();
					return [img.naturalWidth, img.naturalHeight];
				})).toEqual([500, 500]);
			}
			await menu.getByRole('checkbox', { name: 'Катана' }).click();
			await page.keyboard.press('Escape');
			await expect(page.getByRole('button', { name: 'Убрать фильтр Катана' }).locator('[data-artwork=katana]')).toBeVisible();
			await page.getByRole('link', { name: 'Записи', exact: true }).click();
			const recording = page.locator('#entry-silovye-porezy-katanoy');
			await expect(recording.locator('[data-artwork=katana]')).toBeVisible();
			await recording.click();
			await expect(page.locator('.report-head h1 [data-artwork=katana]')).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		} finally {
			await page.close();
		}
	});
}

test('the initial catalog shows the same weapon labels without scripts', async ({ browser, baseURL }) => {
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
	try {
		await page.goto('/');
		const weapons = page.locator('.initial-card[href*="ovchinnikov-lectures"] .weapon-label');
		await expect(weapons).toHaveText(['Длинный меч', 'Катана']);
		await page.goto('/?catalog=records&filter.weapons=Катана');
		await expect(page.locator('#entry-silovye-porezy-katanoy [data-artwork=katana]')).toBeVisible();
	} finally {
		await page.close();
	}
});
