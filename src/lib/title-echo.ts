const word = (token: string) => token.toLocaleLowerCase('ru').replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Chapter summaries often open with the chapter title itself, so a result card would print the same words twice.
 * Drops that echo (at least three shared leading words) when enough of the snippet remains to stand alone.
 */
export function withoutTitleEcho(snippet: string, title: string): string {
	const titleWords = title.split(/\s+/).map(word).filter(Boolean);
	const tokens = snippet.split(/(\s+)/);
	let shared = 0;
	let cut = 0;
	for (let i = 0; i < tokens.length; i++) {
		if (/^\s*$/.test(tokens[i])) continue;
		const current = word(tokens[i]);
		if (!current) { cut = i + 1; continue; }
		if (current !== titleWords[shared]) break;
		shared++;
		cut = i + 1;
	}
	if (shared < 3) return snippet;
	const rest = tokens.slice(cut).join('').replace(/^[\s\p{P}]+/u, '');
	if (rest.length < 24) return snippet;
	return rest.charAt(0).toLocaleUpperCase('ru') + rest.slice(1);
}
