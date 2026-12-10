import {createHash} from 'node:crypto';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const packageDigest = (report, transcript) => digest([report, transcript]);
const version = 'audio-review-v1';

// Also inspect short ASR gaps when the independent detector finds activity.
// Only count bins completely inside a gap. Noise may trigger listening cues.
export function activityFlags(profile, segments, duration) {
  if (!profile) return []; // Older checkpoints predate the independent scan.
  const bins = profile.voiced_frames_per_half_second;
  if (!Array.isArray(bins) || bins.length !== Math.ceil(duration * 2) ||
      bins.some(n => !Number.isInteger(n) || n < 0 || n > 25)) throw Error('Invalid audio activity profile');
  let previous = 0;
  const flags = [];
  for (const [i, segment] of segments.entries()) {
    const lo = Math.ceil(segment.start * 2), hi = Math.floor(segment.end * 2);
    if (hi - lo >= 4 && bins.slice(lo,hi).every(n => n === 0)) {
      flags.push({id:'quiet-text-'+i, segment_id:i, start:segment.start, end:segment.end,
        reasons:['text_without_detected_voice']});
    }
  }
  for (const {start,end} of [...segments, {start:duration, end:duration}]) {
    if (start - previous >= 2 && start - previous <= 20) {
      const voiced = bins.slice(Math.ceil(previous * 2), Math.floor(start * 2)).reduce((a,b) => a+b, 0);
      if (voiced >= 40) flags.push({id:'activity-'+flags.length, start:previous, end:start, reasons:['activity_in_gap']});
    }
    previous = Math.max(previous, end);
  }
  return flags;
}

// Preserve media time even when ASR ended early. For legacy drafts of unknown
// duration, the final listening interval explicitly continues to media EOF.
export function audioPlan({source, audioHash, transcriptHash, duration, segments, flags = [], activity, chapters = []}) {
  if (!source || !segments?.length) throw Error('Нет источника для сверки речи.');
  const last = segments.at(-1).end;
  if (duration != null && (!Number.isFinite(duration) || duration + 0.1 < last)) {
    throw Error('Длительность записи расходится с таймкодами.');
  }
  const intervals = [];
  function add(start, end, kind) {
    if (!Number.isFinite(start) || (end !== null && !Number.isFinite(end))) throw Error('Некорректный интервал сверки.');
    start = Math.max(0, start);
    if (end !== null) end = Math.max(start, Math.min(end, duration ?? last));
    if (!intervals.some(item => item.start === start && item.end === end && item.kind === kind)) {
      intervals.push({start, end, kind});
    }
  }
  add(0, Math.min(15, duration ?? last), 'sample');
  const middle = (duration ?? last) / 2;
  const segment = segments.find(item => item.end >= middle) ?? segments.at(-1);
  add(segment.start, Math.min(segment.start + 15, segment.end), 'sample');
  add(Math.max(0, (duration ?? last) - 15), duration ?? null, 'ending');
  for (const chapter of chapters) {
    if (!Number.isFinite(chapter.start) || chapter.start < 0 || chapter.start > (duration ?? last) + 0.1) {
      throw Error('Граница главы находится за пределами записи.');
    }
    add(chapter.start - 5, chapter.start + 10, 'chapter');
  }
  let previous = 0;
  for (const s of segments) {
    if (s.start - previous > 20) add(previous, s.start, 'gap');
    previous = Math.max(previous, s.end);
  }
  if (duration == null || duration - previous > 10) add(previous, duration ?? null, 'gap');
  for (const flag of [...flags, ...activityFlags(activity, segments, duration)]) {
    const bounds = Number.isInteger(flag.segment_id) ? segments[flag.segment_id] : undefined;
    const kind = flag.reasons?.some(r => ['uncovered_tail','speech_gap_review','activity_in_gap'].includes(r)) ? 'gap' : 'flag';
    add(flag.start ?? bounds?.start, flag.end ?? bounds?.end, kind);
  }
  intervals.sort((a,b) => a.start - b.start);
  const text = segments.map(({start,end,text}) => [start,end,text]);
  const sourceIdentity = digest([source, duration, text, flags, chapters]);
  const binding = digest([version, sourceIdentity, audioHash, transcriptHash, intervals]);
  return {version, binding, sourceIdentity, audioHash, transcriptHash, intervals};
}

