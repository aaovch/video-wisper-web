import { expect, test, type Page } from '@playwright/test';

async function order(page: Page) {
	const cards = page.locator('.catalog-grid a.collection');
	await expect(cards.first()).toBeVisible();
	return cards.evaluateAll(elements => elements.map(card => {
		const caption = card.querySelector('.access-caption')?.textContent?.trim() ?? '';
		return {
			slug: (card as HTMLAnchorElement).pathname.split('/')[2],
			tier: / из \d+/.test(caption) ? 1 : caption ? 2 : 0
		};
	}));
}

for (const width of [390, 1440]) {
	test(`collections follow the reader's current access at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/');
		await expect(page.locator('.catalog-grid a[href="/collections/hema-theory/"]')).toHaveCount(0);
		await page.getByRole('radio', { name: 'Нужен ключ', exact: true }).click();
		const guest = await order(page);
		expect(guest.every(c => c.tier > 0)).toBe(true);
		expect(guest.find(c => c.slug === 'petr-vasilev')?.tier).toBe(1);
		const theory = 'hema-theory';
		expect(guest.find(c => c.slug === theory)?.tier).toBe(2);

		await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
		await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
		await expect(page).toHaveURL(/\/collections\/hema-theory\//);
		await expect(page.locator('a.entry[href*="/reports/metodichka/"]')).toBeVisible();
		await page.goto('/?catalog=records&filter.collections=hema-theory');
		const unlockedRecord = page.locator('.all-entries a[id="entry-metodichka"]');
		await expect(page.getByRole('radio', { name: 'Нужен ключ', exact: true })).toBeChecked();
		await expect(unlockedRecord).toHaveCount(0);
		await page.getByRole('radio', { name: 'Доступные мне', exact: true }).click();
		await expect(unlockedRecord).toBeVisible();
		await page.getByRole('radio', { name: 'Все записи', exact: true }).click();
		await expect(unlockedRecord).toHaveCount(1);
		await expect(page.locator('.row-key')).toHaveCount(0);
		await page.goto('/');
		await page.getByRole('radio', { name: 'Доступные мне', exact: true }).click();
		const unlocked = await order(page);
		expect(unlocked.every(c => c.tier < 2)).toBe(true);
		expect(unlocked.find(c => c.slug === theory)?.tier).toBe(0);
		await page.reload();
		expect(await order(page)).toEqual(unlocked);
	});
}
