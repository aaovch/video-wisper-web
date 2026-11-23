import {createReadStream,createWriteStream,rmSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {identityToken,launchVm} from './vm-launch.mjs';

export async function command(program,args) {
  await new Promise((resolve,reject)=>{const child=spawn(program,args,{stdio:'ignore',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Media artifact command failed')));});
}
export function mediaObjects(id,lease) {
  if (!/^[a-f0-9]{32}$/.test(id ?? '') || !/^[a-f0-9]{32}$/.test(lease ?? '')) throw Error('Invalid media identity');
  const base=`media/${id}/${lease}`;return {archive:base+'.tar.gz',result:base+'.json'};
}
export async function uploadObject(bucket,name,body,contentType) {
  const token=await identityToken();
  const response=await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(name)}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':contentType},body,duplex:'half',signal:AbortSignal.timeout(300000)});
  if (!response.ok) throw Error(`Media artifact upload failed (${response.status})`);
  await response.body?.cancel();
}
export async function objectResponse(bucket,name,signal) {
  const token=await identityToken();
  return fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.any([AbortSignal.timeout(90000),...(signal?[signal]:[])])});
}
export async function restoreMedia(response,config,id) {
  if (!response.ok || Number(response.headers.get('content-length'))>1024*1024*1024) throw Error('Media artifact unavailable');
  const target=join(config.work,id+'-media.tar.gz');
  let bytes=0;
  const bounded=async function*(source){for await(const chunk of source){bytes+=chunk.length;if(bytes>1024*1024*1024)throw Error('Media artifact too large');yield chunk;}};
  await pipeline(Readable.fromWeb(response.body),bounded,createWriteStream(target,{mode:0o600,flags:'wx'}));
  // processJob creates an empty directory before calling this hook. rmdir cannot
  // remove a nonempty directory; never overwrite cached artifacts.
  const {rmdirSync}=await import('node:fs');rmdirSync(join(config.work,id));
  await command(config.python,['restore.py',target,config.work,id]);rmSync(target);
}
export async function prepareRemoteMedia(job,config,env,signal,{launch=launchVm,read=objectResponse,sleep=ms=>new Promise(r=>setTimeout(r,ms)),restore=restoreMedia}={}) {
  // A confirmed media failure is safe to retry: no paid API call has started.
  // Each attempt has an independent storage identity; the site lease stays intact.
  for(let attempt=0;attempt<2;attempt++) {
    const mediaJob=attempt===0?job:{...job,lease:randomBytes(16).toString('hex')};
    try {return await prepareMediaAttempt(mediaJob,config,env,signal,{launch,read,sleep,restore});}
    catch(error) {if(error.code!=='MEDIA_DOWNLOAD_FAILED'||attempt===1)throw error;}
  }
}
async function prepareMediaAttempt(job,config,env,signal,{launch,read,sleep,restore}) {
  const names=mediaObjects(job.id,job.lease);
  await launch({...env,HEMA_JOB_ID:job.id,HEMA_JOB_LEASE:job.lease,HEMA_VM_MODE:'media',HEMA_SOURCE_URL:job.url});
  // Only polling is retried. VM creation and paid API requests are not replayed.
  for(let attempt=0;attempt<120;attempt++) {
    signal?.throwIfAborted();
    let response;
    try {response=await read(env.HEMA_ARTIFACT_BUCKET,names.result,signal);}
    catch(error){if(signal?.aborted)throw error;await sleep(10000);continue;}
    if(response.status===404){await response.body?.cancel();await sleep(10000);continue;}
    if(!response.ok)throw Error(`Media status unavailable (${response.status})`);
    const result=await response.json();
    if(result.id!==job.id || result.lease!==job.lease || result.archive!==names.archive)throw Error('Media result identity mismatch');
    if(result.ok!==true)throw Object.assign(Error('YouTube audio could not be downloaded'),{code:'MEDIA_DOWNLOAD_FAILED'});
    await restore(await read(env.HEMA_ARTIFACT_BUCKET,names.archive,signal),config,job.id);
    return;
  }
  throw Error('YouTube download exceeded time limit');
}
export async function archiveMedia(config,work) {
  const names=mediaObjects(config.id,config.lease),target=join(work,config.id+'.tar.gz');
  await command('tar',['-czf',target,'-C',work,config.id]);
  await uploadObject(config.bucket,names.archive,createReadStream(target),'application/gzip');
  return names;
}
