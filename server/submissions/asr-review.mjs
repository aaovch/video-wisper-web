import {createHash} from 'node:crypto';
import {packageDigest} from './audio-review.mjs';

export const ASR_NOTE = 'Разметка по локальной расшифровке Whisper; аудио редактором не прослушано; таймкоды приблизительные.';
const version = 'asr-review-v3';
const noticesVersion = 'asr-review-v2';
const legacyVersion = 'asr-review-v1';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const demand = (ok, message) => { if (!ok) throw Error(message); };

function checkDiagnostics(receipt, duration) {
  const rows = receipt.diagnostics;
  demand(Array.isArray(rows) && rows.length >= 3, 'ASR review needs a full run and separate opening and ending diagnostics');
  demand(new Set(rows.map(row => row.run)).size === rows.length, 'Duplicate diagnostic run');
  for (const row of rows) {
    demand(/^[A-Za-z0-9_-]+$/.test(row.run ?? '') && hash(row.transcript_sha256) &&
      Number.isFinite(row.offset) && row.offset >= 0 &&
      (row.full_source === true || Number.isFinite(row.sample_seconds) && row.sample_seconds > 0) &&
      (receipt.version === legacyVersion ? row.assessment === 'consistent' :
        ['consistent','divergent','inconclusive'].includes(row.assessment)) &&
      typeof row.notes === 'string' && row.notes.trim(),
    'Incomplete ASR diagnostic');
  }
  demand(rows.some(row => row.full_source && row.run === receipt.run &&
    row.transcript_sha256 === receipt.transcript_sha256), 'ASR review must bind the selected full run');
  demand(rows.some(row => !row.full_source && row.offset <= 5 && row.offset + row.sample_seconds >= 15),
    'Missing independent opening diagnostic');
  demand(rows.some(row => !row.full_source && row.offset <= duration - 15 &&
    row.offset + row.sample_seconds >= duration - 0.1), 'Missing independent ending diagnostic');
}

export function checkAsrPackage(receipt, report, transcript, materialPolicy) {
  demand([version,noticesVersion,legacyVersion].includes(receipt?.version) && receipt.method === 'asr-only' &&
    receipt.audio_heard === false &&
    (receipt.version === legacyVersion ? receipt.core_content_clear === true :
      typeof receipt.core_content_clear === 'boolean') &&
    hash(receipt.source_audio_sha256) && hash(receipt.transcript_sha256) &&
    hash(receipt.asr_quality_sha256) && hash(receipt.binding) &&
    typeof receipt.reviewer === 'string' && receipt.reviewer.trim() &&
    Number.isFinite(Date.parse(receipt.reviewed_at)) && /(?:Z|[+-]\d\d:\d\d)$/.test(receipt.reviewed_at),
  'Incomplete ASR-only source review');
  demand(Number.isFinite(report.duration) && report.duration > 0, 'Invalid ASR report duration');
  if (receipt.version !== version) demand(report.note === ASR_NOTE,
    'Legacy ASR-only publication must disclose the lack of listening');
  else demand(report.note !== ASR_NOTE && !report.materials?.notes?.some(group =>
    ['Что требует сверки с записью','Ограничения разбора: что требует сверки с записью'].includes(group.title)),
    'Service diagnostics belong in private review');
  if (receipt.version !== legacyVersion) {
    demand(Array.isArray(receipt.uncertain_intervals) &&
      receipt.uncertain_intervals.every(({start,end}) => Number.isFinite(start) && Number.isFinite(end) &&
        start >= 0 && start <= end && end <= report.duration + 0.1),
    'Invalid ASR uncertainty intervals');
    if (!receipt.core_content_clear) {
      const limitationTitle = 'Что требует сверки с записью';
      demand(receipt.uncertain_intervals.length > 0, 'Unclear ASR source needs private uncertainty intervals');
      if (receipt.version === noticesVersion) demand(
        report.materials?.notes?.some(group => group.title === limitationTitle && group.items?.length),
        'Legacy unclear ASR source needs reader-facing local limitations');
    }
  }
  demand(receipt.material_policy?.version === materialPolicy.version &&
    receipt.material_policy?.sha256 === materialPolicy.sha256,
  'ASR-only review belongs to different material rules');
  checkDiagnostics(receipt, report.duration);
  const bindingParts = [receipt.version, receipt.method, receipt.run,
    receipt.source_audio_sha256, receipt.transcript_sha256, receipt.asr_quality_sha256,
    receipt.diagnostics];
  if (receipt.version !== legacyVersion) bindingParts.push(receipt.core_content_clear,receipt.uncertain_intervals);
  bindingParts.push(receipt.material_policy);
  demand(receipt.binding === digest(bindingParts), 'ASR review binding mismatch');
  demand(receipt.package_sha256 === packageDigest(report, transcript),
    'ASR review belongs to another report or transcript');
  return receipt;
}

export function issueAsrReceipt({review, report, transcript, material_policy}) {
  const receipt = {version, method:'asr-only', audio_heard:false,
    core_content_clear:review.core_content_clear,
    run:review.run, source_audio_sha256:review.source_audio_sha256,
    transcript_sha256:review.transcript_sha256, asr_quality_sha256:review.asr_quality_sha256,
    diagnostics:review.diagnostics, uncertain_intervals:review.uncertain_intervals,
    material_policy,
    reviewer:review.reviewer, reviewed_at:review.reviewed_at};
  receipt.binding = digest([version, receipt.method, receipt.run,
    receipt.source_audio_sha256, receipt.transcript_sha256, receipt.asr_quality_sha256,
    receipt.diagnostics, receipt.core_content_clear, receipt.uncertain_intervals,
    receipt.material_policy]);
  receipt.package_sha256 = packageDigest(report, transcript);
  return checkAsrPackage(receipt, report, transcript, material_policy);
}
