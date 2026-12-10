import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=process.env.HEMA_TEST_MODULE_ROOT
  ? pathToFileURL(resolve(process.env.HEMA_TEST_MODULE_ROOT)+'/') : new URL('./',import.meta.url);
const {editorialContent,editorialReviewPlan,validateEditorialReview,validateCompletedEditorialReview,materialPolicyIdentity}=await import(new URL('report-format.mjs',root));
const {workerHandler}=await import(new URL('remote.mjs',root));

test('local editorial gate and deployed submission receiver agree on the repetition decision matrix',async()=>{
  // Only synthetic protocol data. This test neither reviews a real source nor creates a submission.
  const claim=text=>({text,citations:[{segment_id:0,quote:'Учебный пример.'}],rationale:'Synthetic protocol fixture'});
  const draft={title:'Fixture',presentation:{title:claim('Учебный пример'),subtitle:claim('Условия встречи'),tags:[]},
    segments:[{id:0,start:0,end:20,text:'Учебный пример.'}],overview:[claim('Условия встречи зависят от задачи.')],
    chapters:[{start:0,anchor:'Начало',title:claim('Согласование условий'),
      summary:claim('Овчинников говорит, что условия нужно согласовать. По его словам, они зависят от задачи.'),points:[]}],
    materials:{notes:[],exercises:[],glossary:[]}};
  const plan=editorialReviewPlan(editorialContent(draft));
  assert.ok(plan.cues.length>0);
  const audit={binding:plan.binding,whole_report_notes:'Synthetic protocol fixture, not a semantic assessment.',issues:[],
    decisions:plan.cues.map(cue=>({cue_id:cue.id,verdict:'retain',reason:'Synthetic fixture used only to check protocol acceptance.'}))};
  draft.review={pass:true,issues:[],material_policy:materialPolicyIdentity,editorial_review:audit};
  const outcomes=[];
  for(const mode of ['retained','missing','unchecked','revise','extra_issue','empty_notes','changed_text','old_policy']) {
    const current=structuredClone(draft);
    if(mode==='missing')delete current.review.editorial_review;
    if(mode==='unchecked')current.review.editorial_review.decisions=[];
    if(mode==='revise')current.review.editorial_review.decisions[0].verdict='revise';
    if(mode==='extra_issue')current.review.editorial_review.issues=['Убрать лишнюю атрибуцию.'];
    if(mode==='empty_notes')current.review.editorial_review.whole_report_notes='';
    if(mode==='changed_text')current.chapters[0].summary.text+=' Изменение после проверки.';
    if(mode==='old_policy')current.review.material_policy.sha256='old';
    let accepted=true;
    try {
      // Local preparation calls this same plan validator and requires no outstanding issues.
      assert.equal(validateEditorialReview(editorialReviewPlan(editorialContent(current)),current.review.editorial_review).length,0);
      validateCompletedEditorialReview(current);
    } catch { accepted=false; }
    let saved=false,status;
    const id='a'.repeat(32),lease='b'.repeat(32),secret='synthetic-editorial-probe-'.repeat(3);
    const store={get:()=>({id,lease,state:'summarizing',cloud_audio_consent:1}),finish:()=>{saved=true;}};
    const req=Readable.from([Buffer.from(JSON.stringify({id,lease,draft:current}))]);
    req.method='POST';req.headers={authorization:'Bearer '+secret};
    const res={writeHead:code=>{status=code;},end:()=>{}};
    await workerHandler(store,secret)({req,res,pathname:'/internal/submissions/finish'});
    assert.equal(accepted,mode==='retained',mode);
    assert.equal(status,accepted?200:400,mode);
    assert.equal(saved,accepted,mode);
    outcomes.push({mode,accepted});
  }
  console.log(JSON.stringify({material_policy:materialPolicyIdentity,outcomes}));
});
