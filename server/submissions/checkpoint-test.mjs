import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {openSubmissions} from './store.mjs';
import {submissionHandler} from './http.mjs';
import {fixtureEditorialReview} from './editorial-review-fixture.mjs';
import {workerHandler,remoteStore} from './remote.mjs';

test('author sees only progress, then a support link after the last editorial failure', async t => {
  let now = Date.now();
  const store = openSubmissions(':memory:', {now:()=>now});
  const secret = 'x'.repeat(48);
  const internal = workerHandler(store,secret);
  const site = submissionHandler(store,{enabled:true});
  const server=createServer(async(req,res)=>{
    const request={req,res,pathname:new URL(req.url,origin).pathname,origin,owner:false};
    if (!await internal(request)) await site(request);
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.closeAllConnections();server.close();store.close()});
  const author=store.issue(), other=store.issue();
  const posted = await fetch(origin+'/submit/new',{method:'POST',redirect:'manual',
    headers:{origin,cookie:'hema_author='+author.key},
    body:new URLSearchParams({url:'https://youtu.be/abcdefghijk',processing:'archive-publication-v2',consent:'yes',intent:'archive'})});
  assert.equal(posted.status,303);
  const id=posted.headers.get('location').split('/').at(-1);
  const worker=remoteStore('https://worker.test',secret,(url,options)=>fetch(origin+new URL(url).pathname,options));
  const page=(path,key)=>fetch(origin+'/submit/'+id+path,{headers:{cookie:'hema_author='+key}});
  const first=store.claim(true);
  await worker.get(id,first.lease);
  const checkpoint={title:'Урок',duration:10,flags:[],provenance:{transcript_sha256:'a'.repeat(64)},segments:[{id:0,start:2,end:9,text:'<script>пример</script>'}]};
  await worker.saveTranscript(id,first.lease,checkpoint);
  await worker.saveTranscript(id,first.lease,checkpoint);
  assert.equal((await (await page('/progress',author.key)).json()).hasTranscript,true);
  assert.doesNotMatch(await (await page('',author.key)).text(),/Читать расшифровку/);
  const section = {first:0,last:0,title:'Шаг',points:[{text:'Разбор шага',segment_id:0,quote:'пример'}]};
  await worker.saveSection(id,first.lease,section);
  await worker.saveSection(id,first.lease,section);
  assert.doesNotMatch(await (await page('',author.key)).text(),/Разбор шага/);
  assert.equal((await (await page('/progress',author.key)).json()).sectionCount,1);
  assert.equal((await page('/transcript',other.key)).status,404);
  assert.equal((await page('/transcript',author.key)).status,404);
  now+=121000;
  const resumed=store.claim(true);
  assert.equal(resumed.id,id);
  assert.deepEqual((await worker.get(id,resumed.lease)).checkpoint,checkpoint);
  assert.deepEqual(store.get(id).sections,[section]);
  await assert.rejects(worker.saveSection(id,first.lease,section),/409/);
  await assert.rejects(worker.saveTranscript(id,first.lease,checkpoint),/409/);
  await worker.fail(id,resumed.lease);
  assert.equal(store.claim(true),null);
  const finished = await (await page('',author.key)).text();
  assert.match(finished,/Как получить помощь/);
  assert.ok(finished.includes('/submit/'+id));
  assert.doesNotMatch(finished,/Разбор шага|Читать расшифровку|Одобрить разбор/);
  assert.equal(store.approveResult(id,author.id),false);
  assert.equal((await page('/transcript',author.key)).status,404);
  assert.equal(store.get(id).state,'failed');
  assert.equal(store.publicList().length,0);
});

test('second expired worker retains private progress without creating a report',()=>{
  let now=Date.now();
  const store=openSubmissions(':memory:',{now:()=>now});
  try {
    const id=store.create('author','https://youtu.be/abcdefghijk',true);
    const first=store.claim(true);
    assert.ok(store.begin(id,first.lease));
    store.saveTranscript(id,first.lease,{title:'Урок',duration:5,segments:[{id:0,start:0,end:4,text:'Сделайте шаг.'}],flags:[],provenance:{transcript_sha256:'a'.repeat(64)}});
    now+=121000;
    const next=store.claim(true);
    assert.ok(store.begin(id,next.lease));
    now+=121000;
    assert.equal(store.claim(true),null);
    const row=store.get(id);
    assert.equal(row.state,'failed');
    assert.equal(row.draft,null);
    assert.ok(row.checkpoint);
    assert.equal(store.publicList().length,0);
  } finally {store.close()}
});

