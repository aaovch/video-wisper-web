import { test, expect } from '@playwright/test';

test('collection search restores the section, expanded results and originating link', async ({ page }) => {
	await page.goto('/collections/ovchinnikov-lectures/');
	const region = page.getByRole('region', { name: 'Поиск по коллекции' });
	const lessons = page.locator('.index a.lesson');
	await expect(lessons.first()).toBeVisible();
	const total = await lessons.count();
	await page.locator('.library-filters [data-group=sections]').click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('checkbox', { name: /Тренерство/ }).check();
	await dialog.getByRole('button', { name: 'Готово' }).click();
	await expect(page.locator('.subcollection-heading h2')).toHaveText(['Тренерство, клуб и здоровье']);
	const filtered = await lessons.count();
	expect(filtered).toBeGreaterThan(0);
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
	const cards = page.locator('.index a.lesson');
	await expect(cards.nth(1)).toBeVisible();
	const total = await cards.count();
	await page.locator('.library-toggle').click();
	await page.getByRole('radio', { name: 'Доступные мне' }).click();
	await expect(cards).toHaveCount(1);
	await page.reload();
	await expect(cards).toHaveCount(1);
	await expect(cards.first()).toHaveAttribute('href', /ii-dlya-analiza-hema-boev/);
	await page.locator('.library-toggle').click();
	await page.getByRole('radio', { name: 'Любой доступ' }).click();
	await expect(cards).toHaveCount(total);
});

test('a mobile reader can remove a section filter while its menu is closed', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/collections/petr-vasilev/');
	const region = page.getByRole('region', { name: 'Поиск по коллекции' });
	const cards = page.getByRole('list', { name: 'Записи подколлекции' }).locator('a.lesson');
	await expect(cards.nth(1)).toBeVisible();
	const total = await cards.count();
	const second = await cards.nth(1).locator('.lesson-title').boundingBox();
	expect(second!.y + second!.height).toBeLessThan(844);
	const rail = page.getByRole('complementary', { name: 'Фильтры' });
	const filters = rail.locator('button[aria-controls][aria-expanded]').first();
	await filters.click();
	await rail.getByRole('button', { name: 'Раздел', exact: true }).click();
	await page.getByRole('dialog').getByRole('checkbox', { name: 'Отдельные семинары' }).check();
	await page.getByRole('dialog').getByRole('button', { name: 'Готово' }).click();
	await filters.click();
	await expect(rail.getByRole('button', { name: 'Раздел', exact: true })).toBeHidden();
	expect(await cards.count()).toBeLessThan(total);
	await region.getByRole('button', { name: 'Убрать фильтр Отдельные семинары' }).click();
	await expect(cards).toHaveCount(total);
	await expect(filters).toBeFocused();
});

for (const width of [390, 1440]) {
	test(`collection retains query, section, weapon, author and ordered lists after reading at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 860 });
		await page.goto('/collections/noname/?access=all');
		const input = page.getByRole('searchbox', { name: 'Поиск по коллекции' });
		await input.fill('сабля');
		const rail = page.locator('.library-filters');
		const toggle = rail.locator('.library-toggle');
		if (width === 390) await toggle.click();
		const dialog = page.getByRole('dialog');
		const choices = [
			{ group: 'sections', first: 'Меч Пети', second: 'Сабля Саши' },
			{ group: 'weapons', first: 'Длинный меч', second: 'Сабля' },
			{ group: 'authors', first: 'Пётр Васильев', second: 'Александр Овчинников' }
		];
		for (const { group, first } of choices) {
			await rail.locator('button[data-group=' + group + ']').click();
			await dialog.getByRole('checkbox', { name: first, exact: true }).click();
			await dialog.getByRole('button', { name: 'Готово' }).click();
		}
		const lessons = page.locator('.index a.lesson');
		await expect(lessons).toHaveCount(6);
		for (const { group, first, second } of choices) {
			await rail.locator('button[data-group=' + group + ']').click();
			await dialog.getByRole('checkbox', { name: second, exact: true }).click();
			await dialog.getByRole('checkbox', { name: first, exact: true }).click();
			await dialog.getByRole('button', { name: 'Готово' }).click();
			await expect(input).toHaveValue('сабля');
		}
		if (width === 390) await toggle.click();
		const hits = page.locator('#report-search ol:not([inert]) a[data-action=title]');
		await expect(lessons).toHaveCount(5);
		await expect(hits).toHaveCount(5);
		const snapshot = (links: typeof hits) => links.evaluateAll(nodes => nodes.map(node => [
			(node as HTMLAnchorElement).pathname, node.textContent?.trim()
		]));
		const materials = await snapshot(lessons);
		const ranked = await snapshot(hits);
		expect(new Set(ranked.map(([path]) => path))).toEqual(new Set(materials.map(([path]) => path)));
		const query = new URL(page.url()).search;
		for (const { group, second } of choices) expect(new URLSearchParams(query).getAll('filter.' + group)).toEqual([second]);
		for (const entry of [hits, lessons]) {
			for (const back of ['link', 'browser']) {
				await entry.nth(2).click();
				await expect(page).toHaveURL(url => url.pathname.startsWith('/reports/'));
				if (back === 'link') {
					await page.reload();
					await page.locator('.report-head .breadcrumbs').getByRole('link', { name: 'NoName, фехтовальный лагерь 2026', exact: true }).click();
				} else await page.goBack();
				await expect(input).toHaveValue('сабля');
				await expect(page).toHaveURL(url => url.pathname === '/collections/noname/' && url.search === query);
				await expect.poll(() => snapshot(lessons)).toEqual(materials);
				await expect.poll(() => snapshot(hits)).toEqual(ranked);
				if (width === 390 && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
				for (const { group, first, second } of choices) {
					await rail.locator('button[data-group=' + group + ']').click();
					await expect(dialog.getByRole('checkbox', { name: second, exact: true })).toBeChecked();
					await expect(dialog.getByRole('checkbox', { name: first, exact: true })).not.toBeChecked();
					await dialog.getByRole('button', { name: 'Готово' }).click();
				}
				if (width === 390) await toggle.click();
			}
		}
	});
}

test('exact synopsis lookup respects the collection, search zone and title', async ({ page }) => {
	const query = 'Вакцина от ударов по рукам';
	const read = page.getByRole('link', { name: 'Читать пересказ · ' + query });
	for (const scope of ['view=chapters', 'filter.collections=ii-i-hema']) {
		await page.goto('/?access=full&' + scope + '&q=' + encodeURIComponent(query));
		await expect(page.locator('#archive-search-results')).toHaveAttribute('aria-busy', 'false');
		await expect(read).toHaveCount(0);
	}
	await page.goto('/collections/petr-vasilev/?access=full&q=' + encodeURIComponent(query.toUpperCase() + '!'));
	await expect(read).toBeVisible();
	await page.goto('/?access=full&q=' + encodeURIComponent('Вакцина'));
	await expect(page.locator('#archive-search-results')).toHaveAttribute('aria-busy', 'false');
	await expect(read).toHaveCount(0);
});
