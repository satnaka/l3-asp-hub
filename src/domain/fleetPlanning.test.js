import test from 'node:test';
import assert from 'node:assert/strict';
import {loops, shuttle} from './routes.js';
import {STATIONS} from './network.js';
import {
  assignmentScope, fleetProfile, headwaySeconds, initialPlanner, moveFleetTrain, planFleet, secondsInput,
} from '../map/fleetPlanning.js';

const west = loops.get(1533);
const east = loops.get(1594);
const split = [west, east];

test('Fleet is initially hidden, with 6 and 3 minute headways for separate 20 and 40 train templates', () => {
  const initial = initialPlanner();
  assert.equal(initial.enabled, false);
  assert.equal(initial.period,'offPeak');
  assert.deepEqual(initial.profiles.offPeak.trains.slice(0,2).map(t => STATIONS[t.position]), ['3A1','3B1']);
  for (const [period,size,target] of [['weekend',20,360],['offPeak',20,360],['peak',40,180]]) {
    const profile = initial.profiles[period];
    assert.equal(new Set(profile.trains.map(t => t.track + '/' + t.position)).size, size);
    for (const track of [1,2]) assert.equal(profile.trains.filter(t => t.track===track).length, size/2);
    const {sectors:[normal],review} = planFleet(profile,[loops.get(1539)]);
    assert.equal(normal.target, target);
    assert.deepEqual(normal.turnbacks,[120,120]);
    assert.deepEqual(normal.ends.map(e=>e.seconds),[120+40+60,120+60+30]);
    assert.deepEqual(normal.design,[56.79,56.74]);
    assert.equal(normal.cycle,7051.8);
    assert.equal(normal.provisional,false);
    assert.equal(normal.gap,7051.8/size);
    assert.equal(normal.required,size);
    assert.equal(normal.balance,0);
    assert.deepEqual(review, []);
  }
});

test('Quick comparisons use the normal service fleet without consulting marker positions',()=>{
  const {offPeak,weekend,peak}=initialPlanner().profiles;
  const quick=(profile,services)=>planFleet(profile,services,[],[],{},false);
  offPeak.headwayMinutes='5';
  offPeak.trains[0].excluded=true;
  assert.equal(weekend.headwayMinutes,'6');
  assert.equal(weekend.trains[0].excluded,undefined);
  const normal=[loops.get(1539)];
  assert.deepEqual(quick(offPeak,normal).totals,{required:24,balance:-4,provisional:false});
  assert.deepEqual(quick(weekend,normal).totals,{required:20,balance:0,provisional:false});
  assert.deepEqual(quick({...peak,headwayMinutes:'4'},normal).totals,{required:30,balance:10,provisional:false});
  assert.deepEqual(quick(peak,split).totals,{required:29,balance:11,provisional:true});
  assert.deepEqual(quick(weekend,split).totals,{required:15,balance:5,provisional:true});
  const edited=quick({...offPeak,headwayMinutes:'4.5'},split);
  assert.deepEqual(edited.sectors.map(s=>s.required),[6,14]);
  assert.deepEqual(edited.totals,{required:20,balance:0,provisional:true});
  assert.ok(edited.sectors.every(s=>s.available===null&&s.balance===null&&s.gap===null));
});

test('Minute inputs accept decimal commas and reject invalid values without stale estimates',()=>{
  for(const value of ['3.5','3,5'])assert.equal(headwaySeconds(value),210);
  assert.equal(headwaySeconds('4.25'),255);
  for(const bad of ['','0','-1','abc','3e2','3.2.1','.001','1441']){
    assert.equal(headwaySeconds(bad),null);
    assert.equal(planFleet({...fleetProfile(20),headwayMinutes:bad},split,[],[],{},false).totals,null);
  }
});

test('Quick totals require all routes and allow separate targets and full cycles',()=>{
  const profile=fleetProfile(20);
  const quick=services=>planFleet(profile,services,[],[],{},false);
  assert.equal(quick([]).totals,null);
  assert.equal(quick([west,loops.get(1596)]).totals,null);
  const [a,b]=quick(split).sectors;
  profile.overrides[a.key]={cycle:'1620',headwayMinutes:'3'};
  profile.overrides[b.key]={cycle:'3600'};
  assert.deepEqual(quick(split).totals,{required:19,balance:1,provisional:false});
  profile.overrides[b.key].cycle='1';
  assert.equal(quick(split).totals,null);
});

