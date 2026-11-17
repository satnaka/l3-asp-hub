import {MISSIONS} from './catalog.js';
import {AREAS, POINTS, STATIONS, pointById} from './network.js';
import {loops} from './routes.js';
import {screenRoute} from './routeScreening.js';

export {MISSIONS, AREAS, POINTS, STATIONS};

export const emptyScenario=()=>({failedPoints:[],ra:[],tp:[],blockedTracks:[],plan:null});
const scenario=(patch)=>({...emptyScenario(),...patch});
export const PRESETS=[
  {id:'normal',label:'Normal service',scenario:scenario({})},
  {id:'p03',label:'P03 failure',scenario:scenario({failedPoints:['P03']})},
  {id:'p06',label:'P06 failure',scenario:scenario({failedPoints:['P06']})},
  {id:'p02',label:'P02 rectification',scenario:scenario({failedPoints:['P02'],ra:[1],tp:[1]})},
  {id:'p31',label:'P31 failure',scenario:scenario({failedPoints:['P31']})},
  {id:'dual',label:'P31 failure with western protection',scenario:scenario({failedPoints:['P02','P31'],ra:[1],tp:[1]})},
  {id:'epaf',label:'P31 emergency possession',scenario:scenario({failedPoints:['P02','P31'],ra:[1,17],tp:[1,17]})}
];

const eastG1Conflict='The 3G1 front crossover needs confirmation. ASP 19 names P18/P22 but P22 is drawn at 3J1.';
export const unresolvedMission={
  1550:eastG1Conflict,1587:eastG1Conflict,1607:eastG1Conflict,
  1529:'Batch 1A only. The train batch is unspecified.',
  1530:'Batch 1A / 2A restriction. The train batch is unspecified.',
  1534:'No crossover pair or full return path is supplied.',
  1547:'The 3E3 front crossover and PL2 endpoint need a confirmed switching path.',
  1549:'The named rear crossover is at 3F2, beyond the 3F1 endpoint.',
  1576:'The endpoint is printed as E3E. Confirm its identity.',
  1612:'The west-end 3F1 front crossover has differing point pairs in the plan sources.',
  1613:'The eastern endpoint is printed as 3JI. Confirm its identity.',
  1614:'The west-end 3F1 front crossover has differing point pairs in the plan sources.',
};

// Keep the mission workbook available for independent assessment. A screened
// option only becomes a drawn service when the user previews or selects it.
const normalPoints = new Set(loops.get(1539).points);
const coverage = route => STATIONS.indexOf(route.to) - STATIONS.indexOf(route.from);
const sharedNormalPoints = route => route.points.filter(id => normalPoints.has(id)).length;
const alternatives = [...loops.values()].sort((left, right) =>
  coverage(right) - coverage(left) || sharedNormalPoints(right) - sharedNormalPoints(left));
const untracedAlternatives = MISSIONS.filter(record =>
  record.id >= 1529 && record.id <= 1620 && !loops.has(record.id) &&
  /CROSSOVER|COSTOVER|REVRT|REVERT|POCKET TRACK/i.test(record.description) &&
  !/^CENTRAL STABLING/i.test(record.description));

function missionOptions(limits) {
  const traced = alternatives.map(route => {
    const check = screenRoute(route, limits);
    return {mission:route.mission, from:route.from, to:route.to, label:route.label, ...check,
      ...(check.status === 'candidate' ? {service:route} : {})};
  });
  return [...traced, ...untracedAlternatives.map(record => ({
    mission:record.id, label:record.description, status:'review', reason:'Workbook row ' + record.row + '. ' +
      (unresolvedMission[record.id] || 'Full approach, crossover and reversal geometry requires confirmation.'),
  }))];
}

const validPlatform = block => STATIONS.includes(block?.station) && [1,2,'1','2'].includes(block.track);
const samePlatform = (a,b) => a.station === b.station && Number(a.track) === Number(b.track);

export function getEditableTrackBlocks(input = {}) {
  const platforms = new Map();
  for (const block of Array.isArray(input.blockedTracks) ? input.blockedTracks : []) {
    if (validPlatform(block)) {
      const track = Number(block.track);
      platforms.set(block.station + ':' + track, {station:block.station, track});
    }
  }
  return [...platforms.values()];
}

export function toggleTrackBlock(input, station, track) {
  const selected = {station, track:Number(track)};
  if (!validPlatform(selected)) return input;
  const blocks = getEditableTrackBlocks(input);
  const active = blocks.some(block => samePlatform(block, selected));
  return {...input, blockedTracks:active
    ? blocks.filter(block => !samePlatform(block, selected))
    : [...blocks, selected]};
}

function restrictions(input) {
  const {failedPoints=[], ra=[], tp=[], blockedTracks=[]} = input;
  if (![failedPoints,ra,tp,blockedTracks].every(Array.isArray)) return null;
  const validKey = id => (typeof id === 'number' || typeof id === 'string') &&
    Number.isInteger(Number(id)) && Number(id) >= 1 && Number(id) <= AREAS.ra.length;
  if (!failedPoints.every(id => Object.hasOwn(pointById, id)) || !ra.every(validKey) ||
      !tp.every(validKey) || !blockedTracks.every(validPlatform)) return null;
  return {failedPoints, ra:ra.map(Number), tp:tp.map(Number), blockedTracks:getEditableTrackBlocks(input)};
}

export function evaluate(input = {}) {
  const limits = restrictions(input);
  const base = {title:'New Scenario', status:'review', summary:'', services:[], blocked:[],
    blockedPlatforms:limits?.blockedTracks ?? [], matches:[], options:[], checks:[], sources:[]};
  if (!limits) return {...base, summary:'Unrecognized point, protection key or station track.'};
  if (limits.blockedTracks.length === STATIONS.length * 2) {
    return {...base, status:'suspended', title:'All Station Tracks Blocked',
      summary:'Both tracks are blocked at every station.'};
  }
  base.options = missionOptions(limits);
  const configured = Object.values(limits).some(selection => selection.length > 0);
  if (!configured && !input.emptyStart && !input.movementsEdited && !input.plan && !input.sourcePlan) {
    return {...base, status:'normal', title:'Normal Service', services:[loops.get(1539)]};
  }
  return base;
}

export function checkSelectedMovement(route, input, assessment) {
  const limits = restrictions(input);
  if (!limits) return {status:'review', reason:'Check the unrecognized scenario inputs before previewing this movement.'};
  if (assessment.status === 'suspended') return {status:'blocked', reason:assessment.summary};
  return screenRoute(route, limits);
}
