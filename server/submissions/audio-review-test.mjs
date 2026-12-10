import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {audioPlan, verifyAudioReview, checkPackage, packageDigest, checkAudioCitations} from './audio-review.mjs';
import {readerRecord} from './publication.mjs';

test('a missing six minute tail must be checked even when the decoder returned no flags', () => {
  const input = {source:'fixture', duration:1574.66, segments:[{start:0,end:1207.57,text:'Реплика.'}]};
  const plan = audioPlan(input);
  const tail = plan.intervals.findIndex(i => i.kind === 'gap' && i.start === 1207.57 && i.end === input.duration);
  assert.notEqual(tail, -1);
  const checked = plan.intervals.map((_,i) => i);
  const review = {binding:plan.binding, checked, core_content_clear:true, findings:{[tail]:'no_speech'}};
  assert.throws(() => verifyAudioReview(plan,{...review, findings:{[tail]:'needs_correction'}}));
  assert.throws(() => verifyAudioReview(plan,{...review, findings:{[tail]:'matches'}}));
  assert.ok(verifyAudioReview(plan,review));
  assert.throws(() => verifyAudioReview(plan, {...review, checked:checked.filter(i => i !== tail)}));
  const changed = audioPlan({...input, segments:[{...input.segments[0],text:'Другая реплика.'}]});
  assert.throws(() => verifyAudioReview(changed, review));
  const row = {url:'https://www.youtube.com/watch?v=abcdefghijk',draft:{
    title:'Пример', segments:input.segments, provenance:{audio_seconds:input.duration},
    overview:[], chapters:[], materials:{}}};
  assert.equal(readerRecord(row,'fixture').report.duration,input.duration);
});

test('independent activity in a short gap adds a listening interval, quiet bins do not', () => {
  const input = {source:'fixture', duration:5, segments:[{start:0,end:1,text:'Один'},{start:4,end:5,text:'Два'}]};
  const activity = {voiced_frames_per_half_second:[0,0,0,25,25,0,0,0,0,0]};
  assert.ok(audioPlan({...input, activity}).intervals.some(x => x.kind === 'gap' && x.start === 1 && x.end === 4));
  assert.ok(!audioPlan(input).intervals.some(x => x.kind === 'gap'));
});

test('a changed chapter invalidates the listening record even inside the same audio segment', () => {
  const input = {source:'fixture', duration:60, segments:[{start:0,end:60,text:'Пример'}],
    chapters:[{start:20,title:'Введение'}]};
  const plan = audioPlan(input);
  assert.ok(plan.intervals.some(i => i.kind === 'chapter' && i.start === 15 && i.end === 30));
  const review = {binding:plan.binding, checked:plan.intervals.map((_,i) => i), core_content_clear:true};
  assert.throws(() => verifyAudioReview(audioPlan({...input,chapters:[{start:21,title:'Введение'}]}),review));
});

test('text over a quiet source requires listening and excluded text cannot support a claim', () => {
  const segments = [{start:0,end:3,text:'Пример'}];
  const plan = audioPlan({source:'fixture', duration:3, segments,
    activity:{voiced_frames_per_half_second:[0,0,0,0,0,0]}});
  const index = plan.intervals.findIndex(i => i.kind === 'flag');
  assert.ok(index >= 0);
  const receipt = verifyAudioReview(plan,{binding:plan.binding, checked:plan.intervals.map((_,i) => i),
    findings:{[index]:'no_speech'},core_content_clear:true});
  assert.throws(() => checkAudioCitations(receipt,segments,[0]));
  checkAudioCitations(receipt,segments,[]);
});

test('a listening receipt follows the exact version of both archival files', () => {
  const plan = audioPlan({source:'fixture', audioHash:'a'.repeat(64), transcriptHash:'b'.repeat(64),
    duration:5, segments:[{start:0,end:5,text:'Пример'}]});
  const report = {title:'Пример'}, transcript = {transcript:'Пример'};
  const receipt = {...verifyAudioReview(plan,{binding:plan.binding,checked:plan.intervals.map((_,i) => i),
    core_content_clear:true}), package_sha256:packageDigest(report, transcript)};
  checkPackage(receipt,report,transcript);
  assert.throws(() => checkPackage(receipt,{title:'Другая версия'},transcript));
  assert.throws(() => checkPackage(receipt,report,{transcript:'Другой текст'}));
  assert.throws(() => checkPackage({...receipt, intervals:receipt.intervals.slice(1)},report,transcript));
});

test('site QA rejects a new file without a receipt, including when its processing note changes', t => {
  const cwd = mkdtempSync(join(tmpdir(),'archive-audio-review-'));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  function save(path, data) {
    const file = join(cwd,path);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,JSON.stringify(data));
  }
  const report = {slug:'fixture',title:'Пример',subtitle:'Проверка',source_stem:'fixture',
    video:{provider:'youtube',id:'abcdefghijk'},overview_theses:['Пример'],has_transcript:true,
    chapters:[{start:0,title:'Начало',summary:'Пример',theses:[]}]};
  const sidecar = {transcript:'Пример',chapters:[{start:0,segments:[{start:0,text:'Пример'}]}]};
  save('src/lib/data/reports/fixture.json',report);
  save('src/lib/data/transcripts/fixture.json',sidecar);
  save('src/lib/data/collections.json',[]);
  save('src/lib/data/catalog-groups.json',[]);
  save('scripts/audio-review-legacy.json',{});
  const cli = fileURLToPath(new URL('../../scripts/validate-site.mjs',import.meta.url));
  function run() {
    const result = spawnSync(process.execPath,[cli,'--all','--json'],{cwd,encoding:'utf8'});
    return JSON.parse(result.stdout);
  }
  assert.ok(run().errors.some(e => e.code === 'AUDIO_REVIEW_REQUIRED'));
  const plan = audioPlan({source:'fixture',audioHash:'a'.repeat(64),transcriptHash:'b'.repeat(64),
    duration:5,segments:[{start:0,end:5,text:'Пример'}]});
  save('review/audio-reviews/fixture.json',{...verifyAudioReview(plan,{binding:plan.binding,
    checked:plan.intervals.map((_,i) => i),core_content_clear:true}),package_sha256:packageDigest(report,sidecar)});
  assert.deepEqual(run().errors,[]);
  save('src/lib/data/reports/fixture.json',{...report,note:'Другая версия'});
  assert.ok(run().errors.some(e => e.code === 'AUDIO_REVIEW_REQUIRED'));
});
