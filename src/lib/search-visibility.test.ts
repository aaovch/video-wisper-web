import { describe, expect, it } from 'vitest';
import {
	catalogReportSlugs,
	discoverableReportSlugs,
	isReportLocked,
	searchableReportSlugs,
	visibleSubset
} from '#lib/search-visibility.ts';
import {
	accessTargetToken,
	canAccessReport,
	canEnterCollection,
	collectionGate,
	getCollection,
	hasFullCollectionAccess,
	reportGate,
	collections,
	type Collection
} from '#lib/data/collections.ts';

describe('search visibility', () => {
	it('accepts keys from other collections for shared recordings without broadening internal gates', () => {
		const petr = getCollection('petr-vasilev')!;
		expect(collectionGate(petr).map(target => target.id)).toContain('lager-vladivostok');
		expect(new Set(collectionGate(petr).map(target => target.id)).size).toBe(collectionGate(petr).length);
		const internal = getCollection('sobraniya-core-noname')!;
		expect(collectionGate(internal).map(target => target.id)).toEqual(['sobraniya-core-noname']);
		expect(collectionGate(petr).map(target => target.id)).not.toContain('sobraniya-core-noname');
	});

	it('keeps the tactics collection public while gating its video independently', () => {
		expect(getCollection('shkola-stal')?.access?.master).toBeUndefined();
		expect(reportGate('taktika-4-0-balenko').map((target) => target.id)).toEqual(['report:taktika-4-0-balenko']);
		expect(searchableReportSlugs([], 'all')).not.toContain('taktika-4-0-balenko');
		expect(searchableReportSlugs(['shkola-stal'], 'all')).not.toContain('taktika-4-0-balenko');
		expect(searchableReportSlugs(['report:taktika-4-0-balenko'], 'all')).toContain('taktika-4-0-balenko');
	});

	it('gates the central-position seminar without locking Petr Vasiliev’s other reports', () => {
		const slug = 'tsentralnaya-pozitsiya-dlinnyy-mech';
		const collection = getCollection('petr-vasilev')!;
		const [target] = reportGate(slug);
		expect(collection.access?.master).toBeUndefined();
		expect(target.id).toBe(`report:${slug}`);
		expect(canAccessReport(slug, [])).toBe(false);
		expect(searchableReportSlugs([], 'all')).not.toContain(slug);
		expect(canAccessReport(slug, [accessTargetToken(target)])).toBe(true);
		expect(searchableReportSlugs([accessTargetToken(target)], 'all')).toContain(slug);
		expect(canAccessReport('gruppa-a-1-vvodnaya', [])).toBe(false);
		expect(canAccessReport('ii-dlya-analiza-hema-boev', [])).toBe(true);
	});

	it('opens both selected NoName reports with one package key', () => {
		const selected = [
			'prostaya-ataka-mikrotsikl-1-dlinnyy-mech',
			'ukoly-mezotsikl-1-dlinnyy-mech'
		];
		const targets = selected.map((slug) => reportGate(slug));
		expect(targets.map((gate) => gate.map((target) => target.id))).toEqual([
			['noname-training', 'noname-training:longsword-cycles'],
			['noname-training', 'noname-training:longsword-cycles']
		]);
		const token = accessTargetToken(targets[0][1]);
		for (const slug of selected) {
			expect(canAccessReport(slug, [])).toBe(false);
			expect(canAccessReport(slug, [token])).toBe(true);
		}
		expect(canAccessReport('mech-i-bakler-mikrotsikl-1-osnovy', [])).toBe(false);
		expect(canAccessReport('mech-i-bakler-mikrotsikl-1-osnovy', [token])).toBe(false);
		expect(canEnterCollection(getCollection('noname-training')!, [token])).toBe(true);
		expect(hasFullCollectionAccess(getCollection('noname-training')!, [token])).toBe(false);
	});

	it('requires distinct master keys for all four NoName collections and their direct reports', () => {
		const slugs = [
			'noname-training',
			'noname',
			'sobraniya-core-noname',
			'noname-kurs-dlya-trenerov'
		];
		const tokens = slugs.map((slug) => {
			const collection = getCollection(slug)!;
			const master = reportGate(collection.items[0]).find((target) => target.id === slug)!;
			expect(collection.protectedReports).toBe(true);
			expect(collection.access?.master?.passwordHint).toBe('За ключом обратитесь к организатору.');
			expect(canEnterCollection(collection, [])).toBe(!collection.private);
			for (const reportSlug of collection.items) {
				expect(reportGate(reportSlug).some((target) => target.id === slug), reportSlug).toBe(true);
				expect(canAccessReport(reportSlug, []), reportSlug).toBe(false);
				expect(canAccessReport(reportSlug, [accessTargetToken(master)]), reportSlug).toBe(true);
			}
			return accessTargetToken(master);
		});
		expect(new Set(tokens).size).toBe(slugs.length);
		expect(canEnterCollection(getCollection('sobraniya-core-noname')!, ['sobraniya-core-noname@1'])).toBe(false);
		expect(canAccessReport(getCollection('noname-kurs-dlya-trenerov')!.items[0], ['noname-kurs-dlya-trenerov@1'])).toBe(false);
	});

	it('allows browsing ordinary collections while keeping both sets of internal meetings private', () => {
		expect(canEnterCollection(getCollection('aslamov-nikolay')!, [])).toBe(true);
		expect(discoverableReportSlugs([], 'all')).toContain('borba-i-polumech-aslamov');
		for (const slug of ['sobraniya-core-noname', 'sobraniya-golden-falcon']) {
			const collection = getCollection(slug)!;
			expect(collection.private).toBe(true);
			expect(canEnterCollection(collection, [])).toBe(false);
			for (const reportSlug of collection.items) {
				expect(canAccessReport(reportSlug, [])).toBe(false);
				expect(discoverableReportSlugs([], 'all')).not.toContain(reportSlug);
				expect(discoverableReportSlugs([accessTargetToken(collection.access!.master!)], 'all')).toContain(reportSlug);
			}
		}
	});

	it('treats a collection password as a master key over package and video keys', () => {
		const fixture: Collection = {
			slug: 'course',
			title: 'Course',
			subtitle: 'Fixture',
			items: ['a', 'b', 'c'],
			access: {
				master: { id: 'course', password: 'master', credentialVersion: 2 },
				passes: [
					{ id: 'course:pack', title: 'Pack', items: ['a', 'b'], password: 'pack' },
					{ id: 'course:video-c', title: 'Video C', items: ['c'], password: 'video' }
				]
			}
		};
		const gateA = reportGate('a', [fixture]);
		const gateC = reportGate('c', [fixture]);
		const masterToken = accessTargetToken(gateA.find((target) => target.kind === 'master')!);
		const packToken = accessTargetToken(gateA.find((target) => target.id === 'course:pack')!);
		const videoToken = accessTargetToken(gateC.find((target) => target.id === 'course:video-c')!);

		expect(gateA.map((target) => target.id)).toEqual(['course', 'course:pack']);
		expect(canAccessReport('a', [masterToken], [fixture])).toBe(true);
		expect(canAccessReport('c', [masterToken], [fixture])).toBe(true);
		expect(canAccessReport('a', [packToken], [fixture])).toBe(true);
		expect(canAccessReport('c', [packToken], [fixture])).toBe(false);
		expect(canAccessReport('c', [videoToken], [fixture])).toBe(true);
		expect(canAccessReport('a', [videoToken], [fixture])).toBe(false);
		expect(canEnterCollection(fixture, [packToken])).toBe(true);
		expect(hasFullCollectionAccess(fixture, [packToken])).toBe(false);
		expect(hasFullCollectionAccess(fixture, [masterToken])).toBe(true);
	});

	it('invalidates a saved unlock when a credential version changes', () => {
		const fixture: Collection = {
			slug: 'versioned',
			title: 'Versioned',
			subtitle: 'Fixture',
			items: ['a'],
			access: { master: { id: 'versioned', password: 'new', credentialVersion: 2 } }
		};
		expect(canAccessReport('a', ['versioned@1'], [fixture])).toBe(false);
		expect(canAccessReport('a', ['versioned@2'], [fixture])).toBe(true);
	});
	it('keeps internal recordings private even if another collection links to them', () => {
		const source: Collection[] = [
			{slug:'internal',title:'Internal',subtitle:'',items:['meeting'],private:true,access:{master:{id:'internal',password:'secret'}}},
			{slug:'public',title:'Public',subtitle:'',items:['meeting']},
			{slug:'course',title:'Course',subtitle:'',items:['meeting'],access:{master:{id:'course',password:'course'}}}
		];
		expect(reportGate('meeting', source).map(t => t.id)).toEqual(['internal']);
		expect(canAccessReport('meeting', ['course'], source)).toBe(false);
		expect(canAccessReport('meeting', ['internal'], source)).toBe(true);
	});
	it('hides reports that only belong to locked collections', () => {
		expect(searchableReportSlugs([])).not.toContain('metodichka');
	});

	it('keeps locked reports discoverable in the catalog scope without exposing their content', () => {
		expect(catalogReportSlugs()).toContain('metodichka');
		expect(isReportLocked('metodichka', [])).toBe(true);
		expect(isReportLocked('metodichka', ['hema-theory'])).toBe(false);
	});

	it('keeps individually gated videos discoverable until their own password is entered', () => {
		expect(catalogReportSlugs('all')).toContain('taktika-4-0-balenko');
		expect(isReportLocked('taktika-4-0-balenko', ['shkola-stal'])).toBe(true);
		expect(isReportLocked('taktika-4-0-balenko', ['report:taktika-4-0-balenko'])).toBe(false);
	});

	it('restores locked reports after their collection is unlocked', () => {
		expect(searchableReportSlugs(['hema-theory'])).toContain('metodichka');
	});

	it('gates Core NoName meeting reports with their collection', () => {
		expect(searchableReportSlugs([])).not.toContain('sobranie-core-noname-1');
		expect(searchableReportSlugs(['sobraniya-core-noname@1'])).not.toContain('sobranie-core-noname-1');
		expect(searchableReportSlugs(['sobraniya-core-noname@2'])).toContain('sobranie-core-noname-1');
	});

	it('keeps public HEMA reports searchable', () => {
		const visible = searchableReportSlugs([]);
		expect(visible).toContain('ii-dlya-analiza-hema-boev');
		expect(visible).not.toContain('nikitin-muzhchiny-zhenshiny');
	});

	it('excludes every other-topic report from all catalog and search areas even after unlocking', () => {
		const otherTopics = collections.filter(collection => !collection.hema).flatMap(collection => collection.items);
		const unlocked = collections.flatMap(collection => collection.access?.master ? [collection.access.master.id] : []);
		for (const area of ['main', 'archive', 'all'] as const) {
			const catalog = catalogReportSlugs(area);
			const searchable = searchableReportSlugs(unlocked, area);
			for (const slug of otherTopics) {
				expect(catalog, slug).not.toContain(slug);
				expect(searchable, slug).not.toContain(slug);
			}
		}
	});

	it('keeps an explicitly empty filtered scope empty', () => {
		expect(visibleSubset([], searchableReportSlugs([]))).toEqual([]);
	});
});


describe('archived collections', () => {
 it('keeps an archived recording out of general search but available in the archive', () => {
  const collection = { ...getCollection('ii-i-hema')!, slug: 'archive-test', archived: true };
  const slug = collection.items[0];
  collections.push(collection);
  try {
   expect(searchableReportSlugs([collection.slug])).not.toContain(slug);
   expect(searchableReportSlugs([], 'archive')).toContain(slug);
   expect(searchableReportSlugs([], 'archive')).not.toContain('longsword-a');
   expect(searchableReportSlugs([], 'all')).toContain(slug);
   expect(searchableReportSlugs([], 'all')).not.toContain('metodichka');
  } finally {
   collections.pop();
  }
 });
});
