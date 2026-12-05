import { archiveBase } from '#lib/archive-base.ts';
import { configureSearchBase } from '#lib/search-core.ts';
configureSearchBase(archiveBase());

export type {
	SearchHitKind,
	SearchMatchKind,
	SearchResultKind,
	SearchScope,
	SearchResponse,
	SearchZone,
	SearchHit,
	ReportGroup,
	ChapterGroup
} from '#lib/search-types.ts';
export {
	searchReports,
	searchReportsExact,
	searchReport,
	searchReportExact,
	searchScoped,
	resetSearchIndex,
	preloadSearchIndex,
	whenSearchComplete
} from '#lib/search-core.ts';
export { groupByReport, groupByChapter } from '#lib/search-group.ts';
