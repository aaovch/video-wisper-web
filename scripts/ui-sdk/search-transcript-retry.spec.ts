import { expect, test } from '@playwright/test';

test('keeps core hits available while transcripts load and after a retryable failure', async ({ context, page }) => {
	const outcomes: unknown[] = [];
	page.on('request', request => { if (request.url().endsWith('/api/search-views')) outcomes.push(request.postDataJSON()); });
	let unblock!: () => void;
	const firstAttempt = new Promise<void>(resolve => { unblock = resolve; });
	let attempts = 0;
	await context.route('**/search/index-transcripts.json*', async route => {
		attempts++;
		if (attempts === 1) {
			await firstAttempt;
			await route.fulfill({ status: 503, body: 'Temporary failure' });
		} else {
			await route.continue();
		}
	});
	try {
		await page.goto('/');
		await page.getByRole('searchbox', { name: 'Поиск по архиву' }).fill('статистика');
		await expect(page.getByText('Ищем также в расшифровках…', { exact: true })).toBeVisible();
		await expect(page.locator('.result-list li').first()).toBeVisible();
	} finally {
		unblock();
	}
	const retry = page.getByRole('button', { name: 'Повторить загрузку' });
	await expect(retry).toBeVisible();
	await expect(page.locator('.result-list li').first()).toBeVisible();
	await expect.poll(() => outcomes).toEqual([
		{ scope: 'archive', outcome: 'shown', id: expect.any(String) }, { scope: 'archive', outcome: 'error' }
	]);
	await retry.click();
	await expect.poll(() => attempts).toBe(2);
	await expect(retry).toHaveCount(0);
	await expect(page.getByText('Ищем также в расшифровках…', { exact: true })).toHaveCount(0);
	await expect(page.locator('.result-list li').first()).toBeVisible();
	await expect.poll(() => outcomes.map(event => (event as { outcome: string }).outcome)).toEqual(['shown', 'error', 'shown']);
});