export function draftAudioPlan(row) {
  const d = row.draft, p = d.provenance ?? {};
  const uncertain = (d.source_coverage ?? []).filter(s => s.disposition === 'uncertain');
  const flags = [...(d.flags ?? [])];
  for (const span of [...uncertain,...(d.limitations ?? [])]) {
    if (!d.segments[span.first] || !d.segments[span.last]) continue;
    flags.push({start:d.segments[span.first].start, end:d.segments[span.last].end, reasons:['editorial_uncertainty']});
  }
  return audioPlan({source:row.url, audioHash:p.source_audio_sha256, transcriptHash:p.transcript_sha256,
    duration:p.audio_seconds, segments:d.segments, flags,
    chapters:(d.chapters ?? []).map(c => ({start:c.start, title:c.title?.text ?? c.title}))});
}

export function verifyAudioReview(plan, review) {
  if (review?.binding !== plan.binding || review.core_content_clear !== true ||
      !Array.isArray(review.checked) || review.checked.length !== plan.intervals.length ||
      !plan.intervals.every((_,i) => review.checked.includes(i))) {
    throw Error('Для этой версии расшифровки требуется сверка речи. Прослушайте отмеченные интервалы и проверьте существенные сомнения по записи.');
  }
  const findings = {};
  for (const [i, interval] of plan.intervals.entries()) {
    if (interval.kind !== 'gap' && interval.kind !== 'flag') continue;
    const outcome = review.findings?.[i];
    if (!(outcome === 'no_speech' || outcome === 'secondary_omitted' ||
          (interval.kind === 'flag' && outcome === 'matches'))) {
      throw Error('Укажите результат прослушивания каждого пробела и спорного фрагмента. Пропуск существенной речи требует исправления.');
    }
    findings[i] = outcome;
  }
  return {...plan, checked:plan.intervals.map((_,i) => i), findings, core_content_clear:true};
}

// Citations into a passage classified as non-speech or omitted cannot justify a public claim.
export function checkAudioCitations(receipt, segments, citedIds) {
  const used = new Set(citedIds);
  for (const [i, outcome] of Object.entries(receipt.findings)) {
    const interval = receipt.intervals[i];
    if (interval.kind !== 'flag' || outcome === 'matches') continue;
    if (segments.some((s,id) => used.has(id) && s.start < interval.end && s.end > interval.start)) {
      throw Error('Утверждение ссылается на фрагмент, исключённый при прослушивании. Исправьте текст и основание.');
    }
  }
}

export function verifyDraftAudioReview(row, review) {
  const receipt = verifyAudioReview(draftAudioPlan(row), review);
  const cited = [];
  function collect(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.citations)) for (const c of value.citations) cited.push(c.segment_id);
    for (const child of Object.values(value)) collect(child);
  }
  const {presentation, overview, chapters, materials} = row.draft;
  collect([presentation, overview, chapters, materials]);
  checkAudioCitations(receipt, row.draft.segments, cited);
  return receipt;
}

// Export only the evidence needed by QA. The private job retains the raw audio,
// transcript, notes and editor identity. Package hashes also cover chapter edits.
export function checkPackage(receipt, report, transcript) {
  if (receipt?.version !== version || ![receipt.binding, receipt.audioHash, receipt.transcriptHash].every(
    value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)) ||
    !Array.isArray(receipt.intervals) || !receipt.intervals.length ||
    receipt.binding !== digest([version, receipt.sourceIdentity, receipt.audioHash, receipt.transcriptHash, receipt.intervals]) ||
    receipt.package_sha256 !== packageDigest(report, transcript)) {
    throw Error('Для этой версии отчёта и расшифровки отсутствует результат аудиосверки.');
  }
  verifyAudioReview(receipt, receipt);
}
