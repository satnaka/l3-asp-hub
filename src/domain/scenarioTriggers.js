import {AREAS, POINTS, STATIONS} from './network.js';

const fields = ['failedPoints', 'ra', 'tp', 'blockedTracks'];
const pointIds = new Set(POINTS.map(point => point.id));
const stationOrder = new Map(STATIONS.map((station, index) => [station, index]));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validList = (list, max, valid) => Array.isArray(list) && list.length <= max && list.every(valid);
const validKey = (key, count) => Number.isInteger(key) && key >= 1 && key <= count;
const validBlock = block => isRecord(block) && Object.keys(block).every(k => k === 'station' || k === 'track')
  && stationOrder.has(block.station) && (block.track === 1 || block.track === 2);
const sortedKeys = list => [...new Set(list)].sort((a,b) => a-b);

// A group describes the complete incident. Dropping one malformed condition
// would allow it to match a different incident.
function conditions({failedPoints = [], ra = [], tp = [], blockedTracks = []}) {
  if (!validList(failedPoints,pointIds.size,id => pointIds.has(id)) ||
      !validList(ra,AREAS.ra.length,id => validKey(id,AREAS.ra.length)) ||
      !validList(tp,AREAS.tp.length,id => validKey(id,AREAS.tp.length)) ||
      !validList(blockedTracks,STATIONS.length*2,validBlock)) return null;
  if (!failedPoints.length && !ra.length && !tp.length && !blockedTracks.length) return null;

  const blocks = new Map();
  for (const {station, track} of blockedTracks) blocks.set(station + ':' + track, {station, track});
  return {
    failedPoints:[...new Set(failedPoints)].sort(), ra:sortedKeys(ra), tp:sortedKeys(tp),
    blockedTracks:[...blocks.values()].sort((a,b) => stationOrder.get(a.station)-stationOrder.get(b.station) || a.track-b.track),
  };
}

export function normalizeTriggerGroup(raw) {
  return isRecord(raw) && Object.keys(raw).every(key => fields.includes(key)) ? conditions(raw) : null;
}

// The primary incident is part of a full scenario, alongside movements and metadata.
export function conditionKey(scenario) {
  const group = isRecord(scenario) ? conditions(scenario) : null;
  return group && JSON.stringify(group);
}

export function normalizeAlternativeTriggers(raw, primary) {
  const groups = [];
  if (!Array.isArray(raw)) return groups;
  const seen = new Set([conditionKey(primary)]);
  for (const item of raw) {
    const group = normalizeTriggerGroup(item);
    if (!group) continue;
    const key = JSON.stringify(group);
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(group);
  }
  return groups;
}

// Compare the accepted save with the editing baseline so undo, cancel, and failed
// saves cannot leave a stale trigger selected. Added groups keep their insertion order.
export function newAlternativeAfterSave(baseline, saved) {
  const existing = new Set(normalizeAlternativeTriggers(baseline.alternativeTriggers).map(conditionKey));
  return normalizeAlternativeTriggers(saved.alternativeTriggers, saved)
    .findLast(group => !existing.has(conditionKey(group)));
}

export function triggerSummary(scenario) {
  const group = isRecord(scenario) ? conditions(scenario) : null;
  if (!group) return 'No conditions';
  return [...group.failedPoints, ...group.ra.map(id => 'RA' + id), ...group.tp.map(id => 'TP' + id),
    ...group.blockedTracks.map(block => block.station + ' PF' + block.track)].join(' · ');
}
