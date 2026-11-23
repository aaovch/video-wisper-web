import { expect, test, type Page } from '@playwright/test';

async function order(page: Page) {
	const cards = page.locator('.catalog-grid a.collection');
	await expect(cards.first()).toBeVisible();
	return cards.evaluateAll(elements => elements.map(card => {
		const caption = card.querySelector('.access-caption')?.textContent?.trim() ?? '';
		return {
			slug: (card as HTMLAnchorElement).pathname.split('/')[2],
			tier: caption.startsWith('Открыто ') ? 1 : caption ? 2 : 0
		};
	}));
}

for (const width of [390, 1440]) {
	test(`collections follow the reader's current access at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/?sort=access');
		const guest = await order(page);
		expect(guest[0].slug).toBe('almaty-2026');
		expect(guest.map(c => c.tier)).toEqual(guest.map(c => c.tier).sort());
		expect(guest.find(c => c.slug === 'petr-vasilev')?.tier).toBe(1);
		const theory = 'hema-theory';
		expect(guest.find(c => c.slug === theory)?.tier).toBe(2);

		await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
		await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
		await expect(page).toHaveURL(/\/collections\/hema-theory\//);
		await page.goto('/?sort=access');
		const unlocked = await order(page);
		expect(unlocked.map(c => c.tier)).toEqual(unlocked.map(c => c.tier).sort());
		expect(unlocked.find(c => c.slug === theory)?.tier).toBe(0);
		expect(unlocked.findIndex(c => c.slug === theory)).toBeLessThan(guest.findIndex(c => c.slug === theory));
		console.log(width, 'hema-theory rank', guest.findIndex(c => c.slug === theory) + 1, '->', unlocked.findIndex(c => c.slug === theory) + 1);
		await page.reload();
		expect(await order(page)).toEqual(unlocked);
	});
}
