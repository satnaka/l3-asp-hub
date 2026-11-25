import {movementKey, normaliseMovements} from './manualMovements.js';

export function conditionLabels({failedPoints = [], blockedTracks = [], ra = [], tp = []}) {
  return [
    ...failedPoints.map(point => point + ' failed'),
    ...blockedTracks.map(({station, track}) => station + ' PF' + track + ' out of service'),
    ...ra.map(key => 'RA' + key + ' active'),
    ...tp.map(key => 'TP' + key + ' active'),
  ];
}

function selections(scenario, movements) {
  const items = new Map(conditionLabels(scenario).map(label => [label, label]));
  for (const movement of movements) {
    const label = movement.kind === 'mission' ? 'Mission ID ' + movement.mission
      : movement.from + ' ↔ ' + movement.to + ' shuttle · Track ' + movement.track;
    items.set(movementKey(movement), label);
  }
  return items;
}

function markerDescription(marker) {
  const location = marker.from + '–' + marker.to + ' · Track ' + marker.track;
  const percent = Number((100 * marker.position).toFixed(1));
  return (marker.trainId || 'Stranded train') + ' · ' + location + ' · ' + percent + '%';
}

export function aspChanges(original, current) {
  const originalMovements = normaliseMovements(original.movements), currentMovements = normaliseMovements(current.movements);
  const before = selections(original, originalMovements), after = selections(current, currentMovements);
  const added = [...after].filter(([key]) => !before.has(key)).map(([, label]) => label);
  const removed = [...before].filter(([key]) => !after.has(key)).map(([, label]) => label);
  const changed = [];
  const commonBefore = originalMovements.map(movementKey).filter(key => after.has(key));
  const commonAfter = currentMovements.map(movementKey).filter(key => before.has(key));
  for (const key of commonAfter) {
    if (before.get(key) !== after.get(key)) changed.push(before.get(key) + ' → ' + after.get(key));
  }
  if (commonAfter.some((key, index) => commonBefore[index] !== key)) {
    changed.push('Movement order · ' + commonAfter.map(key => after.get(key)).join(', '));
  }
  const beforeTrains = new Map((original.strandedTrains ?? []).map(train => [train.id, train]));
  const afterTrains = new Map((current.strandedTrains ?? []).map(train => [train.id, train]));
  for (const [id, train] of beforeTrains) {
    if (!afterTrains.has(id)) removed.push(markerDescription(train));
  }
  for (const [id, train] of afterTrains) {
    const previous = beforeTrains.get(id);
    if (!previous) added.push(markerDescription(train));
    else if (['trainId', 'from', 'to', 'track', 'position'].some(key => previous[key] !== train[key])) {
      changed.push(markerDescription(previous) + ' → ' + markerDescription(train));
    }
  }
  return {added, removed, changed};
}
