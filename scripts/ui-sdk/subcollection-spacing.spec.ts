import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
	test(`one rule between subcollections at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/collections/almaty-2026/?access=all');
		const sections = page.locator('.index > .report-section[id]');
		await expect(sections.nth(1)).toBeVisible();
		for (const [index, section] of (await sections.all()).entries()) {
			await expect(section).toHaveCSS('border-top-width', index ? '1px' : '0px');
			const heading = section.locator(':scope > :is(.section-title, .subcollection)');
			await expect(heading).toHaveCSS('border-top-width', '0px');
			await expect(heading).toHaveCSS('border-bottom-width', '0px');
			const rows = section.locator('.in-collection, .lessons li');
			expect(await rows.count()).toBeGreaterThan(0);
			for (const row of await rows.all()) {
				await expect(row).toHaveCSS('border-top-width', '0px');
				await expect(row).toHaveCSS('border-bottom-width', '0px');
			}
		}
	});
}
