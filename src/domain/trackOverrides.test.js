import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyScenario,evaluate,getEditableTrackBlocks,getPlanRestrictions,normalizePlanTrackOverrides,PRESETS,toggleTrackBlock} from '../../tests/fixtures/published-engine.js';
import {evaluateMovement} from './manualMovements.js';
import {createScenarioFromPlan} from '../../tests/fixtures/published-plan-copies.js';
import {normalizeSavedScenarios,saveScenarioRecord,scenarioSnapshot} from './scenarioLibrary.js';
import {buildScene} from '../map/geometry.js';

const start=()=>({...emptyScenario(),emptyStart:true,movements:[],failedPoints:['P06']});
const has=(blocks,station,track)=>blocks.some(block=>block.station===station&&block.track===track);
const section=getPlanRestrictions(4).blockedTracks;

test('untouched P05/P06 scenarios and the published ASP 04 retain their default gap',()=>{
  for(const input of [start(),{failedPoints:['P05']},PRESETS.find(p=>p.id==='p06').scenario,{plan:4}]){
    const baseline=evaluate(input);
    assert.deepEqual(evaluate({...input,planTrackOverrides:{}}),baseline);
    assert.deepEqual(evaluate({...input,planTrackOverrides:{4:'invalid'}}),baseline);
    assert.deepEqual(baseline.serviceGap,{from:'3B2',to:'3D3',tracks:[1,2],assumed:true});
  }
  assert.deepEqual(getEditableTrackBlocks(start()),section);
  assert.deepEqual(evaluate({plan:4,planTrackOverrides:{4:[]}}),evaluate({plan:4}));
});

test('the first inferred station click removes only that track and subsequent clicks reblock it',()=>{
  const original=start(),unchanged=structuredClone(original);
  const edited=toggleTrackBlock(original,'3C2',1);
  assert.deepEqual(original,unchanged);
  assert.equal(edited.planTrackOverrides[4].length,5);
  assert.deepEqual(edited.blockedTracks,[]);
  assert.ok(!has(getEditableTrackBlocks(edited),'3C2',1));
  assert.ok(has(getEditableTrackBlocks(edited),'3C2',2));
  const result=evaluate(edited);
  assert.equal(result.aspNumber,4);assert.equal(result.aspModified,true);
  assert.equal(result.serviceGap,undefined);
  assert.deepEqual(result.blockedPlatforms,getEditableTrackBlocks(edited));
  const restored=toggleTrackBlock(edited,'3C2',1);
  assert.deepEqual(getEditableTrackBlocks(restored),section);
  assert.equal(evaluate(restored).aspModified,false);
  assert.deepEqual(edited.failedPoints,['P06']);
  for(const view of ['compact','full']){
    const scene=buildScene(edited,result,view);
    assert.ok(!scene.outages.has('3C2-1'));
    assert.ok(scene.outages.has('3C2-2'));
    assert.ok(scene.outages.has('3B2-1'));assert.ok(scene.outages.has('3D3-1'));
  }
});

test('clearing all inferred blocks preserves an explicit empty override through save and reload',()=>{
  let scenario=start();
  for(const {station,track} of section)scenario=toggleTrackBlock(scenario,station,track);
  assert.deepEqual(scenario.planTrackOverrides,{4:[]});
  assert.deepEqual(getEditableTrackBlocks(scenario),[]);
  assert.equal(evaluate(scenario).serviceGap,undefined);
  const saved=saveScenarioRecord([],{name:'Modified P06',scenario,now:1000,newId:'edited'});
  const restored=normalizeSavedScenarios(JSON.parse(JSON.stringify(saved.items)),raw=>({...raw,planTrackOverrides:normalizePlanTrackOverrides(raw.planTrackOverrides)}))[0];
  assert.deepEqual(restored.scenario.planTrackOverrides,{4:[]});
  assert.deepEqual(getEditableTrackBlocks(restored.scenario),[]);
  assert.equal(scenarioSnapshot(restored.scenario),scenarioSnapshot(scenario));
  assert.notEqual(scenarioSnapshot(scenario),scenarioSnapshot(start()));
  assert.deepEqual(evaluate(restored.scenario),evaluate(scenario));
});

test('track overrides do not clear active areas, required failed points, source conflicts or unrelated blocks',()=>{
  let scenario={...start(),ra:[1],tp:[17],blockedTracks:[{station:'3E2',track:1}]};
  for(const {station,track} of section)scenario=toggleTrackBlock(scenario,station,track);
  assert.deepEqual(scenario.ra,[1]);assert.deepEqual(scenario.tp,[17]);
  assert.deepEqual(scenario.failedPoints,['P06']);
  assert.deepEqual(getEditableTrackBlocks(scenario),[{station:'3E2',track:1}]);
  for(const [spec,reason] of [
    [{kind:'shuttle',from:'3A1',to:'3A2',track:1},/RA1/],
    [{kind:'mission',mission:1554},/TP17/],
    [{kind:'mission',mission:1544},/P06/],
    [{kind:'shuttle',from:'3E1',to:'3E3',track:1},/3E2 Track 1/],
  ]){
    const entry=evaluateMovement(spec,scenario);
    assert.equal(entry.status,'blocked');assert.match(entry.reason,reason);
  }
  const liberated={...scenario,ra:[],tp:[],blockedTracks:[]};
  assert.ok(evaluateMovement({kind:'shuttle',from:'3C2',to:'3D3',track:1},liberated).service);
  const sourceIssue=evaluateMovement({kind:'mission',mission:1533},{...liberated,failedPoints:[],blockedTracks:section.filter(block=>block.station!=='3C2')});
  assert.equal(sourceIssue.status,'blocked');
  assert.ok(evaluate(liberated).blocked.some(item=>item.title==='DID 1533'&&/ASP 04/.test(item.reason)));
});

