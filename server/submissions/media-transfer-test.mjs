import test from 'node:test';import assert from 'node:assert/strict';
import {prepareRemoteMedia,mediaObjects} from './media-transfer.mjs';import {vmSpec} from './vm-launch.mjs';
const job={id:'a'.repeat(32),lease:'b'.repeat(32),url:'https://www.youtube.com/watch?v=abcdefghijk'};
const env={HEMA_GCP_PROJECT:'synthetic-project',HEMA_VM_ZONE:'europe-west1-b',HEMA_VM_IMAGE:'us-central1-docker.pkg.dev/synthetic-project/worker/image@sha256:'+'c'.repeat(64),HEMA_VM_ACCOUNT:'hema-media@synthetic-project.iam.gserviceaccount.com',HEMA_SITE_ORIGIN:'https://hema-archive.com',HEMA_ARTIFACT_BUCKET:'synthetic-bucket',HEMA_EDITORIAL_MODEL:'fixture'};
test('download VM receives only canonical URL; no OpenAI or site secrets or API worker identity',()=>{
 const spec=vmSpec({...env,HEMA_JOB_ID:job.id,HEMA_JOB_LEASE:job.lease,HEMA_VM_MODE:'media',HEMA_SOURCE_URL:job.url,OPENAI_API_KEY:'secret'});
 assert.equal(spec.name,'hema-job-'+job.id+'-bbbbbbbb');assert.match(JSON.stringify(spec.body.metadata),/media-vm.mjs/);assert.doesNotMatch(JSON.stringify(spec),/secret/);
 assert.throws(()=>vmSpec({...env,HEMA_JOB_ID:job.id,HEMA_JOB_LEASE:job.lease,HEMA_VM_MODE:'media',HEMA_SOURCE_URL:'https://127.0.0.1/'}));
});
test('orchestrator launches once, polls storage, checks exact identity then restores media',async()=>{
 let launches=0,reads=0,restores=0;const names=mediaObjects(job.id,job.lease);
 await prepareRemoteMedia(job,{},env,undefined,{launch:async()=>{launches++;},sleep:async()=>{},read:async(bucket,name)=>{reads++;if(reads===1)return new Response('',{status:404});return name===names.result?Response.json({...job,archive:names.archive,ok:true}):new Response('archive');},restore:async()=>{restores++;}});
 assert.equal(launches,1);assert.equal(restores,1);assert.equal(reads,3);
});
test('wrong identity and ambiguous launch cannot trigger paid processing or another VM',async()=>{
 for(const result of [{id:'c'.repeat(32),lease:job.lease,archive:mediaObjects(job.id,job.lease).archive,ok:true}]){
 let launches=0;await assert.rejects(prepareRemoteMedia(job,{},env,undefined,{launch:async()=>{launches++;},read:async()=>Response.json(result),restore:async()=>assert.fail('invalid restore')}));assert.equal(launches,1);
 }
 let launches=0;await assert.rejects(prepareRemoteMedia(job,{},env,undefined,{launch:async()=>{launches++;throw Error('ambiguous');},read:async()=>assert.fail('unexpected poll')}));assert.equal(launches,1);
});
test('confirmed media failure retries once with distinct identity before any API stage',async()=>{
 for(const succeeds of [true,false]) {
  let leases=[],restores=0;
  const promise=prepareRemoteMedia(job,{},env,undefined,{launch:async env=>{leases.push(env.HEMA_JOB_LEASE);},read:async(bucket,name)=>name.endsWith('.json')?Response.json({id:job.id,lease:leases.at(-1),archive:mediaObjects(job.id,leases.at(-1)).archive,ok:succeeds&&leases.length===2}):new Response('archive'),restore:async()=>{restores++;}});
  if(succeeds)await promise;else await assert.rejects(promise,/could not be downloaded/);
  assert.equal(leases.length,2);assert.notEqual(leases[0],leases[1]);assert.equal(restores,succeeds?1:0);
 }
});
