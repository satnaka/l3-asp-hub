import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import { evaluate, missionForPlan } from '../../tests/fixtures/published-engine.js';
import { evaluateMovement } from './manualMovements.js';
import { missionClarifications, missionDescription } from './missionClarifications.js';
import { stationX } from './network.js';
import { buildScene, railY, routePose } from '../map/geometry.js';

const did = {kind:'mission', mission:1616};

test('confirmed DIDs 1586, 1590, 1597, 1599, 1611, 1615, 1617 and 1618 follow their complete loops in both diagram and GIF layouts',()=>{
  const cases=[
    {id:1586,from:'3J1',track:1,points:['P29','P24','P20','P25'],returnPoint:'P20',row:76,ra:15},
    {id:1590,from:'3E2',track:1,to:'3G2',points:['P23','P18','P10','P11'],returnPoint:'P10',row:80,ra:9,eastRa:13,blockStation:'3F1'},
    {id:1597,from:'3E3',track:2,to:'3G1',points:['P12','P13','P23','P18'],row:87,ra:10,eastRa:13,blockStation:'3F1'},
    {id:1599,from:'3E3',track:2,to:'3J1',points:['P12','P13','P27','P22'],row:89,ra:10,eastRa:15,blockStation:'3F1'},
    {id:1611,from:'3F1',track:1,points:['P31','P26','P14','P15'],returnPoint:'P14',row:100,ra:11},
    {id:1615,from:'3F1',track:2,points:['P16','P17','P29','P24'],row:104,ra:11},
    {id:1617,from:'3J1',track:1,points:['P29','P24','P20','P25'],returnPoint:'P20',row:106,ra:15},
    {id:1618,from:'3J1',track:1,points:['P31','P26','P20','P25'],returnPoint:'P20',row:107,ra:15},
  ];
  for(const c of cases){
    const to=c.to??'3K1',eastRa=c.eastRa??17;
    const spec={kind:'mission',mission:c.id};
    const entry=evaluateMovement(spec),service=entry.service;
    assert.equal(entry.status,'candidate');
    assert.equal(service.label,c.from+' PF'+c.track+' ↔ '+to+' PF2');
    assert.deepEqual(service.waypoints[0],{station:c.from,x:stationX(c.from,c.track),track:c.track});
    assert.deepEqual(service.waypoints.at(-1),service.waypoints[0]);
    assert.deepEqual(service.waypoints.filter(p=>p.point).map(p=>p.point),c.points);
    const far=service.waypoints.findIndex(p=>p.station===to&&p.track===2);
    assert.ok(far>0);
    if(c.returnPoint){
      const home=service.waypoints.findIndex((p,i)=>i>far&&p.station===c.from&&p.track===2);
      const crossover=service.waypoints.findIndex(p=>p.point===c.returnPoint);
      assert.ok(home>far&&crossover>home,'Return through PF2 before the western crossover');
    }
    for(const view of ['compact','full']){
      const scene=buildScene({}, {services:[service]},view,view==='compact'?532:undefined,true);
      const route=scene.routes[0];
      assert.equal(route.path.points[0][1],railY(c.track));
      assert.deepEqual(route.path.points[0],route.path.points.at(-1));
      for(const id of c.points)assert.ok(scene.points.some(p=>p.id===id));
      const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
      assert.ok(samples.some((p,i)=>i&&p.y===railY(1)&&samples[i-1].y===p.y&&p.x>samples[i-1].x));
      assert.ok(samples.some((p,i)=>i&&p.y===railY(2)&&samples[i-1].y===p.y&&p.x<samples[i-1].x));
    }
    for(const point of c.points){
      const fault=evaluateMovement(spec,{failedPoints:[point]});
      assert.equal(fault.status,'blocked');assert.equal(fault.service,null);
    }
    for(const scenario of [{ra:[c.ra]},{tp:[c.ra]},{ra:[eastRa]},{tp:[eastRa]},
      {blockedTracks:[{station:c.from,track:c.track}]},{blockedTracks:[{station:to,track:2}]},
      {blockedTracks:[{station:c.blockStation??'3J2',track:1}]}]){
      assert.equal(evaluateMovement(spec,scenario).service,null);
    }
    assert.equal(MISSIONS.find(m=>m.id===c.id).row,c.row);
    assert.ok(service.geometrySources.includes(missionClarifications[c.id].source));
  }
  for(const mission of [1586,1615,1617]){
    assert.ok(evaluateMovement({kind:'mission',mission},{failedPoints:['P31','P26']}).service);
  }
  assert.deepEqual(missionForPlan(1616).waypoints.filter(p=>p.point).map(p=>p.point),['P16','P17','P31','P26']);
  for(const mission of [1612,1613,1614])assert.equal(evaluateMovement({kind:'mission',mission}).status,'review');
  assert.ok(evaluateMovement({kind:'mission',mission:1597},{failedPoints:['P22'],ra:[17],tp:[17]}).service);
  const g2=evaluateMovement({kind:'mission',mission:1590}).service;
  assert.equal(g2.to,'3G2');
  assert.ok(g2.spans.find(s=>s.track===2).end>=stationX('3G2',2));
  assert.ok(g2.spans.find(s=>s.track===1).end<stationX('3G2',1));
  assert.match(MISSIONS.find(m=>m.id===1590).description,/TO 3G1 PL2/);
  assert.match(missionDescription(MISSIONS.find(m=>m.id===1590)),/^3E2 PF1 ↔ 3G2 PF2/);
  assert.match(MISSIONS.find(m=>m.id===1599).description,/3J1 PL12/);
  assert.match(missionDescription(MISSIONS.find(m=>m.id===1599)),/^3E3 PF2 ↔ 3J1 PF2/);
  assert.match(MISSIONS.find(m=>m.id===1618).description,/^3J1 PL2/);
  assert.match(missionDescription(MISSIONS.find(m=>m.id===1618)),/^3J1 PF1/);
  const samePath=[1586,1617].map(mission=>missionForPlan(mission));
  assert.notEqual(samePath[0].id,samePath[1].id);
  assert.deepEqual(samePath[0].waypoints,samePath[1].waypoints);
  const sharedScene=buildScene({}, {services:samePath,manualPreview:true});
  assert.equal(sharedScene.routes.length,2);
  assert.notEqual(sharedScene.routes[0].color,sharedScene.routes[1].color);
  assert.notEqual(sharedScene.routes[0].phaseOffset,sharedScene.routes[1].phaseOffset);
});

