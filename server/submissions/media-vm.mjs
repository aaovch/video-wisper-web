import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identityToken} from './vm-launch.mjs';
import {runPython} from './worker.mjs';
import {archiveMedia,mediaObjects,uploadObject} from './media-transfer.mjs';

const metadata='http://metadata.google.internal/computeMetadata/v1/';
async function get(path){const r=await fetch(metadata+path,{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Media VM metadata unavailable');return r.text();}
const config=JSON.parse(await get('instance/attributes/hema-job-config'));
const actual=await get('instance/name'),names=mediaObjects(config.id,config.lease);
if(config.mode!=='media' || actual!==config.name || config.name!==`hema-job-${config.id}-${config.lease.slice(0,8)}` || !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(config.url))throw Error('Invalid media VM configuration');
const work='/tmp/hema-media',dir=join(work,config.id);mkdirSync(dir,{recursive:true,mode:0o700});
let ok=false;
try {
  process.env.HEMA_MAX_VIDEO_MINUTES=String(config.maxMinutes);
  await runPython('/opt/venv/bin/python',[config.url,'--job',dir],join(dir,'processing.log'),18*60000);
  await archiveMedia(config,work);ok=true;
} catch(error) {
  console.error('Media download failed:',config.id);
  writeFileSync(join(dir,'media-failure.json'),JSON.stringify({message:error.message,time:new Date().toISOString()}),{mode:0o600});
  // Preserve the private downloader log before the ephemeral machine disappears.
  try {await archiveMedia(config,work);} catch {console.error('Media diagnostics unavailable:',config.id);}
}
finally {
  try {await uploadObject(config.bucket,names.result,JSON.stringify({id:config.id,lease:config.lease,archive:names.archive,ok}),'application/json');}
  finally {
    try {const token=await identityToken();const r=await fetch(`https://compute.googleapis.com/compute/v1/projects/${config.project}/zones/${config.zone}/instances/${config.name}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error();console.info('Media VM cleanup requested:',config.id);}
    catch {console.error('Media VM cleanup deferred to deadline:',config.id);}
  }
}
if(!ok)process.exitCode=1;
