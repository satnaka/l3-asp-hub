import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, emptyScenario } from '../../tests/fixtures/published-engine.js';

const both3D1=[1,2].map(track=>({station:'3D1',track}));
const dids=result=>result.services.filter(s=>s.mission).map(s=>s.mission);
const west=result=>result.services.find(s=>s.mission===1533);

const shuttleIds=r=>r.services.filter(s=>s.kind==='shuttle').map(s=>s.id);
const publishedShuttles=['sh-3D2-3E3-1','sh-3D2-3E2-2'];

test('P08 models the ASP 08 service pattern without adding closures or protections',()=>{
  const scenario={...emptyScenario(),failedPoints:['P08']};
  const r=evaluate(scenario);
  assert.deepEqual(dids(r),[1533,1606]);
  assert.deepEqual(shuttleIds(r),publishedShuttles);
  assert.ok(r.services.filter(s=>s.kind==='shuttle').every(s=>s.mission===null));
  assert.equal(r.aspNumber,8);
  assert.equal(r.aspModified,true);
  assert.equal(r.p08PlanningVariant,true);
  assert.match(r.matches[0].reason,/comparison/);
  assert.deepEqual(r.blockedPlatforms,[]);
  assert.match(r.summary,/Published ASP 08 assumes both tracks at 3D1 are blocked/);
  assert.deepEqual(west(r).points,['P02','P01','P05','P06']);
  assert.equal(west(r).row,23);
  assert.ok(west(r).waypoints.every(v=>v.x<400));
  assert.equal(r.options.find(o=>o.mission===1533).service.trainMovementNote,west(r).trainMovementNote);
  assert.deepEqual(scenario,{...emptyScenario(),failedPoints:['P08']});
  for(const track of [1,2]){
    const blockedTracks=[{station:'3D1',track}];
    const half=evaluate({failedPoints:['P08'],blockedTracks});
    assert.equal(half.p08PlanningVariant,true);
    assert.deepEqual(half.blockedPlatforms,blockedTracks);
  }
});

test('screening P08 protection removes 3D2 shuttles and shows separate western and eastern candidates',()=>{
  for(const keys of [{ra:[8]},{tp:[8]},{ra:[7,8],tp:[7,8]}]){
    const r=evaluate({failedPoints:['P08'],...keys});
    assert.equal(r.aspModified,true);
    assert.deepEqual(shuttleIds(r),[]);
    assert.ok(r.blocked.some(b=>b.title.endsWith('Track 1')&&/RA8|TP8/.test(b.reason)));
    assert.ok(r.blocked.some(b=>b.title.endsWith('Track 2')&&/RA8|TP8/.test(b.reason)));
    assert.equal(r.services.length,2);
    const [west,east]=r.services;
    assert.equal(west.mission,1533);
    assert.ok(east.spans.every(e=>west.spans.every(w=>w.end<e.start)));
  }
  const protectedScenario={failedPoints:['P08'],ra:[7,8],tp:[7,8]};
  // 1594 now clears RA8 at its Track 2 signal and ranks ahead of 1596.
  assert.deepEqual(dids(evaluate(protectedScenario)),[1533,1594]);
  assert.deepEqual(dids(evaluate({...protectedScenario,ra:[1,7,8]})),[1594]);
  assert.deepEqual(shuttleIds(evaluate({failedPoints:['P08'],ra:[7],tp:[7]})),publishedShuttles);
});

test('a surviving shuttle retains the published eastern turnback',()=>{
  for(const track of [1,2]){
    const r=evaluate({failedPoints:['P08'],blockedTracks:[{station:'3D2',track}]});
    assert.deepEqual(dids(r),[1533,1606]);
    assert.deepEqual(shuttleIds(r),[publishedShuttles[track===1?1:0]]);
  }
});

