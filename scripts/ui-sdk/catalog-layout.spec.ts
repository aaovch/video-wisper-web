import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
	for (const javaScriptEnabled of [false, true]) {
		test(`catalog survives a fresh UI build at ${width}px with scripts ${javaScriptEnabled}`, async ({ browser, baseURL }) => {
			const page = await browser.newPage({ baseURL, javaScriptEnabled, viewport: { width, height: 900 } });
			try {
				await page.goto('/');
				const grid = page.locator(javaScriptEnabled ? '.catalog-grid' : '.initial-grid').first();
				await expect(grid).toBeVisible();
				await expect(page.locator('head > style#catalog-layout')).toHaveCount(1);
				const columns = await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
				expect(columns).toBe(width === 1440 ? 2 : 1);
				const card = grid.locator('a.collection:has(> img)').first();
				const cover = await card.locator('img').boundingBox();
				const title = await card.locator('h3').boundingBox();
				const bounds = await card.boundingBox();
				expect(cover!.width).toBeCloseTo(bounds!.width, 0);
				expect(cover!.width / cover!.height).toBeCloseTo(16 / 9, 2);
				expect(cover!.y + cover!.height).toBeLessThanOrEqual(title!.y + 1);
			} finally {
				await page.close();
			}
		});
	}
}
