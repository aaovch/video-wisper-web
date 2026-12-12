import { expect, test } from '@playwright/test';

test('server supplies catalog styles with the generated shell', async ({ request }) => {
	const response = await request.get('/');
	expect(response.ok()).toBe(true);
	expect(await response.text()).toContain('<style id="catalog-layout">');
});

for (const width of [390, 1440]) {
	test(`catalog columns and covers at ${width}px`, async ({ page }) => {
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
		if (width === 1440) {
			// Wide screens: a full-width 16:9 cover above the title.
			expect(cover!.width).toBeCloseTo(bounds!.width, 0);
			expect(cover!.width / cover!.height).toBeCloseTo(16 / 9, 2);
			expect(cover!.y + cover!.height).toBeLessThanOrEqual(title!.y + 1);
		} else {
			// Phones: a compact row with a small square cover beside the title.
			expect(cover!.width).toBeLessThan(bounds!.width / 3);
			expect(cover!.width / cover!.height).toBeCloseTo(1, 1);
			expect(cover!.x + cover!.width).toBeLessThanOrEqual(title!.x);
			expect(bounds!.height).toBeLessThan(260);
		}
	});
}
