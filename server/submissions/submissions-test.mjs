import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSubmissions, youtubeUrl } from './store.mjs';
import { submissionHandler } from './http.mjs';
import { validateEditorial, modelJson } from './editorial.mjs';
import { siteServer } from '../site.mjs';
import { openAccessStore } from '../access-store.mjs';

import {fixtureForm,fixtureReview} from './audio-review-fixture.mjs';
const source = { duration:20, segments:[{id:0,start:0,end:10,text:'Не делайте шаг без защиты.'},{id:1,start:10,end:20,text:'Сначала закройте линию.'}] };
const claim = (id, text = source.segments[id].text) => ({text,citations:[{segment_id:id,quote:source.segments[id].text}],rationale:'Передано прямое указание с сохранением отрицания.'});
const editorial = () => ({overview:[claim(0)],chapters:[{first:0,last:1,title:claim(1),summary:claim(0),points:[claim(1)]}]});
const draft = () => ({...validateEditorial(editorial(),source),title:'Синтетическая запись',segments:source.segments,flags:[],review:{pass:true,issues:[],notes:'Synthetic fixture'}});

test('only canonical single-video HTTPS YouTube inputs; reject credentials and SSRF', () => {
  assert.equal(youtubeUrl('https://youtu.be/abcdefghijk?t=20'), 'https://www.youtube.com/watch?v=abcdefghijk');
  for (const url of ['http://youtu.be/abcdefghijk','https://youtube.com.evil.test/watch?v=abcdefghijk','https://127.0.0.1/video','https://user@youtube.com/watch?v=abcdefghijk','https://youtube.com:8000/watch?v=abcdefghijk','https://youtube.com/playlist?list=x','file:///etc/passwd']) assert.throws(() => youtubeUrl(url));
});
test('persistent queue, deduplication, quotas, leases, recovery and publication gates', () => {
  const dir = mkdtempSync(join(tmpdir(),'hema-submissions-'));
  let clock = 1000000, s = openSubmissions(join(dir,'jobs.sqlite'), {now:() => clock,authorLimit:1});
  try {
    const invite = s.issue(), author = s.author(invite.key);
    assert.equal(author,invite.id);
    assert.throws(() => s.create(author,'https://youtu.be/abcdefghijk',false));
    const id = s.create(author,'https://youtu.be/abcdefghijk',true);
    assert.throws(() => s.create(author,'https://youtu.be/abcdefghijk',true));
    assert.throws(() => s.create(author,'https://youtu.be/abcdefghijl',true));
    const job = s.claim(); assert.equal(job.id,id); assert.equal(s.claim(),null);
    assert.throws(() => s.finish(id,'wrong',draft()));
    s.close(); s = openSubmissions(join(dir,'jobs.sqlite'),{now:() => clock});
    assert.equal(s.get(id).state,'downloading');
    clock += 120001; s.claim(); assert.equal(s.get(id).state,'failed');
    assert.throws(() => s.finish(id,job.lease,draft()));
    const second = s.create('another','https://youtu.be/abcdefghijl',true), j2 = s.claim();
    s.finish(second,j2.lease,draft());
    assert.equal(s.publicList().length,0);
    assert.throws(() => s.decide(second,true,false));
    assert.throws(() => s.decide(second,true,true), /сверка речи/);
    s.decide(second,true,true,null,fixtureReview(s.get(second))); assert.equal(s.publicList().length,1);
    assert.throws(() => s.decide(second,false,true));
    s.revoke(author); assert.equal(s.author(invite.key),undefined);
  } finally { s.close(); rmSync(dir,{recursive:true,force:true}); }
});
test('source coverage, uncertain segments, exact citations and incomplete API output fail closed', async () => {
  const good = editorial(); assert.equal(validateEditorial(good,source).chapters[0].start,0);
  assert.throws(() => validateEditorial(good,source,[{segment_id:0}]));
  good.chapters[0].last = 0; assert.throws(() => validateEditorial(good,source));
  const bad = editorial(); bad.overview[0].citations[0].quote = 'Делайте шаг'; assert.throws(() => validateEditorial(bad,source));
  await assert.rejects(modelJson({key:'test',model:'test',instructions:'',input:{},fetcher:async () => ({ok:true,json:async () => ({status:'incomplete'})})}));
});
test('failed editorial review cannot be published even with owner acknowledgement', () => {
  const s = openSubmissions(':memory:');
  try {
    const id = s.create('a','https://youtu.be/abcdefghijk',true), job = s.claim();
    s.finish(id,job.lease,{...draft(),review:{pass:false,issues:['Lost negation'],notes:''}});
    assert.throws(() => s.decide(id,true,true)); assert.equal(s.publicList().length,0);
  } finally {s.close();}
});
test('production server uses existing owner sessions and leaves intake disabled by default', async t => {
  const access = openAccessStore(':memory:'), store = openSubmissions(':memory:');
  const origin = 'http://127.0.0.1:4198';
  const server = siteServer(access,origin,{store}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => {server.close();access.close();store.close();});
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  const { request } = await import('node:http');
  const call = (path, cookie = '', data) => new Promise((accept,reject) => {
    const req = request(endpoint+path,{method:data ? 'POST':'GET',headers:{host:'127.0.0.1:4198',origin,cookie}},res => {
      let body = ''; res.on('data',c => body += c).on('end',() => accept({status:res.statusCode,body}));
    });req.on('error',reject);req.end(data);
  });
  const author = store.issue();
  assert.equal((await call('/submit/new',`hema_author=${author.key}`,'url=https%3A%2F%2Fyoutu.be%2Fabcdefghijk&consent=yes&processing=cloud-audio-v1')).status,503);
  const id = store.create(author.id,'https://youtu.be/abcdefghijk',true), job = store.claim();
  store.finish(id,job.lease,draft());
  const session = access.login(access.issue('archive:owner'));
  assert.equal((await call(`/submit/${id}/publish`,`hema_local_session=${session}`,'reviewed=yes')).status,303);
  assert.equal((await call(`/community/${id}`)).status,200);
});
test('HTTP author isolation, CSRF, public visibility, owner publication and XSS escaping', async t => {
  const store = openSubmissions(':memory:');
  const handler = submissionHandler(store,{enabled:true});
  let origin;
  const server = createServer(async(req,res) => {
    if (!await handler({req,res,pathname:new URL(req.url,origin).pathname,origin,owner:req.headers['test-owner'] === 'yes'})) {res.writeHead(404);res.end();}
  }).listen(0,'127.0.0.1');
  await once(server,'listening'); origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {server.close();store.close();});
  const a = store.issue(), b = store.issue();
  const call = (path, key, body, headers = {}) => fetch(origin+path,{redirect:'manual',method:body ? 'POST':'GET',headers:{cookie:key ? `hema_author=${key}`:'',origin,...headers},body:body ? new URLSearchParams(body):undefined});
  assert.equal((await call('/submit/new',null,{url:'https://youtu.be/abcdefghijk',consent:'yes',processing:'cloud-audio-v1'})).status,401);
  assert.equal((await call('/submit/new',a.key,{url:'https://youtu.be/abcdefghijk',consent:'yes',processing:'cloud-audio-v1'},{origin:'https://evil.test'})).status,403);
  assert.equal((await call('/submit/new',a.key,{url:'https://youtu.be/abcdefghijk',consent:'yes'})).status,400);
  const submitted = await call('/submit/new',a.key,{url:'https://youtu.be/abcdefghijk',consent:'yes',processing:'cloud-audio-v1'});
  assert.equal(submitted.status,303); const path = submitted.headers.get('location'), id = path.split('/').at(-1);
  assert.equal((await call(path,b.key)).status,404);
  assert.equal((await call(path,a.key)).status,200);
  assert.equal((await call('/community/'+id)).status,404);
  const job = store.claim(), report = draft(); report.title = '<script>alert(1)</script>';
  store.finish(id,job.lease,report);
  assert.equal((await call(path+'/publish',a.key,{reviewed:'yes'})).status,403);
  assert.equal((await call(path+'/publish',null,fixtureForm(store.get(id)),{'test-owner':'yes'})).status,303);
  const published = await call('/community/'+id); assert.equal(published.status,200);
  const html = await published.text(); assert.ok(!html.includes('<script>alert')); assert.ok(html.includes('&lt;script&gt;'));
  store.revoke(a.id); assert.equal((await call(path,a.key)).status,404);
});
