import { expect, test } from '@playwright/test';

const pages = ['/collections/ii-i-hema/', '/reports/sablya-8/'];

for (const width of [390, 640]) {
	test(`catalog links are on screen before scripts at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 844 });
		const network = await page.context().newCDPSession(page);
		await network.send('Network.enable');
		await network.send('Network.setCacheDisabled', { cacheDisabled: true });
		await network.send('Network.emulateNetworkConditions', {
			offline: false, latency: 400, downloadThroughput: 125000, uploadThroughput: 62500
		});
		let resume!: () => void;
		const pending = new Promise<void>(resolve => { resume = resolve; });
		await page.route('**/_app/immutable/**/*.js', async route => { await pending; await route.continue(); });
		let href: string | null;
		try {
			await page.goto('/', { waitUntil: 'commit' });
			const initial = page.locator('#public-report-html');
			await expect(initial.getByText('Текстовая версия')).toHaveCount(0);
			const first = initial.locator('.initial-card').first();
			await expect(first).toBeInViewport();
			await expect(initial.getByRole('heading', { name: 'Коллекции', exact: true })).toBeAttached();
			href = await first.getAttribute('href');
			await page.screenshot({ path: testInfo.outputPath('first-screen.png') });
		} finally { resume(); }
		await expect(page.locator('#public-report-html')).toHaveCount(0, { timeout: 20000 });
		await expect(page.locator('.catalog-grid a.collection').first()).toHaveAttribute('href', href!);
		await expect(page.locator('.catalog-grid a.collection').first()).toBeInViewport();
	});
}

test('keeps a query typed while scripts are downloading', async ({ page }) => {
	let resume!: () => void;
	const pending = new Promise<void>(resolve => { resume = resolve; });
	await page.route('**/_app/immutable/**/*.js', async route => { await pending; await route.continue(); });
	try {
		await page.goto('/', { waitUntil: 'commit' });
		await page.locator('.initial-search input[type=search]').fill('внимание');
	} finally { resume(); }
	await expect(page.locator('#main-content input[type=search]')).toHaveValue('внимание');
	await expect(page.getByRole('heading', { name: 'Результаты' })).toBeVisible();
});

for (const path of pages) {
	test(`public text stays readable while the interface loads at ${path}`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		let resume!: () => void;
		const pending = new Promise<void>(resolve => { resume = resolve; });
		await page.route('**/_app/immutable/**/*.js', async route => {
			await pending;
			await route.continue().catch(() => {});
		});
		try {
			await page.goto(path, { waitUntil: 'commit' });
			const initial = page.locator('#public-report-html');
			await expect(initial.getByRole('heading', { level: 1 })).toBeVisible();
			const entries = initial.locator('details li').first();
			await expect(entries).toBeAttached();
			await expect(entries).toBeHidden();
			await initial.locator('summary').press('Enter');
			await expect(entries).toBeVisible();
		} finally {
			resume();
		}
		await expect(page.locator('#public-report-html')).toHaveCount(0);
		await expect(page.locator('#main-content')).toBeVisible();
	});
}

test.describe('text version without JavaScript', () => {
	test.use({ javaScriptEnabled: false });
	test('the access filter carries between a collection and the catalog', async ({ page }) => {
		await page.goto('/collections/petr-vasilev/');
		const records = page.locator('#public-report-html details a[href^="/reports/"]');
		await expect(records).toHaveCount(18);
		const filter = page.getByRole('navigation', { name: 'Фильтр по доступу' });
		await expect(filter.getByRole('link', { name: 'Любой доступ' })).toHaveAttribute('aria-current', 'true');
		await filter.getByRole('link', { name: 'Требуют ключа' }).click();
		await expect(records).toHaveCount(17);
		await page.goto('/');
		await expect(filter.getByRole('link', { name: 'Требуют ключа' })).toHaveAttribute('aria-current', 'true');
		const open = page.locator('.initial-card[href^="/collections/ovchinnikov-lectures/"]');
		await expect(open).toHaveCount(0);
		await filter.getByRole('link', { name: 'Доступные мне' }).click();
		await expect(open).toBeVisible();
		await page.goto('/collections/petr-vasilev/');
		await expect(records).toHaveCount(1);
		await expect(records).toHaveAttribute('href', /ii-dlya-analiza-hema-boev/);
		await filter.getByRole('link', { name: 'Любой доступ' }).click();
		await expect(records).toHaveCount(18);
	});
	test('catalog cards and recordings are native links', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByText('Текстовая версия')).toHaveCount(0);
		await page.locator('.initial-card').first().click();
		await expect(page).toHaveURL(/\/collections\//);
		await page.goto('/?catalog=records');
		await page.locator('.initial-records a').first().click();
		await expect(page).toHaveURL(/\/reports\//);
	});
	for (const path of pages) {
		test(`public content is expanded at ${path}`, async ({ page }) => {
			await page.goto(path);
			const initial = page.locator('#public-report-html');
			await expect(initial.getByRole('heading', { level: 1 })).toBeVisible();
			await expect(initial.locator('details li').first()).toBeVisible();
		});
	}
});
