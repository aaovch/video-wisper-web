import { describe, expect, it } from 'vitest';
import { checkVisualPackage, visualReportDigest } from './visual-review.mjs';

function fixture() {
 const policy = { version: 'test', sha256: 'b'.repeat(64) };
 const report = { source_kind: 'on_screen_text', has_transcript: false, source_url: 'https://www.youtube.com/watch?v=example',
  video: { id: 'example' }, duration: 20, title: 'Первая позиция', subtitle: 'Подготовка позиции', tags: [],
  overview_theses: ['Защита в первой позиции.'], note: 'Разметка по тексту на экране.',
  chapters: [{ start: 3, title: 'Защита', summary: 'Защита в первой позиции.', theses: [] }],
  materials: { notes: [], exercises: [], glossary: [], visuals: [] } };
 const fields = ['title','subtitle','overview_theses.0','chapters.0.title','chapters.0.summary'];
 const values = [report.title, report.subtitle, report.overview_theses[0], report.chapters[0].title, report.chapters[0].summary];
 const receipt = { version: 'visual-review-v1', method: 'screen-text-frame-review', source: {
  url: report.source_url, video_id: 'example', video_sha256: 'a'.repeat(64) }, report_sha256: visualReportDigest(report),
  material_policy: policy, semantic_review: true, reader_review: true, unresolved: 0,
  frames: [{ id: 'card', time: 3, text: 'Защита в первой позиции.', sha256: 'c'.repeat(64) }],
  entries: [{ start: 3, frame_id: 'card', notes: 'Начало текстовой карточки проверено.' }],
  evidence: fields.map((path, i) => ({ path, text: values[i], rationale: 'Содержание экранной карточки.', citations: [{ frame_id: 'card', quote: 'Защита' }] })) };
 return { report, receipt, policy };
}
describe('screen-text source review', () => {
 it('accepts a bound visual-only timecode guide', () => {
  const f=fixture(); expect(checkVisualPackage(f.receipt,f.report,f.policy)).toBe(f.receipt);
 });
 it('rejects changed report content', () => {
  const f=fixture(); f.report.chapters[0].summary='Иное действие';
  expect(()=>checkVisualPackage(f.receipt,f.report,f.policy)).toThrow(/другой версии/);
 });
 it('does not allow screen text to claim a speech transcript', () => {
  const f=fixture(); f.report.has_transcript=true;
  expect(()=>checkVisualPackage(f.receipt,f.report,f.policy)).toThrow(/расшифровку речи/);
 });
 it('requires an observed chapter entry frame', () => {
  const f=fixture(); f.receipt.frames[0].time=8;
  expect(()=>checkVisualPackage(f.receipt,f.report,f.policy)).toThrow(/вход главы/);
 });
 it('rejects a quotation missing from the frame', () => {
  const f=fixture(); f.receipt.evidence[0].citations[0].quote='Придуманная речь';
  expect(()=>checkVisualPackage(f.receipt,f.report,f.policy)).toThrow(/Не подтверждено поле/);
 });
 it('requires every field and the current source and policy', () => {
  const f=fixture(); f.receipt.evidence.pop();
  expect(()=>checkVisualPackage(f.receipt,f.report,f.policy)).toThrow(/Неполный реестр/);
  const g=fixture(); g.receipt.source.video_id='different';
  expect(()=>checkVisualPackage(g.receipt,g.report,g.policy)).toThrow(/Источник/);
  const h=fixture(); h.receipt.material_policy.sha256='d'.repeat(64);
  expect(()=>checkVisualPackage(h.receipt,h.report,{version:'test',sha256:'b'.repeat(64)})).toThrow(/версии правил/);
 });
});