test('Split ASP counts one known cross-platform turnback per sector and rounds up separately', () => {
  const profile = fleetProfile(20);
  const {sectors,review} = planFleet(profile,split);
  assert.deepEqual(sectors.map(s => [s.base,s.departures,s.cycle,s.required,s.provisional]), [
    [1224,7,1479,5,true], [3192,25,3527,10,true],
  ]);
  const accounted = [...review,...sectors.flatMap(s => s.trainIds)];
  assert.deepEqual(accounted.sort(), profile.trains.map(t => t.id).sort());
  for (const s of sectors) assert.equal(s.balance, s.available-s.required);
  const peak = planFleet(fleetProfile(40),split);
  assert.deepEqual(peak.sectors.map(s => s.required), [9,20]);
});

test('Single-track shuttles and loops bypassing one terminal platform do not assume a platform change there',()=>{
  for(const [route,turns] of [[west,[120,null]],[east,[null,120]],[loops.get(1537),[null,120]],
    [loops.get(1536),[120,null]],[shuttle('3A1','3K1',1),[null,null]]]){
    assert.deepEqual(planFleet(fleetProfile(20),[route]).sectors[0].turnbacks,turns);
  }
});

test('Dwell at both terminal platforms is applied once, respects limits and can be edited independently',()=>{
  const profile={...fleetProfile(20),allowance:'0'};
  const normal=[loops.get(1539)];
  const [full]=planFleet(profile,normal).sectors;
  assert.equal(full.provisional,false);
  profile.overrides[full.key]={'3A1-1':'50','3A1-2':'65','3K1-1':'70','3K1-2':'40'};
  assert.equal(planFleet(profile,normal).sectors[0].cycle,7051.8+35);
  profile.overrides[full.key]['3K1-1']='39';
  assert.equal(planFleet(profile,normal).sectors[0].cycle,null);
});

test('Design times already include intermediate and terminal dwell. Only changed dwell is added',()=>{
  const normal=[loops.get(1539)];
  const profile=fleetProfile(20);
  const trip={includeDwell:true,profile:'custom',custom:{'3A2':45}};
  const [full]=planFleet(profile,normal,[],[],trip).sectors;
  assert.equal(full.cycle,7081.8);
  profile.overrides[full.key]={'3K1-1':'75','3A1-1':'30'};
  assert.equal(planFleet(profile,normal,[],[],trip).sectors[0].cycle,7086.8);
  profile.overrides[full.key]={allowance:'148'};
  assert.equal(planFleet(profile,normal).sectors[0].required,20);
  profile.overrides[full.key]={allowance:'149'};
  assert.equal(planFleet(profile,normal).sectors[0].required,21);
});

test('Recovery is counted once, per-sector inputs override common ones and a full cycle replaces all', () => {
  const profile = {...fleetProfile(20),allowance:'120'};
  const [a,b] = planFleet(profile,split).sectors;
  assert.deepEqual([a.cycle,a.required,a.provisional], [1599,5,true]);
  assert.deepEqual([b.cycle,b.required,b.provisional], [3647,11,true]);
  profile.overrides[a.key] = {allowance:'56','3B2':'120',headwayMinutes:'3'};
  const [c,d] = planFleet(profile,split).sectors;
  assert.equal(c.provisional,false);
  assert.deepEqual([c.cycle,c.required,c.target], [1655,10,180]);
  assert.deepEqual([d.cycle,d.required,d.target], [3647,11,360]);
  profile.overrides[a.key].cycle = '1621';
  const [e] = planFleet(profile,split).sectors;
  assert.deepEqual([e.cycle,e.required], [1621,10]);
  assert.equal(e.gap,1621/e.available);
  profile.overrides[a.key].cycle='1';
  assert.equal(planFleet(profile,split).sectors[0].required,null);
});

test('Changing an intermediate dwell affects both legs and leaves the other sector unchanged', () => {
  const custom = {includeDwell:true,profile:'custom',custom:{'3A2':45,'3B2':60}};
  const {sectors:[a,b]} = planFleet(fleetProfile(20),split,[],[],custom);
  // The 3A2 stop adds 15 seconds on each leg. Terminal dwell is handled separately.
  assert.equal(a.base,1224+30);
  assert.equal(b.base,3192);
});

