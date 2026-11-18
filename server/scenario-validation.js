import {MISSIONS} from '../src/domain/catalog.js';
import {POINTS, STATIONS} from '../src/domain/network.js';
import {normalizeAlternativeTriggers, normalizeTriggerGroup} from '../src/domain/scenarioTriggers.js';
import {MAX_STRANDED_TRAINS, MAX_TRAIN_ID_LENGTH, isStrandedTrain, normaliseStrandedTrains, normaliseTrainId} from '../src/domain/strandedTrains.js';

const pointIds = new Set(POINTS.map(point => point.id));
const stationIds = new Set(STATIONS);
const missionIds = new Set(MISSIONS.map(mission => mission.id));
// Each distinct pair of stations supports one reversible shuttle on each of the two tracks.
const maxMovements = missionIds.size + stationIds.size * (stationIds.size - 1);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const invalid = message => { throw new ApiError(400, 'invalid_input', message); };
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function object(value, label) { if (!isObject(value)) invalid(label + ' must be an object.'); return value; }
export function allowedKeys(value, allowed, label) {
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown) invalid(label + ' contains an unsupported field: ' + unknown + '.');
}
function array(value, maximum, label) {
  if (!Array.isArray(value) || value.length > maximum) invalid(label + ' must be a list of at most ' + maximum + ' items.');
  return value;
}
function boolean(value, label) {
  if (value !== undefined && typeof value !== 'boolean') invalid(label + ' must be true or false.');
  return value === true;
}
function ids(value, maximum, valid, label) {
  return [...new Set(array(value ?? [], maximum, label).map(id => {
    if (!valid(id)) invalid('Unknown ' + label + ' identifier.');
    return id;
  }))];
}
function blocks(value, maximum = STATIONS.length * 2) {
  return [...new Map(array(value ?? [], maximum, 'Blocked tracks').map(raw => {
    const item = object(raw, 'Blocked track'); allowedKeys(item, ['station', 'track'], 'Blocked track');
    if (!stationIds.has(item.station) || ![1, 2].includes(item.track)) invalid('Unknown station or track.');
    return [item.station + ':' + item.track, {station:item.station, track:item.track}];
  })).values()];
}
// Older saved payloads may include document identifiers from the retired catalogue.
function legacyPlanId(value, label) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < 1 || value > 23) invalid('Unknown ' + label + '.');
  return value;
}
function movements(value) {
  const entries = new Map();
  for (const raw of array(value ?? [], maxMovements, 'Movements')) {
    const item = object(raw, 'Movement');
    if (item.kind === 'mission') {
      allowedKeys(item, ['kind', 'mission'], 'Mission');
      if (!Number.isInteger(item.mission) || !missionIds.has(item.mission)) invalid('Unknown Mission ID.');
      const spec = {kind:'mission', mission:item.mission};
      if (!entries.has('did-' + item.mission)) entries.set('did-' + item.mission, spec);
    } else if (item.kind === 'shuttle') {
      allowedKeys(item, ['kind', 'from', 'to', 'track'], 'Shuttle');
      if (!stationIds.has(item.from) || !stationIds.has(item.to) || item.from === item.to || ![1, 2].includes(item.track)) invalid('Choose distinct shuttle stations and a valid track.');
      const key = ['sh', ...[item.from, item.to].sort(), item.track].join('-');
      if (!entries.has(key)) entries.set(key, {kind:'shuttle', from:item.from, to:item.to, track:item.track});
    } else invalid('Unknown movement type.');
  }
  return [...entries.values()];
}

