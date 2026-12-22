import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { videoMetadata } from './public-report-html.mjs';
import { pageMetadata } from './metadata.mjs';
import { openAccessStore } from './access-store.mjs';
import { siteServer } from './site.mjs';

test('metadata escapes text, strips query secrets and omits private summaries', () => {
  const reports = [{slug:'private', title:'A < B & "C"', subtitle:'SECRET'}, {slug:'public', title:'Open', subtitle:'Public description'}];
  const origin = 'https://hema-archive.com/?key=secret#time';
  const privateHead = pageMetadata('/reports/private', origin, [], reports, slug => slug === 'public');
  assert.match(privateHead, /A &lt; B &amp; &quot;C&quot;/);
  assert.match(privateHead, /name="robots" content="noindex"/);
  assert.doesNotMatch(privateHead, /SECRET|key=|#time/);
  assert.match(privateHead, /href="https:\/\/hema-archive.com\/reports\/private\/"/);
  const publicHead = pageMetadata('/reports/public/', origin, [], reports, () => true);
  assert.match(publicHead, /Public description/);
  assert.doesNotMatch(publicHead, /noindex/);
  assert.equal(pageMetadata('/reports/missing/', origin, [], reports, () => true), null);
});

test('HTTP responses expose current branding, page metadata and public assets without JavaScript', async t => {
  const store = openAccessStore(':memory:');
  const server = siteServer(store, 'https://hema-archive.com').listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); store.close(); });
  const get = (path, method = 'GET') => new Promise((resolve, reject) => {
    const req = request({hostname:'127.0.0.1', port:server.address().port, path, method, headers:{host:'hema-archive.com'}}, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk)).on('end', () => resolve({status:res.statusCode, headers:res.headers, raw:Buffer.concat(chunks)}));
    });
    req.on('error', reject).end();
  });
  const home = await get('/?key=secret&t=20');
  const head = home.raw.toString().split('</head>')[0];
  assert.equal(home.status, 200);
  assert.match(head, /<title[^>]*>HEMA-архив — Видео об историческом фехтовании<\/title>/);
  assert.doesNotMatch(head, /личный архив|key=secret|[?&]t=20/);
  assert.equal((head.match(/<title\b/g) ?? []).length, 1);
  const report = (await get('/reports/sablya-8/')).raw.toString().split('</head>')[0];
  assert.match(report, /property="og:type" content="article"/);
  assert.match(report, /property="og:url" content="https:\/\/hema-archive.com\/reports\/sablya-8\/"/);
  const collectionPath = '/collections/ovchinnikov-lectures/';
  const lecturePath = '/reports/dlinnoe-ostrie-nagruzka-na-poyasnitsu/';
  for (const path of [collectionPath, lecturePath]) {
    const response = await get(path);
    assert.equal(response.status, 200);
    const html = response.raw.toString().split('</head>')[0];
    const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
    assert.match(image, /^https:\/\/hema-archive\.com\/_app\/immutable\/assets\/ovchinnikov-lectures\.[\w-]+\.jpg$/);
    assert.ok(html.includes('name="twitter:image" content="' + image + '"'));
    assert.equal((await get(new URL(image).pathname)).status, 200);
  }
  const privateHead = (await get('/reports/metodichka/')).raw.toString().split('</head>')[0];
  assert.match(privateHead, /name="robots" content="noindex"/);
  assert.equal((await get('/reports/missing-metadata-test/')).status, 404);
  assert.equal((await get('/collections/missing-metadata-test/')).status, 404);
  for (const [path, type] of [['/favicon.svg','image/svg+xml'], ['/favicon.ico','image/x-icon'], ['/favicon-32x32.png','image/png'],
    ['/apple-touch-icon.png','image/png'], ['/icon-192.png','image/png'], ['/icon-512.png','image/png'],
    ...['binding','corner','fleuron','leaf','paper'].map(name => ['/artwork/' + name + '.svg', 'image/svg+xml']),
    ['/artwork/reader.webp','image/webp'], ['/artwork/wordmark-light.webp','image/webp'],
    ['/artwork/wordmark-dark.webp','image/webp'], ['/artwork/hares-phone.webp','image/webp'],
    ['/social-preview-v1.png','image/png'], ['/social-preview-v2.png','image/png'], ['/site.webmanifest','application/manifest+json']]) {
    const asset = await get(path);
    assert.equal(asset.status, 200, path);
    assert.equal(asset.headers['content-type'], type);
    const headResponse = await get(path, 'HEAD');
    assert.equal(headResponse.raw.length, 0);
    assert.equal(Number(headResponse.headers['content-length']), asset.raw.length);
  }
  const stats = (await get('/stats/')).raw.toString();
  assert.match(stats, /name="robots" content="noindex"/);
  for (const html of [head, stats.split('</head>')[0]]) {
    for (const tag of ['property="og:image"', 'name="twitter:image"']) {
      assert.equal(html.split(tag).length, 2);
      assert.ok(html.includes(tag + ' content="https://hema-archive.com/social-preview-v2.png"'));
    }
    assert.match(html, /property="og:image:alt" content="Кот HEMA-архива/);
    assert.doesNotMatch(html, /rel="preload"[^>]+social-preview/);
  }
  const recording = (await get('/reports/sablya-8/')).raw.toString();
  const documentBody = recording.split('</head>')[1];
  const initial = JSON.parse(recording.match(/globalThis\.__hema=(.*?)<\/script>/s)[1]).initialReport;
  assert.equal(initial.slug, 'sablya-8');
  assert.ok(initial.chapters.length > 0);
  assert.match(documentBody, /<main id="public-report-html">.*?<h1>/s);
  assert.match(documentBody, /href="\/collections\//);
  assert.equal((documentBody.match(/<li>/g) ?? []).length, initial.chapters.length);
  const gated = (await get('/reports/metodichka/')).raw.toString();
  assert.doesNotMatch(gated, /"initialReport":|id="public-report-html"/);
  for (const html of [stats, recording]) {
    assert.match(html, /<body data-page-catalog/);
    assert.ok(Buffer.byteLength(html) < home.raw.length);
    const catalog = JSON.parse(html.match(/globalThis\.__hema=(.*?)<\/script>/s)[1]);
    assert.ok(catalog.reports.length > 0);
    assert.ok(catalog.reports.every(r => r.slug && r.title && !('overview_theses' in r)));
  }
  assert.match(head, /rel="icon"[^>]+href="[^"]*favicon\.svg\?v=6"/);
  assert.match(head, /rel="icon"[^>]+href="[^"]*favicon\.ico\?v=6"/);
  assert.match(head, /rel="icon"[^>]+href="[^"]*favicon-32x32\.png\?v=6"/);
  const svg = await get('/favicon.svg?v=6');
  assert.equal(svg.status, 200);
  assert.match(svg.raw.toString(), /viewBox="0 0 64 64"/);
  assert.doesNotMatch(svg.raw.toString(), /<image\b|data:image/);
  const ico = (await get('/favicon.ico?v=6')).raw;
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  for (const [index, size] of [16, 32, 48].entries()) {
    const entry = 6 + index * 16;
    assert.equal(ico[entry], size);
    assert.equal(ico[entry + 1], size);
    const offset = ico.readUInt32LE(entry + 12);
    const image = ico.subarray(offset, offset + ico.readUInt32LE(entry + 8));
    assert.equal(image.readUInt32BE(16), size);
    assert.equal(image.readUInt32BE(20), size);
    if (size === 32) assert.deepEqual(image, (await get('/favicon-32x32.png?v=6')).raw);
  }
  const png = (await get('/social-preview-v2.png')).raw;
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.match((await get('/robots.txt')).raw.toString(), /Sitemap: https:\/\/hema-archive.com\/sitemap.xml/);
  const xml = (await get('/sitemap.xml')).raw.toString();
  assert.doesNotMatch(xml, /<loc>[^<]*\/archive\/<\/loc>/);
  const sitemapUrls = new Set(Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]));
  const origin = 'https://hema-archive.com';
  const robotsMeta = /<meta\b(?=[^>]*\sname=["'](?:robots|googlebot)["'])(?=[^>]*\scontent=["'][^"']*\b(?:noindex|none)\b)[^>]*>/i;
  assert.ok(sitemapUrls.has(origin + '/'));
  for (const url of sitemapUrls) {
    const target = new URL(url);
    assert.equal(target.origin, origin, url);
    const response = await get(target.pathname + target.search);
    assert.equal(response.status, 200, url);
    assert.match(response.headers['content-type'], /text\/html/i, url);
    assert.doesNotMatch(response.headers['x-robots-tag'] ?? '', /\b(?:noindex|none)\b/i, url);
    assert.doesNotMatch(response.raw.toString().split('</head>')[0], robotsMeta, url);
  }
  // Guest URLs sampled from the Search Console page indexing report on 2026-12-04.
  for (const path of ['/reports/software-3-0/', '/collections/nri/']) {
    assert.equal((await get(path)).status, 404, path);
    assert.ok(!sitemapUrls.has(origin + path), path);
  }
  for (const path of ['/reports/fedotikov-mironov/', '/reports/longsword-a/',
    '/reports/longsword-a/?from=almaty-2026&recordList=catalog%3Drecords']) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    const head = response.raw.toString().split('</head>')[0];
    assert.match(head, robotsMeta, path);
    assert.ok(head.includes(`rel="canonical" href="${origin}${path.split('?')[0]}"`), path);
    assert.ok(!sitemapUrls.has(origin + path), path);
  }
  for (const method of ['GET', 'HEAD']) {
    const result = await get('/collections/ii-i-hema?q=HEMA%20Archive&tag=a&tag=b', method);
    assert.equal(result.status, 308);
    assert.equal(result.headers.location, '/collections/ii-i-hema/?q=HEMA%20Archive&tag=a&tag=b');
  }
  assert.equal((await get('/collections/ii-i-hema/')).status, 200);
  assert.equal((await get('/collections/hema-english')).status, 404);
  for (const method of ['GET', 'HEAD']) {
    const result = await get('/reports/ii-dlya-analiza-hema-boev?t=724&from=ii-i-hema', method);
    assert.equal(result.status, 308);
    assert.equal(result.headers.location, '/reports/ii-dlya-analiza-hema-boev/?t=724&from=ii-i-hema');
  }
  assert.equal((await get('/reports/software-3-0')).status, 404);
  assert.equal((await get('/reports/metodichka')).status, 200);
  const collectionBody = (await get('/collections/ii-i-hema/')).raw.toString();
  assert.match(collectionBody, /<body data-page-catalog/);
  const catalog = JSON.parse(collectionBody.match(/globalThis\.__hema=(.*?)<\/script>/s)[1]);
  const members = new Set(catalog.collections.find(c => c.slug === 'ii-i-hema').items);
  assert.ok(catalog.reports.some(r => members.has(r.slug) && r.overview_theses?.length));
  assert.ok(catalog.reports.every(r => members.has(r.slug) || !r.overview_theses?.length));
  const redirect = await get('/archive/?catalog=records');
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.location, '/?catalog=records');
  const homeBody = home.raw.toString().split('</head>')[1];
  assert.match(homeBody, /href="\/collections\/almaty-2026\/\?catalogOrigin=access%3Dall"/);
  assert.doesNotMatch(homeBody, /key=secret|key%3Dsecret/);
  const allCollections = (await get('/?access=all')).raw.toString().split('</head>')[1];
  assert.match(allCollections, /href="\/collections\/aslamov-nikolay\/\?access=all&amp;catalogOrigin=access%3Dall"/);
  assert.doesNotMatch(homeBody, /sobraniya-core-noname|sobraniya-golden-falcon/);
  assert.match(xml, /https:\/\/hema-archive.com\/reports\/sablya-8\//);
  assert.doesNotMatch(xml, /\/reports\/metodichka\/|\/stats\//);
});

test('verified videos link each clip to its chapter start', () => {
  const report = { slug: 'lecture', title: 'Lecture', overview_theses: ['Introduction'], video: { provider: 'youtube', id: '1EbEuYqIZ48' }, duration: 4786, chapters: [{ title: 'Introduction', start: 0 }] };
  const videoPage = videoMetadata(report, 'https://hema-archive.com');
  const video = JSON.parse(videoPage.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(video['@type'], 'VideoObject');
  assert.ok(video.hasPart.length > 0);
  assert.equal(video.hasPart[0].url, video.url + '?t=' + video.hasPart[0].startOffset);
});
