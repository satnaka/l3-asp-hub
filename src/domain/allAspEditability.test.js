import assert from 'node:assert/strict';
import test from 'node:test';
import {PLANS,evaluate,getPlanRestrictions,getEditableTrackBlocks,toggleTrackBlock} from '../../tests/fixtures/published-engine.js';
import {createScenarioFromPlan} from '../../tests/fixtures/published-plan-copies.js';
import {evaluateMovement} from './manualMovements.js';
import {saveScenarioRecord,normalizeSavedScenarios} from './scenarioLibrary.js';
import {movementPreview} from '../map/movementPreview.js';
import {buildScene,stationBadges} from '../map/geometry.js';

const key=block=>block.station+'-'+block.track;
const keys=blocks=>new Set(blocks.map(key));
const samePlatform=(a,b)=>a.station===b.station&&a.track===b.track;
const displayed=scenario=>{
  const assessment=evaluate(scenario);
  return movementPreview(assessment,scenario.movements.map(spec=>evaluateMovement(spec,scenario,assessment)),
    scenario.includeSuggested,scenario.emptyStart,scenario.sourcePlan);
};

function assertDiagramBlocks(scenario,expected,label){
  const result=displayed(scenario);
  for(const view of ['compact','full']){
    const scene=buildScene(scenario,result,view,532,true);
    const visibleExpected=new Set(expected.filter(block=>scene.stations.includes(block.station)).map(key));
    assert.deepEqual(scene.outages,visibleExpected,label+' '+view+' outages');
    for(const station of scene.stations)for(const badge of stationBadges(station)){
      const shouldAlert=badge.tracks.some(track=>visibleExpected.has(station+'-'+track));
      const hasAlert=scene.alerts.some(alert=>alert.kind==='platform'&&alert.station===station&&
        alert.track===(badge.tracks.length===1?badge.tracks[0]:null));
      assert.equal(hasAlert,shouldAlert,label+' '+view+' '+station+' '+badge.tracks.join('/'));
    }
  }
}

test('the editability audit covers all 23 documented ASPs',()=>{
  assert.deepEqual(PLANS.map(plan=>plan.id),Array.from({length:23},(_,index)=>index+1));
});

for(const plan of PLANS){
  test(`ASP ${String(plan.id).padStart(2,'0')} copy supports independent station-track editing without changing its reference`,()=>{
    const reference=structuredClone(plan);
    const originalAssessment=evaluate({plan:plan.id});
    const originalLimits=getPlanRestrictions(plan.id);
    const base=createScenarioFromPlan(plan.id);
    const before=structuredClone(base);
    const independent=createScenarioFromPlan(plan.id);
    assert.deepEqual(keys(getEditableTrackBlocks(base)),keys(base.blockedTracks));
    assertDiagramBlocks(base,base.blockedTracks,'initial');

    // Exercise every supplied platform restriction, independently from its mate.
    for(const block of base.blockedTracks){
      const removed=toggleTrackBlock(base,block.station,block.track);
      const expected=base.blockedTracks.filter(other=>!samePlatform(other,block));
      assert.deepEqual(keys(getEditableTrackBlocks(removed)),keys(expected),key(block)+' removed');
      assertDiagramBlocks(removed,expected,key(block)+' removed');
      const restored=toggleTrackBlock(removed,block.station,block.track);
      assert.deepEqual(keys(getEditableTrackBlocks(restored)),keys(base.blockedTracks),key(block)+' restored');
      assertDiagramBlocks(restored,base.blockedTracks,key(block)+' restored');
    }

    // Clearing the last restriction must not restore a matched document extent.
    let cleared=base;
    for(const block of base.blockedTracks)cleared=toggleTrackBlock(cleared,block.station,block.track);
    assert.deepEqual(getEditableTrackBlocks(cleared),[]);
    assert.notEqual(evaluate(cleared).status,'suspended');
    assertDiagramBlocks(cleared,[],'all station tracks reopened');
    const added=toggleTrackBlock(cleared,'3C2',1);
    assert.deepEqual(getEditableTrackBlocks(added),[{station:'3C2',track:1}]);
    assertDiagramBlocks(added,[{station:'3C2',track:1}],'new restriction');
    assertDiagramBlocks(toggleTrackBlock(added,'3C2',1),[],'new restriction removed');

    const saved=saveScenarioRecord([],{name:'ASP '+plan.id+' Exercise',scenario:added,now:1000,newId:'asp-'+plan.id});
    const loaded=normalizeSavedScenarios(JSON.parse(JSON.stringify(saved.items)),scenario=>scenario)[0].scenario;
    assert.deepEqual(loaded,added);
    assertDiagramBlocks(loaded,[{station:'3C2',track:1}],'saved and reloaded');
    assert.deepEqual(base,before,'toggle operations do not mutate the starting copy');
    assert.deepEqual(independent,before,'another copy stays independent');
    assert.deepEqual(plan,reference,'source catalogue remains unchanged');
    assert.deepEqual(getPlanRestrictions(plan.id),originalLimits,'source restrictions remain unchanged');
    assert.deepEqual(evaluate({plan:plan.id}),originalAssessment,'source result remains unchanged');
  });
}
