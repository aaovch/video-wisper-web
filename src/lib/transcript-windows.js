// Version 1: full phrase windows are both indexed and stored for snippets.
export const TRANSCRIPT_WINDOW_VERSION = 1;
const TRANSCRIPT_TARGET_CHARS = 620;
const TRANSCRIPT_MAX_CHARS = 920;
const TRANSCRIPT_MAX_SECONDS = 45;
/** Groups adjacent ASR segments into phrase-searchable windows.
 * @param {Array<{start?: number, text?: string}>} segments
 */
export function transcriptWindows(segments) {
	/** @type {Array<{start: number, text: string}>} */
	const windows = [];
	/** @type {Array<{start?: number, text?: string}>} */
	let current = [];
	let chars = 0;
	let start = 0;

	const flush = () => {
		if (!current.length) return;
		windows.push({
			start,
			text: current.map((segment) => String(segment.text ?? '').trim()).filter(Boolean).join(' ')
		});
		current = [];
		chars = 0;
	};

	for (const segment of segments) {
		const text = String(segment.text ?? '').trim();
		if (!text) continue;
		if (!current.length) start = Number(segment.start ?? 0);
		const nextChars = chars + text.length + (current.length ? 1 : 0);
		const elapsed = Number(segment.start ?? start) - start;
		if (current.length && (nextChars > TRANSCRIPT_MAX_CHARS || elapsed > TRANSCRIPT_MAX_SECONDS)) {
			flush();
			start = Number(segment.start ?? 0);
		}
		current.push(segment);
		chars += text.length + (current.length > 1 ? 1 : 0);
		if (chars >= TRANSCRIPT_TARGET_CHARS && /[.!?…]$/.test(text)) flush();
	}
	flush();
	return windows;
}
