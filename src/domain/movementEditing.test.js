import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANS, emptyScenario, evaluate } from '../../tests/fixtures/published-engine.js';
import { evaluateMovement, movementKey } from './manualMovements.js';
import { editScenarioMovement, managedMovementEntries } from './movementEditing.js';
import { movementPreview } from '../map/movementPreview.js';
import { buildScene } from '../map/geometry.js';

function working(scenario) {
  const assessment = evaluate(scenario);
  const entries = (scenario.movements || []).map(spec => evaluateMovement(spec, scenario, assessment));
  const blank = Boolean(scenario.sourcePlan || scenario.movementsEdited) || scenario.emptyStart &&
    !scenario.failedPoints?.length && !scenario.ra?.length && !scenario.tp?.length && !scenario.blockedTracks?.length && !scenario.plan;
  const preview = movementPreview(assessment, entries, scenario.includeSuggested, blank, scenario.sourcePlan);
  return {assessment, preview, managed:managedMovementEntries(entries, preview.services)};
}

const p06 = () => ({...emptyScenario(), failedPoints:['P06'], movements:[], emptyStart:true});

test('a new P06 scenario exposes all automatic trains for independent removal', () => {
  const scenario = p06();
  const initial = working(scenario);
  assert.deepEqual(initial.managed.map(entry => entry.key), ['did-1554','sh-3A1-3B1-1','sh-3A1-3B1-2']);
  assert.ok(initial.managed.every(entry => entry.suggested));
  const changed = editScenarioMovement(scenario, initial.managed, 'sh-3A1-3B1-1');
  assert.equal(changed.movementsEdited, true);
  assert.equal(changed.includeSuggested, false);
  assert.deepEqual(changed.movements.map(movementKey), ['did-1554','sh-3A1-3B1-2']);
  const after = working(changed);
  assert.deepEqual(after.preview.services.map(service => service.mission || service.fromTrack), [1554,2]);
  for (const view of ['compact','full']) {
    assert.equal(buildScene(changed, after.preview, view).routes.length, 2, 'live and GIF geometry uses the edited list');
  }
  assert.deepEqual(scenario, p06(), 'the working input is immutable');
});

test('removing the final train stays empty after save serialization despite P06 suggestions', () => {
  let scenario = p06();
  while (working(scenario).managed.length) {
    const entries = working(scenario).managed;
    scenario = editScenarioMovement(scenario, entries, entries[0].key);
  }
  scenario = JSON.parse(JSON.stringify(scenario));
  assert.equal(evaluate(scenario).services.length, 3, 'source suggestions remain available');
  assert.deepEqual(working(scenario).preview.services, []);
  assert.deepEqual(scenario.failedPoints, ['P06']);
});

test('a suggested shuttle can change endpoints and a mission can be replaced without editing route definitions', () => {
  let scenario = p06();
  scenario = editScenarioMovement(scenario, working(scenario).managed, 'sh-3A1-3B1-1',
    {kind:'shuttle', from:'3A2', to:'3B1', track:1});
  assert.deepEqual(scenario.movements[1], {kind:'shuttle', from:'3A2', to:'3B1', track:1});
  scenario = editScenarioMovement(scenario, working(scenario).managed, 'did-1554', {kind:'mission',mission:1611});
  const result = working(scenario);
  assert.deepEqual(result.managed.map(entry => entry.key), ['did-1611','sh-3A2-3B1-1','sh-3A1-3B1-2']);
  assert.ok(result.managed.every(entry => entry.service));
  const protectedScenario = {...scenario, ra:[1]};
  const protectedEntries = working(protectedScenario).managed;
  const blocked = protectedEntries.find(entry => entry.key === 'sh-3A1-3B1-2');
  assert.equal(blocked.service, null);
  assert.equal(blocked.status, 'blocked');
  assert.ok(editScenarioMovement(protectedScenario, protectedEntries, blocked.key).movements.length < protectedEntries.length);
});

test('editing movement lists never changes any of the 23 documented ASP plans', () => {
  const document = JSON.stringify(PLANS);
  const original = PLANS.map(plan => evaluate({plan:plan.id}));
  for (const plan of PLANS) {
    const scenario = {...emptyScenario(), plan:plan.id};
    const entries = working(scenario).managed;
    if (!entries.length) continue;
    const changed = editScenarioMovement(scenario, entries, entries[0].key);
    changed.movements.push({kind:'shuttle',from:'3A1',to:'3B1',track:1});
    if (changed.movements[0]?.kind === 'shuttle') changed.movements[0].from='3K1';
    assert.equal(scenario.movements, undefined);
  }
  assert.equal(JSON.stringify(PLANS), document);
  assert.deepEqual(PLANS.map(plan => evaluate({plan:plan.id})), original);
});

test('managed entries preserve unavailable selections, deduplicate services and reject invalid edits', () => {
  const scenario = {...p06(), movements:[{kind:'mission',mission:1114}]};
  const entries = scenario.movements.map(spec => evaluateMovement(spec, scenario));
  const services = evaluate(scenario).services;
  const managed = managedMovementEntries(entries, [...services, ...services]);
  assert.equal(managed.length, 4);
  assert.equal(managed[0].key, 'did-1114');
  assert.equal(managed[0].service, null);
  assert.equal(editScenarioMovement(scenario, managed, 'missing'), scenario);
  assert.equal(editScenarioMovement(scenario, managed, 'did-1114', {kind:'mission',mission:999}), scenario);
});
