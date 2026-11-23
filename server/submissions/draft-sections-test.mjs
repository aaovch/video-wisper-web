import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSections} from './draft-sections.mjs';

test('partial results survive a provider failure and resume only missing sections',async()=>{
  const segments=['Начало','Шаг','Конец'].map((text,id)=>({id,start:id*480,text}));
  const checkpoint={segments,flags:[]},saved=[],calls=[];
  let interrupt=true;
  const generate=async({segments:[s]})=>{
    calls.push(s.id);
    if (s.id===1 && interrupt) throw Error('Service unavailable');
    return {title:s.text,points:[{segment_id:s.id,quote:s.text,text:s.text}]};
  };
  await prepareSections(checkpoint,saved,generate,s=>saved.push(s));
  assert.deepEqual(saved.map(s=>s.first),[0]);
  interrupt=false;
  await prepareSections(checkpoint,saved,generate,s=>saved.push(s));
  assert.deepEqual(calls,[0,1,1,2]);
  assert.deepEqual(saved.map(s=>s.first),[0,1,2]);
});
