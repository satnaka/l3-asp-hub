import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS } from './catalog.js';
import { STATIONS, emptyScenario, evaluate } from './simulatorEngine.js';
import { evaluateMovement, movementKey, normaliseMovements } from './manualMovements.js';
import { buildScene, railY, routePose, trainPose } from '../map/geometry.js';
import { movementPreview } from '../map/movementPreview.js';

const trip = (from, to, track) => ({kind:'shuttle', from, to, track});
const did = mission => ({kind:'mission', mission});

test('overlay draws a selected DID once and gives each numbered shuttle a turn on a shared single track', () => {
  const base = evaluate(emptyScenario());
  const normal = evaluateMovement(did(1539));
  assert.equal(movementPreview(base, [normal], true).services.length, 1);
  const entries = [trip('3B1','3A1',1), did(1331), did(2226)].map(spec => evaluateMovement(spec));
  const preview = movementPreview(base, entries, false);
  assert.deepEqual(preview.services.map(s => s.mission), [1331, 2226]);
  assert.match(preview.movementContext, /Shared Track/);
  for (const view of ['compact', 'full']) {
    const {routes:[a, b]} = buildScene({}, preview, view);
    assert.equal(a.color, b.color,'All shuttles use the shared shuttle color');
    assert.deepEqual([a,b].map(r=>routePose(r,0).visible),[true,false]);
    assert.deepEqual([a,b].map(r=>routePose(r,0.5).visible),[false,true]);
  }
});

test('saved selections retain the first departure and one entry per round trip or DID', () => {
  const reversed = trip('3B2','3A2',1);
  assert.deepEqual(normaliseMovements([reversed, trip('3A2','3B2',1), trip('3A2','3B2','2'),
    did('1539'), did(1539), null, did([1544]), did(999), trip('3A2','3A2',1), trip('3A2','X',1),
    trip('3A2','3B2',true)]), [reversed, trip('3A2','3B2',2), did(1539)]);
  assert.equal(movementKey(reversed), movementKey(trip('3A2','3B2',1)));
  assert.deepEqual(normaliseMovements({}), []);
});

test('custom shuttles start at the requested platform, reverse on that track and animate both views', () => {
  for (const track of [1,2]) for (const view of ['compact','full']) {
    const entry = evaluateMovement(trip('3B2','3A2',track));
    assert.equal(entry.status, 'candidate');
    assert.equal(entry.service.mission, null);
    assert.deepEqual(entry.service.waypoints.map(v => v.station), ['3B2','3A2','3A2','3B2','3B2']);
    const {routes:[{path}]} = buildScene({}, {services:[entry.service]}, view);
    assert.ok(path.points[0][0] > path.points[1][0]);
    assert.ok(path.points.every(p => p[1] === railY(track)));
    assert.notEqual(trainPose(path, .2).x, trainPose(path, 0).x);
    assert.deepEqual(path.points[0], path.points.at(-1));
  }
});

test('manual screening includes the whole movement and explicit restrictions', () => {
  const central = trip('3D2','3E3',1);
  for (const [selection, status, reason] of [
    [{ra:[8]}, 'blocked', /RA8/], [{tp:[9]}, 'blocked', /TP9/],
    [{failedPoints:['P11']}, 'review', /P11/],
    [{blockedTracks:[{station:'3E1',track:1}]}, 'blocked', /3E1 Track 1/],
    [{blockedTracks:STATIONS.flatMap(station=>[1,2].map(track=>({station,track})))}, 'blocked', /every station/],
  ]) {
    const result = evaluateMovement(central, selection);
    assert.equal(result.service, null);
    assert.equal(result.status, status);
    assert.match(result.reason, reason);
  }
  assert.ok(evaluateMovement(central,{failedPoints:['P10'],blockedTracks:[{station:'3E1',track:2}]}).service);
  assert.match(evaluateMovement(trip('3B2','3D3',2),{failedPoints:['P06']}).reason,/P06/);
  assert.match(evaluateMovement(trip('3D1','3E1',2),{failedPoints:['P08']}).reason,/P08/);
});

test('selected DID reuses verified geometry and holds unresolved records', () => {
  const selection = emptyScenario(), base = evaluate(selection);
  for (const mission of MISSIONS) {
    const entry = evaluateMovement(did(mission.id), selection, base);
    if (entry.service) assert.ok(buildScene(selection,{services:[entry.service]},'full').routes[0].path);
    else { assert.equal(entry.status, 'review'); assert.match(entry.reason, /./); }
  }
  assert.deepEqual(evaluateMovement(did(1539)).service.eastPoints, ['P31','P26']);
  assert.equal(evaluateMovement(did(1332)).service.fromTrack, 2);
  assert.equal(evaluateMovement(did(1331)).service.kind, 'shuttle');
  assert.match(evaluateMovement(did(1114)).reason, /row 1\b/);
  assert.equal(evaluateMovement(did(1576)).status, 'review');
  for(const id of [1586,1590,1597,1599,1611,1615,1617,1618])assert.equal(evaluateMovement(did(id)).status, 'candidate');
  assert.equal(evaluateMovement(did(1616)).status, 'candidate');
  assert.ok(evaluateMovement(did(1611), {plan:13}).service);
  assert.ok(evaluateMovement(did(1536), {failedPoints:['P31']}).service);
  assert.ok(evaluateMovement(did(1539), {plan:22}).service);
  assert.match(evaluateMovement(did(1539), {failedPoints:['P31','P26']}).reason, /P31|P26/);
  assert.match(evaluateMovement(did(1539), {ra:[1]}).reason,/RA1/);
});

test('matching SH workbook rows retain each DID, track and stated direction', () => {
  for (const [mission, from, to, track] of [
    [2225,'3A1','3B2',2], [2226,'3A1','3B1',1], [2228,'3B2','3B1',1], [2256,'3J1','3K1',1],
  ]) {
    const {service} = evaluateMovement(did(mission));
    assert.deepEqual([service.id, service.mission, service.from, service.to, service.fromTrack],
      ['did-'+mission, mission, from, to, track]);
    assert.ok(service.waypoints.every(vertex => vertex.track === track));
    assert.equal(service.waypoints.at(-1).station, from);
  }
  const first = evaluateMovement(did(1331)), samePath = evaluateMovement(did(2226));
  assert.deepEqual(first.service.waypoints, samePath.service.waypoints);
  assert.notEqual(first.key, samePath.key);
  assert.match(evaluateMovement(did(2257)).reason,/2J1/);
  assert.equal(evaluateMovement(did(2257)).service, null);
  assert.equal(evaluateMovement(did(1353)).service, null);
  assert.match(evaluateMovement(did(2226),{ra:[1]}).reason,/RA1/);
});
