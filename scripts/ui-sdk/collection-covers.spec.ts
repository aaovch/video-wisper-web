import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('catalog and collection pages share covers and recover when a poster is missing', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const camp = page.locator('a.collection[href="/collections/almaty-2026/"]');
	const cover = camp.locator('img');
	await cover.scrollIntoViewIfNeeded();
	await expect.poll(() => cover.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
	const src = await cover.getAttribute('src');
	await expect(page.locator('a.collection[href="/collections/ii-i-hema/"] img')).toHaveCount(1);
	await camp.click();
	await expect(page.locator('.hero img')).toHaveAttribute('src', src!);
	await expect(page.locator('a.entry img')).toHaveCount(13);
	await page.route('https://img.youtube.com/**', route => route.fulfill({
		path: resolve('src/lib/assets/catalog-covers/almaty-2026.jpg'), contentType: 'image/jpeg'
	}));
	await page.route('**/*almaty-2026*.jpg', route => route.abort());
	await page.reload();
	await expect(page.locator('.hero h1')).toBeVisible();
	await expect(page.locator('.hero img')).not.toHaveAttribute('src', src!);
	await expect.poll(() => page.locator('.hero img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
