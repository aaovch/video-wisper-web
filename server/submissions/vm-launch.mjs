import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const metadata = 'http://metadata.google.internal/computeMetadata/v1/';
export async function identityToken(fetcher = fetch) {
  const response = await fetcher(metadata+'instance/service-accounts/default/token', {headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('Worker identity unavailable');
  const body = await response.json();
  if (!body.access_token) throw Error('Worker identity missing token');
  return body.access_token;
}

export function vmSpec(env) {
  const {HEMA_JOB_ID:id, HEMA_JOB_LEASE:lease, HEMA_GCP_PROJECT:project, HEMA_VM_ZONE:zone, HEMA_VM_IMAGE:image, HEMA_VM_ACCOUNT:account} = env;
  const mediaOnly=env.HEMA_VM_MODE==='media';
  if (!/^[a-f0-9]{32}$/.test(id ?? '') || !/^[a-f0-9]{32}$/.test(lease ?? '') ||
      !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(project ?? '') || !/^[a-z]+-[a-z]+\d-\w$/.test(zone ?? '') ||
      !/^[a-z0-9-]+-docker\.pkg\.dev\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+@sha256:[a-f0-9]{64}$/.test(image ?? '') ||
      account !== `${mediaOnly ? 'hema-media' : 'hema-worker'}@${project}.iam.gserviceaccount.com` ||
      env.HEMA_SITE_ORIGIN !== 'https://hema-archive.com' ||
      !/^[a-z0-9.-]+$/.test(env.HEMA_ARTIFACT_BUCKET ?? '') ||
      !/^[a-z0-9.-]+$/.test(env.HEMA_EDITORIAL_MODEL ?? '')) throw Error('Invalid VM job configuration');
  const maxMinutes = Number(env.HEMA_MAX_VIDEO_MINUTES ?? 120);
  if (!Number.isInteger(maxMinutes) || maxMinutes < 1 || maxMinutes > 120) throw Error('Invalid duration limit');
  if (mediaOnly && !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(env.HEMA_SOURCE_URL ?? '')) throw Error('Invalid media source');
  const name = 'hema-job-'+id+(mediaOnly ? '-'+lease.slice(0,8) : '');
  const registry = image.split('/')[0];
  const resume = env.HEMA_RESUME_JOB_ID === id ? env.HEMA_RESUME_OBJECT : undefined;
  if (resume && !new RegExp(`^jobs/${id}/[a-f0-9]{32}\\.tar\\.gz$`).test(resume)) throw Error('Invalid resume artifact');
  const config = {id,lease,project,zone,name,origin:env.HEMA_SITE_ORIGIN,bucket:env.HEMA_ARTIFACT_BUCKET,model:env.HEMA_EDITORIAL_MODEL,maxMinutes,resume,...(mediaOnly ? {mode:'media',url:env.HEMA_SOURCE_URL} : {})};
  // No API keys or user-controlled shell text in metadata/startup script.
  const startup = `#!/bin/bash\nset -eu\nexport DOCKER_CONFIG=/var/lib/hema-docker\nmkdir -p -m 700 "$DOCKER_CONFIG"\ndocker-credential-gcr configure-docker --registries=${registry}\ndocker run --rm --memory=1700m --cpus=2 --pids-limit=256 --cap-drop=ALL --security-opt=no-new-privileges ${image} node ${mediaOnly ? 'media-vm.mjs' : 'vm-job.mjs'}\n`;
  return {project,zone,name,body:{
    name, machineType:`zones/${zone}/machineTypes/e2-small`,
    disks:[{boot:true,autoDelete:true,initializeParams:{diskSizeGb:'10',diskType:`zones/${zone}/diskTypes/pd-standard`,sourceImage:'projects/cos-cloud/global/images/family/cos-stable'}}],
    networkInterfaces:[{network:`projects/${project}/global/networks/default`,accessConfigs:[{name:'External NAT',type:'ONE_TO_ONE_NAT',networkTier:'PREMIUM'}]}],
    serviceAccounts:[{email:account,scopes:['https://www.googleapis.com/auth/cloud-platform']}],
    // STANDARD avoids spot eviction during a billable transcription request.
    scheduling:{provisioningModel:'STANDARD',automaticRestart:false,onHostMaintenance:'MIGRATE',maxRunDuration:{seconds:mediaOnly?'1800':'3600'},instanceTerminationAction:'DELETE'},
    metadata:{items:[{key:'startup-script',value:startup},{key:'hema-job-config',value:JSON.stringify(config)},{key:'block-project-ssh-keys',value:'TRUE'}]},
    labels:{app:'hema-worker'},deletionProtection:false
  }};
}

export async function launchVm(env, {fetcher=fetch, sleep=ms=>new Promise(r=>setTimeout(r,ms))} = {}) {
  const spec = vmSpec(env);
  const base = `https://compute.googleapis.com/compute/v1/projects/${spec.project}/zones/${spec.zone}`;
  const token = await identityToken(fetcher);
  const headers = {Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
  // One deterministic name and one POST. Never retry an ambiguous launch.
  const response = await fetcher(base+'/instances',{method:'POST',headers,body:JSON.stringify(spec.body),signal:AbortSignal.timeout(30000)});
  if (!response.ok) {
    const failure = await response.json().catch(()=>({}));
    throw Error(`VM launch failed (${response.status}): ${String(failure.error?.message ?? 'No details').slice(0,800)}`);
  }
  const operation = await response.json();
  if (!/^[a-zA-Z0-9_-]+$/.test(operation.name ?? '')) throw Error('VM operation missing');
  for (let attempt=0; attempt<60; attempt++) {
    const result = await fetcher(base+'/operations/'+operation.name,{headers,signal:AbortSignal.timeout(20000)});
    if (!result.ok) throw Error(`VM launch verification failed (${result.status})`);
    const status = await result.json();
    if (status.error) throw Error('VM creation rejected');
    if (status.status === 'DONE') return spec.name;
    await sleep(5000);
  }
  throw Error('VM creation still pending; not retrying');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.info('Worker VM launched:',await launchVm(process.env)); }
  catch (error) { console.error(error.message);process.exitCode=1; }
}
