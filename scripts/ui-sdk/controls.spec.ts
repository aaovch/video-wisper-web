import { test, expect } from '@playwright/test';

test('catalog search writes the full query and the selected view to the URL', async ({ page }) => {
	await page.goto('/');
	const input = page.getByRole('searchbox').first();
	await input.fill('биомеханика');
	await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('биомеханика');

	await page.getByRole('combobox', { name: 'Где искать' }).click();
	await page.getByRole('option', { name: 'Главы', exact: true }).click();
	await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('chapters');
	await input.fill('дистанция');
	const expand = page.locator('.show-all');
	await expand.click();
	await expect(expand).toHaveAttribute('aria-expanded', 'true');
	await expect.poll(() => new URL(page.url()).searchParams.get('results')).toBe('all');
	await expand.click();
	await expect(expand).toHaveAttribute('aria-expanded', 'false');
	await expect.poll(() => new URL(page.url()).searchParams.has('results')).toBe(false);
	const theme = page.getByRole('button', { name: 'Тёмная тема' });
	const before = await theme.getAttribute('aria-pressed');
	await theme.click();
	await expect(theme).toHaveAttribute('aria-pressed', String(before !== 'true'));
});

test('statistics period supports keyboard selection', async ({ page }) => {
	await page.goto('/stats/');
	const period = page.getByRole('combobox', { name: 'Период' });
	await period.click();
	await page.getByRole('option', { name: '7 дней' }).click();
	await expect(period).toContainText('7 дней');
	await period.press('Enter');
	await page.keyboard.press('Escape');
	await expect(period).toBeFocused();
});

test('recording disclosure, tabs and transcript dialog work with the keyboard', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
	const access = page.getByRole('dialog');
	await access.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
	await access.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
	await expect(page).toHaveURL(url => url.pathname === '/reports/metodichka/' && url.searchParams.get('from') === 'petr-vasilev');
	const opener = page.locator('.read-transcript').first();
	await opener.click();
	const reader = page.getByRole('dialog');
	await expect(reader).toBeVisible();
	await expect(reader.locator('.back')).toBeFocused();
	await page.setViewportSize({ width: 390, height: 844 });
	const toggle = reader.locator('.video-toggle');
	const player = reader.locator('.video-stage video');
	await expect(player).toBeVisible();
	const original = await player.elementHandle();
	await toggle.press('Space');
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(player).toBeHidden();
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(player).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(player).toBeHidden();
	await toggle.press('Enter');
	await expect(player).toBeVisible();
	expect(await player.evaluate((node, before) => node === before, original)).toBe(true);
	await page.keyboard.press('Escape');
	await expect(reader).toBeHidden();
	await expect(opener).toBeFocused();
	const disclosure = page.locator('.additional-summary');
	await disclosure.click();
	await expect(disclosure).toHaveAttribute('aria-expanded','true');
	const tabs = page.getByRole('tablist').last().getByRole('tab');
	await tabs.first().focus();
	if (await tabs.count() > 1) {
		await page.keyboard.press('End');
		await expect(tabs.last()).toBeFocused();
		await tabs.last().press('Enter');
	}
	await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
	await expect(page.getByRole('tabpanel').last()).toBeVisible();
});

test('настройка статистики повторяет загрузку и меняется после подтверждения сервера', async ({ page }) => {
	const endpoint = '**/api/statistics/preference*';
	await page.route(endpoint, route => route.fulfill({ status: 503 }), { times: 1 });
	await page.goto('/stats/');
	const settings = page.getByRole('button', { name: 'Правила и настройки учёта' });
	await settings.click();
	await page.getByRole('button', { name: 'Загрузить настройку' }).click();
	const toggle = page.getByRole('button', { name: 'Исключить мои посещения' });
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	await page.route(endpoint, route => route.fulfill({ status: 503 }), { times: 1 });
	await toggle.press('Space');
	await expect(page.getByRole('alert')).toContainText('Не удалось обновить настройку');
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	await toggle.press('Enter');
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await page.reload();
	await settings.click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});


test('оболочка применяет системную тему до гидратации при недоступном хранилище', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.addInitScript(() => {
		Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable'); } });
	});
	await page.route('**/_app/**/*.js', route => route.abort());
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('html')).toHaveClass(/\bjs\b/);
});

