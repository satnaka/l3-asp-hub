import {evaluateMovement, normaliseMovements} from './manualMovements.js';

function conditionKey(scenario) {
  const groups = [
    scenario.failedPoints ?? [],
    scenario.ra ?? [],
    scenario.tp ?? [],
    (scenario.blockedTracks ?? []).map(({station, track}) => station + ':' + track),
  ];
  if (groups.every(group => group.length === 0)) return null;
  return JSON.stringify(groups.map(group => [...new Set(group)].sort()));
}

// These are alternative ways to suggest the same saved scenario. Use its
// permanent ID so renaming it works and similarly named copies stay independent.
const test13AId = 'a99a5194-077f-46e9-9dd5-e74e10f3402f';
const test13ATriggers = new Set([
  conditionKey({failedPoints:['P15']}),
  conditionKey({blockedTracks:[{station:'3F1', track:1}]}),
]);

export function matchingUnpublishedScenarios(scenario, records) {
  const key = conditionKey(scenario);
  if (key === null) return [];
  return records.filter(record => {
    const savedKey = conditionKey(record.scenario);
    return savedKey === key || (record.id === test13AId &&
      test13ATriggers.has(savedKey) && test13ATriggers.has(key));
  })
    .sort((left, right) => (right.updatedAt ?? right.createdAt ?? 0) - (left.updatedAt ?? left.createdAt ?? 0)
      || left.id.localeCompare(right.id));
}

export function unpublishedSuggestion(record, scenario, assessment) {
  const services = [];
  const blocked = [];
  for (const spec of normaliseMovements(record.scenario.movements)) {
    const checked = evaluateMovement(spec, scenario, assessment);
    if (checked.service) services.push(checked.service);
    else blocked.push({title:checked.title, reason:checked.reason});
  }
  return {services, blocked};
}
