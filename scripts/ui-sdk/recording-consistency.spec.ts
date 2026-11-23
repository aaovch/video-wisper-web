import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
	test(`recording navigation, overview and access at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/reports/hema-english-snaryazhenie/?from=hema-english');
		await expect(page.locator('.breadcrumbs a[href="/collections/hema-english/"]')).toBeVisible();
		await expect(page.locator('#overview-title')).toHaveCount(1);
		if (width === 390) {
			const overview = await page.locator('.overview').boundingBox();
			const player = await page.locator('#recording-video').boundingBox();
			expect(overview!.y + overview!.height).toBeLessThanOrEqual(player!.y);
		}
		await page.goto('/reports/gruppa-a-1-vvodnaya/?from=petr-vasilev');
		const key = page.locator('#recording-access input');
		await expect(key).toBeInViewport();
		await expect(page.locator('#recording-access button[type="submit"]')).toBeInViewport();
		await key.fill('invalid-test-key');
		await key.press('Enter');
		await expect(page.locator('#recording-access [role="alert"]')).toBeVisible();
	});
}
