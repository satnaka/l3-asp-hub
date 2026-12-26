import assert from 'node:assert/strict';
import test from 'node:test';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import { evaluate, STATIONS } from '../../tests/fixtures/published-engine.js';
import { evaluateMovement } from './manualMovements.js';
import { createScenarioFromPlan } from '../../tests/fixtures/published-plan-copies.js';

const did=mission=>({kind:'mission',mission});
const both=stations=>stations.flatMap(station=>[1,2].map(track=>({station,track})));
const range=(from,to)=>STATIONS.slice(STATIONS.indexOf(from),STATIONS.indexOf(to)+1);
const cases=[
  {name:'western terminal',blocks:both(['3A1','3A2','3B1']),allow:[1544,1594],block:[1533,1539]},
  {name:'western gap after the 3B2 turnback',blocks:both(['3C2','3D3']),allow:[1533,1557,1554],block:[1541,1539]},
  {name:'3D2 and 3E1',blocks:both(['3D2','3E1']),allow:[1541,1593,1594,1595,1596],block:[1539,1554]},
  {name:'central stations through 3E4',blocks:both(range('3D1','3E4')),allow:[1533,1616],block:[1554,1563]},
  {name:'3F2 and 3G1',blocks:both(['3F2','3G1']),allow:[1563,1586],block:[1539,1594]},
  {name:'3J1',blocks:both(['3J1']),allow:[1533,1563],block:[1539,1586]},
  {name:'3K1 PF1 only',blocks:[{station:'3K1',track:1}],allow:[1536,1593,1595],block:[1539,1594,1596]},
  {name:'both 3K1 platforms',blocks:both(['3K1']),allow:[1533,1573],block:[1539,1593,1594]},
];

function assertMissions(input,expected,label){
  const assessment=evaluate(input);
  for(const [status,missions] of [['candidate',expected.allow],['blocked',expected.block]]){
    for(const mission of missions){
      const entry=evaluateMovement(did(mission),input,assessment);
      assert.equal(entry.status,status,label+' DID '+mission+': '+entry.reason);
      if(status==='candidate')assert.equal(entry.service.mission,mission);
      else assert.equal(entry.service,null);
    }
  }
}

test('explicit missions follow western, central and eastern blocked platforms independently of matched ASP wording',()=>{
  for(const entry of cases){
    assertMissions({blockedTracks:entry.blocks,ra:[],tp:[]},entry,entry.name);
  }
  // These source matches contain documentary endpoint conflicts. Those remain
  // in the source assessment while the selected, traced mission can run.
  for(const [blocks,mission,plan] of [
    [both(['3C2','3D3']),1533,5],
    [both(['3D2','3E1']),1594,9],
    [both(range('3D1','3E4')),1533,12],
  ]){
    const input={blockedTracks:blocks},assessment=evaluate(input);
    assert.equal(assessment.matches[0].plan,plan);
    assert.ok(assessment.blocked.some(item=>item.title==='DID '+mission&&/ASP/.test(item.reason)));
    assert.equal(evaluateMovement(did(mission),input,assessment).status,'candidate');
  }
});

test('every plan working copy honors replacement station selections without restoring its former limits',()=>{
  const originals=JSON.stringify(PLANS);
  const sourceAssessments=PLANS.map(plan=>evaluate({plan:plan.id}));
  assert.equal(PLANS.length,23);
  for(const plan of PLANS){
    const copy=createScenarioFromPlan(plan.id),unchanged=structuredClone(copy);
    for(const entry of cases){
      // These are explicit edits to the copy, including clearing copied point
      // failures or the all-station blockage initially supplied by ASP 23.
      const edited={...copy,blockedTracks:structuredClone(entry.blocks),failedPoints:[],ra:[],tp:[]};
      assertMissions(edited,entry,'ASP '+plan.id+' copy / '+entry.name);
      assert.equal(edited.sourcePlan,plan.id);
      assert.equal(edited.plan,null);
    }
    assert.deepEqual(copy,unchanged,'Editing a derived scenario does not mutate its starting copy');
  }
  assert.equal(JSON.stringify(PLANS),originals);
  assert.deepEqual(PLANS.map(plan=>evaluate({plan:plan.id})),sourceAssessments);
});

test('overlapping RA, TP and failed points continue to restrict independently selected regional missions',()=>{
  const examples=[
    {mission:1533,blocks:both(['3C2','3D3']),clearKey:6,ra:5,tp:5,points:['P05','P06'],unrelated:'P10'},
    {mission:1594,blocks:both(['3D2','3E1']),clearKey:8,ra:9,tp:9,points:['P10','P31'],unrelated:'P05'},
    {mission:1586,blocks:both(['3F2','3G1']),clearKey:13,ra:15,tp:15,points:['P20','P29'],unrelated:'P10'},
    {mission:1616,blocks:both(range('3D1','3E4')),clearKey:10,ra:11,tp:11,points:['P16','P31'],unrelated:'P05'},
  ];
  for(const example of examples){
    const input={blockedTracks:example.blocks};
    assert.equal(evaluateMovement(did(example.mission),input).status,'candidate');
    for(const family of ['ra','tp']){
      const overlapping=evaluateMovement(did(example.mission),{...input,[family]:[example[family]]});
      assert.equal(overlapping.status,'blocked',example.mission+' '+family);
      assert.equal(overlapping.service,null);
      assert.ok(overlapping.reason.includes(family.toUpperCase()+example[family]));
      assert.equal(evaluateMovement(did(example.mission),{...input,[family]:[example.clearKey]}).status,'candidate',
        example.mission+' clears unrelated '+family.toUpperCase()+example.clearKey);
    }
    for(const point of example.points){
      const failed=evaluateMovement(did(example.mission),{...input,failedPoints:[point]});
      assert.equal(failed.status,'blocked',example.mission+' '+point);
      assert.equal(failed.service,null);
      assert.ok(failed.reason.includes(point));
    }
    assert.equal(evaluateMovement(did(example.mission),{...input,failedPoints:[example.unrelated]}).status,'candidate');
  }
  const straightPassage=evaluateMovement(did(1533),{blockedTracks:both(['3C2','3D3']),failedPoints:['P03']});
  assert.equal(straightPassage.status,'review');
  assert.match(straightPassage.reason,/P03.*straight-through/);
});

test('DID 1533 clears TP6 with every station blockage east of 3B2 but still respects its own western platforms',()=>{
  for(const station of STATIONS){
    const input={blockedTracks:both([station]),tp:[6]};
    const entry=evaluateMovement(did(1533),input);
    const inside=['3A1','3A2','3B1','3B2'].includes(station);
    assert.equal(entry.status,inside?'blocked':'candidate',station+': '+entry.reason);
    if(inside)assert.equal(entry.service,null);
    else assert.equal(entry.service.mission,1533);
  }
  for(const family of ['ra','tp']){
    assert.equal(evaluateMovement(did(1533),{blockedTracks:both(['3C2','3D3']),tp:[6],[family]:[5,6]}).status,'blocked');
  }
});
