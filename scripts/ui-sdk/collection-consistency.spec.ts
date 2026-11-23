import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
	test(`collection access starts collapsed and card headings lead at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/collections/petr-vasilev/');
		const disclosure = page.locator('.key-disclosure');
		const field = disclosure.getByRole('textbox', { includeHidden: true });
		await expect(field).toBeHidden();
		await disclosure.locator('summary').focus();
		await page.keyboard.press('Enter');
		await expect(field).toBeVisible();
		await disclosure.locator('summary').click();
		await expect(field).toBeHidden();
		await expect(page.locator('a.entry').first().locator(':scope > h3')).toBeVisible();
		await page.getByRole('button', { name: 'Только открытые (1)' }).click();
		await expect(page.locator('a.entry')).toHaveCount(1);
	});
}
