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

// Zero represents the primary trigger. Alternatives follow their saved order.
function triggerIndex(record, incidentKey) {
  if (!incidentKey || !record) return -1;
  if (conditionKey(record.scenario) === incidentKey) return 0;
  const alternatives = record.scenario?.alternativeTriggers;
  if (!Array.isArray(alternatives)) return -1;
  for (const [index, alternative] of alternatives.entries()) {
    if (JSON.stringify(normalizeTriggerGroup(alternative)) === incidentKey) return index + 1;
  }
  return -1;
}

export function matchedAspTrigger(record, incident) {
  const key = conditionKey(incident);
  const index = triggerIndex(record, key);
  return index < 0 ? null : {kind:index === 0 ? 'primary' : 'alternative', index, group:JSON.parse(key)};
}

function recentFirst(left, right) {
  return (right.updatedAt ?? right.createdAt ?? 0) - (left.updatedAt ?? left.createdAt ?? 0)
    || left.id.localeCompare(right.id);
}

export function matchingUnpublishedScenarios(scenario, records) {
  const key = conditionKey(scenario);
  if (key === null) return [];
  return records.filter(record => triggerIndex(record, key) >= 0).sort(recentFirst);
}

export function matchingMissionScenarios(selectedMissionIds, records) {
  if (!selectedMissionIds.length) return [];
  const selected = selectedMissionIds.map(Number);
  return records.filter(record => {
    const saved = normaliseMovements(record.scenario?.movements);
    return selected.every(id => saved.some(spec => spec.kind === 'mission' && spec.mission === id));
  }).sort((left, right) => Number(Boolean(right.publishedAt)) - Number(Boolean(left.publishedAt))
    || recentFirst(left, right));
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
