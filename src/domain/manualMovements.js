import { MISSIONS } from './catalog.js';
import { checkSelectedMovement, evaluate, unresolvedMission } from './simulatorEngine.js';
import { STATIONS, pointById, stationX } from './network.js';
import { loops, shuttle } from './routes.js';

const register = new Map(MISSIONS.map(record => [record.id, record]));

function readSpec(raw) {
  if (raw?.kind === 'mission') {
    const id = typeof raw.mission === 'string' ? Number(raw.mission) : raw.mission;
    return register.has(id) ? {kind:'mission', mission:id} : null;
  }
  if (raw?.kind === 'shuttle' && STATIONS.includes(raw.from) && STATIONS.includes(raw.to) &&
      raw.from !== raw.to && [1, 2, '1', '2'].includes(raw.track)) {
    return {kind:'shuttle', from:raw.from, to:raw.to, track:Number(raw.track)};
  }
  return null;
}

export function movementKey(spec) {
  if (spec.kind === 'mission') return 'did-' + spec.mission;
  // Selecting the reverse ordering still describes the same round trip.
  const ends = [spec.from, spec.to].sort((a, b) => STATIONS.indexOf(a) - STATIONS.indexOf(b));
  return 'sh-' + ends.join('-') + '-' + spec.track;
}

export function normaliseMovements(raw) {
  const unique = new Map();
  for (const value of Array.isArray(raw) ? raw : []) {
    const spec = readSpec(value);
    if (!spec) continue;
    const key = movementKey(spec);
    if (!unique.has(key)) unique.set(key, spec);
  }
  return [...unique.values()];
}

// Both Tracks is a form convenience, not a new route type. Each shuttle keeps
// its own track, restriction checks, saved identity and GIF movement.
export function shuttleSelections(from, to, track) {
  return normaliseMovements((track === 'both' ? [1, 2] : [track])
    .map(selectedTrack => ({kind:'shuttle', from, to, track:selectedTrack})));
}

function registeredRoute(record) {
  // The user confirmed same-platform SH rows. Only row 8's explicit shuttle
  // note supports interpreting REVSH here; other REV codes are separate.
  const namedShuttle = /^(3[A-Z]\d) P[LF]([12]) TO (3[A-Z]\d) P[LF]\2 SH$/.exec(record.description);
  if (record.id === 1332 || (namedShuttle && namedShuttle[1] !== namedShuttle[3] &&
      STATIONS.includes(namedShuttle[1]) && STATIONS.includes(namedShuttle[3]))) {
    const route = record.id === 1332 ? shuttle('3A1', '3B1', 2) :
      shuttle(namedShuttle[1], namedShuttle[3], Number(namedShuttle[2]));
    return {...route, id:'did-' + record.id, mission:record.id, row:record.row,
      geometrySources:['Mission list · Sheet1 row ' + record.row,
        record.id === 1332 ? 'ASP 04 · p. 7' : 'User training · matching-platform SH missions']};
  }
  return loops.get(record.id);
}

// A saved route can be recognized even while a restriction prevents its train
// from running. Only verified geometry can establish equivalence between IDs.
function registeredRouteKey(route) {
  if (route?.animation !== 'verified') return null;
  if (route.kind === 'shuttle') {
    return movementKey({kind:'shuttle', from:route.from, to:route.to, track:route.fromTrack});
  }
  return JSON.stringify([route.kind, route.from, route.to, route.westPoints, route.eastPoints, route.spans]);
}

const missionRouteKeys = new Map(MISSIONS.map(record => [record.id, registeredRouteKey(registeredRoute(record))]));

export function movementRouteKey(spec) {
  return spec.kind === 'shuttle' ? movementKey(spec) : missionRouteKeys.get(spec.mission) ?? null;
}

export function evaluateMovement(input, scenario = {}, assessment = evaluate(scenario)) {
  const spec = readSpec(input);
  if (!spec) return {key:'', spec:null, title:'Invalid Movement', service:null,
    status:'review', reason:'Choose a listed DID or two distinct stations on the same track.'};

  const key = movementKey(spec);
  const record = spec.kind === 'mission' ? register.get(spec.mission) : null;
  const title = record ? 'DID ' + record.id : spec.from + ' ↔ ' + spec.to + ' · Track ' + spec.track;
  const entry = {key, spec, title, service:null};
  if (assessment.status === 'suspended') return {...entry, status:'blocked', reason:assessment.summary};
  const route = record ? assessment.services.find(service => service.mission === record.id) ?? registeredRoute(record)
    : shuttle(spec.from, spec.to, spec.track);
  if (!route) {
    const issue = unresolvedMission[record.id] || (record.id === 2257 &&
      'The origin is printed as 2J1. Its identity on Line 3 needs confirmation.') ||
      'The register lists this movement. Its complete track path and reversal are unconfirmed.';
    return {...entry, status:'review', reason:'Workbook row ' + record.row + '. ' + issue};
  }
  const checked = checkSelectedMovement(route, scenario, assessment);
  if (checked.status !== 'candidate') return {...entry, ...checked};
  if (route.kind === 'shuttle') {
    // Source coordinates place 3D1 PF1/PF2 within two units of P07/P08.
    // Display-only platform spacing cannot establish stopping clearance.
    const point = (scenario.failedPoints || []).map(id => pointById[id]).find(p =>
      p?.track === route.fromTrack && [route.from, route.to].includes(p.station) &&
      Math.abs(stationX(p.station, p.track) - p.x) <= 2);
    if (point) return {...entry, status:'review',
      reason:point.id + ' shares the ' + point.station + ' platform marker. Confirm shuttle stopping clearance.'};
  }
  return {...entry, ...checked, service:route};
}