test('extending Track 2 to 3E3 is an isolated proposal, screened on its own complete footprint',()=>{
  for(const s of [{failedPoints:['P08']},{plan:8}]){
    const r=evaluate(s);
    assert.deepEqual(shuttleIds(r),publishedShuttles);
    assert.equal(r.shuttleProposal.service.id,'sh-3D2-3E3-2');
    assert.equal(r.shuttleProposal.service.mission,null);
    assert.equal(r.shuttleProposal.status,'candidate');
    assert.match(r.shuttleProposal.reason,/3E3 PF2.*DID 1606.*require confirmation/);
  }
  for(const [extra,status,reason] of [
    [{ra:[8]},'blocked',/RA8/],[{tp:[9]},'blocked',/TP9/],
    [{blockedTracks:[{station:'3E3',track:2}]},'blocked',/3E3 Track 2/],
    [{failedPoints:['P10']},'review',/P10/],
  ]){
    const r=evaluate({plan:8,...extra});
    assert.equal(r.shuttleProposal.status,status);
    assert.match(r.shuttleProposal.reason,reason);
    assert.ok(!r.services.some(s=>s.id===r.shuttleProposal.service.id));
  }
});

test('explicit and inferred ASP 08 show the 3B2 train movement separately from disputed passenger-service wording',()=>{
  for(const failedPoints of [[],['P08']])for(const scenario of [{plan:8,failedPoints},{blockedTracks:both3D1,failedPoints}]){
    const r=evaluate(scenario);
    assert.equal(r.matches[0].plan,8);
    assert.equal(r.aspNumber,8);
    assert.equal(r.aspModified,false);
    assert.deepEqual(dids(r),[1533,1606]);
    assert.equal(r.services.filter(s=>s.kind==='shuttle').length,2);
    assert.match(r.summary,/The train turns back at 3B2 via P05 → P06/);
    assert.equal(west(r).trainMovementNote,'The train turns back at 3B2 via P05 → P06.');
    assert.ok(r.checks.some(c=>/p\. 11.*Traffic Controller.*row 23.*3B2.*29.*3B1/.test(c)));
    assert.ok(r.sources.includes('Mission list · Sheet1 row 23 · DID 1533'));
    assert.equal(r.options.find(o=>o.mission===1533).status,'candidate');
    assert.equal(r.blocked.some(b=>b.title==='DID 1533'),false);
  }
});

test('the ASP 08 train movement is excluded by a required point, active area, or blocked platform',()=>{
  for(const extra of [{failedPoints:['P08','P05']},{failedPoints:['P06']},{ra:[1]},{tp:[5]},
    {blockedTracks:[{station:'3B2',track:1}]}]){
    const r=evaluate({plan:8,...extra});
    assert.equal(r.aspModified,true);
    assert.equal(west(r),undefined);
    assert.ok(r.blocked.find(b=>b.title==='DID 1533'));
    assert.equal(r.options.find(o=>o.mission===1533)?.service,undefined);
    assert.equal(r.services.some(s=>s.trainMovementNote),false);
  }
  const inferred=evaluate({failedPoints:['P08'],blockedTracks:both3D1,ra:[1]});
  assert.equal(inferred.matches[0].plan,8);
  assert.equal(west(inferred),undefined);
  assert.ok(inferred.blocked.find(b=>b.title==='DID 1533').reason.includes('RA1'));
});

test('P08 train movement annotation and independent pairing do not leak into other plans or incidents',()=>{
  for(const s of [{plan:4},{plan:5},{plan:12}]){
    const r=evaluate(s);
    assert.equal(west(r),undefined);
    assert.ok(r.blocked.find(b=>b.title==='DID 1533'));
  }
  assert.equal(west(evaluate({plan:7})).trainMovementNote,undefined);
  for(const s of [{ra:[8]},{tp:[8]},{failedPoints:['P07']},{failedPoints:['P08','P09']}]){
    const r=evaluate(s);
    assert.equal(r.shuttleProposal,undefined);
    assert.equal(r.services.some(service=>service.trainMovementNote),false);
  }
});

test('diagram metadata distinguishes published, modified and unassigned patterns',()=>{
  assert.equal(evaluate({}).aspNumber,null);
  assert.equal(evaluate({failedPoints:['P07']}).aspNumber,null);
  for(const [s,number,modified] of [[{plan:23},23,false],[{plan:4},4,false],
    [{failedPoints:['P03']},3,false],[{ra:[1],tp:[1],failedPoints:['P02']},2,true],
    [{ra:[17]},21,true],[{failedPoints:['P02','P31']},1,true]]){
    const r=evaluate(s);
    assert.deepEqual([r.aspNumber,r.aspModified],[number,modified]);
  }
});
