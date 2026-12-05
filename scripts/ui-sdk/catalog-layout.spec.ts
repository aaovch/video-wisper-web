import { expect, test } from '@playwright/test';

test('server supplies catalog styles with the generated shell', async ({ request }) => {
	const response = await request.get('/');
	expect(response.ok()).toBe(true);
	expect(await response.text()).toContain('<style id="catalog-layout">');
});

for (const width of [390, 1440]) {
	test(`catalog columns and full-width covers at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		const grid = page.locator('.catalog-grid').first();
		await expect(grid).toBeVisible();
		const columns = await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
		expect(columns).toBe(width === 1440 ? 2 : 1);
		const card = grid.locator('a.collection:has(> img)').first();
		const cover = await card.locator('img').boundingBox();
		const title = await card.locator('h3').boundingBox();
		const bounds = await card.boundingBox();
		expect(cover!.width).toBeCloseTo(bounds!.width, 0);
		expect(cover!.width / cover!.height).toBeCloseTo(16 / 9, 2);
		expect(cover!.y + cover!.height).toBeLessThanOrEqual(title!.y + 1);
	});
}
