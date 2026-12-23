import { hasSearchQuery } from '../src/lib/search-tokenizer.js';
import { catalogState, collectionLinkQuery } from '../src/lib/catalog-navigation.ts';
import { catalogArtwork, recordingSubject, subjectIcon } from '../src/lib/archive-artwork.ts';
import { catalogCover, escapeHtml, publicCollectionCover } from './metadata.mjs';
import { formStyles } from './form-styles.mjs';
import { reportOverview } from '../src/lib/report-overview.js';
import { accessHref, catalogAccess, catalogModes, matchesCatalogAccess } from '../src/lib/catalog-access.js';
import { archiveSite, collectionsSharingRecordings } from '../src/lib/site-metadata.js';
import { facetKeys, collectionReportsMatchingFacets } from '../src/lib/collection-facets.ts';
import { authorNames } from '../src/lib/author-names.js';
import { recordingCard, recordingCredits, creditLine } from '../src/lib/recording-card.js';
import { formatDuration, getVideoPosterUrl } from '../src/lib/utils.ts';
import { archiveSearchHint, compactSearchHint, catalogDate, cardDescription, cardMetadata, collectionPosterCandidates, recentAddition } from '../src/lib/catalog-card.js';

const materialForms = { one: 'материал', few: 'материала', many: 'материалов' };
// The two filenames are selected only from the shared artwork registry.
function subjectArt(name, size) {
  const id = subjectIcon(name);
  if (!id) return '';
  const tooltip = size === 'title' ? ' title="' + escapeHtml(name) + '"' : '';
  return `<span class="subject-art" data-size="${size}" data-artwork="${id}" aria-hidden="true"${tooltip} style="--day:url('/artwork/${id}-light.webp');--night:url('/artwork/${id}-dark.webp')"></span>`;
}

const russianPlural = new Intl.PluralRules('ru');
const chapterForms = { one: 'глава', few: 'главы', many: 'глав' };

function collectionMaterials(collection, items, isPublic) {
  const english = collection.language === 'en';
  function linkList(records) {
    return '<ul>' + records.map(record => {
      const link = `<a href="/reports/${encodeURIComponent(record.slug)}/">${escapeHtml(record.title)}</a>`;
      if (!collection.hema) return `<li>${link}</li>`;
      const details = [];
      if (Number.isFinite(record.duration) && record.duration >= 1) {
        const seconds = Math.floor(record.duration);
        const minutes = Math.floor(seconds / 60);
        const clock = minutes >= 60
          ? Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
          : String(minutes);
        details.push(`<time datetime="PT${seconds}S">${clock}:${String(seconds % 60).padStart(2, '0')}</time>`);
      }
      const count = record.chapterCount;
      if (Number.isInteger(count) && count > 0) {
        const noun = english ? (count === 1 ? 'chapter' : 'chapters') : chapterForms[russianPlural.select(count)];
        details.push(`${count} ${noun}`);
      }
      if (!isPublic(record.slug)) details.push(english ? 'Video requires a key' : 'Видео по ключу');
      return '<li>' + [link, ...details].join(' · ') + '</li>';
    }).join('') + '</ul>';
  }
  if (!collection.hema || !collection.sections?.length) return linkList(items);
  const bySlug = new Map(items.map(item => [item.slug, item]));
  const sections = collection.sections.map((section, index) => ({
    id: 'section-' + (index + 1),
    title: escapeHtml(section.title),
    items: section.items.map(slug => bySlug.get(slug)).filter(Boolean)
  })).filter(section => section.items.length);
  if (!sections.length) return linkList(items);

  const label = collection.language === 'en' ? 'Collection sections' : 'Разделы коллекции';
  const navigation = sections.length > 1
    ? '<nav aria-label="' + label + '"><ul>' + sections.map(section =>
      `<li><a href="#${section.id}">${section.title}</a></li>`).join('') + '</ul></nav>'
    : '';
  const content = sections.map(section =>
    `<section id="${section.id}"><h2>${section.title}</h2>${linkList(section.items)}</section>`).join('');
  const listed = new Set(sections.flatMap(section => section.items.map(item => item.slug)));
  const remaining = items.filter(item => !listed.has(item.slug));
  return navigation + content + (remaining.length ? linkList(remaining) : '');
}

