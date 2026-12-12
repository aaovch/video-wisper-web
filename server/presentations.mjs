import {createHash} from 'node:crypto';
import {existsSync, readFileSync, realpathSync, statSync} from 'node:fs';
import {join, relative, isAbsolute} from 'node:path';

const slugPattern = /^[a-z0-9][a-z0-9-]*$/;
const shaPattern = /^[a-f0-9]{64}$/;
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key,canonical(value[key])])) : value;
export const reportDigest = report => createHash('sha256').update(JSON.stringify(canonical(report))).digest('hex');

// Presentation assets live outside the public tree. Every request uses the report's current gate.
export function presentationHandler(directory) {
  const cache = new Map();
  function load(slug, report) {
    const file = join(directory,slug,'manifest.json');
    if (!existsSync(file)) return null;
    const stat = statSync(file), identity = reportDigest(report);
    const key = `${stat.mtimeMs}:${stat.size}:${identity}`;
    if (cache.get(slug)?.key === key) return cache.get(slug).value;
    const m = JSON.parse(readFileSync(file,'utf8'));
    if (m.version !== 1 || m.slug !== slug || !shaPattern.test(m.source?.pptxSha256 ?? '') ||
        m.binding?.reportSha256 !== identity || m.source.videoId !== report.video?.id ||
        !Array.isArray(m.slides) || !m.slides.length || m.slides.length > 500) return null;
    const prefix = `/presentations/${slug}/${m.source.pptxSha256}/`;
    const assetNames = new Set();
    const register = (url,pattern) => {
      if (typeof url !== 'string' || !url.startsWith(prefix)) throw Error('Invalid presentation URL');
      const name = url.slice(prefix.length);
      if (!pattern.test(name)) throw Error('Invalid presentation asset');
      assetNames.add(name);
    };
    register(m.original?.url,/^original\.pptx$/);
    const ids = new Set(), intervals=[];
    for (let index=0;index<m.slides.length;index++) {
      const slide=m.slides[index];
      if (slide.number!==index+1 || typeof slide.id!=='string' || ids.has(slide.id) ||
          typeof slide.title!=='string' || typeof slide.text!=='string' ||
          !Array.isArray(slide.chapters) || !slide.chapters.every(n=>Number.isInteger(n)&&n>=1&&n<=report.chapters.length) ||
          !Array.isArray(slide.moments)) throw Error('Invalid presentation slide');
      ids.add(slide.id);
      if (slide.explanations !== undefined) {
        if (!Array.isArray(slide.explanations) || slide.explanations.some((point, i) =>
          !Number.isFinite(point?.time) || point.time < 0 ||
          (i > 0 && point.time <= slide.explanations[i - 1].time))) throw Error('Invalid slide explanations');
      }
      register(slide.image,/^slide-\d{2,3}\.webp$/);
      register(slide.thumbnail,/^slide-\d{2,3}-thumb\.webp$/);
      for(const moment of slide.moments) {
        if(!Number.isFinite(moment.start)||!Number.isFinite(moment.end)||moment.start<0||moment.end<=moment.start) throw Error('Invalid slide interval');
        intervals.push(moment);
      }
    }
    intervals.sort((a,b)=>a.start-b.start);
    if(intervals.some((m,i)=>i>0&&m.start<intervals[i-1].end)) throw Error('Overlapping slide intervals');
    const {binding,...manifest}=m;
    const value={manifest,assetNames,prefix};
    cache.set(slug,{key,value});
    return value;
  }
  return ({req,res,pathname,allowed,hasReport,getReport,reply,streamFile}) => {
    const api=/^\/api\/reports\/([a-z0-9-]+)\/presentation$/.exec(pathname);
    const asset=/^\/presentations\/([a-z0-9-]+)\/([a-f0-9]{64})\/([\w.-]+)$/.exec(pathname);
    if(!api&&!asset) {
      if(pathname.startsWith('/presentations/')) {reply(404);return true;}
      return false;
    }
    const slug=(api??asset)[1];
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Vary','Cookie');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    if(req.method!=='GET'&&req.method!=='HEAD') {reply(405);return true;}
    if(!slugPattern.test(slug)||!hasReport(slug)) {reply(404);return true;}
    if(!allowed(slug)) {reply(403);return true;}
    const value=load(slug,getReport(slug));
    // Most recordings have no slides: the API answers «nothing here» without a browser console error.
    if(!value) {reply(api?204:404);return true;}
    if(api) {reply(200,JSON.stringify(value.manifest),'application/json; charset=utf-8');return true;}
    if(asset[2]!==value.manifest.source.pptxSha256||!value.assetNames.has(asset[3])) {reply(404);return true;}
    const folder=join(directory,slug,asset[2]),path=join(folder,asset[3]);
    if(!existsSync(path)) {reply(404);return true;}
    const rel=relative(realpathSync(folder),realpathSync(path));
    if(rel.startsWith('..')||isAbsolute(rel)||!statSync(path).isFile()) {reply(404);return true;}
    const original=asset[3]==='original.pptx';
    if(original) res.setHeader('Content-Disposition',`attachment; filename="judging-lecture.pptx"; filename*=UTF-8''${encodeURIComponent(value.manifest.original.name)}`);
    streamFile(req,res,path,original?'application/vnd.openxmlformats-officedocument.presentationml.presentation':'image/webp');
    return true;
  };
}
