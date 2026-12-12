import { expect, test } from '@playwright/test';
import { once } from 'node:events';
import { siteServer } from '../../server/site.mjs';
import { openAccessStore } from '../../server/access-store.mjs';
import { openSubmissions } from '../../server/submissions/store.mjs';
import { validateEditorial } from '../../server/submissions/editorial.mjs';
import { makePublication } from '../../server/submissions/publication.mjs';
import { fixtureReview } from '../../server/submissions/audio-review-fixture.mjs';

for (const role of ['author', 'owner']) for (const javaScriptEnabled of [true, false]) {
 test(`${role} возвращает прежний пароль и покупатель открывает запись, JavaScript формы: ${javaScriptEnabled}`, async ({ browser }) => {
  const access = openAccessStore(':memory:');
  const jobs = openSubmissions(':memory:');
  const origin = 'http://127.0.0.1:4199';
  const author = jobs.issue();
  const id = jobs.create(author.id, 'https://youtu.be/PasswordNew', true);
  const job = jobs.claim();
  const text = 'Синтетический контроль концентрации.';
  const source = { duration: 10, segments: [{ id: 0, start: 0, end: 10, text }] };
  const claim = { text, citations: [{ segment_id: 0, quote: text }], rationale: 'Exact synthetic source', checks: ['actor_action','conditions_negation','modality_scope','terms_numbers','context_causality'] };
  const draft = validateEditorial({ format_version: 'archive-skill-v2', overview: [claim], chapters: [{ first: 0, last: 0, title: claim, summary: claim, points: [claim] }], materials: { notes: [], exercises: [], glossary: [] }, source_coverage: [{ first: 0, last: 0, disposition: 'summarized', reason: 'Whole source' }], terminology: [], limitations: [] }, source);
  jobs.finish(id, job.lease, { ...draft, title: 'Проверка нового пароля', segments: source.segments, flags: [], review: { pass: true, issues: [], notes: 'Synthetic' } });
  jobs.place(id, author.id, { collection: 'ovchinnikov-lectures', section: null, newAccess: 'inherit', authors: [], weapons: [] });
  const publication = makePublication(jobs.get(id), [{ slug: 'ovchinnikov-lectures', hema: true, items: [] }]);
  jobs.decide(id, true, true, publication, fixtureReview(jobs.get(id)));
  const server = siteServer(access, origin, { store: jobs }).listen(4199, '127.0.0.1');
  await once(server, 'listening');
  const context = await browser.newContext({ javaScriptEnabled });
  const visitor = await browser.newContext();
  try {
   if (role === 'owner') {
    const login = await context.request.post(origin + '/api/login', {
     headers: { Origin: origin }, form: { key: access.issue('archive:owner'), target: 'hema-theory' }
    });
    expect(login.status()).toBe(204);
    expect((await context.cookies()).some(cookie => cookie.name === 'hema_author')).toBe(false);
   } else {
    await context.addCookies([{ name: 'hema_author', value: author.key, url: origin }]);
   }
   const page = await context.newPage();
   const errors: string[] = [];
   page.on('pageerror', e => errors.push(e.message));
   const transcript = origin + '/transcripts/' + publication.report.slug + '.json';
   expect((await visitor.request.get(transcript)).status()).toBe(200);
   if (role === 'owner') {
    await page.goto(origin + '/admin/');
    if (javaScriptEnabled) await page.getByRole('searchbox').fill('Проверка нового пароля');
    const card = page.locator('[data-access-row]').filter({ has: page.getByRole('heading', { name: 'Проверка нового пароля', exact: true }) });
    await card.getByRole('link', { name: 'Задать пароль записи', exact: true }).click();
   } else {
    await page.goto(origin + '/submit/');
    await page.getByRole('link', { name: 'Пароль записи', exact: true }).click();
   }
   const originalPassword = javaScriptEnabled ? 'Старый ключ + №42' : 'Я';
   await page.getByLabel('Пароль записи', { exact: true }).fill(originalPassword);
   await page.getByRole('button', { name: 'Сохранить пароль', exact: true }).click();
   await expect(page.getByRole('status')).toContainText('Пароль сохранён');
   expect((await visitor.request.get(transcript)).status()).toBe(403);
   await page.getByLabel('Новый пароль', { exact: true }).fill('next123');
   await page.getByRole('button', { name: 'Сохранить пароль', exact: true }).click();
   await expect(page.getByRole('status')).toContainText('Пароль сохранён');
   const login = (key: string) => visitor.request.post(origin + '/api/login', {
    headers: { Origin: origin }, form: { key, target: 'submission-report-' + id }
   });
   expect((await login(originalPassword)).status()).toBe(403);
   await page.getByLabel('Новый пароль', { exact: true }).fill(originalPassword);
   await page.getByRole('button', { name: 'Сохранить пароль', exact: true }).click();
   await expect(page.getByRole('status')).toContainText('Пароль сохранён');
   expect((await login('next123')).status()).toBe(403);

   const buyer = await visitor.newPage();
   await buyer.goto(origin + '/reports/' + publication.report.slug + '/');
   await buyer.getByRole('button', { name: 'Ввести ключ', exact: true }).click();
   const dialog = buyer.getByRole('dialog', { name: 'Открыть материалы' });
   await dialog.getByLabel('Ключ доступа', { exact: true }).fill(originalPassword);
   await dialog.getByRole('button', { name: 'Открыть доступ', exact: true }).click();
   await expect(buyer).toHaveURL(new RegExp('/reports/' + publication.report.slug + '/'));
   await expect(buyer.locator('#recording-video')).toBeVisible();
   expect((await visitor.request.get(transcript)).status()).toBe(200);
   expect(errors).toEqual([]);
  } finally {
   await context.close();
   await visitor.close();
   server.closeAllConnections();
   await new Promise<void>(resolve => server.close(() => resolve()));
   access.close();
   jobs.close();
  }
 });
}
