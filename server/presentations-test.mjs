import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {presentationHandler,reportDigest} from './presentations.mjs';
const root=mkdtempSync(join(tmpdir(),'hema-presentations-'));
try {
 const slug='judging', hash='a'.repeat(64), prefix=`/presentations/${slug}/${hash}/`;
 const report={slug,video:{id:'video'},chapters:[{title:'Signals',start:0}]};
 const manifest={version:1,slug,title:'Judging',source:{videoId:'video',pptxSha256:hash},binding:{reportSha256:reportDigest(report)},original:{url:prefix+'original.pptx',name:'Судейство.pptx'},slides:[{id:'slide-1',number:1,title:'Signals',text:'Private slide text',image:prefix+'slide-01.webp',thumbnail:prefix+'slide-01-thumb.webp',chapters:[1],moments:[{start:0,end:20}]}]};
 mkdirSync(join(root,slug,hash),{recursive:true});
 const save=()=>writeFileSync(join(root,slug,'manifest.json'),JSON.stringify(manifest));save();
 for(const name of ['slide-01.webp','slide-01-thumb.webp','original.pptx','secret.json'])writeFileSync(join(root,slug,hash,name),'private asset');
 let handler=presentationHandler(root);
 function request(pathname,{allowed=false,exists=true,method='GET',current=report}={}) {
  const response={headers:{}};
  response.handled=handler({pathname,req:{method},res:{setHeader:(k,v)=>response.headers[k]=v},allowed:()=>allowed,hasReport:()=>exists,getReport:()=>current,reply:(status,body)=>Object.assign(response,{status,body}),streamFile:(_req,_res,path,mime)=>Object.assign(response,{status:200,path,mime})});
  return response;
 }
 for(const path of [`/api/reports/${slug}/presentation`,...['slide-01.webp','slide-01-thumb.webp','original.pptx'].map(n=>prefix+n)]) {
  for(const method of ['GET','HEAD']) assert.equal(request(path,{method}).status,403,'guest denial '+path);
  assert.equal(request(path,{allowed:true}).status,200,'authorized '+path);
  assert.equal(request(path,{allowed:true,exists:false}).status,404);
  assert.equal(request(path,{allowed:true,method:'POST'}).status,405);
  assert.equal(request(path,{allowed:true}).headers['Cache-Control'],'private, no-store');
 }
 const api=request(`/api/reports/${slug}/presentation`,{allowed:true});
 assert.equal(JSON.parse(api.body).binding,undefined);
 assert.equal(JSON.parse(api.body).slides[0].text,'Private slide text');
 assert.equal(request(prefix+'secret.json',{allowed:true}).status,404);
 assert.equal(request(prefix.replace(hash,'b'.repeat(64))+'slide-01.webp',{allowed:true}).status,404);
 assert.equal(request(prefix+'../manifest.json',{allowed:true}).status,404);
 assert.equal(request(prefix+'%2e%2e%2fmanifest.json',{allowed:true}).status,404);
 assert.equal(request(`/api/reports/${slug}/presentation`,{allowed:true,current:{...report,title:'New version'}}).status,204,'stale bindings fail closed');
 assert.equal(request(`/api/reports/${slug}/presentation`,{allowed:true,current:{...report,video:{id:'different'}}}).status,204);
 assert.match(request(prefix+'original.pptx',{allowed:true}).headers['Content-Disposition'],/attachment;.*filename\*=UTF-8/);
 assert.equal(request('/api/reports/judging').handled,false);
 // Live policy changes must be consulted even after an authorized response was cached.
 assert.equal(request(prefix+'slide-01.webp',{allowed:true}).status,200);
 assert.equal(request(prefix+'slide-01.webp').status,403);
 for(const explanations of [[],[{time:0}],[{time:25},{time:80}]]) {
  manifest.slides[0].explanations=explanations;save();handler=presentationHandler(root);
  assert.deepEqual(JSON.parse(request(`/api/reports/${slug}/presentation`,{allowed:true}).body).slides[0].explanations,explanations);
 }
 for(const explanations of [null,{},[{time:-1}],[{time:null}],[{}],[{time:1},{time:1}],[{time:2},{time:1}]]) {
  manifest.slides[0].explanations=explanations;save();handler=presentationHandler(root);
  assert.throws(()=>request(`/api/reports/${slug}/presentation`,{allowed:true}),/Invalid slide explanations/);
 }
 console.log('Presentations: guest/auth/HEAD/method/allowlist/stale-binding/cache policy passed');
}finally{rmSync(root,{recursive:true,force:true});}
