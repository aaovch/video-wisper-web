import {currentResearchTarget,reviewedJudgment} from './research-sources.mjs';
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {accessTargetToken,allAccessTargets,collections} from '#lib/data/collections.ts';
import {searchScoped,resetSearchIndex,whenSearchComplete} from '#lib/search-core.ts';
import {searchableReportSlugs} from '#lib/search-visibility.ts';
import {searchHitKey} from '#lib/search-hit-key.ts';
import type {SearchScope} from '#lib/search-types.ts';
import {sourceHash,sourceText} from './core.mjs';
import cases from './context-regressions.json';
it('preserves context rollout sources with explicitly unlocked fencing collections',async()=>{
 const files=new Map(['index-core.json','index-transcripts.json','chapter-titles.json'].map(n=>[n,readFileSync(`static/search/${n}`,'utf8')]));
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>new Response(files.get(String(url).split('/').pop()!))));
 try{
  resetSearchIndex();await whenSearchComplete();
  const unlocked=allAccessTargets(collections.filter(c=>c.hema)).map(accessTargetToken);
  const visible=searchableReportSlugs(unlocked,'all');
  for(const q of cases){
   for(const original of q.judgments){
    const j=reviewedJudgment(original);
    const source=currentResearchTarget(j);
    expect(sourceHash(source),`${q.id}: reviewed source changed`).toBe(j.sourceHash);
    expect(sourceText(source)).toContain(j.evidence);
   }
   const scope:SearchScope=q.scope==='report'?{kind:'report',label:q.label,reportSlug:q.label}:q.scope==='collection'?{kind:'collection',label:q.label,reportSlugs:collections.find(c=>c.slug===q.label)!.items.filter(s=>visible.includes(s))}:{kind:'archive',label:q.label,reportSlugs:visible};
   const response=await searchScoped(q.query,[scope],q.scope==='archive'?30:120);
   const allowed=scope.kind==='report'?[scope.reportSlug]:scope.reportSlugs;
   expect(response.hits.every(h=>allowed.includes(h.reportSlug))).toBe(true);
   const relevant=q.judgments.filter(j=>j.grade===3 && visible.includes(j.reportSlug) && allowed.includes(j.reportSlug));
   if(!relevant.length){
    expect(response.hits.every(h=>visible.includes(h.reportSlug)),q.label).toBe(true);
    continue;
   }
   const seen=new Set<string>();
   const hits=response.hits.filter(h=>{const key=searchHitKey(h);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,5);
   expect(hits.some(h=>relevant.some(j=>j.grade===3&&j.reportSlug===h.reportSlug&&j.chapterIndex===h.chapterIndex)),`${q.id}/${q.label}`).toBe(true);
  }
 }finally{resetSearchIndex();vi.unstubAllGlobals();}
},60000);
