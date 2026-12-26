import {movementRouteKey} from './manualMovements.js';
import {STATIONS, stationX} from './network.js';

// A fractional station index is an approximate position on the source
// schematic. Display coordinates change when the diagram is compressed.
function positionX(position, track) {
  const i = Math.floor(position);
  const start = stationX(STATIONS[i], track);
  return i === position ? start : start + (position - i) * (stationX(STATIONS[i + 1], track) - start);
}

const covers = (service, track, x) => service.spans.some(span =>
  span.track === track && span.start <= x && x <= span.end);

function groupServices(services) {
  const byRoute = new Map();
  for (const service of services) {
    if (!service || service.glance || service.animation !== 'verified' || !service.spans?.length) continue;
    const {kind, from, to, fromTrack, mission} = service;
    if (kind !== 'loop' && kind !== 'shuttle') continue;
    if (kind === 'shuttle' && ![1, 2].includes(fromTrack)) continue;
    const [west, east] = [STATIONS.indexOf(from), STATIONS.indexOf(to)].sort((a,b) => a-b);
    if (west < 0 || west === east) continue;
    // Match the simulator's existing equivalence rule for registered loops,
    // numbered shuttles and manual shuttles (including reverse selections).
    const key = movementRouteKey(kind === 'shuttle'
      ? {kind, from, to, track:fromTrack} : {kind:'mission', mission});
    if (!key) continue;
    if (!byRoute.has(key)) {
      const tracks = kind === 'shuttle' ? [fromTrack] : [1, 2];
      const partial = STATIONS.slice(west + 1, east).some(station =>
        tracks.some(track => !covers(service, track, stationX(station, track))));
      byRoute.set(key, {key, from:STATIONS[west], to:STATIONS[east], tracks,
        services:[], trainIds:[], shared:false, partial});
    }
    byRoute.get(key).services.push(service);
  }
  const sectors = [...byRoute.values()];
  for (const sector of sectors) {
    // The confirmed terminal times only cover a change between platforms.
    // A single-track shuttle or a loop bypassing a platform needs its own time.
    sector.turnbacks=[sector.from,sector.to].map(station=>{
      if(station!=='3A1'&&station!=='3K1')return null;
      return sector.services.every(s=>s.kind==='loop'&&[1,2].every(track=>
        covers(s,track,stationX(station,track))))?120:null;
    });
    const missions = new Set(sector.services.map(s => s.mission).filter(Boolean));
    sector.label = [...missions].join(' / ') || 'Shuttle';
    if (sector.tracks.length === 1) sector.label += ' · T' + sector.tracks[0];
    // Even a shared turnback outside passenger limits deserves review.
    sector.shared = sectors.some(other => other !== sector &&
      sector.services[0].spans.some(a => other.services[0].spans.some(b =>
        a.track === b.track && a.start <= b.end && b.start <= a.end)));
  }
  return sectors;
}

// Only use screened services on the selected ASP. A train beyond a passenger
// terminal is not assigned just because the reversal extends past that station.
export function fleetSectors(services, trains, blockedPlatforms = [], activeAreas = []) {
  const sectors = groupServices(services);
  const blocked = [], ambiguous = [], unassigned = [], eligibleById = {};
  for (const {id, track, position} of trains) {
    if (![1, 2].includes(track) || !Number.isFinite(position) || position < 0 || position > STATIONS.length - 1) {
      unassigned.push(id);
      continue;
    }
    const x = positionX(position, track);
    if (blockedPlatforms.some(b => b.station === STATIONS[position] &&
        (Number(b.track) === track || b.track === 'both' || b.track === 0)) ||
        activeAreas.some(area => area.start <= x && x <= area.end)) {
      blocked.push(id);
      continue;
    }
    const matches = sectors.filter(s => STATIONS.indexOf(s.from) <= position &&
      position <= STATIONS.indexOf(s.to) && covers(s.services[0], track, x));
    if (matches.length === 1) matches[0].trainIds.push(id);
    else if (matches.length) {
      ambiguous.push(id);
      eligibleById[id] = matches.map(s => s.key);
    } else unassigned.push(id);
  }
  return {sectors, unassigned, ambiguous, blocked, eligibleById};
}
