import { existsSync, readFileSync } from 'node:fs';
import { archiveSite, collectionBreadcrumbs, collectionShareCover, canonicalUrl, socialImage, socialImageAlt } from '../src/lib/site-metadata.js';

import { collectionPosterCandidates, reportShareArtwork } from '../src/lib/catalog-card.js';
import { getVideoPosterUrl } from '../src/lib/utils.ts';

const coverManifest = new URL('../.codex/server-ui/_app/collection-covers.json', import.meta.url);
const covers = existsSync(coverManifest) ? JSON.parse(readFileSync(coverManifest, 'utf8')) : {};

export const catalogCover = slug => covers[slug === 'metodichka' ? 'hema-theory' : slug];

export function publicCollectionCover(collection) {
  return collectionShareCover(collection, slug => covers[slug]);
}

export const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));

/** Only public summaries may be used here, even when the visitor is signed in. */
export function pageMetadata(pathname, origin, collections, reports, isPublic, from = null) {
  let title = `${archiveSite.name} — ${archiveSite.tagline}`;
  let description = archiveSite.description;
  let type = 'website', language = 'ru', noindex = pathname === '/stats/';
  let breadcrumbs = '';
  let cover, imageAlt = socialImageAlt;
  const match = /^\/(reports|collections)\/([\w-]+)\/?$/.exec(pathname);
  if (match) {
    const record = (match[1] === 'reports' ? reports : collections).find(r => r.slug === match[2]);
    if (!record) return null;
    const bySlug = new Map(reports.map(report => [report.slug, report]));
    const collectionArtwork = collection => collectionPosterCandidates(collection, catalogCover, slug => {
      const entry = bySlug.get(slug);
      return entry ? getVideoPosterUrl(entry.video) : undefined;
    })[0];
    title = `${record.title} — ${archiveSite.name}`;
    language = record.language ?? 'ru';
    if (match[1] === 'reports') {
      type = 'article';
      language = collections.some(c => c.language === 'en' && c.items?.includes(record.slug)) ? 'en' : 'ru';
      noindex = !isPublic(record.slug);
      if (!noindex && record.subtitle) description = record.subtitle;
      const artwork = reportShareArtwork(record.slug, collections, from, collectionArtwork);
      if (artwork) {
        cover = artwork.cover;
        imageAlt = artwork.title;
      } else if (!noindex) {
        cover = catalogCover(record.slug);
        if (cover) imageAlt = record.title;
      }
    } else {
      if (record.seoTitle) title = `${record.seoTitle} — ${archiveSite.name}`;
      const item = reports.find(r => record.items?.includes(r.slug) && r.overview_theses?.length && r.title !== 'Закрытая запись');
      description = record.description || record.subtitle || (!record.private && item?.overview_theses[0]) || description;
      noindex = Boolean(record.private);
      breadcrumbs = collectionBreadcrumbs(record, origin);
      cover = collectionArtwork(record);
      if (cover) imageAlt = record.title;
    }
  } else if (pathname === '/stats/') title = `Статистика — ${archiveSite.name}`;
  else if (pathname === '/archive/') {
    title = `Архив — ${archiveSite.name}`;
    description = 'Архивные коллекции с отдельным поиском по материалам.';
  }
  const canonical = canonicalUrl(pathname, origin);
  const image = new URL(cover || socialImage, origin).href;
  const tag = (attribute, key, value) => `<meta data-server-meta ${attribute}="${key}" content="${escapeHtml(value)}" />`;
  return [
    `<title data-server-meta>${escapeHtml(title)}</title>`,
    `<link data-server-meta rel="canonical" href="${escapeHtml(canonical)}" />`,
    cover && type === 'website' ? `<link data-server-meta rel="preload" as="image" href="${escapeHtml(cover)}" />` : '',
    breadcrumbs ? `<script data-server-meta type="application/ld+json">${breadcrumbs}</script>` : '',
    tag('name', 'description', description),
    ...Object.entries({type, site_name: archiveSite.name, title, description, url: canonical,
      locale: language === 'en' ? 'en_US' : 'ru_RU', image, ...(cover ? {} : { 'image:type': 'image/png' }),
      ...(cover ? {} : { 'image:width': '1200', 'image:height': '630' }), 'image:alt': imageAlt})
      .map(([key,value]) => tag('property', 'og:' + key, value)),
    ...Object.entries({card: 'summary_large_image', title, description, image, 'image:alt': imageAlt})
      .map(([key,value]) => tag('name', 'twitter:' + key, value)),
    ...(noindex ? [tag('name', 'robots', 'noindex')] : [])
  ].join('\n');
}

export function sitemap(origin, collections, reports, isPublic) {
  function entry(path, cover) {
    const loc = escapeHtml(canonicalUrl(path, origin));
    const image = cover ? `<image:image><image:loc>${escapeHtml(new URL(cover, origin).href)}</image:loc></image:image>` : '';
    return `<url><loc>${loc}</loc>${image}</url>`;
  }
  const entries = [entry('/'),
    ...collections.filter(c => !c.private).map(c => entry(`/collections/${c.slug}/`, publicCollectionCover(c))),
    ...reports.filter(r => isPublic(r.slug)).map(r => entry(`/reports/${r.slug}/`))];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' +
    entries.join('') + '</urlset>';
}
