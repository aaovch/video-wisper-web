import test from 'node:test';
import assert from 'node:assert/strict';
import { vmSpec, launchVm } from './vm-launch.mjs';

const env = {
  HEMA_JOB_ID:'a'.repeat(32),HEMA_JOB_LEASE:'b'.repeat(32),HEMA_GCP_PROJECT:'synthetic-project',HEMA_VM_ZONE:'europe-west1-b',
  HEMA_VM_IMAGE:'us-central1-docker.pkg.dev/synthetic-project/worker/image@sha256:'+'c'.repeat(64),
  HEMA_VM_ACCOUNT:'hema-worker@synthetic-project.iam.gserviceaccount.com',HEMA_SITE_ORIGIN:'https://hema-archive.com',
  HEMA_ARTIFACT_BUCKET:'synthetic-bucket',HEMA_EDITORIAL_MODEL:'fixture-model',OPENAI_API_KEY:'synthetic-secret-not-for-metadata'
};
test('VM has a deletion deadline and auto-deleted disk; metadata contains no API key',()=>{
  const spec=vmSpec(env);
  assert.equal(spec.body.scheduling.instanceTerminationAction,'DELETE');
  assert.equal(spec.body.scheduling.maxRunDuration.seconds,'3600');
  assert.equal(spec.body.disks[0].autoDelete,true);
  assert.equal(spec.body.scheduling.automaticRestart,false);
  assert.equal(JSON.stringify(spec).includes(env.OPENAI_API_KEY),false);
  assert.throws(()=>vmSpec({...env,HEMA_VM_IMAGE:'image; arbitrary command'}));
  assert.throws(()=>vmSpec({...env,HEMA_JOB_ID:'../job'}));
  assert.throws(()=>vmSpec({...env,HEMA_VM_ACCOUNT:'another@synthetic-project.iam.gserviceaccount.com'}));
  assert.throws(()=>vmSpec({...env,HEMA_RESUME_JOB_ID:env.HEMA_JOB_ID,HEMA_RESUME_OBJECT:'../../another-job.tar.gz'}));
  const other=vmSpec({...env,HEMA_RESUME_JOB_ID:'d'.repeat(32),HEMA_RESUME_OBJECT:'ignored'});
  assert.equal(JSON.stringify(other).includes('ignored'),false);
});
test('launcher waits for the operation and submits exactly once',async()=>{
  const calls=[];let polls=0;
  const name=await launchVm(env,{sleep:async()=>{},fetcher:async(url,options)=>{
    calls.push({url,...options});
    if(url.includes('/token'))return Response.json({access_token:'synthetic-token'});
    if(options.method==='POST')return Response.json({name:'operation-123'});
    return Response.json({status:++polls===1?'RUNNING':'DONE'});
  }});
  assert.equal(name,'hema-job-'+env.HEMA_JOB_ID);
  assert.equal(calls.filter(c=>c.method==='POST').length,1);
  assert.equal(polls,2);
});
test('ambiguous create and operation errors never retry the VM or a paid request',async()=>{
  for(const ambiguous of [true,false]){
    let posts=0;
    await assert.rejects(launchVm(env,{sleep:async()=>{},fetcher:async(url,options)=>{
      if(url.includes('/token'))return Response.json({access_token:'synthetic-token'});
      if(options.method==='POST'){
        posts++;
        if(ambiguous)throw Error('Connection lost');
        return Response.json({name:'operation-123'});
      }
      return Response.json({status:'DONE',error:{errors:[{code:'QUOTA_EXCEEDED'}]}});
    }}));
    assert.equal(posts,1);
  }
});
