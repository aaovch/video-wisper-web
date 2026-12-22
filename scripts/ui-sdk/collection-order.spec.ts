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
		const showFilters = async () => {
			const toggle = page.locator('.library-toggle');
			if (width === 390 && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
		};
		await expect(page.locator('.catalog-grid a.collection').first()).toBeVisible();
		await showFilters();
		const required = page.getByRole('radio', { name: 'Требуют ключа', exact: true });
		await required.click();
		await expect(required).toBeChecked();
		const guest = await order(page);
		expect(guest.every(c => c.tier > 0)).toBe(true);
		expect(guest.find(c => c.slug === 'petr-vasilev')?.tier).toBe(1);
		expect(guest.some(c => c.tier === 2)).toBe(true);
		if (width === 390) {
			await page.getByRole('button', { name: 'Ещё', exact: true }).click();
			await page.getByRole('menuitem', { name: 'Ввести ключ доступа' }).click();
		} else await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
		await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
		await expect(page).toHaveURL(url => url.pathname === '/reports/metodichka/');
		await expect(page.locator('#recording-video')).toBeVisible();
		await page.goto('/?catalog=records&filter.collections=petr-vasilev');
		await page.locator('.library-filters').waitFor();
		await showFilters();
		const unlockedRecord = page.locator('.all-entries a[id="entry-metodichka"]');
		await expect(required).toBeChecked();
		await expect(page.locator('.record-link').first()).toBeVisible();
		await expect(unlockedRecord).toHaveCount(0);
		await page.getByRole('radio', { name: 'Доступные мне', exact: true }).click();
		await expect(unlockedRecord).toBeVisible();
		await page.getByRole('radio', { name: 'Любой доступ', exact: true }).click();
		await expect(unlockedRecord).toHaveCount(1);
		await expect(page.locator('.record-row').filter({ has: unlockedRecord }).locator('.row-key')).toHaveCount(0);
		await expect(page.locator('.row-key').first()).toBeVisible();
		await page.goto('/');
		await page.locator('.library-filters').waitFor();
		await showFilters();
		await page.getByRole('radio', { name: 'Доступные мне', exact: true }).click();
		const unlocked = await order(page);
		expect(unlocked.every(c => c.tier < 2)).toBe(true);
		expect(unlocked.find(c => c.slug === 'petr-vasilev')?.tier).toBe(1);
		await expect(page.locator('.catalog-grid a[href^="/collections/petr-vasilev/"] .access-caption')).toHaveText('Доступно 2 из 18');
		await page.reload();
		expect(await order(page)).toEqual(unlocked);
	});
}
