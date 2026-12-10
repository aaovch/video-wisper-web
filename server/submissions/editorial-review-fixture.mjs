// Synthetic protocol responses only; never use this helper to review real reports.
export const fixtureEditorialReview = plan => ({
  binding:plan.binding, whole_report_notes:'Synthetic fixture: protocol coverage only.', issues:[],
  decisions:plan.cues.map(cue => ({cue_id:cue.id, verdict:'retain', reason:'Synthetic fixture wording; no real editorial verdict.'}))
});
