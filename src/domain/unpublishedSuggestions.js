import {evaluateMovement, movementKey, movementRouteKey, normaliseMovements} from './manualMovements.js';
import {AREAS, stationX} from './network.js';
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

function primaryGroup(scenario) {
  const {failedPoints, ra, tp, blockedTracks} = scenario ?? {};
  return normalizeTriggerGroup({failedPoints, ra, tp, blockedTracks});
}

function triggerGroups(record) {
  const alternatives = record.scenario?.alternativeTriggers;
  return [primaryGroup(record.scenario), ...(Array.isArray(alternatives) ? alternatives.map(normalizeTriggerGroup) : [])];
}

function protectionAreas(group) {
  return [...group.ra.map(id => AREAS.ra[id - 1]), ...group.tp.map(id => AREAS.tp[id - 1])];
}

// Compare actual sections of the drawing. RA and TP numbers are independent,
// and touching at a single boundary does not make two areas equivalent.
function areaRelevance(group, active) {
  if (!group || group.failedPoints.length) return null;
  const saved = protectionAreas(group);
  if (saved.length) {
    if (group.blockedTracks.length) return null;
    if (saved.every(zone => active.includes(zone))) return 2;
    // Never infer one part of a compound trigger from an overlapping area.
    if (saved.length !== 1) return null;
    const [zone] = saved;
    const score = Math.max(...active.map(area => {
      const overlap = Math.min(zone.end, area.end) - Math.max(zone.start, area.start);
      return overlap / (Math.max(zone.end, area.end) - Math.min(zone.start, area.start));
    }));
    return score > 0 ? score : null;
  }
  // Fall back to a station trigger only when all its platforms are covered.
  return group.blockedTracks.every(({station, track}) => {
    const x = stationX(station, track);
    return active.some(area => area.start <= x && x <= area.end);
  }) ? 0 : null;
}

// Area suggestions are transient. They never count as saved triggers for
// editing, duplicate checks or shared links, and add no incident conditions.
export function conditionSuggestions(scenario, records, assessment) {
  const exact = matchingUnpublishedScenarios(scenario, records);
  const selected = primaryGroup(scenario);
  if (exact.length || !selected || (!selected.ra.length && !selected.tp.length)) return {matches:exact};

  const active = protectionAreas(selected);
  const candidates = [];
  for (const record of records) {
    let related = null, score = -1;
    for (const group of triggerGroups(record)) {
      const relevance = areaRelevance(group, active);
      if (relevance !== null && relevance > score) { related = group; score = relevance; }
    }
    if (!related) continue;
    const {services, blocked} = unpublishedSuggestion(record, scenario, assessment);
    if (services.length) candidates.push({record, related, score, complete:!blocked.length});
  }
  // If no complete plan fits, expose only the movements that passed screening.
  const complete = candidates.filter(item => item.complete);
  const eligible = complete.length ? complete : candidates;
  const zones = eligible.filter(item => item.score > 0);
  const choices = (zones.length ? zones : eligible).sort((a,b) => b.score - a.score || recentFirst(a.record, b.record));
  return {matches:choices.map(item => item.record),
    areaTriggers:new Map(choices.map(item => [item.record.id, item.related]))};
}

const platformKey = block => block.station + ':' + block.track;

// A hint names conditions still required by one saved trigger.
export function incompleteConditionMatches(scenario, records) {
  const selected = primaryGroup(scenario);
  if (!selected) return [];
  const selectedCount = selectionCount(selected);
  const platforms = new Set(selected.blockedTracks.map(platformKey));
  const results = [];
  for (const record of records) {
    const groups = triggerGroups(record);
    let best = null, fewest = Infinity;
    for (const [index, group] of groups.entries()) {
      if (!group) continue;
      const missing = {
        failedPoints:group.failedPoints.filter(id => !selected.failedPoints.includes(id)),
        ra:group.ra.filter(id => !selected.ra.includes(id)),
        tp:group.tp.filter(id => !selected.tp.includes(id)),
        blockedTracks:group.blockedTracks.filter(block => !platforms.has(platformKey(block))),
      };
      const count = selectionCount(missing);
      if (selectionCount(group) - count !== selectedCount) continue;
      if (!count) { best = null; break; }
      if (count < fewest) {
        fewest = count;
        best = {record, kind:index ? 'alternative' : 'primary', index, missing};
      }
    }
    if (best) results.push(best);
  }
  return results.sort((a,b) => selectionCount(a.missing) - selectionCount(b.missing) || recentFirst(a.record,b.record));
}