test('DID 1533 starts and closes at 3A1 PF2 through the user-confirmed point sequence', () => {
  const spec={kind:'mission',mission:1533};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3A1 PF2 ↔ 3B2 PF1');
  assert.equal(service.fromTrack,2);
  assert.equal(service.toTrack,1);
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P02','P01','P05','P06']);
  assert.equal(service.waypoints[0].station,'3A1');
  assert.equal(service.waypoints[0].track,2);
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  assert.ok(service.waypoints.some(v=>v.station==='3B2'&&v.track===1));
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of service.points)assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[5]},{tp:[5]},{blockedTracks:[{station:'3A1',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  for(const scenario of [{plan:8},{failedPoints:['P08']}]){
    const result=evaluate(scenario);
    assert.equal(result.services.find(s=>s.mission===1533).fromTrack,2);
    assert.ok(result.sources.includes(missionClarifications[1533].source));
  }
  assert.equal(missionForPlan(1539).fromTrack,1);
  const record=MISSIONS.find(m=>m.id===1533);
  assert.match(record.description,/^3A1 PL1/);
  assert.match(missionDescription(record),/^3A1 PF2/);
});

test('DID 1536 loops from 3A1 PF2 through the 3K1 front crossover', () => {
  const spec={kind:'mission',mission:1536};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3A1 PF2 ↔ 3K1 PF2');
  assert.deepEqual([service.fromTrack,service.toTrack],[2,2]);
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P02','P01','P29','P24']);
  assert.deepEqual(service.waypoints[0],{station:'3A1',x:stationX('3A1',2),track:2});
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  const upper=service.waypoints.findIndex(v=>v.point==='P24');
  assert.equal(service.waypoints[upper+1].station,'3K1');
  assert.equal(service.waypoints[upper+1].track,2);
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of service.points)assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[17]},{tp:[17]},
    {blockedTracks:[{station:'3K1',track:2}]},{blockedTracks:[{station:'3F1',track:1}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  for(const scenario of [{failedPoints:['P31','P26']},{plan:22}]){
    assert.ok(evaluateMovement(spec,scenario).service);
  }
  assert.equal(missionForPlan(1539).fromTrack,1);
  assert.deepEqual(missionForPlan(1539).eastPoints,['P31','P26']);
  const original=MISSIONS.find(m=>m.id===1536);
  assert.equal(original.row,26);
  assert.match(original.description,/^3A1 PL1 TO 3K1 PL2/);
  assert.match(missionDescription(original),/^3A1 PF2.*P29 → P24/);
});

test('ASP 22 animates the clarified DID 1536 while preserving its source wording', () => {
  for(const scenario of [{plan:22},{failedPoints:['P31']},{failedPoints:['P26']}]) {
    const result=evaluate(scenario);
    assert.equal(result.aspNumber,22);
    assert.equal(result.aspModified,true);
    assert.equal(result.title,'ASP 22 with Modification');
    assert.deepEqual(result.services.map(s=>s.mission),[1536]);
    assert.ok(result.services[0].waypoints);
    assert.ok(result.sources.includes(missionClarifications[1536].source));
    assert.ok(result.checks.includes(missionClarifications[1536].sourceDifference));
  }
  assert.match(PLANS.find(p=>p.id===22).service,/3A1 to 3J2/);
  assert.match(PLANS.find(p=>p.id===22).mission,/3K1 PF2/);
  const westernProtection=evaluate({plan:22,ra:[1],tp:[1]});
  assert.equal(westernProtection.aspNumber,2);
  assert.ok(westernProtection.services.some(s=>s.mission===1543));
  assert.ok(!westernProtection.services.some(s=>s.mission===1536));
});

test('DID 1569 reaches 3G1 PF2 through P23/P18 and closes at 3A1 PF2', () => {
  const spec={kind:'mission',mission:1569};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3A1 PF2 ↔ 3G1 PF2');
  assert.deepEqual([service.fromTrack,service.toTrack],[2,2]);
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P02','P01','P23','P18']);
  assert.deepEqual(service.waypoints[0],{station:'3A1',x:stationX('3A1',2),track:2});
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  const upper=service.waypoints.findIndex(v=>v.point==='P18');
  assert.equal(service.waypoints[upper+1].station,'3G1');
  assert.equal(service.waypoints[upper+1].track,2);
  assert.equal(service.spans.find(s=>s.track===1).end,1360);
  assert.equal(service.spans.find(s=>s.track===2).end,stationX('3G1',2));
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of service.points)assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[1]},{tp:[1]},{ra:[13]},{tp:[13]},
    {blockedTracks:[{station:'3G1',track:2}]},{blockedTracks:[{station:'3F1',track:1}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  for(const scenario of [{failedPoints:['P22']},{ra:[14]},{blockedTracks:[{station:'3G1',track:1}]}]){
    assert.ok(evaluateMovement(spec,scenario).service);
  }
});

test('ASP 19 uses the clarified DID 1569 with modification and preserves the original sources', () => {
  for(const scenario of [{plan:19},{blockedTracks:['3H1','3J1'].flatMap(station=>[1,2].map(track=>({station,track})))}]){
    const result=evaluate(scenario);
    assert.equal(result.aspNumber,19);assert.equal(result.aspModified,true);
    assert.equal(result.title,'ASP 19 with Modification');
    assert.deepEqual(result.services.map(s=>s.mission),[1569]);
    assert.ok(result.sources.includes(missionClarifications[1569].source));
    assert.ok(result.checks.includes(missionClarifications[1569].sourceDifference));
  }
  assert.equal(evaluate({plan:19,failedPoints:['P23']}).services.length,0);
  assert.match(PLANS.find(p=>p.id===19).service,/Point 18 & Point 22/);
  const original=MISSIONS.find(m=>m.id===1569);
  assert.match(original.description,/^3A1 PL1/);
  assert.match(missionDescription(original),/^3A1 PF2.*P23 → P18/);
  for(const mission of [1550,1587,1607]){
    assert.equal(evaluateMovement({kind:'mission',mission}).service,null);
  }
});

test('DID 1568 uses its confirmed front crossover return, independently of DID 1569', () => {
  const spec={kind:'mission',mission:1568};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3A1 PF1 ↔ 3G1 PF2');
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P23','P18','P04','P03']);
  assert.deepEqual(service.waypoints[0],{station:'3A1',x:stationX('3A1',1),track:1});
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  assert.ok(service.waypoints.some(v=>v.station==='3G1'&&v.track===2));
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(1));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of ['P04','P03','P23','P18'])assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const point of ['P01','P02'])assert.ok(evaluateMovement(spec,{failedPoints:[point]}).service);
  for(const scenario of [{ra:[1]},{tp:[13]},{blockedTracks:[{station:'3G1',track:2}]}])assert.equal(evaluateMovement(spec,scenario).service,null);
  assert.ok(evaluateMovement(spec,{blockedTracks:[{station:'3A1',track:2}]}).service);
  assert.deepEqual(missionForPlan(1569).westPoints,['P02','P01']);
  assert.equal(missionForPlan(1569).fromTrack,2);
  assert.equal(missionForPlan(1539).fromTrack,1);
  assert.match(missionDescription(MISSIONS.find(m=>m.id===1568)),/Return via P04 → P03/);
});

