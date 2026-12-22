import { expect, test } from '@playwright/test';

for (const width of [320, 390, 1440]) {
	test(`shared navigation with no recent recordings in search at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.addInitScript(() => localStorage.setItem('recent-reports', JSON.stringify(['kontrataki-i-vybor-momenta-usoltsev'])));
		await page.goto('/');
		const recent = page.getByRole('navigation', { name: 'Недавно открывали', includeHidden: true });
		await expect(recent).toBeHidden();
		await page.getByRole('searchbox', { name: 'Поиск по архиву' }).focus();
		await expect(recent).toHaveCount(0);
		const nav = page.getByRole('navigation', { name: 'Навигация по архиву' });
		await page.locator('footer').getByRole('link', { name: 'Статистика' }).click();
		await expect(page).toHaveURL(/\/stats\//);
		for (const [name, path] of [['Записи', '/?catalog=records'], ['Коллекции', '/']]) {
			const link = nav.getByRole('link', { name, exact: true });
			await link.click();
			await expect(page).toHaveURL(url => url.pathname + url.search === path);
			await expect(link).toHaveAttribute('aria-current', 'page');
		}
		await page.goto('/collections/uchebnyy-kurs-po-dlinnomu-mechu/');
		await expect(nav.getByRole('link')).toHaveCount(2);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		if (width === 1440) {
			const cards = page.locator('.index-list--flat .in-collection');
			await expect(cards.first()).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			const positions = await cards.evaluateAll(nodes => nodes.slice(0, 3).map(card =>
				['h3', '.thumb', '.subtitle'].map(selector => Math.round(card.querySelector(selector)!.getBoundingClientRect().top))
					.concat(Math.round(card.getBoundingClientRect().bottom))
			));
			expect(positions[1]).toEqual(positions[0]);
			expect(positions[2]).toEqual(positions[0]);
		}
	});
}

for (const width of [390, 900, 1440]) {
	test(`collection card credits sit above descriptions at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/collections/usoltsev-dmitriy/?access=full');
		const cards = page.locator('.index-list:has(> li:nth-child(2)):not(:has(.record-key)) .in-collection:has(.byline)');
		await expect(cards.first()).toBeVisible();
		await page.evaluate(() => document.fonts.ready);
		const gaps = await cards.evaluateAll(cards => cards.map(card =>
			card.querySelector('.subtitle')!.getBoundingClientRect().top - card.querySelector('.byline')!.getBoundingClientRect().bottom
		));
		expect(Math.min(...gaps)).toBeGreaterThan(0);
	});
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
	test.describe(`${viewport.width}px`, () => {
		test.use({ viewport });
		test('filters keep selection, dismiss and restore focus', async ({ page }, testInfo) => {
			const errors: string[] = [];
			page.on('pageerror', error => errors.push(error.message));
			await page.goto('/');
			if (viewport.width === 390) await page.getByRole('button', { name: /^Фильтры ·/ }).click();
			const trigger = page.locator('.category').first();
			await trigger.focus();
			await page.keyboard.press('Enter');
			const popup = page.locator('.filter-menu');
			await expect(popup).toBeVisible();
			await page.screenshot({ path: testInfo.outputPath('filters.png') });
			const bounds = await popup.boundingBox();
			expect(bounds!.x).toBeGreaterThanOrEqual(0);
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
			const checkbox = popup.getByRole('checkbox').first();
			await checkbox.focus();
			await page.keyboard.press('Space');
			await expect(checkbox).toBeChecked();
			await page.keyboard.press('Escape');
			await expect(popup).toBeHidden();
			await expect(trigger).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(popup.getByRole('checkbox').first()).toBeChecked();
			await popup.getByRole('button', { name: 'Готово' }).click();
			await expect(popup).toBeHidden();
			await expect(trigger).toBeFocused();
			await trigger.click();
			await page.locator('.search-dock input').click();
			await expect(popup).toBeHidden();
			expect(errors).toEqual([]);
		});

		test('access dialog traps focus, reports failure and clears the key', async ({ page }, testInfo) => {
			await page.goto('/');
			// Phones reach the key through the header's «More» menu.
			const phone = viewport.width <= 760;
			const trigger = page.getByRole('button', { name: phone ? 'Ещё' : 'Ввести ключ', exact: true });
			const openKey = async () => {
				await page.keyboard.press('Enter');
				if (phone) await page.getByRole('menuitem', { name: 'Ввести ключ доступа' }).press('Enter');
			};
			await trigger.focus();
			await openKey();
			const dialog = page.getByRole('dialog', { name: 'Открыть материалы' });
			await expect(dialog).toBeVisible();
			const closeBounds = await dialog.getByRole('button', { name: 'Закрыть', exact: true }).boundingBox();
			expect(closeBounds!.width).toBeGreaterThanOrEqual(44);
			expect(closeBounds!.height).toBeGreaterThanOrEqual(44);
			await page.screenshot({ path: testInfo.outputPath('access.png') });
			const input = dialog.getByLabel('Ключ доступа', { exact: true });
			await expect(input).toBeFocused();
			await expect(input).toHaveAttribute('type', 'password');
			await input.fill('local-invalid-test-key');
			await dialog.getByRole('button', { name: 'Показать ключ' }).click();
			await expect(input).toHaveValue('local-invalid-test-key');
			await expect(input).toHaveAttribute('type', 'text');
			await dialog.getByRole('button', { name: 'Скрыть ключ' }).click();
			await expect(input).toHaveAttribute('type', 'password');
			await page.route('**/api/login', route => route.fulfill({ status: 503 }), { times: 1 });
			await input.press('Enter');
			await expect(dialog.getByText(/Не удалось проверить ключ/)).toBeVisible();
			await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
			await expect(dialog.getByText('Ключ не подошёл.', { exact: false })).toBeVisible();
			await expect(input).toHaveAttribute('aria-invalid', 'true');
			for (let i = 0; i < 8; i++) {
				await page.keyboard.press('Tab');
				expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
			}
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await expect(trigger).toBeFocused();
			await openKey();
			await expect(input).toHaveValue('');
			await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
			await expect(trigger).toBeFocused();
		});
	});
}

