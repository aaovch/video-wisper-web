import { stemRu } from './stem-ru.js';

export interface PresentationMoment { start: number; end: number }
export interface PresentationExplanation { time: number }
export interface PresentationSlide {
	id: string;
	number: number;
	title: string;
	text: string;
	image: string;
	thumbnail: string;
	chapters: number[];
	moments: PresentationMoment[];
	explanations?: PresentationExplanation[];
	note?: { text: string; time: number };
}
export interface PresentationManifest {
	version: 1;
	slug: string;
	title: string;
	source: { videoId: string; pptxSha256: string };
	original: { url: string; name: string };
	slides: PresentationSlide[];
}

/** Intervals are half open, so rewinding and exact slide boundaries agree. */
export function presentationSlideAt(slides: PresentationSlide[], time: number): PresentationSlide | undefined {
	return slides.find(slide => slide.moments.some(moment => moment.start <= time && time < moment.end));
}

/** Authored explanation links are independent from the intervals when a slide is visible. */
export function presentationExplanations(slide: PresentationSlide): PresentationExplanation[] {
	return slide.explanations ?? [];
}

export function filterPresentationSlides(slides: PresentationSlide[], query: string): PresentationSlide[] {
	const tokenize = (value: string): string[] => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) ?? [];
	const words = tokenize(query);
	return slides.filter(slide => {
		const tokens = tokenize(`${slide.number} ${slide.title} ${slide.text}`);
		return words.every(word => /^\d+$/.test(word) ? tokens.includes(word) : tokens.some(token => token.startsWith(word) || stemRu(token) === stemRu(word)));
	});
}