test('DID 1616 follows the user-confirmed PF2 loop in both diagram/export layouts', () => {
  const {service} = evaluateMovement(did);
  assert.equal(service.label, '3F1 PF2 ↔ 3K1 PF2');
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point), ['P16','P17','P31','P26']);
  assert.deepEqual(service.waypoints.filter(v=>v.station).map(v=>[v.station,v.track]),
    [['3F1',2],['3K1',1],['3K1',2],['3F1',2],['3F1',2]]);
  assert.deepEqual(service.waypoints[0], service.waypoints.at(-1));
  assert.equal(service.spans.find(span=>span.track===2).start, stationX('3F1',2));
  assert.equal(service.spans.find(span=>span.track===1).start, 1205);
  for (const view of ['compact','full']) {
    const {routes:[route]} = buildScene({}, {services:[service]}, view);
    const samples = Array.from({length:400}, (_,i)=>routePose(route,i/400));
    assert.equal(route.path.points[0][1], railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    assert.ok(samples.some((pose,i)=>i && pose.y===railY(1) && samples[i-1].y===pose.y && pose.x>samples[i-1].x));
    assert.ok(samples.some((pose,i)=>i && pose.y===railY(2) && samples[i-1].y===pose.y && pose.x<samples[i-1].x));
  }
});