for (const width of [320, 390, 1440]) {
	test(`archive search keeps ranked links and restores the selected nested link at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/?q=' + encodeURIComponent('статистика'));
		const input = page.getByRole('searchbox', { name: 'Поиск по архиву' });
		const list = page.locator('.result-list');
		const leading = list.locator(':scope > li.archive-row h3 a');
		await expect(leading.nth(2)).toBeVisible();
		await input.press('Enter');
		await expect(page.locator('.search-results-heading h2')).toBeFocused();
		await input.press('ArrowDown');
		await expect(leading.first()).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(leading.nth(1)).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(input).toBeFocused();

		if (width === 390) {
			const trigger = page.locator('.library-toggle');
			await trigger.click();
			await expect(page.getByRole('button', { name: 'Автор', exact: true })).toBeVisible();
			await trigger.click();
		}
		await page.getByRole('button', { name: /Показать ещё/ }).click();
		await expect(page).toHaveURL(/results=all/);
		await expect(page.locator('.results')).toHaveAttribute('aria-busy', 'false');
		await expect(page.getByText('Ищем также в расшифровках…', { exact: true })).toBeHidden();
		const details = list.locator('details').first();
		await details.locator('summary').click();
		await expect(list.locator('li:not(.locked) a[data-action="read"]')).toHaveCount(0);
		const link = details.locator('a[data-action="title"]').first();
		const href = await link.getAttribute('href');
		expect(href).toBeTruthy();
		await link.press('Enter');
		await expect(page).toHaveURL(/\/reports\//);
		await page.getByRole('link', { name: 'К результатам поиска', exact: true }).first().click();
		await expect(page).toHaveURL(/results=all/);
		await expect(input).toHaveValue('статистика');
		await expect(link).toHaveAttribute('href', href!);
		await expect(link).toBeVisible();
		await expect(link).toBeFocused();
	});
}

test('mobile search scope stays visible and can be cleared with the filters closed', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/?q=прогресс');
	const filters = page.getByRole('button', { name: 'Фильтры' });
	await filters.click();
	const scope = page.getByRole('combobox', { name: 'Где искать' });
	await scope.click();
	await page.getByRole('option', { name: 'Главы', exact: true }).click();
	await expect(scope).toContainText('Главы');
	await filters.click();
	await page.getByRole('button', { name: 'Сбросить область поиска: Главы' }).click();
	await expect.poll(() => new URL(page.url()).searchParams.has('view')).toBe(false);
	await expect(page.getByRole('searchbox')).toBeFocused();
});

for (const width of [320, 390, 1440]) {
	test(`global search shares filtered results between catalog links at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/?filter.collections=usoltsev-dmitriy&q=дистанция');
		const nav = page.getByRole('navigation', { name: 'Навигация по архиву' });
		const input = page.getByRole('searchbox', { name: 'Поиск по архиву' });
		const rows = page.locator('.result-list > li.archive-row h3 a');
		await expect(rows.first()).toBeVisible();
		await expect(page.getByText('Ищем также в расшифровках…', { exact: true })).toBeHidden();
		const titles = (await rows.allTextContents()).slice(0, 3);
		await nav.getByRole('link', { name: 'Записи', exact: true }).click();
		await expect(nav.getByRole('link', { name: 'Записи', exact: true })).toHaveAttribute('aria-current', 'page');
		await expect(input).toHaveValue('дистанция');
		await expect(rows.first()).toBeVisible();
		expect((await rows.allTextContents()).slice(0, 3)).toEqual(titles);
		const origin = new URL(page.url()).search;
		expect(new URLSearchParams(origin).get('filter.collections')).toBe('usoltsev-dmitriy');
		await rows.first().click();
		await page.getByRole('link', { name: 'К результатам поиска', exact: true }).first().click();
		await expect(page).toHaveURL(url => url.search === origin);
		await expect(rows.first()).toBeFocused();
		await expect(rows.first()).toBeInViewport();
		await input.fill('');
		await expect(page.locator('.all-entries a').first()).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	});
}

test('clearing the search field keeps its scope out of the catalog filter count', async ({ page }) => {
	await page.goto('/?q=статистика&view=chapters&filter.weapons=Сабля&filter.collections=gf-novosibirsk');
	const input = page.getByRole('searchbox', { name: 'Поиск по архиву' });
	await expect(input).toHaveValue('статистика');
	await input.fill('');
	await expect(page.locator('.catalog-grid')).toBeVisible();
	const reset = page.getByRole('button', { name: 'Снять все', exact: true });
	await expect(reset).toBeVisible();
	await page.getByRole('button', { name: 'Убрать фильтр Сабля' }).click();
	await expect(reset).toHaveCount(0);
	await input.fill('дистанция');
	await expect(page.getByRole('combobox', { name: 'Где искать · Главы' })).toBeVisible();
	await reset.click();
	await expect(input).toHaveValue('дистанция');
	await expect.poll(() => new URL(page.url()).searchParams.has('view')).toBe(false);
	await expect(page.getByRole('button', { name: 'Убрать фильтр GF Новосибирск' })).toHaveCount(0);
});

test('a selected collection stays named and removable after changing access to an empty list', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/?catalog=records&access=all&filter.collections=ultima-ratio');
	const rail = page.locator('.library-filters');
	await expect(page.locator('.record-link').first()).toBeVisible();
	await rail.getByRole('radio', { name: 'Требуют ключа' }).click();
	await expect(page.locator('.all-entries .empty')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Убрать фильтр Ultima Ratio' })).toBeVisible();
	await page.reload();
	await rail.getByRole('button', { name: 'Коллекция · Ultima Ratio' }).click();
	const checkbox = page.getByRole('checkbox', { name: 'Ultima Ratio' });
	await expect(checkbox).toBeChecked();
	await checkbox.click();
	await page.getByRole('button', { name: 'Готово' }).click();
	await expect(page.locator('.record-link').first()).toBeVisible();
	await expect(rail.getByRole('radio', { name: 'Требуют ключа' })).toBeChecked();
});
