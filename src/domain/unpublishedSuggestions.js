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

export function matchingUnpublishedScenarios(scenario, records) {
  const key = conditionKey(scenario);
  if (key === null) return [];
  return records.filter(record => conditionKey(record.scenario) === key)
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
