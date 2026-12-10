// Each saved section is independently readable. Its time and evidence always
// come from the transcript, including when the full editorial pass fails.
export const sectionFormat = {
  type:'json_schema',name:'draft_section',strict:true,
  schema:{type:'object',additionalProperties:false,required:['title','points'],properties:{
    title:{type:'string'},points:{type:'array',items:{
      type:'object',additionalProperties:false,required:['text','segment_id','quote'],
      properties:{text:{type:'string'},segment_id:{type:'integer'},quote:{type:'string'}}
    }}
  }}
};
export function* sectionRanges(segments) {
  let first = 0, length = 0;
  for (const segment of segments) {
    if (segment.id > first && (length + segment.text.length > 10000 || segment.start - segments[first].start >= 480)) {
      yield [first, segment.id - 1];
      first = segment.id;
      length = 0;
    }
    length += segment.text.length;
  }
  if (segments.length) yield [first, segments.length - 1];
}

export function checkedSection(value, segments, first, last, flags) {
  const excluded = new Set(flags.map(flag => flag.segment_id));
  if (!Array.isArray(value?.points) || value.points.length > 5) throw Error('Invalid draft points');
  const points = value.points.map(point => {
    const id = point?.segment_id;
    if (!Number.isInteger(id) || id < first || id > last || excluded.has(id) ||
        typeof point.text !== 'string' || !point.text.trim() || point.text.length > 600 ||
        typeof point.quote !== 'string' || !point.quote.trim() || !segments[id].text.includes(point.quote)) throw Error('Invalid draft evidence');
    return {text:point.text.trim(),segment_id:id,quote:point.quote};
  });
  if (typeof value.title !== 'string' || value.title.length > 180 || (points.length && !value.title.trim())) throw Error('Invalid draft title');
  return {first,last,title:value.title.trim(),points};
}

export async function prepareSections(checkpoint, saved, generate, persist) {
  const {segments,flags} = checkpoint;
  for (const [first,last] of sectionRanges(segments)) {
    if (saved.some(section => section.first===first && section.last===last)) continue;
    const input = {segments:segments.slice(first,last+1),flags:flags.filter(flag=>flag.segment_id>=first && flag.segment_id<=last)};
    let section;
    for (let attempt=0; attempt<2; attempt++) {
      try {
        const result = await generate(input,first,attempt);
        section = checkedSection(result,segments,first,last,flags);
        break;
      } catch (error) {
        if (error.name==='AbortError' || error.message==='Worker lease lost') throw error;
        // Retry a malformed answer once. An infrastructure failure can be
        // ambiguous, so leave that section for the next leased attempt.
        if (!['Invalid draft evidence','Invalid draft points','Invalid draft title'].includes(error.message)) return;
        input.correction = error.message;
      }
    }
    if (section) await persist(section);
  }
}

// When the editorial budget is exhausted, assemble a normal reader artifact.
// Missing notes use brief verbatim excerpts; never invent an exercise or gloss.
export function finishFromSections(checkpoint, sections) {
  const {segments,flags,title,provenance,duration} = checkpoint;
  const excluded = new Set(flags.map(flag=>flag.segment_id));
  const chapters = [];
  for (const [first,last] of sectionRanges(segments)) {
    const section = sections.find(s=>s.first===first && s.last===last);
    let notes = section?.points ?? [];
    if (!notes.length) {
      const candidates = segments.slice(first,last+1).filter(s=>!excluded.has(s.id) && s.text.trim());
      // Prefer complete spoken sentences over fragments at Whisper boundaries.
      const score = s => Math.min(s.text.length,160) + (/[.!?…]$/.test(s.text.trim()) ? 100 : 0);
      notes = candidates.sort((a,b)=>score(b)-score(a)).slice(0,3).sort((a,b)=>a.id-b.id)
        .map(s=>({text:s.text.trim().slice(0,500),quote:s.text.trim().slice(0,500),segment_id:s.id}));
    }
    if (!notes.length) continue;
    const claim = (text,point) => ({text,citations:[{segment_id:point.segment_id,quote:point.quote}],rationale:'Основание из речи в пределах главы.'});
    const begin = chapters.length ? first : 0;
    if (chapters.length) chapters.at(-1).last = begin-1;
    const heading = section?.title || notes[0].text.split(/\s+/).slice(0,9).join(' ');
    chapters.push({first:begin,last,start:segments[begin].start,anchor:segments[begin].text,
      title:claim(heading,notes[0]),summary:claim(notes[0].text,notes[0]),points:notes.slice(1).map(p=>claim(p.text,p))});
  }
  if (!chapters.length) return null;
  chapters.at(-1).last=segments.length-1;
  return {title,segments,flags,chapters,overview:chapters.slice(0,3).map(c=>c.summary),materials:{notes:[],exercises:[],glossary:[]},
    final_result:true,review:{pass:false,issues:['Использована версия из сохранённых фрагментов.'],notes:''},
    provenance:{...provenance,audio_seconds:duration}};
}
