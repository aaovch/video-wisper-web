import { createHash } from 'node:crypto';

export const visualReportDigest = report => createHash('sha256').update(JSON.stringify(report)).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const requireValue = (condition, message) => { if (!condition) throw Error(message); };

// A separately reviewed screen-text source is not an audio transcript. Bind its
// evidence to the exact report, source video, frames and chapter entry points.
export function checkVisualPackage(receipt, report, policy) {
  requireValue(report.source_kind === 'on_screen_text' && report.has_transcript === false,
    'Разметка по экранному тексту не может объявлять расшифровку речи.');
  requireValue(receipt?.version === 'visual-review-v1' && receipt.method === 'screen-text-frame-review',
    'Требуется проверка текста на видеокадрах.');
  requireValue(receipt.report_sha256 === visualReportDigest(report), 'Проверка кадров относится к другой версии записи.');
  requireValue(receipt.source?.url === report.source_url && receipt.source?.video_id === report.video?.id &&
    hash(receipt.source?.video_sha256), 'Источник видеокадров не совпадает с записью.');
  requireValue(receipt.material_policy?.version === policy.version && receipt.material_policy?.sha256 === policy.sha256,
    'Проверка кадров выполнена по другой версии правил.');
  requireValue(receipt.semantic_review === true && receipt.reader_review === true && receipt.unresolved === 0,
    'Не завершена смысловая или читательская проверка экранного текста.');
  requireValue(report.note?.includes('по тексту на экране'), 'Не указан источник разметки по экранному тексту.');
  const frames = new Map();
  for (const f of receipt.frames ?? []) {
    requireValue(typeof f.id === 'string' && !frames.has(f.id) && hash(f.sha256) &&
      Number.isFinite(f.time) && f.time >= 0 && f.time <= report.duration && f.text?.trim(), 'Некорректное основание видеокадра.');
    frames.set(f.id, f);
  }
  const paths = ['title', 'subtitle', ...report.tags.map((_, i) => `tags.${i}`),
    ...report.overview_theses.map((_, i) => `overview_theses.${i}`)];
  report.chapters.forEach((chapter, i) => {
    paths.push(`chapters.${i}.title`, `chapters.${i}.summary`, ...chapter.theses.map((_, k) => `chapters.${i}.theses.${k}`));
    const entry = receipt.entries?.[i];
    requireValue(entry?.start === chapter.start && frames.has(entry.frame_id) &&
      Math.abs(frames.get(entry.frame_id).time - chapter.start) <= 1 && entry.notes?.trim(),
      `Не проверен вход главы ${i + 1} по видеокадру.`);
  });
  requireValue(receipt.entries?.length === report.chapters.length, 'Не совпадает число проверенных глав.');
  // This route is intentionally a timecode guide; separate exercise/visual
  // materials need their own provenance contract before they can be added.
  requireValue(Object.values(report.materials ?? {}).every(v => Array.isArray(v) && v.length === 0),
    'Этот формат проверки поддерживает только главы и таймкоды.');
  requireValue(receipt.evidence?.length === paths.length, 'Неполный реестр оснований экранного текста.');
  for (const path of paths) {
    const items = receipt.evidence.filter(e => e.path === path);
    const value = path.split('.').reduce((v, key) => v?.[key], report);
    requireValue(items.length === 1 && items[0].text === value && items[0].rationale?.trim() &&
      items[0].citations?.length > 0 && items[0].citations.every(c =>
        typeof c.quote === 'string' && c.quote.trim() && frames.get(c.frame_id)?.text.includes(c.quote)),
      `Не подтверждено поле ${path} по тексту в кадре.`);
  }
  return receipt;
}
