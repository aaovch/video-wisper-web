// Only for synthetic submissions in tests.
import {draftAudioPlan} from './audio-review.mjs';

export function fixtureReview(row) {
  const plan = draftAudioPlan(row);
  const findings = Object.fromEntries(plan.intervals.map((interval,i) => [i, interval.kind === 'gap' ? 'no_speech' : 'matches']));
  return {binding:plan.binding, findings, core_content_clear:true, checked:plan.intervals.map((_,i) => i)};
}

export function fixtureForm(row) {
  const {binding,checked,findings} = fixtureReview(row);
  const form = new URLSearchParams({audio_version:binding, reviewed:'yes'});
  for (const index of checked) form.append('heard', String(index));
  for (const [i,result] of Object.entries(findings)) form.set('outcome_'+i, result);
  return form.toString();
}
