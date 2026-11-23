import { identityToken } from './vm-launch.mjs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamily } from 'node:net';

// This VM has IPv4 egress. Try it first while retaining family fallback.
setDefaultResultOrder('ipv4first');
setDefaultAutoSelectFamily(true);

const metadata = 'http://metadata.google.internal/computeMetadata/v1/';
async function getMetadata(path) {
  const response = await fetch(metadata+path,{headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('VM metadata unavailable');
  return response.text();
}
const config = JSON.parse(await getMetadata('instance/attributes/hema-job-config'));
const actualName = await getMetadata('instance/name');
if (!/^[a-f0-9]{32}$/.test(config.id ?? '') || config.name !== 'hema-job-'+config.id || actualName !== config.name ||
    !/^[a-z][a-z0-9-]+$/.test(config.project ?? '') || !/^[a-z]+-[a-z]+\d-\w$/.test(config.zone ?? '')) throw Error('VM identity mismatch');

let stage = 'secrets';
try {
  const token = await identityToken();
  async function secret(name) {
    const response = await fetch(`https://secretmanager.googleapis.com/v1/projects/${config.project}/secrets/${name}/versions/1:access`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Worker secret unavailable');
    const body = await response.json();
    return Buffer.from(body.payload.data,'base64').toString('utf8').trim();
  }
  Object.assign(process.env,{
    HEMA_JOB_ID:config.id,HEMA_JOB_LEASE:config.lease,HEMA_SITE_ORIGIN:config.origin,
    HEMA_ARTIFACT_BUCKET:config.bucket,HEMA_EDITORIAL_MODEL:config.model,HEMA_MAX_VIDEO_MINUTES:String(config.maxMinutes),
    OPENAI_API_KEY:await secret('hema-openai-key'),HEMA_WORKER_SECRET:await secret('hema-worker-secret')
  });
  if (config.resume) process.env.HEMA_RESUME_OBJECT = config.resume;
  stage = 'processing';
  await import('./cloud-job.mjs');
} catch {
  console.error('VM worker failed:',config.id,'stage',stage);process.exitCode=1;
} finally {
  // The draft/diagnostic archive is saved by cloud-job before this point.
  // MaxRunDuration is a second cleanup mechanism if the guest crashes.
  console.info('VM worker finished:',config.id,'exit',process.exitCode ?? 0);
  try {
    const token = await identityToken();
    const response = await fetch(`https://compute.googleapis.com/compute/v1/projects/${config.project}/zones/${config.zone}/instances/${config.name}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('Delete rejected');
    console.info('VM cleanup requested:',config.id);
  } catch { console.error('VM cleanup deferred to automatic deadline:',config.id); }
}