function catalogNavigation(collections, reports) {
  const visible = collections.filter(c => c.hema && !c.private && !c.catalogHidden);
  const reportSlugs = new Set(reports.map(report => report.slug));
  const links = visible.map(collection => {
    const count = collection.items.filter(slug => reportSlugs.has(slug)).length;
    const english = collection.language === 'en';
    const title = escapeHtml(collection.seoTitle || collection.title);
    const href = '/collections/' + encodeURIComponent(collection.slug) + '/';
    return `<li><a href="${href}"${english ? ' lang="en" hreflang="en"' : ''}><span>${title}</span><small>${count} ${materialForms[russianPlural.select(count)]}${english ? ' · на английском' : ''}</small></a></li>`;
  });
  return `<nav aria-labelledby="public-collections"><h2 id="public-collections">Коллекции HEMA</h2><ul>${links.join('')}</ul></nav>`;
}

// The 404 used to be bare browser HTML; it now shares the archive's server-page styles so a dead link
// still looks like the archive and offers a way back.
const missingMark = '<svg class="archive-mark" viewBox="0 0 32 32" width="38" height="38" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="5" fill="currentColor"/><path d="M12 8.5v13l11-6.5zM7 25h18" fill="none" stroke="var(--paper)" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const missingStyles = `.missing-catalog ul{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.missing-catalog li{border-bottom:1px solid var(--line);color:var(--ink-soft)}
.missing-catalog a{display:flex;flex-direction:column;justify-content:center;gap:2px;min-height:44px;padding-block:10px;font-weight:600;text-decoration:none}
.missing-catalog small{font-size:.875rem;font-weight:400;color:var(--ink-soft)}
.missing-catalog h2{margin-top:32px}
.missing-home{display:inline-flex;align-items:center;min-height:44px}`;

export function missingArchivePage(isCollection, collections, reports) {
  const title = isCollection ? 'Коллекция не найдена' : 'Запись не найдена';
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><script src="/initial-theme.js"></script><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} — ${archiveSite.name}</title><link rel="icon" href="/favicon.svg"><style>${formStyles}\n${missingStyles}</style></head>` +
    `<body><a class="skip" href="#content">К содержимому</a><div class="sheet"><header class="masthead"><a class="wordmark" href="/">${missingMark}<span class="wordmark-main">${archiveSite.name}</span></a></header>` +
    `<main id="content" tabindex="-1"><h1>${title}</h1><p>По этому адресу материал недоступен: ссылка устарела или запись убрали из архива.</p><p><a class="missing-home" href="/">Открыть каталог архива →</a></p>` +
    `<div class="missing-catalog">${catalogNavigation(collections, reports)}</div></main></div></body></html>`;
}

function publicPage(title, content, { home = false, english = false, records = false, intake = false, artwork = '' } = {}) {
  const brand = '<svg class="archive-mark" viewBox="0 0 32 32" width="38" height="38" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="5" fill="currentColor"/><path d="M12 8.5v13l11-6.5zM7 25h18" fill="none" stroke="var(--paper)" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  const wordmark = home ? '<h1 class="wordmark-main">' + escapeHtml(title) + '</h1>'
    : '<span class="wordmark-main">' + archiveSite.name + '</span>';
  // This runs while the opening tag is parsed, before the long list can paint.
  // With scripts disabled or blocked the disclosure stays open.
  return `<main id="public-report-html"><div class="masthead"><div class="masthead-inner archive-header"><a class="wordmark community" href="/">${brand}${wordmark}</a>
    <div class="header-catalog"><nav class="archive-nav" aria-label="${english ? 'Archive navigation' : 'Навигация по архиву'}"><a href="/"${home && !records ? ' aria-current="page"' : ''}>${english ? 'Collections' : 'Коллекции'}</a><a href="/?catalog=records"${records ? ' aria-current="page"' : ''}>${english ? 'Recordings' : 'Записи'}</a></nav>
    ${intake ? '<a class="submit-video" href="/submit/" aria-label="Добавить видео"><span class="submit-full">Добавить видео</span><span class="submit-short" aria-hidden="true">＋ Видео</span></a>' : ''}</div></div></div>
    ${home ? content : `<div class="initial-reading"><h1>${artwork}${escapeHtml(title)}</h1>
    <details open><summary>${english ? 'Text version' : 'Текстовая версия'}</summary><script>document.currentScript.parentElement.open=false</script>${content}</details></div>`}</main>`;
}

