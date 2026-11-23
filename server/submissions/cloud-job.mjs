import { createReadStream, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { processJob } from './worker.mjs';
import { remoteStore } from './remote.mjs';
import { prepareRemoteMedia } from './media-transfer.mjs';

const env = process.env;
const id = env.HEMA_JOB_ID, lease = env.HEMA_JOB_LEASE;
if (!/^[a-f0-9]{32}$/.test(id ?? '') || !/^[a-f0-9]{32}$/.test(lease ?? '') || !env.HEMA_WORKER_SECRET || !env.OPENAI_API_KEY || !env.HEMA_EDITORIAL_MODEL || !/^[a-z0-9.-]+$/.test(env.HEMA_ARTIFACT_BUCKET ?? '')) throw Error('Cloud job configuration missing');
const config = {work:'/tmp/hema-jobs',python:'/opt/venv/bin/python',key:env.OPENAI_API_KEY,model:env.HEMA_EDITORIAL_MODEL,maxMinutes:Number(env.HEMA_MAX_VIDEO_MINUTES ?? 120)};
if (env.HEMA_MEDIA_VM === '1' && !env.HEMA_RESUME_OBJECT) config.prepareMedia=(job,signal)=>prepareRemoteMedia(job,config,env,signal);
mkdirSync(config.work,{recursive:true,mode:0o700});
const store = remoteStore(env.HEMA_SITE_ORIGIN,env.HEMA_WORKER_SECRET);
const job = await store.get(id,lease); // Refuse duplicate or expired execution before media/API work.
if (env.HEMA_RESUME_OBJECT) {
  if (!new RegExp(`^jobs/${id}/[a-f0-9]{32}\\.tar\\.gz$`).test(env.HEMA_RESUME_OBJECT)) throw Error('Invalid recovery object');
  const identity = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(10000)});
  if (!identity.ok) throw Error('Recovery identity unavailable');
  const {access_token} = await identity.json();
  const response = await fetch(`https://storage.googleapis.com/storage/v1/b/${env.HEMA_ARTIFACT_BUCKET}/o/${encodeURIComponent(env.HEMA_RESUME_OBJECT)}?alt=media`,{headers:{Authorization:`Bearer ${access_token}`},signal:AbortSignal.timeout(90000)});
  if (!response.ok || Number(response.headers.get('content-length')) > 1024*1024*1024) throw Error('Recovery artifact unavailable');
  const target = join(config.work,'resume.tar.gz');
  writeFileSync(target,Buffer.from(await response.arrayBuffer()),{mode:0o600,flag:'wx'});
  await new Promise((accept,reject)=>{
    const child=spawn(config.python,['restore.py',target,config.work,id],{stdio:'ignore'});
    child.on('error',reject);child.on('exit',code=>code===0?accept():reject(Error('Artifact restoration rejected')));
  });
  if (!await store.heartbeat(id,lease)) throw Error('Recovery lease lost');
  console.info('Restored saved worker artifact:',id);
}
let archived;
async function archive() {
  if (archived) return archived;
  if (!existsSync(join(config.work,id))) return null;
  const target = join(config.work,id+'.tar.gz');
  await new Promise((accept,reject) => {
    const child = spawn('tar',['-czf',target,'-C',config.work,id],{stdio:'ignore'});
    child.on('error',reject);child.on('exit',code=>code === 0 ? accept() : reject(Error('Artifact packaging failed')));
  });
  const tokenResponse = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(10000)});
  if (!tokenResponse.ok) throw Error('Artifact identity unavailable');
  const {access_token} = await tokenResponse.json();
  const name = `jobs/${id}/${lease}.tar.gz`;
  const url = `https://storage.googleapis.com/upload/storage/v1/b/${env.HEMA_ARTIFACT_BUCKET}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(name)}`;
  const response = await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${access_token}`,'Content-Type':'application/gzip'},body:createReadStream(target),duplex:'half',signal:AbortSignal.timeout(300000)});
  if (!response.ok) throw Error(`Artifact upload failed (${response.status})`);
  archived = `gs://${env.HEMA_ARTIFACT_BUCKET}/${name}`; return archived;
}
const adapter = {...store,
  finish:async (jobId,jobLease,draft) => { const artifact = await archive(); return store.finish(jobId,jobLease,{...draft,provenance:{...draft.provenance,artifact}}); },
  fail:async (jobId,jobLease) => { try { await archive(); } finally { await store.fail(jobId,jobLease); } }
};
process.on('SIGTERM',()=>{console.error('Cloud job interrupted:',id);process.exitCode=1;});
process.exitCode = await processJob(adapter,job,config) ? 0 : 1;
