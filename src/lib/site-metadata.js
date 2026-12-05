/** Shared by the browser and the server response seen by link crawlers. */
export const archiveSite = {
	name: 'HEMA-архив',
	tagline: 'Видео об историческом фехтовании',
	description: 'Тренировки, семинары и разборы боёв по историческому фехтованию. Ищите приёмы в главах и расшифровках и переходите к нужному моменту видео.',
	origin: 'https://hema-archive.com'
};

export const socialImage = '/social-preview-v1.png';
export const socialImageAlt = 'HEMA-архив — видео об историческом фехтовании';

/** Strip search state, passwords and timecodes from the public page identity.
 * @param {string} pathname
 * @param {string} origin
 */
export function canonicalUrl(pathname, origin) {
	const url = new URL(origin);
	url.pathname = pathname.endsWith('/') ? pathname : pathname + '/';
	url.search = '';
	url.hash = '';
	return url.href;
}

/** @param {{slug:string,title:string,hema?:boolean,private?:boolean,isolated?:boolean,archived?:boolean}} collection @param {string} origin */
export function collectionBreadcrumbs(collection, origin) {
 if (!collection.hema || collection.private || collection.isolated || collection.archived) return '';
 const home = canonicalUrl('/', origin);
 const item = canonicalUrl('/collections/' + encodeURIComponent(collection.slug) + '/', origin);
 return JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
   { '@type': 'ListItem', position: 1, name: archiveSite.name, item: home },
   { '@type': 'ListItem', position: 2, name: collection.title, item }
  ]
 }).replaceAll('<', '\\u003c');
}

/** @type {Record<string, string>} */
const featuredRecordings = {
	'petr-vasilev': 'tsentralnaya-pozitsiya-dlinnyy-mech',
	'silovaya-konditsionnaya': 'silovaya-konditsiya-hema',
	'golden-falcon-astana': 'hema-prednamerennye-ekspromtnye'
};

/** @param {{slug:string, items:readonly string[]}} collection */
export function leadRecording(collection) {
 return featuredRecordings[collection.slug] || collection.items[0];
}

/** @param {{slug:string, items:readonly string[], hema?:boolean, private?:boolean}} collection
 * @param {(slug:string) => string | undefined} lookup */
export function collectionShareCover(collection, lookup) {
 if (!collection.hema || collection.private) return undefined;
 const own = lookup(collection.slug);
 if (own) return own;
 const lead = leadRecording(collection);
 return lead && collection.items.includes(lead) ? lookup(lead) : undefined;
}

/** @param {import('./data/collections').Collection} source
 * @param {readonly import('./data/collections').Collection[]} catalog */
export function collectionsSharingRecordings(source, catalog) {
  if (!source.hema || source.private || source.isolated || source.archived) return [];
  const recordings = new Set(source.items);
  for (const collection of catalog) {
    if (collection.private) {
      for (const slug of collection.items) recordings.delete(slug);
    }
  }
  return catalog.filter(collection =>
    collection.slug !== source.slug && collection.hema && !collection.private &&
    !collection.catalogHidden && !collection.isolated && !collection.archived &&
    collection.items.some(slug => recordings.has(slug))
  );
}
