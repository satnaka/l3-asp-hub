import assert from 'node:assert/strict';
import test from 'node:test';
import {PLANS,STATIONS,evaluate,getPlanRestrictions} from '../../tests/fixtures/published-engine.js';
import {evaluateMovement} from './manualMovements.js';
import {createScenarioFromPlan} from '../../tests/fixtures/published-plan-copies.js';
import {movementPreview} from '../map/movementPreview.js';
import {saveScenarioRecord,duplicateScenarioRecord,normalizeSavedScenarios} from './scenarioLibrary.js';

const identity=route=>route.mission??[route.from,route.to,route.fromTrack].join(':');

test('each editable plan copy retains only the template’s supported selected movements',()=>{
  for(const plan of PLANS){
    const expected=evaluate({plan:plan.id}).services;
    const copy=createScenarioFromPlan(plan.id);
    assert.equal(copy.plan,null);
    assert.equal(copy.sourcePlan,plan.id);
    assert.equal(copy.includeSuggested,false);
    assert.equal(copy.emptyStart,true);
    const assessment=evaluate(copy);
    const entries=copy.movements.map(spec=>evaluateMovement(spec,copy,assessment));
    assert.ok(entries.every(entry=>entry.service),`ASP ${plan.id}: ${entries.filter(entry=>!entry.service).map(entry=>entry.reason).join('; ')}`);
    assert.deepEqual(entries.map(entry=>identity(entry.service)),expected.map(identity),`ASP ${plan.id}`);
    for(let i=0;i<entries.length;i++)assert.deepEqual(entries[i].service.waypoints,expected[i].waypoints,`ASP ${plan.id} movement ${i}`);
  }
});

test('copy edits never change the 23 references, their evaluated routes, or another copy',()=>{
  const references=JSON.stringify(PLANS);
  const original=PLANS.map(plan=>evaluate({plan:plan.id}));
  for(const plan of PLANS){
    const copy=createScenarioFromPlan(plan.id),independent=createScenarioFromPlan(plan.id);
    const untouched=structuredClone(independent);
    copy.failedPoints.push('P01');
    copy.ra.push(1);copy.tp.push(2);
    if(copy.blockedTracks.length)copy.blockedTracks[0].station='3K1';
    copy.blockedTracks.push({station:'3A1',track:1});
    if(copy.movements.length)copy.movements[0].kind='changed';
    copy.movements.push({kind:'mission',mission:1539});
    assert.deepEqual(independent,untouched,`ASP ${plan.id} copy independence`);
  }
  assert.equal(JSON.stringify(PLANS),references);
  assert.deepEqual(PLANS.map(plan=>evaluate({plan:plan.id})),original);
});

test('ASP 04 copies expose the entire existing gap as removable station-track selections',()=>{
  const copy=createScenarioFromPlan(4);
  assert.deepEqual(copy.blockedTracks,['3B2','3C2','3D3'].flatMap(station=>[1,2].map(track=>({station,track}))));
  copy.blockedTracks=copy.blockedTracks.filter(block=>block.station!=='3C2');
  const assessment=evaluate(copy);
  assert.equal(assessment.matches[0]?.plan,4,'the remaining endpoints still match ASP 04');
  assert.equal(assessment.serviceGap,undefined,'the removed middle restriction is not restored');
  assert.ok(!assessment.blockedPlatforms.some(block=>block.station==='3C2'));
  const unbounded={...copy,blockedTracks:[],failedPoints:['P06']};
  const movement={kind:'shuttle',from:'3C2',to:'3D3',track:1};
  assert.ok(evaluateMovement(movement,unbounded).service,'a failed point does not reapply the template gap to a copy');
  assert.equal(evaluateMovement(movement,{failedPoints:['P06']}).status,'candidate','a point failure alone does not create a station blockage');
  assert.ok(evaluate({plan:4}).serviceGap,'the source plan still models its complete gap');
});

test('ASP 22 failed points are explicit editable selections, while the source remains restricted',()=>{
  const copy=createScenarioFromPlan(22);
  assert.deepEqual(copy.failedPoints,['P31','P26']);
  assert.equal(evaluateMovement({kind:'mission',mission:1539},copy).status,'blocked');
  copy.failedPoints=[];
  assert.ok(evaluateMovement({kind:'mission',mission:1539},copy).service);
  assert.equal(evaluateMovement({kind:'mission',mission:1539},{plan:22}).status,'candidate','legacy plan metadata does not impose a failure');
});

