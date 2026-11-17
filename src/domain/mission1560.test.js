import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import {evaluateMovement} from './manualMovements.js';
import {missionClarifications, missionDescription} from './missionClarifications.js';
import {searchMissions} from './missionSearch.js';
import {loops} from './routes.js';
import {pointById, stationX} from './network.js';
import {buildScene, railY, routePose} from '../map/geometry.js';

const spec={kind:'mission',mission:1560};
const pointSequence=route=>route.waypoints.filter(v=>v.point).map(v=>v.point);

test('1560 reaches 3E3 PF1 and reverses via P13/P12 before returning through 3A2 PF2 and P04/P03',()=>{
  const {service,status}=evaluateMovement(spec);
  assert.equal(status,'candidate');
  assert.equal(service.label,'3A1 PF1 ↔ 3E3 PF1');
  assert.equal(service.fromTrack,1);assert.equal(service.toTrack,1);
  const path=service.waypoints;
  assert.deepEqual(path[0],{station:'3A1',track:1,x:stationX('3A1',1)});
  assert.deepEqual(path.at(-1),path[0]);
  assert.deepEqual(pointSequence(service),['P13','P12','P04','P03']);
  const destination=path.findIndex(v=>v.station==='3E3'&&v.track===1);
  const eastCrossing=path.findIndex(v=>v.point==='P13');
  const approach=path.findIndex(v=>v.station==='3A2'&&v.track===2);
  const westCrossing=path.findIndex(v=>v.point==='P04');
  assert.ok(destination>0&&eastCrossing>destination&&approach>eastCrossing&&westCrossing>approach);
  const reversal=path[eastCrossing-1];
  assert.equal(reversal.track,1);
  assert.ok(reversal.x>pointById.P13.x,'The schematic reversal is beyond P13, not at the platform west of it');
  assert.deepEqual(path[eastCrossing-2],reversal,'Dwell before reversing through P13');
  assert.equal(reversal.x,Math.max(...loops.get(1562).waypoints.filter(v=>v.track===1).map(v=>v.x)),
    'Reuse the existing 3E3 reversal envelope');
  assert.ok(!path.some(v=>v.station==='3A1'&&v.track===2));
  assert.equal(service.spans.find(s=>s.track===2).start,pointById.P04.x);
  assert.equal(service.spans.find(s=>s.track===2).end,pointById.P12.x);
  assert.ok(service.geometrySources.includes(missionClarifications[1560].source));
  for(const view of ['compact','full']){
    const {routes:[route],stations}=buildScene({}, {services:[service]},view,view==='compact'?532:undefined,true);
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.equal(route.path.points[0][1],railY(1));
    assert.ok(stations.some(s=>s.id==='3A2'||s.code==='3A2'||s==='3A2'));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
  }
});

test('1560 screens the full 3E3 reversal and return tracks against protection and failures',()=>{
  for(const point of ['P13','P12','P04','P03']){
    assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  }
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[9]},{tp:[9]},{ra:[10]},{tp:[10]},
    {blockedTracks:[{station:'3E3',track:1}]},{blockedTracks:[{station:'3E3',track:2}]},
    {blockedTracks:[{station:'3A2',track:2}]},
    {blockedTracks:[{station:'3D2',track:1}]},{blockedTracks:[{station:'3D2',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  assert.ok(evaluateMovement(spec,{failedPoints:['P01','P02'],
    blockedTracks:[{station:'3A1',track:2},{station:'3E4',track:1},{station:'3E4',track:2}]}).service);
  for(const point of ['P10','P11']){
    const result=evaluateMovement(spec,{failedPoints:[point]});
    assert.equal(result.service,null,'Passing a failed 3E2 point still requires its straight-through position');
    assert.match(result.reason,/straight-through position is unconfirmed/);
  }
});

test('1560 clarification updates search without altering other mission paths or reference documents',()=>{
  const originalPlans=JSON.stringify(PLANS);
  const record=MISSIONS.find(m=>m.id===1560);
  const originalRecord=JSON.stringify(record);
  assert.equal(record.row,50);
  assert.equal(record.description,'3A1 PL1 TO 3E3 PL1 REVERT VIA 3A1 & 3E3 FRONT CROSSOVER');
  assert.match(record.notes,/3E3 PF1 to 3E1 PF2 via switch 11 & 10/);
  assert.match(missionDescription(record),/^3A1 PF1 ↔ 3E3 PF1.*P13 → P12/);
  assert.match(missionDescription(record),/3A2 PF2.*P04 → P03/);
  assert.deepEqual(searchMissions('1560','start',{from:'3A1',to:'3E3'}).matches.map(m=>m.id),[1560]);
  assert.equal(searchMissions('1560','start',{from:'3A1',to:'3E2'}).matches.length,0);
  assert.deepEqual(pointSequence(loops.get(1561)),['P11','P10','P02','P01']);
  assert.deepEqual(pointSequence(loops.get(1562)),['P13','P12','P04','P03']);
  assert.equal(loops.get(1562).toTrack,2);
  assert.ok(loops.get(1562).waypoints.some(v=>v.station==='3E3'&&v.track===2));
  assert.equal(evaluateMovement({kind:'mission',mission:1575}).status,'review');
  assert.ok(loops.get(1575).animationReason);
  evaluateMovement(spec);
  assert.equal(JSON.stringify(record),originalRecord);
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),originalPlans);
});