test('overrides apply only to the matching inferred ASP, and source copies still toggle raw selections',()=>{
  const override=toggleTrackBlock(start(),'3C2',1).planTrackOverrides;
  const unrelated={...emptyScenario(),failedPoints:['P03'],planTrackOverrides:override};
  assert.deepEqual(getEditableTrackBlocks(unrelated),[]);
  assert.deepEqual(evaluate(unrelated),evaluate({...emptyScenario(),failedPoints:['P03']}));
  const outside=toggleTrackBlock(start(),'3K1',2);
  assert.equal(outside.planTrackOverrides,undefined);
  assert.ok(has(getEditableTrackBlocks(outside),'3K1',2));
  assert.equal(getEditableTrackBlocks(outside).length,7);
  const copy=createScenarioFromPlan(4);
  const edited=toggleTrackBlock(copy,'3C2',1);
  assert.equal(edited.sourcePlan,4);assert.equal(edited.planTrackOverrides,undefined);
  assert.equal(edited.blockedTracks.length,5);assert.deepEqual(getEditableTrackBlocks(edited),edited.blockedTracks);
  assert.deepEqual(getEditableTrackBlocks({ra:[1],tp:[1]}),[],'protection outages are not platform block controls');
});

test('normalization keeps valid scoped limits canonical and cannot turn malformed data into an all-clear override',()=>{
  for(const value of [null,[],{}, {4:'bad'}, {4:[null]}, {4:[{station:'3A1',track:1}]}, {8:[]}])assert.deepEqual(normalizePlanTrackOverrides(value),{});
  const raw={4:[{station:'3D3',track:2},{station:'3C2',track:1},{station:'3D3',track:2}],8:[]};
  const cleaned=normalizePlanTrackOverrides(raw);
  assert.deepEqual(cleaned,{4:[{station:'3C2',track:1},{station:'3D3',track:2}]});
  cleaned[4][0].station='3A1';
  assert.equal(raw[4][1].station,'3C2');
  assert.deepEqual(normalizePlanTrackOverrides({4:[]}),{4:[]});
});

test('endpoint-only inference preserves every other effective platform when a click changes the matching ASP',()=>{
  const outside={station:'3J2',track:1};
  const initial={...emptyScenario(),blockedTracks:[...section.filter(block=>block.station!=='3C2'),outside]};
  assert.equal(evaluate(initial).matches[0].plan,4);
  assert.equal(getEditableTrackBlocks(initial).length,7);
  for(const first of ['3B2','3C2']){
    let edited=toggleTrackBlock(initial,first,1);
    assert.deepEqual(getEditableTrackBlocks(edited).filter(block=>block.station!==outside.station),
      section.filter(block=>block.station!==first||block.track!==1));
    assert.ok(has(edited.blockedTracks,'3C2',2));
    assert.ok(has(edited.blockedTracks,outside.station,outside.track));
    assert.equal(edited.sourcePlan,undefined);
    if(first==='3C2'){
      assert.equal(evaluate(edited).matches[0].plan,4);
      edited=toggleTrackBlock(edited,'3B2',1);
      assert.deepEqual(getEditableTrackBlocks(edited).filter(block=>block.station!==outside.station),
        section.filter(block=>!(block.track===1&&['3B2','3C2'].includes(block.station))));
    }
    assert.notEqual(evaluate(edited).matches[0]?.plan,4);
    for(const block of [...getEditableTrackBlocks(edited)].filter(block=>block.station!==outside.station)){
      edited=toggleTrackBlock(edited,block.station,block.track);
    }
    assert.deepEqual(getEditableTrackBlocks(edited),[outside]);
    assert.deepEqual(edited.planTrackOverrides,{4:[]});
    assert.equal(evaluate(edited).serviceGap,undefined);
    // Recreating only the endpoint blocks must not revive either 3C2 track.
    for(const block of section.filter(block=>block.station!=='3C2'))edited=toggleTrackBlock(edited,block.station,block.track);
    assert.equal(evaluate(edited).matches[0].plan,4);
    assert.ok(!has(getEditableTrackBlocks(edited),'3C2',1));
    assert.ok(!has(getEditableTrackBlocks(edited),'3C2',2));
  }
  assert.equal(initial.blockedTracks.length,5);
  assert.equal(initial.planTrackOverrides,undefined);
});
