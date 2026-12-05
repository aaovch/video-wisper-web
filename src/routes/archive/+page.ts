import { redirect } from '@sveltejs/kit';
import { archiveBase } from '#lib/archive-base.ts';
import { communityArchive } from '#lib/site.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	if (communityArchive) redirect(307, archiveBase() + '/' + url.search + url.hash);
};
