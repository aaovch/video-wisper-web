import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { openSubmissions } from './store.mjs';
import { skillId, skillRequest } from './skill-bridge.mjs';
import { submissionHandler } from './http.mjs';

test('only owner can stop or retry, retaining job isolation and fencing stale tabs and workers', async t => {
  const store = openSubmissions(':memory:');
  const ui = submissionHandler(store,{enabled:true});
  const server = createServer((req,res) => req.url === '/bridge' ? skillRequest(req,res,store) :
    ui({req,res,pathname:req.url,origin,owner:req.headers['test-owner'] === '1'}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.close();store.close();});
  const author = store.issue();
  const cloud = store.create(author.id,'https://youtu.be/abcdefghijk',true);
  const token = 'a'.repeat(64), local = skillId(token);
  store.registerLocal(local,'Частное вложение','');
  const headers = {origin,cookie:'hema_author='+author.key};
  const command = (id,action,attempt,extra) => fetch(origin+'/submit/'+id+'/'+action,{
    method:'POST',redirect:'manual',headers:{...headers,...extra},body:new URLSearchParams({attempt})});
  const owner = {'test-owner':'1'};
  const fragment = origin + '/submit/owner-list';
  assert.equal((await fetch(fragment, {headers})).status, 403);
  const list = await fetch(fragment, {headers:owner});
  assert.equal(list.status, 200);
  assert.doesNotMatch(await list.text(), /<!doctype/i);
  assert.equal((await fetch(fragment, {headers:{...owner,'if-none-match':list.headers.get('etag')}})).status, 304);
  const page = async h => (await fetch(origin+'/submit/',{headers:h})).text();
  assert.doesNotMatch(await page(headers),/Частное вложение|Остановить обработку/);
  assert.match(await page(owner),/Частное вложение/);
  const bridge = (action,params={},secret=token) => fetch(origin+'/bridge',{method:'POST',
    headers:{authorization:'Bearer '+secret},body:JSON.stringify({action,...params})});
  assert.equal((await bridge('claim',{},'b'.repeat(64))).status,403);
  const first = await (await bridge('claim')).json();
  assert.equal((await bridge('stage',{lease:first.lease,state:'transcribing'})).status,200);
  const job = store.claim(true);
  assert.equal(job.id,cloud);
  for(const id of [cloud,local]){
    assert.equal((await command(id,'stop',1)).status,403);
    assert.equal((await command(id,'stop',1,{...owner,origin:'https://example.invalid'})).status,403);
    assert.equal((await command(id,'stop',1,owner)).status,303);
    assert.equal((await command(id,'retry',1,owner)).status,303);
    assert.equal((await command(id,'stop',1,owner)).status,400);
  }
  assert.equal(store.heartbeat(cloud,job.lease),false);
  assert.throws(()=>store.finish(cloud,job.lease,{}));
  assert.equal((await bridge('finish',{lease:first.lease})).status,409);
  const second = await (await bridge('claim')).json();
  assert.equal(second.attempt,2);
  assert.equal((await bridge('fail',{lease:second.lease})).status,200);
  assert.equal((await command(local,'retry',2,owner)).status,303);
  const third = await (await bridge('claim')).json();
  assert.equal((await bridge('finish',{lease:third.lease})).status,200);
  assert.equal(store.get(local).state,'local_ready');
  assert.equal(store.claim(true).id,cloud);
});
