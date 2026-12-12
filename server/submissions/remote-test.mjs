import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { openSubmissions } from './store.mjs';
import { workerHandler, remoteStore } from './remote.mjs';
import {editorialContent,editorialReviewPlan,materialPolicyIdentity,fidelityChecks} from './report-format.mjs';
import {validateEditorial} from './editorial.mjs';
import {fixtureEditorialReview} from './editorial-review-fixture.mjs';

test('start retries only confirmed connect timeouts, bounded to three; ambiguous delivery never retries',async()=>{
 for(const code of ['UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET']){
  let calls=0;
  await assert.rejects(remoteStore('https://synthetic.invalid','fixture',async()=>{calls++;throw Error('network',{cause:{code}});}).get('a','b'));
  assert.equal(calls,code==='UND_ERR_CONNECT_TIMEOUT'?3:1);
 }
 let calls=0;const remote=remoteStore('https://synthetic.invalid','fixture',async()=>{if(++calls===1)throw Error('network',{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});return Response.json({id:'a'});});
 assert.equal((await remote.get('a','b')).id,'a');assert.equal(calls,2);
});

test('remote worker requires secret and exact durable lease; cannot publish or replay completion', async () => {
  const store = openSubmissions(':memory:');
  const secret = 'synthetic-only-worker-secret-'.repeat(3);
  const handler = workerHandler(store,secret);
  const server = createServer(async (req,res) => { if (!await handler({req,res,pathname:req.url})) { res.writeHead(404);res.end(); } });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const fetcher = (url,options) => fetch(origin+new URL(url).pathname,options);
  const remote = remoteStore('https://synthetic.invalid',secret,fetcher);
  try {
    const id = store.create('fixture','https://youtu.be/abcdefghijk',true);
    const second = store.create('fixture','https://youtu.be/abcdefghijl',true);
    const job = store.claim(true); assert.equal(job.id,id); assert.equal(store.claim(),null);
    await assert.rejects(remoteStore('https://synthetic.invalid','wrong',fetcher).get(id,job.lease),/403/);
    await assert.rejects(remote.get(id,'0'.repeat(32)),/409/);
    assert.equal((await remote.get(id,job.lease)).url,job.url);
    await assert.rejects(remote.get(id,job.lease),/409/);
    assert.equal(await remote.heartbeat(id,job.lease),true);
    await assert.rejects(remote.stage(id,job.lease,'published'),/400/);
    await remote.stage(id,job.lease,'transcribing');
    assert.equal(store.get(id).state,'transcribing');
    const claim={text:'Шаг',citations:[{segment_id:0,quote:'Шаг'}],rationale:'Источник',checks:fidelityChecks};
    const source={duration:1,segments:[{id:0,start:0,end:1,text:'Шаг'}]};
    const result={...validateEditorial({format_version:'archive-skill-v2',chapters:[{first:0,last:0,title:claim,summary:claim,points:[claim]}],overview:[claim],
      presentation:{version:'hema-report-v1',title:claim,subtitle:claim,tags:[]}, materials:{notes:[],exercises:[],glossary:[]},
      source_coverage:[{first:0,last:0,disposition:'summarized',reason:'Fixture'}],terminology:[],limitations:[]},source),
      title:'Fixture',segments:source.segments,
      review:{pass:true,issues:[],material_policy:materialPolicyIdentity}};
    result.review.editorial_review=fixtureEditorialReview(editorialReviewPlan(editorialContent(result)));
    await assert.rejects(remote.finish(id,job.lease,{...result,final_result:true,review:{pass:false,issues:[]}}),/400/);
    for (const mode of ['missing','unchecked','revise','stale','policy']) {
      const invalid=structuredClone(result);
      if (mode==='missing') delete invalid.review.editorial_review;
      if (mode==='unchecked') invalid.review.editorial_review.decisions=[];
      if (mode==='revise') invalid.review.editorial_review.decisions[0].verdict='revise';
      if (mode==='stale') invalid.chapters[0].summary.text='Изменённый текст.';
      if (mode==='policy') invalid.review.material_policy.sha256='old';
      await assert.rejects(remote.finish(id,job.lease,invalid),/400/,mode);
      assert.notEqual(store.get(id).state,'review');
    }
    await remote.finish(id,job.lease,result);
    await remote.finish(id,job.lease,result); // Lost acknowledgement is safe to replay.
    await assert.rejects(remote.finish(id,job.lease,{...result,title:'Changed'}),/409/);
    assert.equal(store.get(id).state,'review');
    await assert.rejects(remote.get(id,job.lease),/409/);
    assert.throws(()=>store.decide(id,true,false));
    assert.equal(store.claim().id,second);
  } finally { server.closeAllConnections(); await new Promise(r=>server.close(r)); store.close(); }
});
