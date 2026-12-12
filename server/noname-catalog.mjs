const clubSources = new Map([
  ['noname-training', 'Учебные циклы и практика'],
  ['noname', 'Лагерь 2026'],
  ['noname-kurs-dlya-trenerov', 'Курс для тренеров'],
  ['collection-7f41a6a2a7d7c111', 'Александр Дмитриев — физическая подготовка'],
  ['sobraniya-core-noname', 'Собрания Core NoName']
]);

// Build the reader's navigation from the published snapshot. Source collections
// keep their own upload destinations, pass scopes and historical URLs.
export function noNameCatalog(collections, canReadInternal = () => false) {
  const sections = [];
  const seen = new Set();
  const itemFacets = {};
  const facets = {};
  let lastAddedAt;
  function addSection(title, slugs, collection) {
    const items = [];
    for (const slug of slugs) {
      if (seen.has(slug)) continue;
      seen.add(slug);
      items.push(slug);
      const values = {...collection.facets, ...collection.itemFacets?.[slug]};
      itemFacets[slug] = values;
      for (const [key, entries] of Object.entries(values)) {
        facets[key] = [...new Set([...(facets[key] ?? []), ...entries])];
      }
    }
    if (items.length) sections.push({title, items});
  }
  for (const [slug, label] of clubSources) {
    const source = collections.find(c => c.slug === slug);
    if (!source || (source.private && !canReadInternal(source))) continue;
    if (source.lastAddedAt && (!lastAddedAt || Date.parse(source.lastAddedAt) > Date.parse(lastAddedAt))) {
      lastAddedAt = source.lastAddedAt;
    }
    for (const section of source.sections ?? []) {
      let title = slug === 'noname' ? label + ' — ' + section.title : section.title;
      if (slug === 'noname-training' && section.title === 'Добавленные записи') {
        addSection('Судейство', section.items.filter(s => s === 'sudya-na-turnire-roli-signaly-i-resheniya'), source);
        title = label;
      }
      addSection(title, section.items, source);
    }
    addSection(label, source.items, source);
  }
  if (!sections.length) return collections;
  const hub = {
    slug: 'noname-club', title: 'NoName', hema: true,
    subtitle: 'Учебные циклы, спарринги, судейство, лагерь 2026 года, курс для тренеров и занятия Александра Дмитриева.',
    sections, items: [...seen], facets, itemFacets, lastAddedAt
  };
  return [...collections.map(c => clubSources.has(c.slug) ? {...c, catalogHidden: true} : c), hub];
}
