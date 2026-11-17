import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import {evaluateMovement} from './manualMovements.js';
import {missionClarifications, missionDescription} from './missionClarifications.js';
import {searchMissions} from './missionSearch.js';
import {stationX} from './network.js';
import {buildScene, railY, routePose} from '../map/geometry.js';

const spec={kind:'mission',mission:1557};

test('1557 loops from 3A1 PF1 via P05/P06, 3A1 PF2 and the confirmed P02/P01 return',()=>{
  const {service,status}=evaluateMovement(spec);
  assert.equal(status,'candidate');
  assert.equal(service.mission,1557);
  assert.equal(service.fromTrack,1);
  assert.equal(service.label,'3A1 PF1 Loop via P05 → P06');
  const path=service.waypoints;
  assert.deepEqual(path[0],{station:'3A1',track:1,x:stationX('3A1',1)});
  assert.deepEqual(path.at(-1),path[0]);
  assert.deepEqual(path.filter(v=>v.point).map(v=>v.point),['P05','P06','P02','P01']);
  const eastCrossing=path.findIndex(v=>v.point==='P06');
  const returnPlatform=path.findIndex(v=>v.station==='3A1'&&v.track===2);
  const westCrossing=path.findIndex(v=>v.point==='P02');
  assert.ok(eastCrossing>0&&returnPlatform>eastCrossing&&westCrossing>returnPlatform);
  assert.ok(service.geometrySources.includes(missionClarifications[1557].source));
  const other=evaluateMovement({kind:'mission',mission:1533}).service;
  assert.equal(other.waypoints[0].track,2,'1533 retains its separately taught PF2 departure');
  assert.notEqual(service.id,other.id,'Shared crossover geometry must not merge mission identities');
  assert.deepEqual(service.spans,other.spans);
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view,view==='compact'?532:undefined,true);
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.equal(route.path.points[0][1],railY(1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
  }
});

test('1557 screens its full route against point failures, protection and track restrictions',()=>{
  for(const point of ['P05','P06','P02','P01']){
    assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  }
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[4]},{tp:[4]},
    {blockedTracks:[{station:'3A1',track:1}]},{blockedTracks:[{station:'3A1',track:2}]},
    {blockedTracks:[{station:'3A2',track:1}]},{blockedTracks:[{station:'3A2',track:2}]},
    {blockedTracks:[{station:'3B2',track:1}]},{blockedTracks:[{station:'3B2',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  assert.ok(evaluateMovement(spec,{failedPoints:['P10','P11'],ra:[9],tp:[9]}).service);
});

test('1557 remains searchable separately while preserving the workbook and all documented ASPs',()=>{
  const originalPlans=JSON.stringify(PLANS);
  const record=MISSIONS.find(m=>m.id===1557);
  const originalRecord=JSON.stringify(record);
  assert.equal(record.row,47);
  assert.equal(record.description,'3A1 PL1 TO 3B2 PL2 REVRT VIA 3A1 FRONT CROSSOVER & 3B2 REAR CROSSOVER');
  assert.equal(record.notes,null);
  assert.match(missionDescription(record),/3A1 PF1.*3B2/);
  assert.match(missionDescription(record),/P02 → P01/);
  const matches=searchMissions('1557','start',{from:'3A1',to:'3B2'}).matches;
  assert.deepEqual(matches.map(m=>m.id),[1557]);
  assert.ok(searchMissions('1533','start',{from:'3A1',to:'3B2'}).matches.some(m=>m.id===1533));
  evaluateMovement(spec);
  assert.equal(JSON.stringify(record),originalRecord);
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),originalPlans);
});