test('DID 1616 respects its actual points and the full protected route', () => {
  for (const point of ['P16','P17','P31','P26']) {
    const entry=evaluateMovement(did,{failedPoints:[point]});
    assert.equal(entry.status,'blocked');
    assert.equal(entry.service,null);
    assert.match(entry.reason,new RegExp(point));
  }
  for (const point of ['P14','P15']) assert.ok(evaluateMovement(did,{failedPoints:[point]}).service);
  for (const scenario of [{ra:[11]},{tp:[11]},{ra:[17]},{tp:[17]},
    {blockedTracks:[{station:'3F1',track:2}]}, {blockedTracks:[{station:'3G1',track:1}]},
    {blockedTracks:[{station:'3J2',track:2}]}]) {
    assert.equal(evaluateMovement(did,scenario).status,'blocked');
    assert.equal(evaluateMovement(did,scenario).service,null);
  }
});

test('DID 1616 keeps its distinct plan corrections while confirmed DID 1611 retains the ASP 13 path', () => {
  for (const plan of [7,11,12]) {
    const result=evaluate({plan});
    assert.deepEqual(result.services.find(route=>route.mission===1616).westPoints,['P16','P17']);
    assert.strictEqual(missionForPlan(1616,plan),missionForPlan(1616));
    assert.ok(result.sources.includes(missionClarifications[1616].source));
    if (plan!==12) {
      assert.equal(result.aspModified,true);
      assert.ok(result.checks.includes(missionClarifications[1616].sourceDifference));
    }
  }
  const restored=evaluate({plan:13});
  assert.equal(restored.aspModified,false);
  assert.equal(evaluateMovement({kind:'mission',mission:1611}).status,'candidate');
  const route=restored.services.find(route=>route.mission===1611);
  assert.equal(route.fromTrack,1);
  assert.deepEqual(route.westPoints,['P14','P15']);
  assert.deepEqual(route.eastPoints,['P31','P26']);
  assert.strictEqual(missionForPlan(1611,13),missionForPlan(1611));
  assert.ok(restored.sources.includes(missionClarifications[1611].source));
});

