import { expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { buildPrivateIndexes } from '../../server/build-indexes.mjs';

it.each([false, true, undefined])('updates authorized shards and preserves unknown groups (private=%s)', privateFlag => {
 const privateReport = privateFlag === true;
 const dir = mkdtempSync(join(tmpdir(), 'hema-patch-test-'));
 const doc = (slug: string, kind: string, text: string) => ({id:slug+kind,kind,reportSlug:slug,text,
  field_title:slug,field_body:text,field_tags:'',...(kind==='report'?{}:{chapterIndex:0,start:0})});
 const collections = [{slug:'restricted',items:['a'],private:privateFlag,protectedReports:true,access:{master:{id:'key',credentialVersion:1}}},
  {slug:'open',items:['b']}];
 const docs = ['a','b'].flatMap(slug=>['report','chapter','transcript'].map(kind=>doc(slug,kind,kind==='report'?'Public synopsis':'Old source')));
 const active = join(dir,'active');
 const read = (group: string, shard: string) => JSON.parse(gunzipSync(readFileSync(join(dir,'patched',group,shard+'.json.gz'))).toString());
 try {
  buildPrivateIndexes(active,collections,docs,{a:['Chapter'],b:['Other']});
  const unknown = Buffer.from('database-only').toString('base64url');
  cpSync(join(active,'public'),join(active,unknown),{recursive:true});
  const after = docs.filter(d=>d.reportSlug==='a').map(d=>({...d,text:d.kind==='report'?'Updated synopsis':'New restricted source',field_body:d.kind==='report'?'Updated synopsis':'New restricted source'}));
  writeFileSync(join(dir,'export.json'),JSON.stringify({slug:'a',docs:after,titles:['Revised chapter']}));
  writeFileSync(join(dir,'collections.json'),JSON.stringify(collections));
  const args = ['scripts/search-enrichment/patch-live-indexes.mjs',active,join(dir,'export.json'),join(dir,'collections.json'),join(dir,'patched'),join(dir,'collections.json')];
  expect(()=>execFileSync(process.execPath,args.slice(0,5),{stdio:'pipe'})).toThrow();
  expect(JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'})).ok).toBe(true);
  for(const group of ['public',unknown]) {
   const core:any[] = Object.values(read(group,'index-core').storedFields);
   const target=core.filter(d=>d.reportSlug==='a');
   expect(target).toHaveLength(privateReport?0:1);
   expect(target.every(d=>d.kind==='report'&&d.text==='Updated synopsis')).toBe(true);
   expect(Object.values(read(group,'index-transcripts').storedFields).some((d:any)=>d.reportSlug==='a')).toBe(false);
   expect(read(group,'chapter-titles').a).toBeUndefined();
   expect(core.some(d=>d.reportSlug==='b')).toBe(true);
  }
  const key=Buffer.from('key').toString('base64url');
  expect(Object.values(read(key,'index-core').storedFields).some((d:any)=>d.reportSlug==='a'&&d.text==='New restricted source')).toBe(true);
  expect(read(key,'chapter-titles').a).toEqual(['Revised chapter']);
  const addition=JSON.parse(gunzipSync(readFileSync(join(dir,'patched','recordings','a.core.json.gz'))).toString());
  expect(addition.some((d:any)=>d.text==='New restricted source')).toBe(true);
  const changed=structuredClone(collections);changed[0].items.push('b');
  writeFileSync(join(dir,'changed.json'),JSON.stringify(changed));
  expect(()=>execFileSync(process.execPath,[...args.slice(0,4),join(dir,'rejected'),join(dir,'changed.json')],{stdio:'pipe'})).toThrow();
  const changedPrivacy=structuredClone(collections);changedPrivacy[0].private=!privateReport;
  writeFileSync(join(dir,'changed.json'),JSON.stringify(changedPrivacy));
  expect(()=>execFileSync(process.execPath,[...args.slice(0,4),join(dir,'rejected'),join(dir,'changed.json')],{stdio:'pipe'})).toThrow();
 } finally {
  if (!dir.startsWith(join(tmpdir(),'hema-patch-test-'))) throw Error('Unexpected test directory');
  rmSync(dir,{recursive:true,force:true});
 }
});