test('editorial failure schedules exactly one continuation, stale callbacks cannot cancel it',()=>{
  const s=openSubmissions(':memory:');
  try {
    const id=s.create('author','https://youtu.be/abcdefghijk',true), first=s.claim(true);
    s.begin(id,first.lease);
    s.saveTranscript(id,first.lease,{title:'Урок',duration:2,segments:[{id:0,start:0,end:1,text:'Атака'}],flags:[],provenance:{transcript_sha256:'b'.repeat(64)}});
    s.fail(id,first.lease);
    s.fail(id,first.lease);
    const resumed=s.claim(true);
    assert.equal(resumed.attempt,2);
    s.fail(id,first.lease);
    assert.equal(s.begin(id,resumed.lease),true);
    const claim={text:'Атака',citations:[{segment_id:0,quote:'Атака'}],rationale:'Из источника'};
    s.finish(id,resumed.lease,{overview:[claim],chapters:[{first:0,last:0,title:claim,summary:claim,points:[]}],review:{pass:true,issues:[]},title:'Урок',segments:resumed.checkpoint.segments});
    assert.equal(s.get(id).state,'review');
    assert.equal(s.get(id).checkpoint,null);
  } finally {s.close()}
});

test('resumed worker builds the complete report without fetching media or calling speech recognition', async t => {
  const {mkdtemp,rm} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {processJob} = await import('./worker.mjs');
  const work=await mkdtemp(join(tmpdir(),'hema-resume-'));
  t.after(()=>rm(work,{recursive:true,force:true}));
  const text='Закройте линию.';
  const claim={text,citations:[{segment_id:0,quote:text}],rationale:'Прямая инструкция',checks:['actor_action','conditions_negation','modality_scope','terms_numbers','context_causality']};
  const draft={format_version:'archive-skill-v2',presentation:{version:'hema-report-v1',title:claim,subtitle:claim,tags:[claim]},overview:[claim],chapters:[{first:0,last:0,title:claim,summary:claim,points:[]}],materials:{notes:[],exercises:[],glossary:[]},source_coverage:[{first:0,last:0,disposition:'summarized',reason:'Инструкция'}],terminology:[],limitations:[]};
  const checkpoint={title:'Урок',duration:3,flags:[],provenance:{transcript_sha256:'f'.repeat(64)},segments:[{id:0,start:0,end:3,text}]};
  let delivered, requests=0;
  const store={saveCandidate:(_id,_lease,candidate)=>assert.equal(candidate.chapters.length,1),saveSection:(_id,_lease,s)=>assert.equal(s.points[0].text,text),heartbeat:()=>true,stage:(_id,_lease,state)=>assert.equal(state,'summarizing'),finish:(_id,_lease,value)=>{delivered=value},fail:()=>assert.fail('worker failed')};
  const misquoted={...draft,overview:structuredClone(draft.overview)};
  misquoted.overview[0].citations[0].quote='ошибка в цитате';
  const ok=await processJob(store,{id:'fixture',lease:'lease',checkpoint,cloud_audio_consent:1},{
    work,model:'fixture',prepareMedia:()=>assert.fail('unexpected media download'),
    fetcher:async(url,options)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      const value=[{error:'invalid first draft'},misquoted,{citations:[{segment_id:0,quote:text}]},{pass:true,issues:[],notes:''},{chapters:[{issues:[]}],exercises:[]}][requests++];
      if (value?.chapters && requests===5) {
        const input=JSON.parse(JSON.parse(options.body).input.slice('Input data (JSON):\n'.length));
        value.editorial_review=fixtureEditorialReview(input.editorial_review_plan);
      }
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});
    }
  });
  assert.equal(ok,true);assert.equal(requests,5);assert.deepEqual(delivered.segments,checkpoint.segments);assert.equal(delivered.review.pass,true);
  const {materialPolicyIdentity}=await import('./report-format.mjs');
  assert.deepEqual(delivered.provenance.material_policy,materialPolicyIdentity);
  assert.deepEqual(delivered.review.material_policy,materialPolicyIdentity);
  assert.equal(delivered.review.basis,'transcript-only');
});