function accessLinks(params, accessMode, english = false) {
  const links = catalogModes.map(mode => {
    const href = accessHref(params, mode.value) + '&saveAccess=1';
    return `<a href="${escapeHtml(href)}"${accessMode === mode.value ? ' aria-current="true"' : ''}>${mode[english ? 'en' : 'ru']}</a>`;
  });
  return `<nav class="catalog-access" aria-label="${english ? 'Filter by access' : 'Фильтр по доступу'}">${links.join('')}</nav>`;
}

function catalogLanding(collections, reports, allowed, params, intake, accessMode) {
  const records = params.get('catalog') === 'records';
  const query = params.get('q') ?? '';
  const selected = params.getAll('filter.collections');
  const canonical = new Map([['Longsword','Длинный меч'], ['Sword and Buckler','Меч и баклер'], ['Petr Vasiliev','Пётр Васильев']]);
  const facets = Object.fromEntries(facetKeys.map(key => [key, params.getAll('filter.' + key).map(value =>
    key === 'weapons' || key === 'authors' ? canonical.get(value) ?? value : value)]));
  facets.authors = authorNames(facets.authors);
  const aliases = { 'Длинный меч': 'Longsword', 'Меч и баклер': 'Sword and Buckler', 'Пётр Васильев': 'Petr Vasiliev' };
  for (const values of Object.values(facets)) values.push(...values.map(value => aliases[value]).filter(Boolean));
  const visible = collections.filter(c => c.hema && (!c.private || c.items.some(allowed)) && !c.catalogHidden &&
    (!selected.length || selected.includes(c.slug)) && collectionReportsMatchingFacets(c, facets).some(slug => matchesCatalogAccess(accessMode, allowed(slug))));
  const bySlug = new Map(reports.filter(r => r.title !== 'Закрытая запись').map(r => [r.slug, r]));
  const heading = records ? (accessMode === 'all' ? 'Все записи' : accessMode === 'full' ? 'Доступные мне записи' : 'Записи по ключу') : 'Коллекции';
  const preservedFilters = [...params].filter(([key]) => ['access','catalog',...facetKeys.map(key => 'filter.' + key),'filter.collections'].includes(key))
    .map(([key,value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`).join('');
  const scrollSearch = !hasSearchQuery(query);
  const search = `<form class="initial-search" role="search" action="/" method="get">
    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
    <input type="search" name="q" aria-label="Поиск по архиву" value="${escapeHtml(query)}" placeholder="${archiveSearchHint}" enterkeyhint="search">
    <span class="initial-search-hint" aria-hidden="true">${scrollSearch ? compactSearchHint : archiveSearchHint}</span>
    ${preservedFilters}
    <button type="submit">Найти</button></form>`;
  let listing;
  if (records) {
    const owners = new Map();
    for (const collection of visible) {
      for (const slug of collectionReportsMatchingFacets(collection, facets)) {
        if (!owners.has(slug)) owners.set(slug, collection);
      }
    }
    const entries = [...owners.keys()].map(slug => bySlug.get(slug)).filter(r => r && matchesCatalogAccess(accessMode, allowed(r.slug)));
    entries.sort((a,b) => (Date.parse(b.addedAt) || 0) - (Date.parse(a.addedAt) || 0) || a.title.localeCompare(b.title,'ru'));
    listing = '<ul class="initial-records">' + entries.map((report, index) => {
      const collection = owners.get(report.slug);
      const credits = recordingCredits(report.slug, collections);
      const { title, byline: fallbackByline, poster, description } = recordingCard(report, collection, catalogCover, credits.authors, getVideoPosterUrl(report.video));
      const byline = creditLine(credits) || fallbackByline;
      const href = escapeHtml('/reports/' + encodeURIComponent(report.slug) + '/?' + new URLSearchParams({from: collection.slug, recordList: params.toString()}));
      const date = Date.parse(report.addedAt);
      return `<li class="record-row"><a class="record-link" id="entry-${escapeHtml(report.slug)}" href="${href}" aria-label="${escapeHtml(title)}">
        <span class="record-cover">${poster ? '<img src="' + escapeHtml(poster) + '" width="480" height="270" alt="" loading="' + (index ? 'lazy' : 'eager') + '">' : ''}
        ${report.duration ? '<span class="record-duration">' + formatDuration(report.duration) + '</span>' : ''}</span>
        <span class="entry-title">${subjectArt(recordingSubject(report.slug, collection), 'title')}${escapeHtml(title)}</span><span class="record-byline">${escapeHtml(byline)}</span>
        ${description ? '<span class="record-description">' + escapeHtml(description) + '</span>' : ''}</a>
        <div class="record-footer">${Number.isFinite(date) ? '<time datetime="' + escapeHtml(report.addedAt) + '">' + catalogDate.format(date) + '</time>' : '<span>Дата неизвестна</span>'}
        ${allowed(report.slug) ? '' : '<a class="synopsis-link" href="' + href + '#public-synopsis">Читать пересказ</a><a class="row-key" href="' + href + '#recording-access" aria-label="Ввести ключ · ' + escapeHtml(title) + '">Ввести ключ</a>'}</div></li>`;
    }).join('') + '</ul>';
  } else {
    const rank = c => {
      const count = c.items.filter(allowed).length;
      return count === c.items.length ? (c.slug === 'almaty-2026' ? -1 : 0) : count ? 1 : 2;
    };
    const recent = params.get('sort') !== 'popular';
    visible.sort((a,b) => (recent ? (Date.parse(b.lastAddedAt) || 0) - (Date.parse(a.lastAddedAt) || 0) : 0) || rank(a) - rank(b));
    listing = '<div class="initial-grid">' + visible.map((c,i) => {
      const count = c.items.filter(slug => bySlug.has(slug)).length;
      const [cover] = collectionPosterCandidates(c, catalogCover, slug => {
        const report = bySlug.get(slug);
        return report ? getVideoPosterUrl(report.video) : undefined;
      });
      const subtitle = cardDescription(c);
      const openCount = c.items.filter(allowed).length;
      const { details, weapons } = cardMetadata(c);
      const labels = weapons.map(name => '<span class="weapon-label">' + subjectArt(name, 'label') + escapeHtml(name) + '</span>').join(' ');
      const meta = [recent && recentAddition(c.lastAddedAt), !openCount && count && 'Видео по ключу'];
      return `<a class="collection initial-card" href="/collections/${encodeURIComponent(c.slug)}/${escapeHtml(collectionLinkQuery(c, params, accessMode, params.has('access') ? '?access=' + accessMode : '', facets))}"${c.language === 'en' ? ' hreflang="en"' : ''}${c.seoTitle ? ' title="' + escapeHtml(c.seoTitle) + '"' : ''}>
        ${cover ? `<img src="${escapeHtml(cover)}" width="320" height="180" alt="" loading="${i ? 'lazy' : 'eager'}">` : ''}
        <div><h3>${escapeHtml(c.title)}</h3>${openCount > 0 && openCount < count ? `<small>${accessMode === 'locked' ? 'По ключу ' + (count - openCount) : 'Доступно ' + openCount} из ${count}</small>` : ''}${subtitle ? '<p>' + escapeHtml(subtitle) + '</p>' : ''}</div>
        <small><span>${count} ${materialForms[russianPlural.select(count)]}</span>${details.length ? '<span>' + escapeHtml(details.join(' · ')) + '</span>' : ''}${labels ? '<span class="card-weapons">' + labels + '</span>' : ''}${meta.filter(Boolean).map(text => '<span>' + escapeHtml(text) + '</span>').join('')}</small></a>`;
    }).join('') + '</div>';
  }
  const sortForm = `<form action="/" method="get" class="initial-sort">${preservedFilters}
    <select name="sort" aria-label="Сортировка коллекций" onchange="this.form.requestSubmit()">
    ${[['recent','Недавно пополнялись'],['access','По доступности'],['popular','Популярные за 30 дней']]
      .map(([value,label]) => `<option value="${value}"${value === params.get('sort') ? ' selected' : ''}>${label}</option>`).join('')}</select>
    <noscript><button>Применить</button></noscript></form>`;
  const listHeading = `<h2 id="public-collections"${records ? '' : ' class="sr-only"'}>${heading}</h2>`;
  const banner = catalogArtwork(params.get('art'), records);
  const picture = (right = false) => `<picture class="${right ? 'scroll-right' : 'catalog-banner'}">
    <img src="${banner.src}" srcset="${banner.srcset}" sizes="${banner.sizes}" width="${banner.width}" height="${banner.height}" alt="${right ? '' : escapeHtml(banner.alt)}" fetchpriority="high">
  </picture>`;
  const artwork = scrollSearch
    ? `<div class="scroll-art">${picture()}${picture(true)}</div>` : '';
  const content = `${artwork}<div class="container initial-catalog">${search}${accessLinks(params, accessMode)}${query.trim()
    ? '<h2>Результаты поиска</h2><noscript><p>Для поиска по главам и расшифровкам включите JavaScript.</p>' + listHeading + listing + '</noscript>'
    : listHeading + (records ? '' : sortForm) + listing}<p>${escapeHtml(archiveSite.description)}</p></div>`;
  return publicPage(archiveSite.name, scrollSearch ? `<div class="scroll-layout" data-scroll="${banner.id}">${content}</div>` : content, { home: true, records, intake });
}

export function catalogHtml(pathname, collections, reports, allowed, params = new URLSearchParams(), intake = false, accessMode = catalogAccess(params, '')) {
  if (pathname === '/') {
    const state = catalogState(params);
    if (params.has('art')) state.set('art', params.get('art'));
    return catalogLanding(collections, reports, allowed, state, intake, accessMode);
  }
  const collection = collections.find(c => !c.private && pathname.replace(/\/$/, '') === '/collections/' + c.slug);
  if (!collection) return '';
  const summaries = new Map(reports.map(r => [r.slug, r]));
  const items = collection.items.filter(slug => matchesCatalogAccess(accessMode, allowed(slug))).map(slug => summaries.get(slug)).filter(r => r && r.title !== 'Закрытая запись');
  const cover = publicCollectionCover(collection);
  const visible = new Set(items.map(r => r.slug));
  const related = collectionsSharingRecordings(collection, collections).filter(other => other.items.some(slug => visible.has(slug)));
  const label = collection.language === 'en' ? 'Collections with shared recordings' : 'Коллекции с общими записями';
  const navigation = related.length
    ? `<nav aria-labelledby="shared-collections-title"><h2 id="shared-collections-title">${label}</h2><ul>` +
      related.map(other => '<li>' + collectionLink(other, params.has('access') ? '?access=' + accessMode : '') + '</li>').join('') + '</ul></nav>'
    : '';
  return publicPage(collection.title, (cover ? `<img src="${escapeHtml(cover)}" alt="" width="96" height="96" style="object-fit:cover">` : '') +
    `<p>${escapeHtml(collection.description || collection.subtitle || '')}</p>` +
    accessLinks(params, accessMode, collection.language === 'en') +
    collectionMaterials(collection, items, allowed) + navigation, { artwork: subjectArt(collection.slug, 'heading'), english: collection.language === 'en' });
}

function collectionLink(collection, query = '') {
  return `<a href="/collections/${encodeURIComponent(collection.slug)}/${query}">${escapeHtml(collection.title)}</a>`;
}

function backToRecordings(params, slug, english) {
  const list = new URLSearchParams(params.get('recordList') ?? '');
  if (list.get('catalog') !== 'records') return '';
  const href = '/?' + list.toString() + '#entry-' + encodeURIComponent(slug);
  return '<a href="' + escapeHtml(href) + '">' + (english ? 'Back to recordings' : 'К списку записей') + '</a>';
}

export function gatedReportNavigation(slug, collections, params = new URLSearchParams(), preview) {
  const memberships = collections.filter(collection => collection.items.includes(slug));
  if (memberships.some(collection => collection.private)) return '';
  const parents = memberships.filter(collection => collection.hema && !collection.catalogHidden);
  if (!parents.length) return '';
  const english = memberships.some(collection => collection.language === 'en');
  const synopsis = preview?.slug === slug ? reportOverview(preview).join(' ') || preview.subtitle : '';
  const summary = synopsis ? `<section id="public-synopsis"><h2>${english ? 'About the video' : 'Кратко о видео'}</h2><p>${escapeHtml(synopsis)}</p></section>` : '';
  const title = english ? 'Video requires a key' : 'Видео по ключу';
  const message = english ? 'Enable JavaScript to enter your access key.' : 'Чтобы ввести ключ доступа, включите JavaScript.';
  const label = english ? 'Collections containing this recording' : 'Коллекции с этой записью';
  return `<noscript><main id="recording-access">${backToRecordings(params, slug, english)}<h1>${title}</h1>${summary}<p>${message}</p><nav aria-label="${label}"><h2>${label}</h2><ul>` +
    parents.map(collection => '<li>' + collectionLink(collection) + '</li>').join('') + '</ul></nav></main></noscript>';
}

export function publicReportHtml(report, collections, params = new URLSearchParams()) {
  const parents = collections.filter(c => !c.private && !c.catalogHidden && c.items.includes(report.slug));
  const parent = parents.find(c => c.slug === params.get('from')) ?? parents[0];
  const links = [backToRecordings(params, report.slug, parents.some(c => c.language === 'en')), ...parents.map(c => collectionLink(c))].filter(Boolean);
  const overview = reportOverview(report).map(text => `<p>${escapeHtml(text)}</p>`).join('');
  const chapters = report.chapters.map(chapter => `<li>${escapeHtml(chapter.title)}</li>`).join('');
  return publicPage(report.title, (links.length ? '<nav>' + links.join(' · ') + '</nav>' : '') +
    `<p>${escapeHtml(report.subtitle ?? '')}</p>${overview}<ol>${chapters}</ol>`,
    { artwork: subjectArt(recordingSubject(report.slug, parent), 'title'), english: collections.some(c => c.language === 'en' && c.items.includes(report.slug)) });
}

// Source metadata verified against the public YouTube watch pages on 2026-11-25.
const videoSources = new Map([
  ['1EbEuYqIZ48', { uploadDate: '2026-11-06T10:22:42-08:00', duration: 4786 }],
]);

export function videoMetadata(report, origin) {
  const id = report?.video?.id;
  const source = videoSources.get(id);
  if (report?.video?.provider !== 'youtube' || !source) return '';
  const url = new URL('/reports/' + encodeURIComponent(report.slug) + '/', origin).href;
  const data = {
    '@context': 'https://schema.org', '@type': 'VideoObject', url,
    name: report.title, description: reportOverview(report).join(' ') || report.subtitle,
    uploadDate: source.uploadDate, thumbnailUrl: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
    duration: 'PT' + source.duration + 'S',
    hasPart: report.chapters.map((c, index) => ({
      '@type': 'Clip', name: c.title, startOffset: Math.ceil(c.start),
      endOffset: Math.min(source.duration, Math.ceil(report.chapters[index + 1]?.start ?? report.duration)),
      url: url + '?t=' + Math.ceil(c.start)
    }))
  };
  return '<script type="application/ld+json">' + JSON.stringify(data).replaceAll('<', '\\u003c') + '</script>';
}
