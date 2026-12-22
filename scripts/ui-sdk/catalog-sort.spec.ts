import { expect, test } from '@playwright/test';
import collections from '../../src/lib/data/collections.json' with { type: 'json' };
import addedAt from '../../src/lib/data/report-added-at.json' with { type: 'json' };
import reports from '../../src/lib/data/report-meta.json' with { type: 'json' };

for (const width of [320, 390, 1440]) {
	test(`record navigation returns to the filtered row at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		const query = '?catalog=records&access=all&filter.collections=usoltsev-dmitriy&filter.collections=aslamov-nikolay';
		await page.goto('/' + query);
		const entries = page.locator('.all-entries .record-link');
		const orderedIds = () => entries.evaluateAll(rows => rows.map(row => row.id));
		await expect(entries.first()).toBeVisible();
		const original = await orderedIds();
		for (const slug of ['vysokaya-tertsiya-sablya-usoltsev', 'borba-i-polumech-aslamov']) {
			const row = page.locator('#entry-' + slug);
			await row.click();
			await page.waitForURL(url => url.pathname === '/reports/' + slug + '/');
			await page.getByRole('link', { name: 'К списку записей' }).click();
			await expect(page).toHaveURL(url => url.search === query && url.hash === '#entry-' + slug);
			await expect(row).toBeFocused();
			await expect(row).toBeInViewport();
			expect(await orderedIds()).toEqual(original);
		}
		const another = page.locator('#entry-zashchita-i-ripost-usoltsev');
		await another.click();
		await page.waitForURL(url => url.pathname.includes('/reports/'));
		await page.goBack();
		await expect(another).toBeFocused();
		await expect(another).toBeInViewport();
		await expect(page).toHaveURL(url => url.search === query);
		expect(await orderedIds()).toEqual(original);
	});
}

test('every catalog collection has a date and recent sorts the entire guest list', async ({ page }) => {
	const dates = new Map(collections.map(collection => [collection.slug, Date.parse(collection.lastAddedAt)]));
	// The public NoName hub uses the most recent date of its non-private sources.
	const sources = ['noname-training', 'noname', 'noname-kurs-dlya-trenerov'];
	dates.set('noname-club', Math.max(...sources.map(slug => dates.get(slug)!)));
	for (const [slug, timestamp] of dates) expect(Number.isFinite(timestamp), slug).toBe(true);
	await page.goto('/');
	const cards = page.locator('.catalog-grid a.collection');
	await expect(cards.first()).toContainText('Добавлена запись');
	const slugs = await cards.evaluateAll(links => links.map(link => (link as HTMLAnchorElement).pathname.split('/')[2]));
	const scores = slugs.map(slug => dates.get(slug));
	expect(scores).not.toContain(undefined);
	expect(scores).toEqual([...scores].sort((a, b) => b! - a!));
});

test('recently added manual publications appear by their catalog date', async ({ page }) => {
	await page.goto('/?sort=recent&filter.collections=usoltsev-dmitriy&filter.collections=almaty-2026');
	const first = page.locator('.catalog-grid a.collection').first();
	const latest = collections.filter(c => ['usoltsev-dmitriy','almaty-2026'].includes(c.slug))
		.sort((a, b) => Date.parse(b.lastAddedAt) - Date.parse(a.lastAddedAt))[0];
	await expect(first).toHaveJSProperty('pathname', '/collections/' + latest.slug + '/');
	const origin = new URL(await first.getAttribute('href') ?? '', page.url()).searchParams.get('catalogOrigin');
	expect(new URLSearchParams(origin ?? '').getAll('filter.collections')).toEqual(['usoltsev-dmitriy','almaty-2026']);
	await expect(first).toContainText(new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Qyzylorda',
		day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(latest.lastAddedAt)));
});

for (const width of [390, 1440]) {
	test(`all recordings use individual publication dates and preserve the collection filter at ${width}px`, async ({ page }) => {
		const dates = new Map(Object.entries(addedAt));
		for (const report of reports) expect(Date.parse(dates.get(report.slug) ?? ''), report.slug).toBeGreaterThan(0);
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/');
		const picker = page.getByRole('navigation', { name: 'Навигация по архиву' });
		await expect(picker.getByRole('link', { name: 'Коллекции' })).toHaveAttribute('aria-current', 'page');
		await picker.getByRole('link', { name: 'Записи' }).click();
		const links = page.locator('.all-entries a.record-link');
		await expect(links.first()).toBeVisible();
		const more = page.locator('.entries-more');
		while (await more.isVisible()) {
			const count = await links.count();
			await more.click();
			await expect(links.nth(count)).toBeAttached();
		}
		const items = await links.evaluateAll(rows => rows.map(row => ({slug: (row as HTMLAnchorElement).pathname.split('/')[2],
			date: row.closest('.record-row')?.querySelector('time')?.dateTime})));
		expect(items.length).toBeGreaterThan(24);
		expect(Date.parse(items[0].date!)).toBe(Math.max(...Array.from(dates.values(), date => Date.parse(date))));
		expect(new Set(items.map(item => item.slug)).size).toBe(items.length);
		for (const item of items) expect(item.date).toBe(dates.get(item.slug));
		const stamps = items.map(item => Date.parse(item.date!));
		expect(stamps).toEqual([...stamps].sort((a,b) => b-a));
		expect(items.some(item => item.slug === 'trenerskoe-sobranie')).toBe(false);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await page.goto('/?catalog=records&filter.collections=aslamov-nikolay');
		await expect(links).toHaveCount(5);
		await links.first().click();
		await expect(page).toHaveURL(/reports\/fehtuy-kak-tsiryulnik-folts\//);
		await page.goBack();
		await expect(links).toHaveCount(5);
		await picker.getByRole('link', { name: 'Коллекции' }).click();
		await expect(page.locator('.catalog-grid a.collection')).toHaveCount(1);
	});
	test(`catalog sort preserves filters, dates, access and the 30-day window at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		let requests = 0;
		await page.route('**/api/statistics', route => {
			requests++;
			if (requests === 1) return route.fulfill({ status: 503 });
			return route.fulfill({ json: { version: 1, generatedAt: '2026-11-22T12:00:00Z', startDate: '2026-09-01', endDate: '2026-11-22', timezone: 'Asia/Qyzylorda', rows: [
				{ slug: 'sablya-a-2', visits: 80, daily: [{day:'2026-10-23', visits:80}] },
				{ slug: 'taktika-4-0-balenko', visits: 3, daily: [{day:'2026-10-24', visits:3}] }
			] } });
		});
		await page.goto('/?sort=access&access=all&filter.collections=almaty-2026&filter.collections=shkola-stal');
		const select = page.getByRole('combobox', { name: 'Сортировка коллекций' });
		const cards = page.locator('.catalog-grid a.collection');
		await expect(cards).toHaveCount(2);
		await expect(select).toContainText('Недавно пополнялись');
		await expect(cards.first()).toHaveJSProperty('pathname', '/collections/shkola-stal/');
		await expect(cards.first()).toHaveAttribute('href', /\?access=all&catalogOrigin=/);
		await expect(cards.first()).toContainText('Добавлена запись');
		expect(requests).toBe(0);
		await page.reload();
		await expect(select).toContainText('Недавно пополнялись');
		await select.click();
		await expect(page.getByRole('option')).toHaveText(['Недавно пополнялись', 'Популярные за 30 дней']);
		await page.getByRole('option', { name:'Популярные за 30 дней' }).click();
		await page.getByRole('button', { name:'Повторить', exact:true }).click();
		await expect(cards.first()).toHaveJSProperty('pathname', '/collections/shkola-stal/');
		await expect(cards.first()).toHaveAttribute('href', /\?access=all&catalogOrigin=/);
		await expect(cards.first()).toContainText('3 просмотра');
		await expect(cards.last()).toContainText('0 просмотров');
		await expect(cards).toHaveCount(2);
		await select.click();
		await page.getByRole('option', { name:'Недавно пополнялись' }).click();
		await expect(cards.first()).toContainText('Добавлена запись');
		await page.reload();
		await expect(select).toContainText('Недавно пополнялись');
	});
}