test('Incomplete paths need a full cycle, even with terminal time supplied', () => {
  const profile = {...fleetProfile(20),allowance:'180'};
  const services = [loops.get(1596)];
  const [a] = planFleet(profile,services).sectors;
  assert.equal(a.partial,true);
  assert.deepEqual([a.cycle,a.required,a.balance,a.gap], [null,null,null,null]);
  profile.overrides[a.key] = {cycle:'3600'};
  assert.equal(planFleet(profile,services).sectors[0].required,10);
});

test('Malformed inputs cannot produce a fleet requirement or a balance', () => {
  for (const bad of ['', '0', '-1', '1.5', '3e2', 'abc', '86401']) {
    assert.equal(secondsInput(bad),null);
  }
  for (const bad of ['', '0', '-1', '3e2', 'abc', '1441']) {
    const [s] = planFleet({...fleetProfile(20),headwayMinutes:bad},[west]).sectors;
    assert.deepEqual([s.required,s.balance],[null,null]);
  }
  for (const allowance of ['-1','1.5','oops']) {
    assert.equal(planFleet({...fleetProfile(20),allowance},[west]).sectors[0].cycle,null);
  }
  const [zero] = planFleet({...fleetProfile(20),allowance:'0'},[west]).sectors;
  assert.equal(zero.provisional,true);
  assert.equal(zero.cycle,zero.base+220+7*5);
});

test('Changing tracks swaps occupied positions and a subsequent drag recalculates availability', () => {
  const profile = fleetProfile(20);
  const [first] = profile.trains;
  const other = profile.trains.find(t => t.track===2 && t.position===21);
  const swapped = moveFleetTrain(profile,first.id,other.track,other.position);
  assert.equal(first.position,0);
  assert.equal(other.position,21);
  assert.deepEqual(swapped.trains.filter(t => [first.id,other.id].includes(t.id)).map(t => [t.track,t.position]),
    [[2,21],[1,0]]);
  const moved = moveFleetTrain(swapped,first.id,1,1.453);
  assert.equal(moved.trains[0].position,1.45);
  const before = planFleet(profile,split).sectors;
  const after = planFleet(moved,split).sectors;
  assert.deepEqual(after.map(s => s.balance), [before[0].balance+1,before[1].balance-1]);
  for (const [track,position] of [[3,0],[1,-1],[2,22],[1,NaN]]) {
    assert.equal(moveFleetTrain(moved,first.id,track,position),moved);
  }
});

test('Exclusions stay separate from available trains, including on empty sectors', () => {
  const profile = fleetProfile(20);
  const services = [shuttle('3A1','3A2',1)];
  const [first] = profile.trains;
  first.excluded = true;
  const {excluded,sectors:[s],review} = planFleet(profile,services);
  assert.deepEqual(excluded,[first.id]);
  assert.equal(review.length,20);
  assert.deepEqual([s.available,s.gap,s.balance], [0,null,-s.required]);
});

test('A shared platform needs one explicit assignment, which expires on changed eligibility or movement', () => {
  const id = '01';
  const services = [west,loops.get(1544)];
  const profile = moveFleetTrain(fleetProfile(20),id,2,STATIONS.indexOf('3B2'));
  const before = planFleet(profile,services);
  assert.ok(before.ambiguous.includes(id));
  const key = before.sectors[0].key;
  profile.trains[0].assignment = {key,scope:assignmentScope(before.eligibleById[id])};
  const assigned = planFleet(profile,[...services].reverse());
  assert.ok(!assigned.review.includes(id));
  assert.deepEqual(assigned.sectors.filter(s => s.trainIds.includes(id)).map(s => s.key),[key]);
  const changed = planFleet(profile,[...services,shuttle('3B2','3C2',2)]);
  assert.ok(changed.ambiguous.includes(id));
  assert.ok(!changed.sectors.some(s => s.trainIds.includes(id)));
  const moved = moveFleetTrain(profile,id,1,1.5);
  assert.ok(!moved.trains[0].assignment);
});
