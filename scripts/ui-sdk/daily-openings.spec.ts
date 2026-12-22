import { expect, test } from '@playwright/test';

test('a date opens its filtered recording counts and returns focus on close', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.route('**/api/statistics', route => route.fulfill({ json: {
		version: 1, timezone: 'Asia/Qyzylorda', generatedAt: '2026-11-26T06:00:00Z',
		startDate: '2026-11-01', endDate: '2026-11-26',
		rows: [
			{ slug: 'sablya-8', visits: 7, daily: [{ day: '2026-11-24', visits: 6 }, { day: '2026-11-26', visits: 1 }] },
			{ slug: 'longsword-a', visits: 3, daily: [{ day: '2026-11-26', visits: 3 }] }
		]
	} }));
	await page.goto('/stats/');
	const button = page.getByRole('button', { name: '26.11.2026 · Открытий: 4' });
	await expect(button).toBeInViewport();
	await expect(page.locator('.scroll-hint')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await button.press('Enter');
	const panel = page.getByRole('dialog', { name: 'Открытия за 26.11.2026' });
	await expect(panel).toBeVisible();
	const records = panel.getByRole('row').filter({ has: page.getByRole('link') });
	await expect(records).toHaveCount(2);
	await expect(records.nth(0).getByRole('link')).toHaveAttribute('href', '/reports/longsword-a/');
	await expect(records.nth(0).getByRole('cell').last()).toHaveText('3');
	await expect(records.nth(1).getByRole('cell').last()).toHaveText('1');
	await page.keyboard.press('Escape');
	await expect(button).toBeFocused();

	await page.getByRole('button', { name: '25.11.2026 · Открытий: 0' }).click();
	await expect(page.getByRole('dialog')).toContainText('За этот день открытий нет.');
	await page.getByRole('button', { name: 'Закрыть', exact: true }).click();
	await page.getByPlaceholder('Найти запись').fill('Longsword A');
	await page.getByRole('button', { name: '26.11.2026 · Открытий: 3' }).click();
	await expect(panel.getByRole('link')).toHaveCount(1);
	await panel.getByRole('link', { name: 'Longsword A' }).click();
	await expect(page).toHaveURL(/\/reports\/longsword-a\//);
});
