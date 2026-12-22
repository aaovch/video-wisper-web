import { expect, test } from '@playwright/test';

test('the scroll stays for filters, yields to results and returns on clearing', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/?filter.collections=usoltsev-dmitriy', { waitUntil: 'domcontentloaded' });
	const field = page.getByRole('searchbox', { name: 'Поиск по архиву' });
	const banner = page.locator('main .catalog-banner');
	await expect(banner).toBeInViewport();
	await expect(page.locator('.mobile-search-hint')).toBeVisible();
	await field.fill('дистанция');
	await expect(banner).toHaveCount(0);
	await expect(field).toBeFocused();
	await expect(page.locator('.result-list li').first()).toBeInViewport();
	await field.fill('');
	await expect(banner).toBeInViewport();
	await expect(field).toBeFocused();
	await expect(page.locator('.catalog-grid a.collection')).toHaveCount(1);
});

test('a direct search URL never requests the catalog illustration', async ({ page }) => {
	const images: string[] = [];
	page.on('request', r => {
		if (/\/artwork\/(hares|buckler|fencers)(-phone|-small)?\.webp$/.test(r.url())) images.push(r.url());
	});
	const response = await page.goto('/?q=батман', { waitUntil: 'domcontentloaded' });
	expect(await response!.text()).not.toContain('<picture class="catalog-banner">');
	await expect(page.locator('.result-list li').first()).toBeVisible();
	expect(images).toEqual([]);
});

test('notebook layouts show collection names above uncut covers', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto('/', { waitUntil: 'domcontentloaded' });
	const first = page.locator('.catalog-grid a.collection').first();
	await expect(first.locator('h3')).toBeInViewport({ ratio: 1 });
	const cover = await first.locator('img').boundingBox();
	expect(cover!.width / cover!.height).toBeCloseTo(16 / 9, 2);
});

for (const path of ['/?catalog=records&access=locked', '/collections/usoltsev-dmitriy/', '/collections/noname-club/']) {
	test('a separate synopsis link opens public text without opening the video on ' + path, async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto(path, { waitUntil: 'domcontentloaded' });
		const link = page.locator('main .synopsis-link').first();
		await expect(link).toHaveAccessibleName('Читать пересказ');
		await expect(link).toHaveAttribute('href', /#public-synopsis$/);
		await expect(page.locator('main')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await link.click();
		await expect(page.locator('#public-synopsis h2')).toBeInViewport();
		await expect(page.locator('#recording-access input')).toBeVisible();
		await expect(page.locator('#recording-video, .chapter, .read-transcript')).toHaveCount(0);
		await page.goBack();
		await expect(link).toBeVisible();
	});
}

test('match and chapter counters stay distinct on a 320px screen', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto('/reports/sablya-a-3/?q=батман&archiveSearch=q%3Dбатман#ch-7', { waitUntil: 'domcontentloaded' });
	const context = page.locator('.search-context');
	await expect(context.locator('.fragment-navigation .short-action')).toContainText('Совп.');
	await expect(context.locator('a')).toContainText('К выдаче');
	await expect(page.locator('.chapter-jump-trigger')).toContainText(/Глава \d+ из \d+/);
	expect((await context.boundingBox())!.height).toBeLessThan(60);
	await context.getByRole('link').click();
	await expect(page.getByRole('searchbox', { name: 'Поиск по архиву' })).toHaveValue('батман');
});

test('public statistics cover the same recordings as the guest catalog', async ({ page }) => {
	await page.goto('/?catalog=records&access=all', { waitUntil: 'domcontentloaded' });
	await expect(page.locator('.all-entries .record-link').first()).toBeVisible();
	const count = parseInt(await page.locator('.library-count').innerText(), 10);
	await page.goto('/stats/', { waitUntil: 'domcontentloaded' });
	await expect(page.locator('.summary strong').last()).toHaveText(String(count));
	await page.getByPlaceholder('Найти запись').fill('Тактика 4.0');
	await expect(page.locator('a[href="/reports/taktika-4-0-balenko/"]')).toBeVisible();
});

test('next lesson follows the collection and keeps the way back', async ({ page }) => {
	await page.goto('/reports/zashchita-i-ripost-usoltsev/?from=usoltsev-dmitriy&collectionList=access%3Dall', { waitUntil: 'domcontentloaded' });
	const next = page.locator('.recording-end a');
	await expect(next).toHaveAttribute('href', /\/reports\/.+\?from=usoltsev-dmitriy&collectionList=access%3Dall/);
	const url = new URL(await next.getAttribute('href') ?? '', page.url());
	await next.click();
	await expect(page).toHaveURL(url.href);
	await expect(page.locator('.breadcrumbs a[href*="usoltsev-dmitriy/"]').first()).toBeVisible();
});

test('a public synopsis can be read even before the app loads', async ({ browser, baseURL }) => {
	const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
	await page.goto('/?catalog=records&access=locked', { waitUntil: 'domcontentloaded' });
	const link = page.locator('.synopsis-link').first();
	await expect(link).toBeVisible();
	await link.click();
	await expect(page.locator('#public-synopsis p')).toBeVisible();
	await expect(page.locator('video, iframe, .chapter')).toHaveCount(0);
	await page.close();
});
