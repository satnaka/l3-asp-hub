import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS, PLANS } from './catalog.js';
import { evaluate, missionForPlan } from './engine.js';
import { evaluateMovement } from './manualMovements.js';
import { missionClarifications, missionDescription } from './missionClarifications.js';
import { stationX } from './network.js';
import { buildScene, railY, routePose } from '../map/geometry.js';

const did = {kind:'mission', mission:1616};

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
