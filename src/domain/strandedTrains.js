import {STATIONS, stationX} from './network.js';

// A stranded train is a visual position marker only. These records must never
// be folded into route restrictions, failed points, or automatic ASP selection.
export const MAX_STRANDED_TRAINS = 50;
export const MAX_TRAIN_ID_LENGTH = 24;
const validTrack = track => track === 1 || track === 2;
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(id);

// The display Train ID is optional text, separate from the marker's internal
// identity. Do not coerce numbers: leading zeros and letter case are meaningful.
// Empty text clears the label; null signals invalid input to editing controls.
export function normaliseTrainId(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return null;
  const trimmed = value.trim();
  return trimmed.length <= MAX_TRAIN_ID_LENGTH ? trimmed : null;
}

// Keep marker endpoints tied to neighboring physical station coordinates,
// irrespective of compact-view omissions or platform-box display offsets.
export function interstationSegments(track) {
  if (!validTrack(track)) return [];
  const ordered = STATIONS.map(station => ({station, x:stationX(station, track)})).sort((a,b) => a.x - b.x);
  return ordered.slice(1).map((next,index) => ({from:ordered[index].station, to:next.station,
    track, start:ordered[index].x, end:next.x}));
}

export function isInterstationPair(from, to, track) {
  return interstationSegments(track).some(segment => segment.from === from && segment.to === to);
}

export function isStrandedTrain(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    validId(value.id) && isInterstationPair(value.from, value.to, value.track) &&
    typeof value.position === 'number' && Number.isFinite(value.position) && value.position >= 0 && value.position <= 1 &&
    normaliseTrainId(value.trainId) !== null;
}

export function normaliseStrandedTrains(raw) {
  const entries = new Map();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!isStrandedTrain(item) || entries.has(item.id)) continue;
    const trainId = normaliseTrainId(item.trainId);
    entries.set(item.id, {id:item.id, from:item.from, to:item.to, track:item.track, position:item.position,
      ...(trainId ? {trainId} : {})});
    if (entries.size === MAX_STRANDED_TRAINS) break;
  }
  return [...entries.values()];
}

export function strandedTrainX(marker) {
  if (!isStrandedTrain(marker)) return undefined;
  const start = stationX(marker.from, marker.track), end = stationX(marker.to, marker.track);
  return start + (end - start) * marker.position;
}
