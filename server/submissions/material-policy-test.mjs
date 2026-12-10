import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {materialPolicyIdentity,materialInstructions,fidelityChecks,editorialReviewCues,editorialReviewPlan,validateEditorialReview} from './report-format.mjs';
import {fixtureEditorialReview} from './editorial-review-fixture.mjs';
import {editorialInstructions,validateEditorial} from './editorial.mjs';
import {reviewInstructions,readerInstructions,targetedRepairInstructions,reviewAndImprove} from './editorial-workflow.mjs';

const contractCLI=fileURLToPath(new URL('./report-format.mjs',import.meta.url));
test('reader cues locate attribution across the report and repeated claims inside a chapter',()=>{
  const report={
    overview_theses:['Автор говорит, что, по его словам, встреча начнётся позже.'],
    chapters:[
      {summary:'Автор считает срок приблизительным.',theses:['По его словам, потребуется год.']},
      {summary:'Срок зависит от погоды.',theses:['Срок зависит от погоды!']},
      {summary:'По его словам, встреча состоится в мае.',theses:[]},
      {summary:'Автор считает дату приблизительной.',theses:[]}
    ]
  };
  assert.deepEqual(editorialReviewCues(report).map(({kind,excerpts})=>[kind,excerpts.map(e=>e.path)]),[
    ['repeated_sentence',['chapters.1.summary','chapters.1.theses.0']],
    ['attribution',['overview_theses.0']],
    ['attribution',['chapters.0.summary']],
    ['attribution',['chapters.0.theses.0']],
    ['attribution',['chapters.2.summary']],
    ['attribution',['chapters.3.summary']]
  ]);
});

test('named narration and distant attribution from the Ovchinnikov regression require individual decisions',()=>{
  const report={overview_theses:[], chapters:[
    {summary:'Овчинников сравнивает разные подходы. Важны условия встречи.',theses:['В примере Овчинникова действуют другие правила.']},
    {summary:'Участники заранее выбирают условия.',theses:[]},
    {summary:'Овчинников вспоминает свои первые занятия. Для него это личный опыт.',theses:['По его словам, условия менялись.']},
    {summary:'В «классике», как её вспоминает Овчинников, правила отличались.',theses:['По оценке Овчинникова, риск выше.']}
  ]};
  const plan=editorialReviewPlan(report);
  assert.equal(plan.cues.filter(c=>c.kind==='attribution').length,6);
  assert.ok(plan.cues.some(c=>c.excerpts[0].path==='chapters.2.summary' && c.context[0].path==='chapters.0.theses.0'));
  const audit=fixtureEditorialReview(plan);
  audit.decisions.find(d=>d.cue_id===plan.cues.find(c=>c.excerpts[0].path==='chapters.2.summary').id).reason='Личный опыт; атрибуция ограничивает область утверждения.';
  assert.deepEqual(validateEditorialReview(plan,audit),[]);
  const absent=structuredClone(audit); absent.decisions.pop();
  assert.throws(()=>validateEditorialReview(plan,absent),/Unreviewed/);
  const repeated=structuredClone(audit); repeated.decisions[1]=repeated.decisions[0];
  assert.throws(()=>validateEditorialReview(plan,repeated),/Invalid/);
  assert.throws(()=>validateEditorialReview(plan,{...audit,whole_report_notes:''}),/whole-report/);
  const revise=structuredClone(audit); revise.decisions[0].verdict='revise'; revise.decisions[0].reason='Изложить содержание сравнения прямо.';
  assert.match(validateEditorialReview(plan,revise)[0],/chapters.0.summary/);
  report.chapters[0].summary='Подходы различаются условиями встречи.';
  assert.throws(()=>validateEditorialReview(editorialReviewPlan(report),audit),/stale/);
});

test('absence of cues still requires whole-report reading and permits additional findings',()=>{
  const plan=editorialReviewPlan({overview_theses:['Условия встречи зависят от целей участников.'],chapters:[]});
  assert.equal(plan.cues.length,0);
  assert.throws(()=>validateEditorialReview(plan,undefined),/Missing/);
  const audit=fixtureEditorialReview(plan);
  audit.issues=['Две разные формулировки повторяют один вывод: исправить указанные поля.'];
  assert.deepEqual(validateEditorialReview(plan,audit),audit.issues);
});

