import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { openSubmissions } from './store.mjs';
import { workerHandler, remoteStore } from './remote.mjs';
import {editorialContent,editorialReviewPlan,materialPolicyIdentity,fidelityChecks} from './report-format.mjs';
import {validateEditorial} from './editorial.mjs';
import {fixtureEditorialReview} from './editorial-review-fixture.mjs';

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
    await remote.finish(id,job.lease,{title:'Fixture',segments:[],chapters:[],overview:[],review:{pass:false,issues:['Not publishable']}});
    assert.equal(store.get(id).state,'review');
    await assert.rejects(remote.get(id,job.lease),/409/);
    assert.throws(()=>store.decide(id,true,true));
    assert.equal(store.claim().id,second);
  } finally { server.closeAllConnections(); await new Promise(r=>server.close(r)); store.close(); }
});
