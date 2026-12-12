import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {audioPlan, verifyAudioReview, packageDigest, checkAudioCitations} from './audio-review.mjs';
import {issueAsrReceipt} from './asr-review.mjs';
export const reportFormat=JSON.parse(readFileSync(new URL('./report-format.json',import.meta.url),'utf8'));
export const reportStyleInstructions=reportFormat.rules.join('\n');
export const materialPolicy=reportFormat.material_policy;
export const fidelityChecks=materialPolicy.checks.map(check=>check.id);
// Give the reviewer locations to read in context. A matching phrase alone is not a defect.
export function editorialReviewCues(report) {
  const sentences = new Intl.Segmenter('ru', {granularity:'sentence'});
  const name = '[А-ЯЁA-Z][а-яёa-z]+(?:-[А-ЯЁA-Z][а-яёa-z]+)?';
  const speaker = `(?:автор|авторка|преподаватель|лектор|он|она|${name}(?: ${name})?)`;
  const speech = '(?:говорит|считает|отмечает|указывает|предупреждает|предлагает|допускает|оценивает|вспоминает|сравнивает|называет|показывает|объясняет|рассказывает|связывает|приводит в пример)';
  // Preserve case for proper names; the generic alternatives are case-insensitive explicitly.
  const attribution = new RegExp(`(?<![\\p{L}\\p{N}])(?:[Пп]о (?:его|её|ее|их) словам|${speaker} ${speech}|${speech} ${name}|[Пп]о (?:оценке|мнению|наблюдению|воспоминанию|словам) (?:автора|${name})|[Вв] (?:примере|терминологии|воспоминаниях) ${name}|[Аа]втор ${speech}|[Лл]ектор ${speech}|[Пп]реподаватель ${speech})(?![\\p{L}\\p{N}])`, 'gu');
  const cues = [];
  const attributed = [];
  function scan(fields) {
    let previous;
    for (const [path, text] of fields) {
      if (typeof text !== 'string') continue;
      for (const {segment, index} of sentences.segment(text)) {
        const sentence = segment.trim();
        const reference = {path, text:sentence, offset:index};
        const markers = sentence.match(attribution) ?? [];
        const normalized = sentence.toLocaleLowerCase('ru').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        if (markers.length) attributed.push({reference, markers:markers.length});
        if (normalized && previous?.normalized === normalized) {
          cues.push({kind:'repeated_sentence', excerpts:[previous.reference, reference]});
        }
        previous = {reference, normalized};
      }
    }
  }
  scan((report.overview_theses ?? []).map((value, i) => [`overview_theses.${i}`, value]));
  for (const [i, chapter] of (report.chapters ?? []).entries()) {
    const path = `chapters.${i}`;
    scan([[`${path}.summary`, chapter.summary], ...(chapter.theses ?? []).map((t, j) => [`${path}.theses.${j}`, t])]);
  }
  for (const [i, item] of attributed.entries()) {
    if (attributed.length > 1 || item.markers > 1) cues.push({kind:'attribution', excerpts:[item.reference],
      context:i ? [attributed[i-1].reference] : []});
  }
  return cues.map(cue => ({id:createHash('sha256').update(JSON.stringify(cue)).digest('hex'), ...cue}));
}
export const materialPolicyIdentity={version:materialPolicy.version,sha256:createHash('sha256').update(JSON.stringify({report_format:reportFormat.version,limits:reportFormat.limits,limitationTitle:reportFormat.limitationTitle,rules:reportFormat.rules,material_policy:materialPolicy})).digest('hex')};
export function editorialReviewPlan(report) {
  const cues = editorialReviewCues(report);
  return {binding:createHash('sha256').update(JSON.stringify(['editorial-review-v1',materialPolicyIdentity,report,cues])).digest('hex'), cues};
}
// Structural completeness is enforced here; the reviewer must judge each excerpt in context.
export function validateEditorialReview(plan, review) {
  const filled = value => typeof value === 'string' && value.trim();
  if (!review || review.binding !== plan.binding) throw Error('Missing or stale editorial review');
  if (!filled(review.whole_report_notes)) throw Error('Missing whole-report repetition review');
  if (!Array.isArray(review.issues) || review.issues.some(issue => !filled(issue))) throw Error('Invalid editorial issues');
  if (!Array.isArray(review.decisions) || review.decisions.length !== plan.cues.length) throw Error('Unreviewed editorial cues');
  const seen = new Set();
  const issues = [...review.issues];
  for (const decision of review.decisions) {
    const cue = plan.cues.find(item => item.id === decision?.cue_id);
    if (!cue || seen.has(cue.id) || !['retain','revise'].includes(decision.verdict) || !filled(decision.reason)) throw Error('Invalid editorial cue decision');
    seen.add(cue.id);
    if (decision.verdict === 'revise') issues.push(`${cue.excerpts.map(item => item.path).join(', ')}: ${decision.reason}`);
  }
  return issues;
}
export function validateCompletedEditorialReview(draft) {
  const review = draft?.review;
  if (review?.pass !== true || !Array.isArray(review.issues) || review.issues.length) throw Error('Editorial review incomplete');
  if (!draft.presentation || review.material_policy?.version !== materialPolicyIdentity.version ||
      review.material_policy?.sha256 !== materialPolicyIdentity.sha256) throw Error('Editorial review policy is missing or stale');
  const issues = validateEditorialReview(editorialReviewPlan(editorialContent(draft)), review.editorial_review);
  if (issues.length) throw Error('Unresolved editorial repetition findings');
  return draft;
}
export function materialInstructions(stage) {
  if(!['prepare','review','reader','revision'].includes(stage))throw Error('Unknown material policy stage: '+stage);
  return [`Material policy ${materialPolicyIdentity.version}; sha256=${materialPolicyIdentity.sha256}`,
    reportStyleInstructions,...materialPolicy.common,...materialPolicy.checks.map(check=>`${check.id}: ${check.rule}`),...materialPolicy[stage]].join('\n');
}
const fail=path=>{throw Error('Report format '+reportFormat.version+': '+path);};
const text=(v,path,max=reportFormat.limits.text)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail(path);};
const list=(v,path,max=1000)=>{if(!Array.isArray(v)||v.length>max)fail(path);return v;};
export function validateReportFormat(r) {
  if(!r||typeof r!=='object'||'long_summary' in r)fail('report/long_summary');
  text(r.title,'title',reportFormat.limits.title);text(r.subtitle,'subtitle',reportFormat.limits.subtitle);
  list(r.tags,'tags',reportFormat.limits.tags).forEach(t=>text(t,'tag',reportFormat.limits.tag));
  if(!list(r.overview_theses,'overview_theses',reportFormat.limits.overview).length)fail('empty overview');
  r.overview_theses.forEach(t=>text(t,'overview'));
  let previous=-1;
  if(!list(r.chapters,'chapters',150).length)fail('empty chapters');
  for(const c of r.chapters){if(!Number.isFinite(c.start)||c.start<0||c.start<=previous)fail('chapter timestamp');previous=c.start;text(c.anchor,'anchor');text(c.title,'chapter title');text(c.summary,'chapter summary');list(c.theses,'theses',100).forEach(t=>text(t,'thesis'));}
  const m=r.materials;if(!m||typeof m!=='object')fail('materials');
  for(const n of list(m.notes,'notes',200)){text(n.title,'note title');if([reportFormat.limitationTitle,'Ограничения разбора: что требует сверки с записью'].includes(n.title.trim()))fail('service limitations belong in private review');if(!list(n.items,'note items',200).length)fail('empty note');n.items.forEach(t=>text(t,'note'));}
  for(const g of list(m.exercises,'exercises',200)){text(g.title,'exercise title');if(!list(g.items,'exercise items',200).length)fail('empty exercise');for(const x of g.items){text(x.text,'exercise');if(!Number.isFinite(x.start)||x.start<0)fail('exercise timestamp');}}
  for(const g of list(m.glossary,'glossary',200)){text(g.term,'term');text(g.definition,'definition');}
  return r;
}
export function validateReaderLimitation(value) {
  text(value,'limitation');
  if(/сегмент\S*\s*\d|диагностическ\S*\s+флаг|реестр\S*\s+термин|sha-?256|segment[_ -]?id/i.test(value))fail('limitation contains internal diagnostics');
  return value;
}
export function editorialContent(d) {
  const p=d.presentation;
  const report={title:p.title.text,subtitle:p.subtitle.text,tags:p.tags.map(x=>x.text),overview_theses:d.overview.length ? [d.overview.map(x=>x.text).join(' ')] : [],
    chapters:d.chapters.map(c=>({start:c.start,anchor:c.anchor,title:c.title.text,summary:c.summary.text,theses:c.points.map(x=>x.text)})),
    materials:{notes:d.materials.notes.map(n=>({title:n.title.text,items:n.items.map(x=>x.text)})),
      exercises:d.materials.exercises.map(n=>({title:n.title.text,items:n.items.map(x=>({start:x.start,text:x.claims.map(c=>c.text).join(' ')}))})),
      glossary:d.materials.glossary.map(x=>({term:x.term.text,definition:x.definition.text}))}};
  // Source diagnostics remain in the private draft. Only authored content is public.
  return report;
}
// Local Python skill invokes the same validator and formatter as the worker.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const command = process.argv[2];
    if (command === 'instructions') {
      console.log(materialInstructions(process.argv[3]));
    } else if (command === 'schema') {
      console.log(JSON.stringify({...reportFormat, material_policy_identity:materialPolicyIdentity}, null, 2));
    } else if (command === 'validate') {
      const {report} = JSON.parse(readFileSync(0, 'utf8'));
      const formatted = validateReportFormat(report);
      console.log(JSON.stringify({report:validateReportFormat(formatted), report_format:reportFormat.version,
        material_policy:materialPolicyIdentity}));
    } else if (command === 'editorial-plan' || command === 'editorial-review') {
      const input = JSON.parse(readFileSync(0, 'utf8'));
      const plan = editorialReviewPlan(input.report);
      console.log(JSON.stringify(command === 'editorial-plan' ? plan : {issues:validateEditorialReview(plan,input.review)}));
    } else if (command === 'audio-plan' || command === 'audio-receipt') {
      const input = JSON.parse(readFileSync(0, 'utf8'));
      const plan = audioPlan(input.source);
      if (command === 'audio-plan') {
        console.log(JSON.stringify(plan));
      } else {
        const receipt = verifyAudioReview(plan, input.review);
        if (!Array.isArray(input.cited_ids) || !input.cited_ids.length) throw Error('Требуются основания утверждений.');
        checkAudioCitations(receipt, input.source.segments, input.cited_ids);
        console.log(JSON.stringify({...receipt, package_sha256:packageDigest(input.report, input.transcript)}));
      }
    } else if (command === 'asr-receipt') {
      const input = JSON.parse(readFileSync(0, 'utf8'));
      console.log(JSON.stringify(issueAsrReceipt({...input, material_policy:materialPolicyIdentity})));
    } else {
      throw Error('Use schema, instructions <prepare|review|reader|revision>, validate, editorial-plan, editorial-review, audio-plan, audio-receipt or asr-receipt');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
