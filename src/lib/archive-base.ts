import { resolve } from '$app/paths';

// Resolve at the point of use so prerendered pages get their own relative prefix.
export function archiveBase(): string {
	return resolve('/').replace(/\/$/, '');
}