for (const width of [320, 1440]) {
	test(`recordings can be sorted by 30-day views and restored at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/?catalog=records&access=all&filter.collections=gf-novosibirsk');
		const rows = page.locator('.record-link');
		await expect(rows.nth(2)).toBeVisible();
		const order = () => rows.evaluateAll(links => links.map(link => new URL((link as HTMLAnchorElement).href).pathname));
		const recent = await order();
		const promoted = recent.at(-1)!;
		const slug = (path: string) => path.split('/').filter(Boolean).at(-1);
		await page.route('**/api/statistics', route => route.fulfill({ json: {
			version: 1, generatedAt: '2026-11-22T12:00:00Z', startDate: '2026-09-01', endDate: '2026-11-22', timezone: 'Asia/Qyzylorda',
			rows: [
				{ slug: slug(promoted), visits: 8, daily: [{ day: '2026-10-24', visits: 8 }] },
				{ slug: slug(recent[1]), visits: 90, daily: [{ day: '2026-10-23', visits: 90 }] }
			]
		} }));
		const select = page.getByRole('combobox', { name: 'Сортировка записей' });
		await select.click();
		await page.getByRole('option', { name: 'Популярные за 30 дней' }).click();
		const popular = [promoted, ...recent.slice(0, -1)];
		await expect.poll(order).toEqual(popular);
		const origin = page.url();
		for (const back of ['link', 'browser']) {
			await rows.first().click();
			await expect(page).toHaveURL(url => url.pathname === promoted);
			if (back === 'browser') await page.goBack();
			else await page.getByRole('link', { name: 'К списку записей', exact: true }).first().click();
			await expect.poll(() => page.url().split('#')[0]).toBe(origin);
			await expect.poll(order).toEqual(popular);
		}
		await select.click();
		await page.getByRole('option', { name: 'Сначала новые' }).click();
		await expect.poll(order).toEqual(recent);
		expect(new URL(page.url()).searchParams.get('filter.collections')).toBe('gf-novosibirsk');
	});
}

for (const width of [320, 390]) {
	test(`recording sort labels fit beside the count and reorder the list at ${width}px`, async ({ browser }) => {
		const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
		try {
			await page.goto('/?catalog=records');
			const select = page.getByRole('combobox', { name: 'Сортировка записей' });
			const rows = page.locator('.record-row');
			await expect(rows.nth(1)).toBeVisible();
			for (const label of ['Сначала новые', 'Популярные за 30 дней', 'Сначала старые', 'По названию']) {
				if (label !== 'Сначала новые') {
					await select.click();
					await page.getByRole('option', { name: label, exact: true }).click();
				}
				await expect(select).toContainText(label);
				await page.evaluate(() => document.fonts.ready);
				const count = (await page.locator('.library-count').boundingBox())!;
				const trigger = (await select.boundingBox())!;
				expect(trigger.x - count.x - count.width).toBeCloseTo(12, 0);
				expect(Math.abs(trigger.y + trigger.height / 2 - count.y - count.height / 2)).toBeLessThan(2);
				expect(trigger.x + trigger.width).toBeLessThanOrEqual(width);
				const lines = await select.evaluate((el, name) => {
					const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
					while (walker.nextNode()) {
						if (walker.currentNode.textContent?.trim() !== name) continue;
						const range = document.createRange();
						range.selectNodeContents(walker.currentNode);
						return range.getClientRects().length;
					}
					return 0;
				}, label);
				expect(lines).toBe(1);
				if (label === 'Сначала старые') {
					const dates = await rows.evaluateAll(items => items.map(row => Date.parse(row.querySelector('time')?.dateTime ?? '') || Infinity));
					expect(dates).toEqual([...dates].sort((a, b) => a - b));
				}
				if (label === 'По названию') {
					const titles = await rows.locator('[id^="title-"]').allTextContents();
					expect(titles.length).toBeGreaterThan(1);
					expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true })));
				}
			}
		} finally {
			await page.close();
		}
	});
}

test('collection popularity orders filtered recordings across sections and preserves the return path', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 780 });
	await page.goto('/collections/noname/?access=all');
	const select = page.getByRole('combobox', { name: 'Сортировка записей' });
	await expect(select).toContainText('Порядок коллекции');
	const lessons = page.locator('.index a.lesson');
	await expect(lessons.nth(2)).toBeVisible();
	await page.goto('/collections/noname/?access=all&filter.weapons=Сабля');
	await expect(lessons.nth(2)).toBeVisible();
	const paths = (links: typeof lessons) => links.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).pathname));
	const original = await paths(lessons);
	const promoted = original.at(-1)!;
	const slug = (path: string) => path.split('/').filter(Boolean).at(-1);
	let requests = 0;
	await page.route('**/api/statistics', route => {
		if (++requests === 1) return route.fulfill({ status: 503 });
		return route.fulfill({ json: {
			version: 1, generatedAt: '2026-11-22T12:00:00Z', startDate: '2026-09-01', endDate: '2026-11-22', timezone: 'Asia/Qyzylorda',
			rows: [
				{ slug: slug(original[0]), visits: 100, daily: [{ day: '2026-10-23', visits: 100 }] },
				{ slug: slug(promoted), visits: 12, daily: [{ day: '2026-10-24', visits: 12 }] }
			]
		} });
	});
	await select.click();
	await page.getByRole('option', { name: 'Популярные за 30 дней', exact: true }).click();
	await page.getByRole('button', { name: 'Повторить', exact: true }).click();
	const ranked = page.locator('.index a.entry');
	await expect.poll(() => paths(ranked).then(x => x[0])).toBe(promoted);
	const sorted = await paths(ranked);
	expect(new Set(sorted)).toEqual(new Set(original));
	const query = new URL(page.url()).search;
	for (const back of ['link', 'browser']) {
		await ranked.first().click();
		await expect(page).toHaveURL(url => url.pathname === promoted);
		if (back === 'link') await page.locator('.report-head .breadcrumbs a[href*="/collections/noname/"]').click();
		else await page.goBack();
		await expect.poll(() => new URL(page.url()).search).toBe(query);
		await expect.poll(() => paths(ranked)).toEqual(sorted);
	}
	await select.click();
	await page.getByRole('option', { name: 'Порядок коллекции', exact: true }).click();
	await expect.poll(() => paths(lessons)).toEqual(original);
	expect(new URL(page.url()).searchParams.has('collectionSort')).toBe(false);
});
