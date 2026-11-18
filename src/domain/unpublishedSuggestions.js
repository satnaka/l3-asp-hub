import {evaluateMovement, normaliseMovements} from './manualMovements.js';
import {conditionKey, normalizeTriggerGroup} from './scenarioTriggers.js';

export function matchingUnpublishedScenarios(scenario, records) {
  const key = conditionKey(scenario);
  if (key === null) return [];
  return records.filter(record => {
    if (conditionKey(record.scenario) === key) return true;
    const alternatives = record.scenario.alternativeTriggers;
    return Array.isArray(alternatives) && alternatives.some(alternative =>
      JSON.stringify(normalizeTriggerGroup(alternative)) === key);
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