test('ASP 23 copies begin with every station track blocked and allow those explicit limits to be removed',()=>{
  const copy=createScenarioFromPlan(23);
  assert.deepEqual(copy.blockedTracks,STATIONS.flatMap(station=>[1,2].map(track=>({station,track}))));
  assert.deepEqual(copy.movements,[]);
  assert.equal(evaluate(copy).status,'suspended');
  copy.blockedTracks=[];
  assert.ok(evaluateMovement({kind:'mission',mission:1539},copy).service);
  assert.equal(evaluate({plan:23}).status,'suspended');
});

test('ASP 14 copies preserve supported movements without inventing unknown equipment geography',()=>{
  const copy=createScenarioFromPlan(14);
  assert.deepEqual(copy.blockedTracks,[]);
  assert.deepEqual(copy.failedPoints,[]);
  assert.deepEqual(copy.ra,[]);
  assert.deepEqual(copy.tp,[]);
  assert.deepEqual(copy.movements,[{kind:'mission',mission:1563},{kind:'mission',mission:1585}]);
});

test('source provenance cannot erase explicit protections, unavailable routes, or an active document plan',()=>{
  const copy=createScenarioFromPlan(8);
  assert.equal(evaluateMovement({kind:'mission',mission:1533},{...copy,ra:[1]}).status,'blocked');
  assert.equal(evaluateMovement({kind:'mission',mission:1606},{...copy,tp:[17]}).status,'blocked');
  assert.equal(evaluateMovement({kind:'mission',mission:1606},{...copy,failedPoints:['P12']}).status,'blocked');
  assert.equal(evaluateMovement({kind:'mission',mission:1539},{...copy,plan:23}).status,'blocked');
  assert.equal(evaluateMovement({kind:'mission',mission:1542},createScenarioFromPlan(11)).status,'review');
  const expected=evaluate({failedPoints:['P06']});
  assert.deepEqual(evaluate({failedPoints:['P06'],sourcePlan:999}),expected);
  assert.throws(()=>createScenarioFromPlan(999),/documented ASP/);
  const limits=getPlanRestrictions(1);
  limits.blockedTracks[0].station='3K1';
  assert.deepEqual(getPlanRestrictions(1).blockedTracks,[{station:'3A1',track:2}]);
});

test('removing every copied movement keeps the diagram empty despite available suggestions',()=>{
  for(const id of [4,8,14,22]){
    const original=evaluate({plan:id});
    const copy={...createScenarioFromPlan(id),movements:[]};
    const assessment=evaluate(copy);
    assert.ok(assessment.services.length,`ASP ${id} has suggestions to suppress`);
    const preview=movementPreview(assessment,[],false,true);
    assert.deepEqual(preview.services,[],`ASP ${id} must not restore deleted movements`);
    assert.equal(preview.title,'New Scenario');
    assert.match(preview.movementContext,/No Train Movements/);
    assert.deepEqual(evaluate({plan:id}),original);
  }
});

test('saving and duplicating plan copies preserves provenance and isolates editable configuration',()=>{
  const references=JSON.stringify(PLANS),draft=createScenarioFromPlan(8);
  const saved=saveScenarioRecord([],{name:'Central Disruption',description:'From ASP 08',scenario:draft,now:1000,newId:'copy-a'});
  assert.equal(saved.entry.scenario.sourcePlan,8);
  assert.equal(saved.entry.scenario.plan,null);
  draft.blockedTracks[0].station='3K1';
  draft.movements.pop();
  assert.deepEqual(saved.entry.scenario,createScenarioFromPlan(8));
  const restored=normalizeSavedScenarios(JSON.parse(JSON.stringify(saved.items)),scenario=>scenario);
  const duplicate=duplicateScenarioRecord(restored,'copy-a',{now:2000,newId:'copy-b'});
  assert.equal(duplicate.entry.scenario.sourcePlan,8);
  assert.equal(duplicate.entry.scenario.plan,null);
  duplicate.entry.scenario.blockedTracks[0].track=2;
  duplicate.entry.scenario.movements[2].from='3E1';
  duplicate.entry.scenario.failedPoints.push('P31');
  assert.deepEqual(restored[0].scenario,createScenarioFromPlan(8));
  assert.deepEqual(saved.entry.scenario,createScenarioFromPlan(8));
  assert.equal(JSON.stringify(PLANS),references);
});
