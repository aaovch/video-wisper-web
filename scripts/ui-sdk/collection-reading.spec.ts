import { test, expect } from '@playwright/test';

test('collection search restores the section, expanded results and originating link', async ({ page }) => {
	await page.goto('/collections/ovchinnikov-lectures/');
	const region = page.getByRole('region', { name: 'Поиск по коллекции' });
	const total = await page.locator('a.entry').count();
	await region.getByRole('button', { name: 'Раздел', exact: true }).click();
	await region.getByRole('checkbox', { name: /Тренерство/ }).check();
	await region.getByRole('button', { name: 'Готово' }).click();
	const filtered = await page.locator('a.entry').count();
	expect(filtered).toBeLessThan(total);
	const status = 'Показано ' + filtered + ' из ' + total + ' записей';
	await expect(region.locator('.card-status')).toHaveText(status);
	await region.getByRole('searchbox').fill('тренер');
	await region.getByRole('button', { name: /Показать/ }).click();
	const source = region.locator('.results h3 a[data-action="title"]').nth(5);
	const destination = new URL(await source.getAttribute('href') ?? '', page.url());
	await source.click();
	await page.waitForURL(url => url.pathname === destination.pathname);
	await page.getByRole('link', { name: 'К результатам коллекции' }).first().click();
	await expect(region.getByRole('searchbox')).toHaveValue('тренер');
	await expect(region.locator('.card-status')).toHaveText(status);
	await expect(region.getByRole('button', { name: /Свернуть/ })).toBeVisible();
	await expect(page.locator('main .results a:focus')).toHaveAttribute('href', destination.pathname + destination.search + destination.hash);
});

test('a guest can show the fully accessible recording and reset the collection', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/collections/petr-vasilev/');
	const cards = page.locator('a.entry');
	await expect(cards).toHaveCount(17);
	await page.getByRole('button', { name: 'Только открытые (1)' }).click();
	await expect(cards).toHaveCount(1);
	await page.reload();
	await expect(cards).toHaveCount(1);
	await expect(cards.first()).toHaveAttribute('href', /ii-dlya-analiza-hema-boev/);
	await page.getByRole('button', { name: 'Только открытые (1)' }).click();
	await expect(cards).toHaveCount(17);
});

test('a mobile reader can remove a section filter while its menu is closed', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/collections/petr-vasilev/');
	const region = page.getByRole('region', { name: 'Поиск по коллекции' });
	const cards = page.locator('a.entry');
	await expect(cards).toHaveCount(17);
	const second = await cards.nth(1).getByRole('heading').boundingBox();
	expect(second!.y + second!.height).toBeLessThan(844);
	const filters = region.getByRole('button', { name: /^Фильтры/ });
	await filters.click();
	await region.getByRole('button', { name: 'Раздел', exact: true }).click();
	await region.getByRole('checkbox', { name: /Отдельные семинары/ }).check();
	await region.getByRole('button', { name: 'Готово' }).click();
	await filters.click();
	await expect(region.getByRole('button', { name: 'Раздел', exact: true })).toBeHidden();
	expect(await cards.count()).toBeLessThan(17);
	await region.getByRole('button', { name: /Убрать фильтр Отдельные семинары/ }).click();
	await expect(cards).toHaveCount(17);
	await expect(filters).toBeFocused();
});
