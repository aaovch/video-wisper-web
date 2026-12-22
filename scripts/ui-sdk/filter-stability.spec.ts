import { expect, test } from '@playwright/test';

// Exercise the change from a scrolling catalog to a single card with classic scrollbars.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

for (const [width, height, offset] of [[1366, 840, 0], [1920, 960, 0], [1366, 960, 108], [390, 844, 0]]) {
	test(`collection choices stay under the pointer at ${width}×${height}, scroll ${offset}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await page.goto('/');
		const rail = page.locator('.library-filters');
		if (width === 390) await rail.locator('.library-toggle').click();
		const trigger = rail.locator('[data-group=collections]');
		await expect(trigger).toBeVisible();
		await page.evaluate(async y => {
			await document.fonts.ready;
			window.scrollTo({ top: y, behavior: 'instant' });
		}, offset);
		await trigger.click();
		const menu = page.locator('.filter-menu');
		const option = menu.getByRole('checkbox', { name: 'Асламов Николай' });
		await expect(option).toBeInViewport();
		const positions = async () => {
			await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
			return {
				scroll: await page.evaluate(() => scrollY),
				trigger: await trigger.boundingBox(),
				menu: await menu.boundingBox(),
				option: await option.boundingBox(),
				search: await page.locator('.search-field').boundingBox(),
				grid: (await page.locator('.catalog-grid').boundingBox())?.y
			};
		};
		const before = await positions();
		expect(before.scroll).toBe(offset);
		await option.click();
		await expect(page.locator('.library-count')).toHaveText('1 коллекция');
		await expect(option).toBeChecked();
		expect(await positions()).toEqual(before);
		await menu.getByRole('button', { name: 'Готово' }).click();
		await expect(trigger).toBeFocused();
		expect(await trigger.boundingBox()).toEqual(before.trigger);
		await trigger.click();
		await expect(option).toBeChecked();
		await option.click();
		await expect(option).not.toBeChecked();
		await expect(page.locator('.catalog-sort')).toBeVisible();
		expect(await positions()).toEqual(before);
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
	});
}

test('choosing a weapon leaves the other filter buttons in place', async ({ page }) => {
	await page.goto('/');
	const groups = page.locator('.library-filters .category');
	await page.locator('[data-group=weapons]').click();
	const positions = () => groups.evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().top));
	const before = await positions();
	await page.getByRole('checkbox', { name: 'Сабля', exact: true }).click();
	await page.getByRole('button', { name: 'Готово' }).click();
	await expect(page.getByRole('button', { name: 'Убрать фильтр Сабля' })).toBeVisible();
	expect(await positions()).toEqual(before);
});
