import { movementKey, normaliseMovements } from './manualMovements.js';

function serviceMovement(service) {
  return service.mission != null
    ? {kind:'mission', mission:service.mission}
    : {kind:'shuttle', from:service.from, to:service.to, track:service.fromTrack};
}

export function snapshotDiagramMovements(selectedSpecs, displayedServices) {
  const selected = new Map(selectedSpecs.map(spec => [movementKey(spec), spec]));
  const drawn = normaliseMovements(displayedServices.filter(service => !service.glance).map(serviceMovement));
  // Keep the legend order and the user's chosen shuttle direction. Explicit
  // selections that are temporarily blocked still belong to the scenario.
  return normaliseMovements([...drawn.map(spec => selected.get(movementKey(spec)) ?? spec), ...selectedSpecs]);
}

// Convert the drawn working services to editable selections, never to catalogue
// mutations. Retain unavailable explicit selections so users can remove those too.
export function managedMovementEntries(entries, services) {
  const managed = new Map(entries.map(entry => [entry.key, {...entry, suggested:false}]));
  for (const service of services) {
    const [spec] = normaliseMovements([serviceMovement(service)]);
    if (!spec) continue;
    const key = movementKey(spec);
    if (managed.has(key)) continue;
    managed.set(key, {key, spec, service, status:'candidate', suggested:true,
      title:spec.kind === 'mission' ? 'DID ' + spec.mission : spec.from + ' ↔ ' + spec.to + ' · Track ' + spec.track});
  }
  return [...managed.values()];
}

// First editing an automatic train detaches all current movements into the
// working scenario. An explicit empty list must not restore automatic trains.
export function editScenarioMovement(scenario, entries, key, replacement = null) {
  if (!entries.some(entry => entry.key === key)) return scenario;
  const replacements = replacement == null ? [] : Array.isArray(replacement) ? replacement : [replacement];
  if (replacement != null && (!replacements.length || replacements.some(spec => !normaliseMovements([spec]).length))) return scenario;
  const next = normaliseMovements(replacements);
  const movements = normaliseMovements(entries.flatMap(entry => entry.key === key
    ? next : [entry.spec]));
  return {...scenario, movements, movementsEdited:true, includeSuggested:false};
}
