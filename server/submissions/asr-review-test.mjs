import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ASR_NOTE, checkAsrPackage, issueAsrReceipt} from './asr-review.mjs';
import {materialPolicyIdentity} from './report-format.mjs';
import {packageDigest} from './audio-review.mjs';

const sha = digit => digit.repeat(64);
const report = {note:'Таймкоды приблизительные.', duration:100, title:'Fixture', chapters:[{start:0,title:'Fixture'}]};
const transcript = {transcript:'Fixture speech', chapters:[]};
const review = {run:'full', source_audio_sha256:sha('a'), transcript_sha256:sha('b'),
  asr_quality_sha256:sha('c'), reviewer:'fixture', reviewed_at:'2026-11-25T08:00:00+05:00',
  core_content_clear:true, uncertain_intervals:[],
  diagnostics:[
    {run:'full',transcript_sha256:sha('b'),full_source:true,offset:0,sample_seconds:null,
      assessment:'consistent',notes:'selected full run'},
    {run:'opening',transcript_sha256:sha('d'),full_source:false,offset:0,sample_seconds:20,
      assessment:'consistent',notes:'opening compared'},
    {run:'ending',transcript_sha256:sha('e'),full_source:false,offset:80,sample_seconds:20,
      assessment:'consistent',notes:'ending compared'}]};

const receipt = issueAsrReceipt({review,report,transcript,material_policy:materialPolicyIdentity});
assert.equal(checkAsrPackage(receipt,report,transcript,materialPolicyIdentity),receipt);
assert.equal(receipt.audio_heard,false);
assert.throws(() => checkAsrPackage(receipt,{...report,title:'Changed'},transcript,materialPolicyIdentity),
  /another report/);
assert.throws(() => checkAsrPackage(receipt,{...report,note:'Audio checked'},transcript,materialPolicyIdentity),
  /another report/);
assert.throws(() => issueAsrReceipt({review,report:{...report,note:ASR_NOTE},transcript,material_policy:materialPolicyIdentity}),
  /private review/);
assert.throws(() => checkAsrPackage({...receipt,audio_heard:true},report,transcript,materialPolicyIdentity),
  /Incomplete ASR-only/);
assert.throws(() => issueAsrReceipt({review:{...review,diagnostics:review.diagnostics.slice(0,2)},
  report,transcript,material_policy:materialPolicyIdentity}), /opening and ending/);
assert.throws(() => checkAsrPackage(receipt,report,transcript,{...materialPolicyIdentity,sha256:sha('f')}),
  /different material rules/);
const partialReport={...report,materials:{notes:[{title:'Что требует сверки с записью',
  items:['0:00 — Начальная фраза неразборчива.']}],exercises:[],glossary:[]}};
const partialReview={...review,core_content_clear:false,uncertain_intervals:[{start:0,end:5}],
  diagnostics:review.diagnostics.map(row=>row.run==='opening'?{...row,assessment:'divergent'}:row)};
const partial=issueAsrReceipt({review:partialReview,report,
  transcript,material_policy:materialPolicyIdentity});
assert.equal(partial.core_content_clear,false);
assert.throws(() => issueAsrReceipt({review:partialReview,report:partialReport,transcript,
  material_policy:materialPolicyIdentity}), /private review/);
assert.throws(() => checkAsrPackage({...partial,uncertain_intervals:[]},report,
  transcript,materialPolicyIdentity), /private uncertainty intervals/);
const legacyReport={...report,note:ASR_NOTE};
const legacy={...receipt,version:'asr-review-v1',package_sha256:packageDigest(legacyReport,transcript)};
delete legacy.uncertain_intervals;
legacy.binding=createHash('sha256').update(JSON.stringify([legacy.version,legacy.method,legacy.run,
  legacy.source_audio_sha256,legacy.transcript_sha256,legacy.asr_quality_sha256,
  legacy.diagnostics,legacy.material_policy])).digest('hex');
assert.equal(checkAsrPackage(legacy,legacyReport,transcript,materialPolicyIdentity),legacy);
const oldPartialReport={...partialReport,note:ASR_NOTE};
const v2={...partial,version:'asr-review-v2',package_sha256:packageDigest(oldPartialReport,transcript)};
v2.binding=createHash('sha256').update(JSON.stringify([v2.version,v2.method,v2.run,
  v2.source_audio_sha256,v2.transcript_sha256,v2.asr_quality_sha256,v2.diagnostics,
  v2.core_content_clear,v2.uncertain_intervals,v2.material_policy])).digest('hex');
assert.equal(checkAsrPackage(v2,oldPartialReport,transcript,materialPolicyIdentity),v2);
assert.throws(()=>checkAsrPackage(v2,legacyReport,transcript,materialPolicyIdentity),/reader-facing local limitations/);
console.log('asr review receipt: ok');

const cwd = mkdtempSync(join(tmpdir(),'archive-asr-review-'));
try {
  const save = (path,data) => {
    const file=join(cwd,path);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,JSON.stringify(data));
  };
  const siteReport={...report,slug:'fixture',subtitle:'Fixture',source_stem:'fixture',
    video:{provider:'youtube',id:'abcdefghijk'},overview_theses:['Fixture'],has_transcript:true,
    chapters:[{start:0,title:'Fixture',summary:'Fixture',theses:[]}]};
  const sidecar={transcript:'Fixture',chapters:[{start:0,segments:[{start:0,text:'Fixture'}]}]};
  save('src/lib/data/reports/fixture.json',siteReport);
  save('src/lib/data/transcripts/fixture.json',sidecar);
  save('src/lib/data/collections.json',[]);
  save('src/lib/data/catalog-groups.json',[]);
  save('scripts/audio-review-legacy.json',{});
  const cli=fileURLToPath(new URL('../../scripts/validate-site.mjs',import.meta.url));
  const run=()=>JSON.parse(spawnSync(process.execPath,[cli,'--all','--json'],{cwd,encoding:'utf8'}).stdout);
  assert.ok(run().errors.some(e=>e.code==='AUDIO_REVIEW_REQUIRED'));
  save('review/asr-reviews/fixture.json',issueAsrReceipt({review,report:siteReport,
    transcript:sidecar,material_policy:materialPolicyIdentity}));
  assert.deepEqual(run().errors,[]);
  save('src/lib/data/reports/fixture.json',{...siteReport,title:'Changed'});
  assert.ok(run().errors.some(e=>e.code==='AUDIO_REVIEW_REQUIRED'));
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
console.log('asr site gate: ok');