function strandedTrains(value) {
  const entries = array(value ?? [], MAX_STRANDED_TRAINS, 'Stranded trains'), seen = new Set();
  for (const raw of entries) {
    const item = object(raw, 'Stranded train');
    allowedKeys(item, ['id', 'from', 'to', 'track', 'position', 'trainId'], 'Stranded train');
    if (normaliseTrainId(item.trainId) === null) invalid('Train ID must be text of at most ' + MAX_TRAIN_ID_LENGTH + ' characters, without control characters or line breaks.');
    if (!isStrandedTrain(item)) invalid('A stranded train requires a valid ID, neighboring stations in west-to-east order, Track 1 or 2, and a position from 0 to 1.');
    if (seen.has(item.id)) invalid('Stranded train IDs must be unique.');
    seen.add(item.id);
  }
  return normaliseStrandedTrains(entries);
}

function alternativeTriggers(raw, primary) {
  if (!Array.isArray(raw)) invalid('Alternative triggers must be a list.');
  if (raw.some(group => !normalizeTriggerGroup(group))) invalid('Each alternative trigger must contain only valid incident conditions and cannot be empty.');
  return normalizeAlternativeTriggers(raw, primary);
}

export function validateScenario(raw) {
  const value = object(raw, 'Scenario');
  allowedKeys(value, ['failedPoints', 'ra', 'tp', 'blockedTracks', 'plan', 'sourcePlan', 'planTrackOverrides',
    'movements', 'includeSuggested', 'emptyStart', 'movementsEdited', 'strandedTrains', 'alternativeTriggers'], 'Scenario');
  const result = {
    failedPoints:ids(value.failedPoints, POINTS.length, id => pointIds.has(id), 'point'),
    ra:ids(value.ra, 17, id => Number.isInteger(id) && id >= 1 && id <= 17, 'RA key'),
    tp:ids(value.tp, 17, id => Number.isInteger(id) && id >= 1 && id <= 17, 'TP key'),
    blockedTracks:blocks(value.blockedTracks), plan:legacyPlanId(value.plan, 'ASP plan'),
  };
  const sourcePlan = legacyPlanId(value.sourcePlan, 'source ASP plan');
  if (sourcePlan !== null) result.sourcePlan = sourcePlan;
  if (value.planTrackOverrides !== undefined) {
    const overrides = object(value.planTrackOverrides, 'Track overrides');
    allowedKeys(overrides, ['4'], 'Track overrides');
    if (own(overrides, '4')) {
      const selected = blocks(overrides[4], 6);
      if (selected.some(item => !['3B2', '3C2', '3D3'].includes(item.station))) invalid('Unknown ASP 04 track override.');
      result.planTrackOverrides = {4:selected};
    }
  }
  result.movements = movements(value.movements);
  result.includeSuggested = boolean(value.includeSuggested, 'Include suggested trains');
  result.emptyStart = boolean(value.emptyStart, 'Empty start');
  if (boolean(value.movementsEdited, 'Edited movements')) result.movementsEdited = true;
  const markers = strandedTrains(value.strandedTrains);
  // Omit the empty optional field so saving an older scenario unchanged does
  // not create a new revision merely because this feature was introduced.
  if (markers.length) result.strandedTrains = markers;
  if (value.alternativeTriggers !== undefined) {
    const alternatives = alternativeTriggers(value.alternativeTriggers, result);
    if (alternatives.length) result.alternativeTriggers = alternatives;
  }
  return result;
}

export function validateText(value, label, max, required = false) {
  if (typeof value !== 'string') invalid(label + ' must be text.');
  const cleaned = value.trim();
  if ((required && !cleaned) || cleaned.length > max) invalid(label + ' must contain ' + (required ? '1–' : 'at most ') + max + ' characters.');
  return cleaned;
}
export function validateId(value) {
  // Retain safe legacy browser IDs while new records use crypto.randomUUID().
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value)) invalid('Invalid scenario ID.');
  return value;
}
export function validateRevision(value) {
  if (!Number.isSafeInteger(value) || value < 1) invalid('A valid saved revision is required.');
  return value;
}
export function validateTimestamp(value, label) {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > 8.64e15) invalid('Invalid ' + label + '.');
  return value;
}
