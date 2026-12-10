import { test, expect } from '@playwright/test';

test('catalog search writes the full query and the selected view to the URL', async ({ page }) => {
	await page.goto('/');
	const input = page.getByRole('searchbox').first();
	await input.fill('биомеханика');
	await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('биомеханика');
	const filters = page.getByRole('button', { name: 'Фильтры' });
	await filters.click();
	await page.getByRole('combobox', { name: 'Где искать' }).click();
	await page.getByRole('option', { name: 'Главы', exact: true }).click();
	await filters.click();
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

test('statistics shows the filtered reader count before a full week is available', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	await page.route('**/api/statistics', route => route.fulfill({ json: {
		version: 1, timezone: 'Asia/Qyzylorda', generatedAt: '2026-11-26T06:00:00Z',
		startDate: '2026-11-25', endDate: '2026-11-26', rows: []
	} }));
	await page.route('**/api/statistics/readers', route => route.fulfill({ json: {
		endDate: '2026-11-26', previous: null, latest: null,
		partial: { startDate: '2026-11-25', count: route.request().postDataJSON().includes('sablya-8') ? 2 : 0 }
	} }));
	await page.goto('/stats/');
	const readers = page.getByRole('status').filter({ hasText: 'Читатели с начала учёта' });
	await expect(readers.getByText('2', { exact: true })).toBeVisible();
	await expect(readers).toContainText('Неполная неделя');
	await expect(readers).toContainText('25.11.2026 – 26.11.2026');
	await expect(page.getByRole('table', { name: 'Сравнение недель' })).toHaveCount(0);
	await page.getByPlaceholder('Найти запись').fill('нет такой записи');
	await expect(readers.getByText('0', { exact: true })).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('statistics compares completed weeks and applies the title filter', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 844 });
	let showOwnerTotals = false;
	await page.route('**/api/statistics', route => route.fulfill({ json: {
		version: 1, timezone: 'Asia/Qyzylorda', generatedAt: '2026-11-25T06:00:00Z',
		startDate: '2026-11-04', endDate: '2026-11-25', rows: [
			{ slug: 'sablya-8', visits: 20, daily: [
				{ day: '2026-11-11', visits: 3 }, { day: '2026-11-24', visits: 7 }, { day: '2026-11-25', visits: 10 }
			] }
		],
		searchTransitions: showOwnerTotals ? {
			startDate: '2026-11-23', rows: [{ scope: 'collection', target: 'chapter', count: 2 }]
		} : undefined,
		searchViews: showOwnerTotals ? {
			startDate: '2026-11-24', rows: [{ scope: 'collection', count: 7 }]
		} : undefined,
		searchQuality: showOwnerTotals ? {
			startDate: '2026-11-24', rows: [{ scope: 'collection', shown: 6, withTransition: 3, empty: 4, errors: 1 }]
		} : undefined
	} }));
	await page.route('**/api/statistics/readers', route => route.fulfill({ json: {
		endDate: '2026-11-25', previous: null, latest: route.request().postDataJSON().includes('sablya-8') ? 4 : 0
	} }));
	await page.goto('/stats/');
	const comparison = page.getByRole('table', { name: 'Сравнение недель' });
	await expect(comparison.getByRole('columnheader', { name: 'Читатели' })).toBeVisible();
	await expect(comparison.getByRole('row', { name: /11\.11\.2026/ }).getByRole('cell')).toHaveText(['3', '—', '1']);
	await expect(comparison.getByRole('row', { name: /18\.11\.2026/ }).getByRole('cell')).toHaveText(['7', '4', '1']);
	await expect(comparison.getByRole('row', { name: /Изменение/ }).getByRole('cell')).toHaveText(['+4', '—', '0']);
	await expect(page.getByRole('heading', { name: 'Переходы из поиска' })).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Качество поиска' })).toHaveCount(0);
	await page.getByPlaceholder('Найти запись').fill('нет такой записи');
	await expect(comparison.getByRole('row', { name: /18\.11\.2026/ }).getByRole('cell')).toHaveText(['0', '0', '0']);
	showOwnerTotals = true;
	await page.getByRole('button', { name: 'Обновить', exact: true }).click();
	const transitions = page.getByRole('table', { name: 'Переходы из поиска' });
	await expect(transitions.getByRole('row', { name: /По коллекции/ }).getByRole('cell')).toHaveText(['7', '0', '2']);
	const quality = page.getByRole('table', { name: 'Качество поиска' });
	await expect(quality.getByRole('row', { name: /По коллекции/ }).getByRole('cell')).toHaveText([/50.*3 из 6/s, '4', '1']);
	await expect(quality.getByRole('row', { name: /По архиву/ }).getByRole('cell')).toHaveText(['—', '0', '0']);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('showing and expanding a non-empty search sends one view without the query', async ({ page }) => {
	let views = 0;
	const isView = (request: import('@playwright/test').Request) => request.url().endsWith('/api/search-views') && request.postDataJSON()?.outcome === 'shown';
	page.on('request', request => { if (isView(request)) views += 1; });
	const [view] = await Promise.all([
		page.waitForRequest(isView),
		page.goto('/?q=' + encodeURIComponent('дистанция'))
	]);
	expect(view.postDataJSON()).toEqual({ scope: 'archive', outcome: 'shown', id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
	expect(await view.headerValue('referer')).toBeNull();
	expect((await view.response())?.status()).toBe(204);
	await page.getByRole('button', { name: /Показать ещё/ }).click();
	await expect(page.getByText('Ищем также в расшифровках…', { exact: true })).toBeHidden();
	await expect(page.locator('#archive-search-results')).toHaveAttribute('aria-busy', 'false');
	expect(views).toBe(1);
});

test('an empty search sends only its scope and outcome', async ({ page }) => {
	const [event] = await Promise.all([
		page.waitForRequest(request => request.url().endsWith('/api/search-views')),
		page.goto('/?q=zzqxkvofflinezzzz')
	]);
	await expect(page.getByText(/Ничего не найдено по запросу/)).toBeVisible();
	expect(event.postDataJSON()).toEqual({ scope: 'archive', outcome: 'empty' });
	expect(await event.headerValue('referer')).toBeNull();
});

test('search links and scoped keyboard selection send only the scope and destination type', async ({ page }) => {
	const waitForTransition = () => page.waitForRequest(request => request.url().endsWith('/api/search-transitions'));
	const waitForView = (scope: string) => page.waitForRequest(request =>
		request.url().endsWith('/api/search-views') && request.postDataJSON()?.scope === scope && request.postDataJSON()?.outcome === 'shown');
	const [archiveView] = await Promise.all([
		waitForView('archive'), page.goto('/?view=recordings&q=' + encodeURIComponent('Сабля, общая, 8 тренировка'))
	]);
	const recordingLink = page.locator('.result-list a[data-action="title"][href^="/reports/sablya-8/"]').first();
	await expect(recordingLink).toBeVisible();
	const [recording] = await Promise.all([waitForTransition(), recordingLink.click()]);
	expect(recording.postDataJSON()).toEqual({ scope: 'archive', target: 'report', id: archiveView.postDataJSON().id });
	expect(await recording.headerValue('referer')).toBeNull();
	expect((await recording.response())?.status()).toBe(204);

	const [collectionView] = await Promise.all([
		waitForView('collection'), page.goto('/collections/almaty-2026/?q=' + encodeURIComponent('Структура и два шага'))
	]);
	expect(collectionView.postDataJSON()).toEqual({ scope: 'collection', outcome: 'shown', id: expect.any(String) });
	const collectionResult = page.locator('#report-search a[data-action="title"][href^="/reports/sablya-8/"][href$="#ch-1"]').first();
	await expect(collectionResult).toBeVisible();
	const [collection] = await Promise.all([waitForTransition(), collectionResult.click()]);
	expect(collection.postDataJSON()).toEqual({ scope: 'collection', target: 'chapter', id: collectionView.postDataJSON().id });
	await expect(page).toHaveURL(/\/reports\/sablya-8\/.*#ch-1$/);

	await page.goto('/reports/sablya-8/');
	const search = page.getByRole('searchbox', { name: 'Поиск по записи' });
	const [reportView] = await Promise.all([waitForView('report'), search.fill('Структура и два шага')]);
	expect(reportView.postDataJSON()).toEqual({ scope: 'report', outcome: 'shown', id: expect.any(String) });
	await expect(page.locator('#report-search a[data-action="title"]').first()).toHaveAttribute('href', /#ch-1$/);
	const [chapter] = await Promise.all([waitForTransition(), search.press('Enter')]);
	expect(chapter.postDataJSON()).toEqual({ scope: 'report', target: 'chapter', id: reportView.postDataJSON().id });
	expect(await chapter.headerValue('referer')).toBeNull();
	expect((await chapter.response())?.status()).toBe(204);
});

test('recording disclosure, tabs and transcript dialog work with the keyboard', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
	const access = page.getByRole('dialog');
	await access.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
	await access.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
	await expect(page).toHaveURL(/\/collections\//);
	await page.goto('/reports/metodichka/');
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
			const trigger = page.getByRole('button', { name: 'Фильтры', exact: true });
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
