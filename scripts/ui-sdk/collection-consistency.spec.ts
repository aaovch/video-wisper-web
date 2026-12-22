import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
	test(`collection access is visible on the preview and card headings lead at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/collections/petr-vasilev/?access=locked&collectionSort=popular');
		await expect(page.locator('.collection-heading form')).toHaveCount(0);
		const card = page.locator('li').filter({ has: page.locator('.record-key') }).first();
		const field = card.locator('.record-key input');
		await expect(page.locator('.record-key input:visible')).toHaveCount(0);
		const disclosure = card.locator('.key-disclosure > summary');
		await expect(disclosure).toHaveAccessibleDescription(await card.locator('h3').innerText());
		await disclosure.press('Enter');
		await expect(page.locator('.record-key input:visible')).toHaveCount(1);
		await expect(field).toHaveAccessibleName('Ключ доступа');
		await expect(field).toHaveAccessibleDescription(await card.locator('h3').innerText());
		await field.fill('invalid-test-key');
		await field.press('Enter');
		await expect(card.getByRole('alert')).toBeVisible();
		await disclosure.press('Space');
		await expect(field).toBeHidden();
		await expect(disclosure).toBeFocused();
		await expect(page.locator('a.entry').first().locator(':scope > h3')).toBeVisible();
		if (width === 390) await page.locator('.library-toggle').click();
		await page.getByRole('radio', { name: 'Доступные мне', exact: true }).click();
		await expect(page.locator('a.entry')).toHaveCount(1);
		await expect(page.locator('.record-key')).toHaveCount(0);
	});
}

test('a collapsed recording key form unlocks its own recording', async ({ page }) => {
	await page.goto('/collections/petr-vasilev/?access=locked&collectionSort=popular');
	const form = page.locator('#entry-metodichka .record-key');
	await form.locator('.key-disclosure > summary').click();
	await form.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
	await form.getByRole('button', { name: 'Открыть', exact: true }).click();
	await expect(page).toHaveURL(/\/reports\/metodichka\//);
	await expect(page.locator('#recording-video')).toBeVisible();
});

test('помощь по ключу учитывает страницу, с которой открыли диалог', async ({ page }) => {
	for (const path of ['/collections/usoltsev-dmitriy/', '/reports/vysokaya-tertsiya-sablya-usoltsev/']) {
		await page.goto(path);
		await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('button', { name: 'Как получить ключ?' }).click();
		await expect(dialog.getByRole('link', { name: 'Написать Дмитрию Усольцеву за паролем' })).toHaveAttribute('href', 'https://vk.ru/fencing_teacher');
		await expect(dialog.getByRole('link')).toHaveCount(1);
	}
	await page.goto('/collections/petr-vasilev/');
	await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Как получить ключ?' }).click();
	await expect(dialog.getByRole('link', { name: /Васильев/ }).first()).toBeVisible();
	await expect(dialog.getByRole('link', { name: /Асламов/ })).toHaveCount(0);
});
