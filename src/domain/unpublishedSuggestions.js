import {evaluateMovement, normaliseMovements} from './manualMovements.js';
import {conditionKey, normalizeTriggerGroup} from './scenarioTriggers.js';
import {emptyScenario} from './simulatorEngine.js';

export function updateSimulationConditions(current, update) {
  const next = update(current);
  const movements = next.movements ?? [];
  const otherMovements = movements.filter(spec => spec.kind !== 'mission' || spec.mission !== 1539);
  // Keep independently selected trains. If 1539 was stored explicitly, let the
  // automatic service supply it again when the incident clears.
  if (otherMovements.length && otherMovements.length === movements.length && !next.includeSuggested) return next;
  const nextKey = conditionKey(next);
  if (conditionKey(current) === nextKey) return next;
  return {...next, movements:otherMovements, movementsEdited:false, includeSuggested:otherMovements.length > 0,
    emptyStart:nextKey !== null && next.emptyStart === true};
}

function selectionCount({failedPoints, ra, tp, blockedTracks}) {
  return failedPoints.length + ra.length + tp.length + blockedTracks.length;
}

export function startConditionQuery(visible, update) {
  const {failedPoints = [], ra = [], tp = [], blockedTracks = []} = visible;
  const incident = {...emptyScenario(), failedPoints, ra, tp, blockedTracks};
  const next = update(incident);
  // Turning off a highlighted condition acts on the displayed selection.
  // Picking a different condition starts an independent search from the saved view.
  return selectionCount(next) > selectionCount(incident) ? update(emptyScenario()) : next;
}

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