test('other names and identical sentences in one field receive distinct cue identities',()=>{
  const report={overview_theses:['Петров вспоминает случай. Петров вспоминает случай. Петров вспоминает случай.'],chapters:[]};
  const plan=editorialReviewPlan(report);
  assert.equal(plan.cues.filter(c=>c.kind==='attribution').length,3);
  assert.equal(new Set(plan.cues.map(c=>c.id)).size,plan.cues.length);
  assert.deepEqual(validateEditorialReview(plan,fixtureEditorialReview(plan)),[]);
});
const text='Закройте линию.';
const transcript={duration:1,segments:[{id:0,start:0,end:1,text}]};
function draft(checks=fidelityChecks) {
  const claim={text,citations:[{segment_id:0,quote:text}],rationale:'Synthetic instruction',checks};
  return {format_version:'archive-skill-v2',presentation:{version:'hema-report-v1',title:claim,subtitle:claim,tags:[]},
    overview:[claim],chapters:[{first:0,last:0,title:claim,summary:claim,points:[]}],
    materials:{notes:[],exercises:[],glossary:[]},
    source_coverage:[{first:0,last:0,disposition:'summarized',reason:'Synthetic topic'}],terminology:[],limitations:[]};
}

test('CLI consumed by skills emits the identical policy used in every server stage',()=>{
  const prompts={prepare:editorialInstructions,review:reviewInstructions,reader:readerInstructions,revision:targetedRepairInstructions};
  for(const [stage,prompt] of Object.entries(prompts)) {
    const result=spawnSync(process.execPath,[contractCLI,'instructions',stage],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout.trimEnd(),materialInstructions(stage));
    assert.ok(prompt.includes(result.stdout.trimEnd()),stage+' omitted the shared contract');
  }
  const invalid=spawnSync(process.execPath,[contractCLI,'instructions','unknown'],{encoding:'utf8'});
  assert.notEqual(invalid.status,0);
});

test('changing only the shared policy refreshes every prompt and both evidence adapters',()=>{
  // Keep fixtures for inspection; never mutate the real policy or any reports.
  const fixture=mkdtempSync(join(tmpdir(),'hema-material-policy-'));
  for(const file of ['report-format.json','report-format.mjs','audio-review.mjs','asr-review.mjs','editorial.mjs','editorial-workflow.mjs','store.mjs','draft-sections.mjs','result-ready.mjs']) {
    copyFileSync(new URL('./'+file,import.meta.url),join(fixture,file));
  }
  const probe=`
    import {createHash} from 'node:crypto';
    const base=process.argv[1];
    const p=await import(new URL('report-format.mjs',base));
    const e=await import(new URL('editorial.mjs',base));
    const r=await import(new URL('editorial-workflow.mjs',base));
    const digest=s=>createHash('sha256').update(s).digest('hex');
    const oldDraft=JSON.parse(process.argv[2]);
    let staleChecksAccepted=true;
    try { e.validateEditorial(oldDraft,JSON.parse(process.argv[3])); } catch { staleChecksAccepted=false; }
    console.log(JSON.stringify({identity:p.materialPolicyIdentity,checks:p.fidelityChecks,staleChecksAccepted,
      prompts:[e.editorialInstructions,r.reviewInstructions,r.readerInstructions,r.targetedRepairInstructions].map(digest)}));`;
  const read=()=>{
    const result=spawnSync(process.execPath,['--input-type=module','-e',probe,pathToFileURL(fixture+'/').href,JSON.stringify(draft()),JSON.stringify(transcript)],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    return JSON.parse(result.stdout);
  };
  const before=read();
  assert.equal(before.staleChecksAccepted,true);
  const policyPath=join(fixture,'report-format.json');
  const policy=JSON.parse(readFileSync(policyPath,'utf8'));
  policy.material_policy.common.push('Изолированное дополнительное правило контрольного контракта.');
  policy.material_policy.checks.push({id:'fixture_extra',rule:'Дополнительное измерение только для теста.'});
  writeFileSync(policyPath,JSON.stringify(policy));
  const after=read();
  assert.equal(after.identity.version,before.identity.version);
  assert.notEqual(after.identity.sha256,before.identity.sha256);
  assert.equal(after.staleChecksAccepted,false);
  assert.ok(after.checks.includes('fixture_extra'));
  after.prompts.forEach((digest,index)=>assert.notEqual(digest,before.prompts[index]));
  const schema=spawnSync(process.execPath,[join(fixture,'report-format.mjs'),'schema'],{encoding:'utf8'});
  assert.equal(schema.status,0,schema.stderr);
  const local=JSON.parse(schema.stdout);
  assert.deepEqual(local.material_policy_identity,after.identity);
  assert.deepEqual(local.material_policy.checks.map(check=>check.id),after.checks);
});

test('successful cloud review records actual policy and transcript-only basis',async()=>{
  const result=await reviewAndImprove(validateEditorial(draft(),transcript),transcript,[],async (name,_,payload)=>({
    value:name.startsWith('reader-audit')?{chapters:[{issues:[]}],exercises:[],editorial_review:fixtureEditorialReview(payload.editorial_review_plan)}:{pass:true,issues:[],notes:''}
  }));
  assert.equal(result.review.pass,true);
  assert.deepEqual(result.review.material_policy,materialPolicyIdentity);
  assert.equal(result.review.basis,'transcript-only');
});
