import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyScenario, evaluate, PLANS} from '../../tests/fixtures/published-engine.js';
import {evaluateMovement, movementKey, normaliseMovements, shuttleSelections} from './manualMovements.js';
import {editScenarioMovement, managedMovementEntries} from './movementEditing.js';
import {movementPreview} from '../map/movementPreview.js';
import {buildScene, railY, trainPose} from '../map/geometry.js';

test('Both Tracks retains two ordinary shuttle selections through save and duplicate normalization', () => {
  const selected = shuttleSelections('3B2','3A2','both');
  assert.deepEqual(selected.map(spec=>[spec.from,spec.to,spec.track]), [['3B2','3A2',1],['3B2','3A2',2]]);
  const restored = normaliseMovements(JSON.parse(JSON.stringify(selected)));
  assert.deepEqual(restored, selected);
  assert.deepEqual(normaliseMovements([...restored,...shuttleSelections('3A2','3B2','both')]),selected);
  assert.deepEqual(shuttleSelections('3B2','3A2','2'),[selected[1]]);
  for (const [from,to,track] of [['3A1','3A1','both'],['missing','3B2','both'],['3A2','3B2',0]]) {
    assert.deepEqual(shuttleSelections(from,to,track),[]);
  }
});

test('Both Tracks independently screens blockages and keeps the blocked selection manageable', () => {
  const selected = shuttleSelections('3A1','3B1','both');
  const scenario = {...emptyScenario(),blockedTracks:[{station:'3A2',track:1}],movements:selected,emptyStart:true};
  const assessment = evaluate(scenario);
  const entries = selected.map(spec=>evaluateMovement(spec,scenario,assessment));
  assert.equal(entries[0].service,null);
  assert.match(entries[0].reason,/3A2 Track 1/);
  assert.equal(entries[1].service.fromTrack,2);
  const preview = movementPreview(assessment,entries,false,true);
  assert.equal(preview.services.length,1);
  const managed = managedMovementEntries(entries,preview.services);
  assert.equal(managed.length,2);
  assert.equal(managed[0].spec.track,1);
  for (const view of ['compact','full']) {
    const scene = buildScene(scenario,preview,view);
    assert.equal(scene.routes.length,1);
    assert.ok(scene.routes[0].path.points.every(point=>point[1]===railY(2)));
  }
  const protectedScenario = {...scenario,ra:[1]};
  assert.ok(selected.every(spec=>evaluateMovement(spec,protectedScenario).service===null));
});

test('both shuttle trains animate separately on their tracks in the live and GIF scene geometry', () => {
  const scenario = {...emptyScenario(),movements:shuttleSelections('3B2','3A2','both'),emptyStart:true};
  const assessment = evaluate(scenario);
  const entries = scenario.movements.map(spec=>evaluateMovement(spec,scenario,assessment));
  const preview = movementPreview(assessment,entries,false,true);
  assert.equal(preview.services.length,2);
  for (const view of ['compact','full']) {
    const scene = buildScene(scenario,preview,view);
    assert.equal(scene.routes.length,2);
    for (const [index,route] of scene.routes.entries()) {
      assert.ok(route.path.points.every(point=>point[1]===railY(index+1)));
      assert.notEqual(trainPose(route.path,0).x,trainPose(route.path,.2).x);
      assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    }
    assert.equal(scene.routes[0].color,scene.routes[1].color,'User requested one shared shuttle color');
    assert.deepEqual(scene.routes.map(route=>route.markerCode),['A','B']);
    const [first,second]=preview.services;
    const peek=buildScene(scenario,{...preview,services:[second,{...first,id:'glance',glance:true},first]},view);
    assert.deepEqual(peek.routes.map(route=>route.markerCode),['B',undefined,'A']);
  }
});

test('editing one shuttle to Both Tracks preserves other trains and deduplicates the second track', () => {
  const plans = JSON.stringify(PLANS);
  const selected = [{kind:'mission',mission:1539},...shuttleSelections('3A2','3B1',1),...shuttleSelections('3B2','3A2',2)];
  const scenario = {...emptyScenario(),movements:selected};
  const entries = selected.map(spec=>evaluateMovement(spec,scenario));
  const key = movementKey(selected[1]);
  const replacement = shuttleSelections('3A2','3B2','both');
  const changed = editScenarioMovement(scenario,entries,key,replacement);
  assert.deepEqual(changed.movements.map(movementKey),['did-1539','sh-3A2-3B2-1','sh-3A2-3B2-2']);
  assert.equal(changed.movementsEdited,true);
  assert.equal(changed.includeSuggested,false);
  assert.deepEqual(scenario.movements,selected);
  assert.equal(JSON.stringify(PLANS),plans);
  assert.equal(editScenarioMovement(scenario,entries,key,[]),scenario);
  assert.equal(editScenarioMovement(scenario,entries,key,[replacement[0],{kind:'shuttle',from:'bad',to:'3B2',track:2}]),scenario);
});
