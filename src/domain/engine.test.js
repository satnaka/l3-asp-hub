import test from 'node:test';
import assert from 'node:assert/strict';
import {AREAS,POINTS,STATIONS,PLANS,MISSIONS,PRESETS,evaluate} from '../../tests/fixtures/published-engine.js';

const preset=id=>PRESETS.find(p=>p.id===id).scenario;
const ids=s=>evaluate(s).services.map(r=>r.mission);
test('catalogue retains all records, distinct IDs, and source page or row',()=>{
  assert.equal(STATIONS.length,22);
  assert.equal(new Set(MISSIONS.map(m=>m.id)).size,167);
  assert.equal(MISSIONS.at(-1).row,167);
  assert.equal(PLANS.length,23);
  assert.ok(PLANS.every(p=>p.id+3===p.page&&p.appendix>=27));
  assert.equal(POINTS.length,29);
  assert.ok(!POINTS.some(p=>p.number===28||p.number===30));
  assert.equal(AREAS.ra.length,17);assert.equal(AREAS.tp.length,17);
});
test('independent protection zones preserve actual overlaps and interstation-only keys',()=>{
  assert.deepEqual(AREAS.ra[16].stations,['3J2','3K1']);
  assert.deepEqual(AREAS.tp[16].stations,['3K1']);
  assert.deepEqual(AREAS.tp[3].stations,[]);
  assert.deepEqual(POINTS.find(p=>p.id==='P09').ra,[7,8]);
  assert.ok(!ids({tp:[4]}).includes(1539));
});
test('normal, rear fault and western front fault distinguish their source rules',()=>{
  assert.deepEqual(ids({}),[1539]);
  assert.deepEqual(ids(preset('p03')),[1544]);assert.equal(evaluate(preset('p03')).matches[0].plan,3);
  assert.deepEqual(ids({failedPoints:['P02']}),[1537]);
  assert.deepEqual(ids(preset('p31')),[1536]);
  assert.ok(evaluate(preset('p31')).checks.some(s=>/passenger-service limit.*confirm/.test(s)));
});
test('protection removes both terminal crossovers independently',()=>{
  assert.deepEqual(ids(preset('p02')),[null,1544]);assert.deepEqual(ids(preset('dual')),[null,1543]);
  for(const keys of [{ra:[1,17]},{tp:[1,17]},{ra:[1],tp:[17]}])assert.deepEqual(ids({...keys,failedPoints:['P02','P31']}),[null,1589]);
  assert.deepEqual(ids({plan:22,ra:[1]}),[null,1543]);
  assert.deepEqual(ids({plan:21,ra:[1]}),[null,1589]);
});
test('the EPAF route and shuttle use separate turnback paths',()=>{
  const r=evaluate(preset('epaf'));
  assert.deepEqual(r.services[0].points,[]);
  assert.deepEqual(r.services[1].points,['P06','P05','P27','P22']);
  assert.deepEqual(r.services[1].eastPoints,['P27','P22']);
  assert.equal(r.services[1].row,79);
  assert.ok(r.blocked.find(b=>b.title==='DID 1543'));
});
test('two independent terminal failures can surface a workbook alternative',()=>{
  assert.deepEqual(ids({failedPoints:['P02','P31']}),[1538]);
  assert.equal(evaluate({failedPoints:['P31','P02']}).services[0].mission,1538);
});
test('additional restrictions filter each service, including straight passage',()=>{
  const e=preset('epaf');
  assert.deepEqual(ids({...e,failedPoints:[...e.failedPoints,'P27']}),[null]);
  assert.deepEqual(ids({...e,blockedTracks:[{station:'3B1',track:1}]}),[1589]);
  assert.deepEqual(ids({...e,ra:[1,4,17]}),[]);
  const through=evaluate({failedPoints:['P10']}).options.find(o=>o.mission===1539);
  assert.equal(through.status,'review');
});
test('all published scenarios and point selections return evaluated outcomes',()=>{
  for(const p of PLANS){
    const r=evaluate({plan:p.id});
    assert.equal(r.matches[0].plan,p.id);
    assert.ok(r.sources.length);assert.ok(r.status==='review'||r.status==='suspended'||r.services.length);
  }
  for(const point of POINTS){
    const r=evaluate({failedPoints:[point.id]});
    assert.ok(r.matches.length||r.options.length);
    assert.ok(r.services.every(s=>!s.points.includes(point.id)));
  }
  assert.equal(evaluate({plan:23,ra:[1]}).status,'suspended');
  assert.equal(evaluate({failedPoints:['P30']}).status,'review');
  assert.deepEqual(evaluate({plan:19}).services.map(s=>s.mission),[1569]);
});
test('repeated endpoint combinations retain the neighboring-station approaches',()=>{
  const options=evaluate({failedPoints:['P31']}).options;
  assert.equal(options.find(o=>o.mission===1593).status,'candidate');
  assert.equal(options.find(o=>o.mission===1596).status,'blocked');
  // 1561 reaches 3E3 PF1 then returns to the pair at 3E2, so even the
  // unused-direction 3E2 Track 1 segment must be screened.
  assert.equal(evaluate({tp:[9]}).options.find(o=>o.mission===1561).status,'blocked');
  assert.ok([1529,1530,1576,1613].every(id=>options.find(o=>o.mission===id)?.status==='review'));
  for(const id of [1611,1618])assert.equal(options.find(o=>o.mission===id).status,'blocked');
  for(const id of [1586,1615,1617])assert.equal(options.find(o=>o.mission===id).status,'candidate');
  assert.equal(options.find(o=>o.mission===1616).status,'blocked');
});
test('hard protection and station blockages outrank unresolved straight passage',()=>{
  assert.equal(evaluate({failedPoints:['P10'],tp:[4]}).options.find(o=>o.mission===1539).status,'blocked');
  assert.equal(evaluate({failedPoints:['P10'],blockedTracks:[{station:'3H1',track:1}]}).options.find(o=>o.mission===1539).status,'blocked');
});
test('equipment-specific geographic matches retain their qualification',()=>{
  const blockedTracks=['3F2','3G1'].flatMap(station=>[1,2].map(track=>({station,track})));
  const r=evaluate({blockedTracks});
  assert.ok(r.matches.find(m=>m.plan===17)?.reason.includes('equipment'));
  assert.ok(r.matches.some(m=>m.plan===16));
  assert.ok(!r.services.some(s=>s.spans.some(v=>v.start<1240&&1240<v.end)));
});
test('the schematic reversal beyond P27 is checked separately from its junction',()=>{
  assert.deepEqual(POINTS.find(p=>p.id==='P27').ra,[15]);
  const r=evaluate({...preset('epaf'),ra:[1,16,17]});
  assert.deepEqual(r.services.map(s=>s.mission),[null]);
  assert.match(r.blocked.find(b=>b.title==='DID 1589').reason,/RA16/);
});
test('ambiguous east-end signatures stay review-only; all screened loops cite both ends',async()=>{
  const {loops}=await import('./routes.js');
  for(const route of loops.values())assert.ok(route.geometrySources.every(Boolean));
  assert.deepEqual(loops.get(1568).westPoints,['P04','P03']);
  assert.deepEqual(loops.get(1569).eastPoints,['P23','P18']);
  assert.deepEqual(loops.get(1554).westPoints,['P08','P09','P07']);
  assert.equal(evaluate({failedPoints:['P09']}).options.find(o=>o.mission===1554).status,'blocked');
  assert.equal(evaluate({failedPoints:['P09']}).options.find(o=>o.mission===1539).status,'candidate');
});
test('ASP 22 keeps its discrepancy visible and cannot override added restrictions',()=>{
  const result=evaluate({plan:22});
  assert.equal(result.status,'candidate');
  assert.equal(result.aspModified,true);
  assert.ok(result.checks.some(note=>/3J2.*3K1 PF2/.test(note)));
  assert.deepEqual(ids({plan:22,failedPoints:['P29']}),[]);
  assert.deepEqual(ids({plan:22,blockedTracks:[{station:'3K1',track:2}]}),[]);
  assert.deepEqual(ids({plan:22,ra:[1,5,17]}),[]);
});
test('only candidate alternatives expose their exact screened service for preview',()=>{
  const r=evaluate(preset('epaf'));
  for(const o of r.options){
    if(o.status==='candidate'){
      assert.equal(o.service.mission,o.mission);
      assert.ok(o.service.spans.length);
    }else assert.ok(!('service' in o));
  }
  assert.equal(evaluate({plan:22}).options.find(o=>o.mission===1536).status,'candidate');
});
