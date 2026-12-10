import { describe, expect, it } from 'vitest';
import { filterPresentationSlides, presentationExplanations, presentationSlideAt, type PresentationSlide } from './presentation';

const slide = (number: number, moments: { start: number; end: number }[], text = ''): PresentationSlide => ({
	id: `slide-${number}`, number, title: `Слайд ${number}`, text, moments,
	image: '', thumbnail: '', chapters: []
});

describe('presentation playback and browsing', () => {
	const slides = [slide(1, [{ start: 0, end: 10 }, { start: 30, end: 35 }], 'Судейство и зачёт'), slide(2, [{ start: 10, end: 20 }], 'Укол в маску')];
	it('follows exact boundaries and repeated appearances, including rewind', () => {
		expect(presentationSlideAt(slides, 10)?.number).toBe(2);
		expect(presentationSlideAt(slides, 32)?.number).toBe(1);
		expect(presentationSlideAt(slides, 4)?.number).toBe(1);
	});
	it('clears the slide in uncovered intervals and after the presentation', () => {
		expect(presentationSlideAt(slides, 20)).toBeUndefined();
		expect(presentationSlideAt(slides, 35)).toBeUndefined();
	});
	it('keeps authored explanation timestamps independent of display intervals', () => {
		const page: PresentationSlide = { ...slide(14, [{ start: 100, end: 200 }]), explanations: [{ time: 86 }, { time: 173 }] };
		expect(presentationExplanations(page).map(link => link.time)).toEqual([86, 173]);
		expect(presentationSlideAt([page], 86)).toBeUndefined();
		expect(presentationSlideAt([page], 100)?.number).toBe(14);
		page.moments = [{ start: 300, end: 400 }];
		expect(presentationExplanations(page).map(link => link.time)).toEqual([86, 173]);
		expect(presentationSlideAt([page], 173)).toBeUndefined();
	});
	it('does not invent explanation links from long display intervals or correction notes', () => {
		const page: PresentationSlide = { ...slide(14, [{ start: 100, end: 400 }]), note: { text: 'Уточнение лектора', time: 150 } };
		expect(presentationExplanations(page)).toEqual([]);
		expect(presentationExplanations({ ...page, explanations: [] })).toEqual([]);
	});
	it('searches source text and slide numbers, with ё/е equivalence', () => {
		expect(filterPresentationSlides(slides, 'зачет').map(s => s.number)).toEqual([1]);
		expect(filterPresentationSlides(slides, '2 маску').map(s => s.number)).toEqual([2]);
		expect(filterPresentationSlides(slides, 'укол судейство')).toEqual([]);
	});
	it('recognizes Russian inflections but never approximates a requested number', () => {
		const examples = [slide(23, [], 'Задание о Валентине'), slide(14, [], 'Обсуждение')];
		expect(filterPresentationSlides(examples, 'Валентина').map(s => s.number)).toEqual([23]);
		expect(filterPresentationSlides(examples, '4')).toEqual([]);
	});
});