test('DID 1620 loops from 3J1 PF2 through P22/P27 and the 3K1 rear crossover', () => {
  const spec={kind:'mission',mission:1620};
  const {service}=evaluateMovement(spec);
  assert.equal(service.label,'3J1 PF2 ↔ 3K1 PF2');
  assert.deepEqual([service.fromTrack,service.toTrack],[2,2]);
  assert.deepEqual(service.waypoints.filter(v=>v.point).map(v=>v.point),['P22','P27','P31','P26']);
  assert.deepEqual(service.waypoints[0],{station:'3J1',x:stationX('3J1',2),track:2});
  assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
  assert.ok(service.waypoints.some(v=>v.station==='3K1'&&v.track===2));
  for(const view of ['compact','full']){
    const {routes:[route]}=buildScene({}, {services:[service]},view);
    assert.equal(route.path.points[0][1],railY(2));
    assert.deepEqual(route.path.points[0],route.path.points.at(-1));
    const samples=Array.from({length:400},(_,i)=>routePose(route,i/400));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(1)&&samples[i-1].y===v.y&&v.x>samples[i-1].x));
    assert.ok(samples.some((v,i)=>i&&v.y===railY(2)&&samples[i-1].y===v.y&&v.x<samples[i-1].x));
  }
  for(const point of service.points)assert.equal(evaluateMovement(spec,{failedPoints:[point]}).service,null);
  for(const scenario of [{ra:[15]},{tp:[15]},{ra:[16]},{tp:[16]},{ra:[17]},{tp:[17]},
    {blockedTracks:[{station:'3J1',track:2}]},{blockedTracks:[{station:'3K1',track:2}]}]){
    assert.equal(evaluateMovement(spec,scenario).service,null);
  }
  for(const scenario of [{failedPoints:['P20','P25']},{ra:[14]},
    {blockedTracks:[{station:'3J1',track:1}]}])assert.ok(evaluateMovement(spec,scenario).service);
  assert.deepEqual(missionForPlan(1619).eastPoints,['P29','P24']);
  assert.deepEqual(missionForPlan(1539).westPoints,['P02','P01']);
  const original=MISSIONS.find(m=>m.id===1620);
  assert.equal(original.row,109);
  assert.equal(original.description,'3J1 PL2 TO 3K1 PL2 VIA 3K1 REAR CROSSOVER');
  assert.match(missionDescription(original),/P22 → P27.*P31 → P26/);
  assert.ok(service.geometrySources.includes(missionClarifications[1620].source));
});

test('clarified mission wording preserves raw source records and other missions', () => {
  const original=MISSIONS.find(record=>record.id===1616);
  assert.match(original.description,/3F1 PL2.*FRONT CROSSOVER/);
  assert.match(PLANS.find(plan=>plan.id===11).service,/Point 14.*Point 15/);
  assert.match(missionDescription(original),/3F1 Track 2.*P16 → P17.*P31 → P26/);
  assert.match(MISSIONS.find(record=>record.id===1611).description,/3KI/);
  assert.match(missionDescription(MISSIONS.find(record=>record.id===1611)),/^3F1 PF1.*3K1 PF2/);
  for (const id of [1612,1613,1614,2213]) {
    const record=MISSIONS.find(record=>record.id===id);
    assert.equal(missionDescription(record),record.description);
  }
});
