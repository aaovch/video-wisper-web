import { expect, test } from '@playwright/test';

for (const width of [320, 390, 640, 768, 1280]) {
	test(`archive header follows reading order at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/');
		const header = page.getByRole('banner').first();
		const controls = header.locator('a:visible, button:visible');
		const submit = header.getByRole('link', { name: 'Добавить видео' });
		await expect(submit).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		const bounds = await controls.evaluateAll(elements => elements.map(element => {
			const { x, y, right, bottom } = element.getBoundingClientRect();
			return { x, y, right, bottom };
		}));
		expect(bounds).toHaveLength(6);
		for (const [i, box] of bounds.entries()) {
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.right).toBeLessThanOrEqual(width);
			for (const earlier of bounds.slice(0, i)) {
				expect(earlier.right <= box.x || earlier.bottom <= box.y).toBe(true);
			}
		}
		if ([390, 640].includes(width)) await header.screenshot({ path: testInfo.outputPath('header.png') });
		await page.getByRole('link', { name: 'К содержимому' }).focus();
		for (const control of await controls.all()) {
			await page.keyboard.press('Tab');
			await expect(control).toBeFocused();
		}
		const key = header.getByRole('button', { name: 'Ввести ключ' });
		await key.press('Enter');
		await expect(page.getByRole('dialog').getByRole('textbox')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(key).toBeFocused();

		await page.evaluate(() => window.scrollBy(0, innerHeight));
		await expect(header).not.toBeInViewport();
		await expect(header.getByRole('button', { name: 'Тёмная тема' })).not.toBeInViewport();
		await submit.click({ position: { x: (await submit.boundingBox())!.width - 5, y: 22 } });
		await expect(page).toHaveURL(/\/submit\/$/);
		await expect(page.getByRole('heading', { name: 'Добавить видео' })).toBeVisible();
		await expect(submit).toHaveAttribute('aria-current', 'page');
		await expect(page.getByRole('link', { name: 'На главную' })).toHaveCount(0);
		await expect(header.getByText('Мои видео')).toHaveCount(0);
		await expect(key).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		const formBounds = await controls.evaluateAll(elements => elements.map(element => {
			const { x, y, right, bottom } = element.getBoundingClientRect();
			return { x, y, right, bottom };
		}));
		expect(formBounds).toHaveLength(bounds.length);
		for (const [i, box] of formBounds.entries()) {
			expect(Math.abs(box.x - bounds[i].x), 'same horizontal position as catalog').toBeLessThan(3);
			expect(Math.abs(box.y - bounds[i].y), 'same vertical position as catalog').toBeLessThan(2);
			expect(box.right).toBeLessThanOrEqual(width);
			for (const previous of formBounds.slice(0, i)) {
				expect(previous.right <= box.x || previous.bottom <= box.y).toBe(true);
			}
		}
		if ([390, 640].includes(width)) await header.screenshot({ path: testInfo.outputPath('submission-header.png') });
		await page.getByRole('link', { name: 'К содержимому' }).focus();
		for (const control of await controls.all()) {
			await page.keyboard.press('Tab');
			await expect(control).toBeFocused();
		}
		const myVideos = page.getByRole('main').getByRole('link', { name: 'Мои видео', exact: true });
		await page.keyboard.press('Tab');
		await expect(myVideos).toBeFocused();
		await myVideos.press('Enter');
		await expect(page.locator('#my-videos')).toBeInViewport();
		await expect(page.locator('#my-videos')).toBeFocused();
		expect(await header.evaluate(el => el.getBoundingClientRect().top + window.scrollY)).toBeCloseTo(0);
		await expect(header.getByRole('link', { name: 'Записи' })).toHaveAttribute('href', '/?catalog=records');
	});
}

test('checking an archive key preserves the submission draft', async ({ page }) => {
	await page.goto('/submit/');
	const draft = page.locator('input[name=url]');
	await draft.fill('https://youtu.be/abcdefghijk');
	const key = page.getByRole('button', { name: 'Ввести ключ' });
	await key.click();
	const field = page.getByLabel('Ключ доступа', { exact: true });
	await expect(field).toBeFocused();
	await field.fill('unknown-test-key');
	await field.press('Enter');
	await expect(page.getByRole('alert')).toContainText('Ключ не подошёл');
	await page.keyboard.press('Escape');
	await expect(key).toBeFocused();
	await key.click();
	await expect(field).toHaveValue('');
	await field.fill('sdk-test');
	await field.press('Enter');
	await expect(page.getByRole('status')).toHaveText('Доступ к материалам открыт.');
	await expect(draft).toHaveValue('https://youtu.be/abcdefghijk');
});

for (const width of [390, 640, 1280]) {
	test(`the active reading or search controls remain available at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 600 });
		await page.goto('/?q=внимание');
		await expect(page.getByRole('heading', { name: 'Результаты' })).toBeVisible();
		await expect(page.getByRole('link', { name: /^Смотреть с/ }).first()).toBeVisible();
		await page.evaluate(() => window.scrollBy(0, innerHeight));
		await expect(page.locator('.masthead')).not.toBeInViewport();
		await expect(page.getByRole('searchbox', { name: 'Поиск по архиву' })).toBeInViewport();

		await page.goto('/reports/kak-my-vosprinimaem-mir/');
		const chapters = page.getByRole('heading', { name: 'Главы', exact: true });
		await chapters.scrollIntoViewIfNeeded();
		await page.evaluate(() => window.scrollBy(0, innerHeight));
		await expect(page.locator('.masthead')).not.toBeInViewport();
		await expect(page.locator(width < 961 ? '.chapter-jump' : '.rail')).toBeInViewport();
	});
}
