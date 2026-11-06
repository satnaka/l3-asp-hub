import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS, PLANS } from './catalog.js';
import { evaluate, missionForPlan } from './engine.js';
import { evaluateMovement } from './manualMovements.js';
import { missionClarifications, missionDescription } from './missionClarifications.js';
import { stationX } from './network.js';
import { buildScene, railY, routePose } from '../map/geometry.js';

const did = {kind:'mission', mission:1616};

test('DID 1533 starts and closes at 3A1 PF2 through the user-confirmed point sequence', () => {
  const spec={kind:'mission',mission:1533};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3A1 PF2 ↔ 3B2 PF1');
  assert.equal(service.fromTrack,2);
  assert.equal(service.toTrack,1);
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P02','P01','P05','P06']);
  assert.equal(service.waypoints[0].station,'3A1');
  assert.equal(service.waypoints[0].track,2);
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  assert.ok(service.waypoints.some(v=>v.station==='3B2'&&v.track===1));
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of service.points)assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[5]},{tp:[5]},{blockedTracks:[{station:'3A1',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  for(const scenario of [{plan:8},{failedPoints:['P08']}]){
    const result=evaluate(scenario);
    assert.equal(result.services.find(s=>s.mission===1533).fromTrack,2);
    assert.ok(result.sources.includes(missionClarifications[1533].source));
  }
  assert.equal(missionForPlan(1539).fromTrack,1);
  const record=MISSIONS.find(m=>m.id===1533);
  assert.match(record.description,/^3A1 PL1/);
  assert.match(missionDescription(record),/^3A1 PF2/);
});

test('DID 1616 follows the user-confirmed PF2 loop in both diagram/export layouts', () => {
  const {service} = evaluateMovement(did);
  assert.equal(service.label, '3F1 PF2 ↔ 3K1 PF2');
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point), ['P16','P17','P31','P26']);
  assert.deepEqual(service.waypoints.filter(v=>v.station).map(v=>[v.station,v.track]),
    [['3F1',2],['3K1',1],['3K1',2],['3F1',2],['3F1',2]]);
  assert.deepEqual(service.waypoints[0], service.waypoints.at(-1));
  assert.equal(service.spans.find(span=>span.track===2).start, stationX('3F1',2));
  assert.equal(service.spans.find(span=>span.track===1).start, 1205);
  for (const view of ['compact','full']) {
    const {routes:[route]} = buildScene({}, {services:[service]}, view);
    const samples = Array.from({length:400}, (_,i)=>routePose(route,i/400));
    assert.equal(route.path.points[0][1], railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.ok(samples.some((pose,i)=>i && pose.y===railY(1) && samples[i-1].y===pose.y && pose.x>samples[i-1].x));
    assert.ok(samples.some((pose,i)=>i && pose.y===railY(2) && samples[i-1].y===pose.y && pose.x<samples[i-1].x));
  }
});

test('DID 1616 respects its actual points and the full protected route', () => {
  for (const point of ['P16','P17','P31','P26']) {
    const entry=evaluateMovement(did,{failedPoints:[point]});
    assert.equal(entry.status,'blocked');
    assert.equal(entry.service,null);
    assert.match(entry.reason,new RegExp(point));
  }
  for (const point of ['P14','P15']) assert.ok(evaluateMovement(did,{failedPoints:[point]}).service);
  for (const scenario of [{ra:[11]},{tp:[11]},{ra:[17]},{tp:[17]},
    {blockedTracks:[{station:'3F1',track:2}]}, {blockedTracks:[{station:'3G1',track:1}]},
    {blockedTracks:[{station:'3J2',track:2}]}]) {
    assert.equal(evaluateMovement(did,scenario).status,'blocked');
    assert.equal(evaluateMovement(did,scenario).service,null);
  }
});

test('DID 1616 is resolved across its plans while DID 1611 and ASP 13 are restored', () => {
  for (const plan of [7,11,12]) {
    const result=evaluate({plan});
    assert.deepEqual(result.services.find(route=>route.mission===1616).westPoints,['P16','P17']);
    assert.strictEqual(missionForPlan(1616,plan),missionForPlan(1616));
    assert.ok(result.sources.includes(missionClarifications[1616].source));
    if (plan!==12) {
      assert.equal(result.aspModified,true);
      assert.ok(result.checks.includes(missionClarifications[1616].sourceDifference));
    }
  }
  const restored=evaluate({plan:13});
  assert.equal(restored.aspModified,false);
  assert.equal(evaluateMovement({kind:'mission',mission:1611}).status,'review');
  const route=restored.services.find(route=>route.mission===1611);
  assert.equal(route.fromTrack,1);
  assert.deepEqual(route.westPoints,['P14','P15']);
  assert.deepEqual(route.eastPoints,['P31','P26']);
  assert.equal(missionClarifications[1611],undefined);
});

test('clarified mission wording preserves raw source records and other missions', () => {
  const original=MISSIONS.find(record=>record.id===1616);
  assert.match(original.description,/3F1 PL2.*FRONT CROSSOVER/);
  assert.match(PLANS.find(plan=>plan.id===11).service,/Point 14.*Point 15/);
  assert.match(missionDescription(original),/3F1 Track 2.*P16 → P17.*P31 → P26/);
  for (const id of [1611,2213]) {
    const record=MISSIONS.find(record=>record.id===id);
    assert.equal(missionDescription(record),record.description);
  }
});
