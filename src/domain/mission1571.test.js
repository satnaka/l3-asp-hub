import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import {evaluateMovement} from './manualMovements.js';
import {missionClarifications, missionDescription} from './missionClarifications.js';
import {searchMissions} from './missionSearch.js';
import {loops} from './routes.js';
import {stationX} from './network.js';
import {buildScene, railY, routePose} from '../map/geometry.js';

const spec={kind:'mission',mission:1571};
const points=route=>route.waypoints.filter(v=>v.point).map(v=>v.point);

test('1571 supplies a closed animated glance using P27/P22 and the confirmed P04/P03 return',()=>{
  const entry=evaluateMovement(spec);
  assert.equal(entry.status,'candidate');
  const {service}=entry;
  assert.equal(service.label,'3A1 PF1 ↔ 3J1 PF2');
  assert.equal(service.fromTrack,1);assert.equal(service.toTrack,2);
  const path=service.waypoints;
  assert.deepEqual(path[0],{station:'3A1',track:1,x:stationX('3A1',1)});
  assert.deepEqual(path.at(-1),path[0]);
  assert.deepEqual(points(service),['P27','P22','P04','P03']);
  const east=path.findIndex(v=>v.point==='P22');
  const platform=path.findIndex(v=>v.station==='3J1'&&v.track===2);
  const west=path.findIndex(v=>v.point==='P04');
  assert.ok(east>0&&platform>east&&west>platform);
  assert.ok(!path.some(v=>v.station==='3A1'&&v.track===2));
  assert.ok(service.geometrySources.includes(missionClarifications[1571].source));
  // Search and hover both feed this evaluated service to the map as a glance.
  for(const view of ['compact','full']){
    const width=view==='compact'?532:undefined;
    const {routes:[glance]}=buildScene({}, {services:[{...service,id:'glance-'+service.id,glance:true}]},view,width,true);
    assert.ok(glance.service.glance);
    assert.ok(glance.path);
    const {routes:[route]}=buildScene({}, {services:[service]},view,width,true);
    assert.deepEqual(glance.path.points,route.path.points,'The dashed glance and selected train follow the same path');
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
    assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
  }
});

test('1571 retains failure and protection checks before supplying a preview',()=>{
  for(const point of ['P27','P22','P04','P03']){
    assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  }
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[15]},{tp:[15]},{ra:[16]},{tp:[16]},
    {blockedTracks:[{station:'3A1',track:1}]},{blockedTracks:[{station:'3A2',track:2}]},
    {blockedTracks:[{station:'3J1',track:1}]},{blockedTracks:[{station:'3J1',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  assert.ok(evaluateMovement(spec,{failedPoints:['P01','P02','P31','P26'],ra:[17],tp:[17],
    blockedTracks:[{station:'3A1',track:2},{station:'3K1',track:1},{station:'3K1',track:2}]}).service);
  for(const point of ['P20','P25']){
    const result=evaluateMovement(spec,{failedPoints:[point]});
    assert.equal(result.service,null);
    assert.match(result.reason,/straight-through position is unconfirmed/);
  }
});

test('1571 search resolves the clarified route while retaining workbook and ASP references',()=>{
  const originalPlans=JSON.stringify(PLANS);
  const record=MISSIONS.find(m=>m.id===1571);
  const originalRecord=JSON.stringify(record);
  assert.equal(record.row,61);
  assert.equal(record.description,'3A1 PL1 TO 3J1 PL2 REVRT VIA 3A1 FRONT CROSSOVER & 3J1 REAR CROSSOVER');
  assert.match(record.notes,/3A1 PF2 to 3A1 PF1 via switch 2 & 1/);
  assert.match(missionDescription(record),/^3A1 PF1 ↔ 3J1 PF2/);
  assert.match(missionDescription(record),/P04 → P03/);
  assert.deepEqual(searchMissions('1571','start',{from:'3A1',to:'3J1'}).matches.map(m=>m.id),[1571]);
  assert.deepEqual(points(loops.get(1570)),['P25','P20','P04','P03']);
  assert.deepEqual(points(loops.get(1573)),['P27','P22','P02','P01']);
  evaluateMovement(spec);
  assert.equal(JSON.stringify(record),originalRecord);
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),originalPlans);
});