test('valid local key unlocks a collection through the server', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Открыть материалы' });
	await dialog.getByLabel('Ключ доступа', { exact: true }).fill('sdk-test');
	await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
	await expect(page).toHaveURL(url => url.pathname === '/reports/metodichka/' && url.searchParams.get('from') === 'petr-vasilev');
	expect((await page.request.get('/transcripts/metodichka.chapters.json')).status()).toBe(200);
});

test('filter search, switching groups, themes and contrast', async ({ page }, testInfo) => {
	await page.goto('/');
	const triggers = page.locator('.category');
	await expect(page.locator('.library-filters')).toBeVisible();
	await expect(triggers.first()).toBeVisible();
	for (const theme of ['light', 'dark']) {
		await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
		let foundSearch = false;
		for (let i = 0; i < await triggers.count(); i++) {
			await triggers.nth(i).press('Enter');
			await expect(page.locator('.filter-menu')).toHaveCount(1);
			const search = page.getByRole('searchbox', { name: 'Найти в списке' });
			if (await search.count()) {
				await search.fill('zzzz-no-option');
				await expect(page.getByText('Совпадений нет', { exact: true })).toBeVisible();
				await search.fill('');
				foundSearch = true;
			}
		}
		expect(foundSearch).toBe(true);
		const contrast = await page.locator('.filter-menu').evaluate(el => {
			const rgb = (text: string) => text.match(/[\d.]+/g)!.slice(0, 3).map(Number);
			const luminance = (text: string) => rgb(text).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
			const style = getComputedStyle(el);
			const a = luminance(style.color), b = luminance(style.backgroundColor);
			return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
		});
		expect(contrast).toBeGreaterThanOrEqual(4.5);
		await page.screenshot({ path: testInfo.outputPath(`${theme}-filters.png`) });
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
		await page.screenshot({ path: testInfo.outputPath(`${theme}-access.png`) });
		await page.keyboard.press('Escape');
	}
});
