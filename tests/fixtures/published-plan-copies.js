import {emptyScenario,evaluate,getPlanRestrictions} from './published-engine.js';

export function createScenarioFromPlan(id) {
  const restrictions=getPlanRestrictions(id);
  const assessment=evaluate({plan:id});
  // Copy only the template's currently supported services. Unresolved source
  // entries remain in the reference document instead of gaining a new route.
  const movements=assessment.services.map(service=>service.mission!=null?
    {kind:'mission',mission:service.mission}:
    {kind:'shuttle',from:service.from,to:service.to,track:service.fromTrack});
  return {...emptyScenario(),...restrictions,sourcePlan:id,movements,includeSuggested:false,emptyStart:true};
}
