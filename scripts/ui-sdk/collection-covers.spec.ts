import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('catalog and collection pages share covers and recover when a poster is missing', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route('https://img.youtube.com/**', route => route.fulfill({
		path: resolve('src/lib/assets/catalog-covers/almaty-2026.jpg'), contentType: 'image/jpeg'
	}));
	await page.goto('/');
	const camp = page.locator('a.collection[href^="/collections/almaty-2026/"]');
	const cover = camp.locator('img');
	await cover.scrollIntoViewIfNeeded();
	await expect.poll(() => cover.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
	const src = await cover.getAttribute('src');
	await expect(page.locator('a.collection[href^="/collections/ovchinnikov-lectures/"] img')).toHaveCount(1);
	await camp.click();
	await expect(page.locator('.heading-copy img.collection-cover')).toHaveAttribute('src', src!);
	await expect(page.locator('a.lesson')).toHaveCount(13);
	// The protected video has no public still. Never request its poster as a guest.
	await expect(page.locator('a.lesson[href*="/reports/longsword-a/"] .lesson-preview svg')).toBeVisible();
	await expect(page.locator('a.lesson img')).toHaveCount(12);
	await page.route('**/*almaty-2026*.jpg', route => route.abort());
	await page.reload();
	await expect(page.locator('.heading-copy h1')).toBeVisible();
	await expect(page.locator('.heading-copy img.collection-cover')).not.toHaveAttribute('src', src!);
	await expect.poll(() => page.locator('.heading-copy img.collection-cover').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
