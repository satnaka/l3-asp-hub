import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import {evaluate} from '../../tests/fixtures/published-engine.js';
import {evaluateMovement} from './manualMovements.js';
import {missionClarifications, missionDescription} from './missionClarifications.js';
import {searchMissions} from './missionSearch.js';
import {createScenarioFromPlan} from '../../tests/fixtures/published-plan-copies.js';
import {stationX, pointById} from './network.js';
import {buildScene, railY, routePose} from '../map/geometry.js';

const spec={kind:'mission',mission:1559};

test('1559 follows the taught PF1 reversal and returns through 3A1 PF2 in compact and full animations',()=>{
  const {service,status}=evaluateMovement(spec);
  assert.equal(status,'candidate');
  assert.equal(service.label,'3A1 PF1 ↔ 3E2 PF1');
  assert.equal(service.fromTrack,1);assert.equal(service.toTrack,1);
  const path=service.waypoints;
  assert.deepEqual(path[0],{station:'3A1',track:1,x:stationX('3A1',1)});
  assert.deepEqual(path.at(-1),path[0]);
  assert.deepEqual(path.filter(v=>v.point).map(v=>v.point),['P11','P10','P02','P01']);
  const destination=path.findIndex(v=>v.station==='3E2'&&v.track===1);
  const firstPoint=path.findIndex(v=>v.point==='P11');
  const home=path.findIndex(v=>v.station==='3A1'&&v.track===2);
  const westernPoint=path.findIndex(v=>v.point==='P02');
  assert.ok(destination>0&&firstPoint>destination&&home>firstPoint&&westernPoint>home);
  assert.deepEqual(path[destination],path[destination+1],'Dwell before reversing at 3E2 PF1');
  assert.equal(path.some(v=>v.station==='3E2'&&v.track===2),false);
  assert.equal(service.spans.find(s=>s.track===2).end,pointById.P10.x);
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view,view==='compact'?532:undefined,true);
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.equal(route.path.points[0][1],railY(1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
  }
  for(const point of ['P11','P10','P02','P01'])assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[9]},{tp:[9]},
    {blockedTracks:[{station:'3E2',track:1}]},{blockedTracks:[{station:'3A1',track:2}]},
    {blockedTracks:[{station:'3D2',track:1}]},{blockedTracks:[{station:'3D2',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  assert.ok(evaluateMovement(spec,{blockedTracks:[{station:'3E2',track:2}],failedPoints:['P12','P13']}).service);
});

test('1559 is available in ASP 11 copies and mission search without rewriting reference records',()=>{
  const originalPlans=JSON.stringify(PLANS);
  const record=MISSIONS.find(m=>m.id===1559);
  assert.equal(record.row,49);
  assert.match(record.notes,/3E2 PF2 to 3E1 PF2/);
  assert.match(missionDescription(record),/^3A1 PF1 ↔ 3E2 PF1.*P11 → P10/);
  assert.ok(searchMissions('1559','start',{from:'3A1',to:'3E2'}).matches.some(m=>m.id===1559));
  const service=evaluateMovement(spec,createScenarioFromPlan(11)).service;
  assert.ok(service.waypoints.length>0);
  assert.ok(service.geometrySources.includes(missionClarifications[1559].source));
  assert.ok(evaluate({plan:11}).services.some(s=>s.mission===1559&&s.waypoints.length>0));
  assert.equal(evaluateMovement({kind:'mission',mission:1575}).status,'review');
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),originalPlans);
});

test('1558 returns through 3A2 PF2 and P04/P03, independently of the 1559 rear turnback',()=>{
  const spec={kind:'mission',mission:1558};
  const {service,status}=evaluateMovement(spec);
  assert.equal(status,'candidate');
  assert.equal(service.label,'3A1 PF1 ↔ 3E2 PF1');
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P11','P10','P04','P03']);
  const path=service.waypoints;
  assert.deepEqual(path[0],{station:'3A1',track:1,x:stationX('3A1',1)});
  assert.deepEqual(path.at(-1),path[0]);
  const destination=path.findIndex(v=>v.station==='3E2'&&v.track===1);
  const firstPoint=path.findIndex(v=>v.point==='P11');
  const approach=path.findIndex(v=>v.station==='3A2'&&v.track===2);
  const crossing=path.findIndex(v=>v.point==='P04');
  assert.ok(destination>0&&firstPoint>destination&&approach>firstPoint&&crossing>approach);
  assert.deepEqual(path[destination],path[destination+1]);
  assert.ok(!path.some(v=>v.station==='3A1'&&v.track===2));
  assert.ok(!path.some(v=>v.station==='3E2'&&v.track===2));
  assert.equal(service.spans.find(s=>s.track===2).start,pointById.P04.x);
  assert.equal(service.spans.find(s=>s.track===2).end,pointById.P10.x);
  for(const view of ['compact','full']){
    const {routes:[route],stations}=buildScene({}, {services:[service]},view,view==='compact'?532:undefined,true);
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.equal(route.path.points[0][1],railY(1));
    assert.ok(stations.some(s=>s.id==='3A2'||s.code==='3A2'||s==='3A2'));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
  }
  for(const point of ['P11','P10','P04','P03'])assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[9]},{tp:[9]},
    {blockedTracks:[{station:'3E2',track:1}]},{blockedTracks:[{station:'3A2',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  assert.ok(evaluateMovement(spec,{failedPoints:['P01','P02'],blockedTracks:[{station:'3A1',track:2},{station:'3E2',track:2}]}).service);
  assert.equal(evaluateMovement({kind:'mission',mission:1559},{failedPoints:['P02']}).service,null);
  const throughFront=evaluateMovement({kind:'mission',mission:1559},{failedPoints:['P03','P04']});
  assert.equal(throughFront.status,'review');
  assert.equal(throughFront.service,null);
  assert.match(throughFront.reason,/straight-through position is unconfirmed/);
  const record=MISSIONS.find(m=>m.id===1558);
  assert.equal(record.row,48);
  assert.match(record.notes,/3E2 PF2 to 3E1 PF2/);
  assert.match(missionDescription(record),/3A2 PF2 and P04 → P03/);
  assert.ok(searchMissions('1558','start',{from:'3A1',to:'3E2'}).matches.some(m=>m.id===1558));
  assert.ok(service.geometrySources.includes(missionClarifications[1558].source));
});