function lineupKey(movements) {
  const keys = normaliseMovements(movements).map(movementKey).sort();
  return keys.length ? JSON.stringify(keys) : null;
}

export function matchingMovementLineups(movements, records) {
  const key = lineupKey(movements);
  if (!key) return [];
  return records.filter(record => lineupKey(record.scenario?.movements) === key)
    .sort((left, right) => Number(Boolean(right.publishedAt)) - Number(Boolean(left.publishedAt))
      || recentFirst(left, right));
}

function selectedMissions(ids) {
  return normaliseMovements(ids.map(mission => ({kind:'mission',mission})));
}

export function missionScenarioMatches(selectedMissionIds, records) {
  const selected = selectedMissions(selectedMissionIds).map(spec => ({mission:spec.mission, route:movementRouteKey(spec)}));
  if (!selected.length) return [];
  const results = [];
  for (const record of records) {
    const movements = normaliseMovements(record.scenario?.movements);
    const byId = new Map(), byRoute = new Map();
    for (const spec of movements) {
      if (spec.kind === 'mission') byId.set(spec.mission, spec);
      const route = movementRouteKey(spec);
      if (route && !byRoute.has(route)) byRoute.set(route, spec);
    }
    const matches = [];
    for (const {mission, route} of selected) {
      const saved = byId.get(mission) ?? byRoute.get(route);
      if (saved) matches.push({mission, saved, exact:saved.kind === 'mission' && saved.mission === mission});
    }
    if (matches.length) results.push({record, matches});
  }
  const exactCount = result => result.matches.filter(match => match.exact).length;
  return results.sort((left, right) => right.matches.length - left.matches.length
    || exactCount(right) - exactCount(left)
    || Number(Boolean(right.record.publishedAt)) - Number(Boolean(left.record.publishedAt))
    || recentFirst(left.record, right.record));
}

export function matchingMissionScenarios(selectedMissionIds, records) {
  return missionScenarioMatches(selectedMissionIds, records).map(result => result.record);
}

export function chooseAspSuggestions(conditionMatches, missionMatches, missionLookupActive) {
  const byMission = Boolean(missionLookupActive && missionMatches.length);
  const matches = byMission ? missionMatches : conditionMatches;
  // Mission rank already accounts for coverage and exact IDs. Use the same
  // order to resolve ties across the two lists regardless of the last click.
  const conditionsById = new Map(conditionMatches.map(record => [record.id, record]));
  const shared = missionMatches.find(record => conditionsById.has(record.id));
  const preferred = shared && (byMission ? shared : conditionsById.get(shared.id));
  return {matches, byMission, preferred:preferred ?? null};
}

export function missionSuggestionMovements(savedSpecs, selectedMissionIds) {
  const saved = normaliseMovements(savedSpecs);
  const replacements = new Map();
  for (const mission of selectedMissions(selectedMissionIds)) {
    const route = movementRouteKey(mission);
    if (!route) continue;
    if (!replacements.has(route)) replacements.set(route, []);
    replacements.get(route).push(mission);
  }
  if (!replacements.size) return saved;
  return saved.flatMap(spec => {
    const route = movementRouteKey(spec);
    const chosen = replacements.get(route);
    if (!chosen) return [spec];
    // Emit all explicitly chosen IDs at the first saved occurrence of this route.
    replacements.set(route, []);
    return chosen;
  });
}

export function unpublishedSuggestion(record, scenario, assessment, specs=record.scenario.movements) {
  const services = [];
  const blocked = [];
  for (const spec of normaliseMovements(specs)) {
    const checked = evaluateMovement(spec, scenario, assessment);
    if (checked.service) services.push(checked.service);
    else blocked.push({title:checked.title, reason:checked.reason});
  }
  return {services, blocked};
}
