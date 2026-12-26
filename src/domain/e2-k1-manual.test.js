import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import { evaluate } from '../../tests/fixtures/published-engine.js';
import { evaluateMovement } from './manualMovements.js';
import { searchMissions } from './missionSearch.js';
import { createScenarioFromPlan } from '../../tests/fixtures/published-plan-copies.js';
import { AREAS, pointById, stationX } from './network.js';
import { buildScene, railY, trainPose } from '../map/geometry.js';

const missions=[1593,1594,1595,1596];
const blockedTracks=['3D2','3E1'].flatMap(station=>[1,2].map(track=>({station,track})));
const scenario={blockedTracks,ra:[],tp:[]};
const did=mission=>({kind:'mission',mission});

test('all traced 3E2 to 3K1 missions remain selectable with only 3D2 and 3E1 blocked',()=>{
  assert.deepEqual(searchMissions('','start',{from:'3E2',to:'3K1'}).matches.map(record=>record.id),missions);
  const assessment=evaluate(scenario);
  assert.equal(assessment.matches[0].plan,9);
  assert.deepEqual(assessment.blockedPlatforms,blockedTracks);
  for(const mission of missions){
    const entry=evaluateMovement(did(mission),scenario,assessment);
    assert.equal(entry.status,'candidate',String(mission));
    assert.equal(entry.service.mission,mission);
    assert.equal(entry.service.from,'3E2');
    assert.equal(entry.service.to,'3K1');
    assert.deepEqual(entry.service.waypoints[0],entry.service.waypoints.at(-1));
    for(const block of blockedTracks){
      const x=stationX(block.station,block.track);
      assert.ok(!entry.service.spans.some(span=>span.track===block.track&&span.start<=x&&x<=span.end));
    }
    assert.equal(assessment.options.find(option=>option.mission===mission).status,entry.status);
  }
});

test('active protection screens each complete eastern route including its reversal beyond 3E2',()=>{
  for(const mission of missions){
    for(const extra of [{ra:[9]},{tp:[9]},{ra:[17]},{tp:[17]}]){
      const entry=evaluateMovement(did(mission),{...scenario,...extra});
      assert.equal(entry.status,'blocked',mission+' '+JSON.stringify(extra));
      assert.equal(entry.service,null);
      assert.match(entry.reason,extra.ra?/RA/:/TP/);
    }
    assert.equal(evaluateMovement(did(mission),{...scenario,tp:[8]}).status,'candidate',
      'TP8 does not reach any of these complete routes');
    const ra8=evaluateMovement(did(mission),{...scenario,ra:[8]});
    assert.equal(ra8.status,mission===1593?'blocked':'candidate',String(mission));
    if(mission===1593){
      assert.equal(ra8.service,null);
      assert.match(ra8.reason,/RA8/);
      const {service}=evaluateMovement(did(mission),scenario);
      const reversal=service.spans.find(span=>span.track===2).start;
      assert.ok(reversal<AREAS.ra[7].end&&stationX('3E2',2)>AREAS.ra[7].end,
        'Screen the reversal beyond the station even when 3E2 itself is outside RA8');
    }
  }
});

test('1594 stops after passing P10 toward 3E1, outside RA8, before reversing through P10 and P11',()=>{
  const incident={ra:[8],tp:[8]};
  const {service,status}=evaluateMovement(did(1594),incident);
  assert.equal(status,'candidate');
  const ra8=AREAS.ra.find(area=>area.id===8);
  const [stop,hold,p10,p11,home]=service.waypoints.slice(-5);
  assert.equal(stop.track,2);
  assert.deepEqual(stop,hold);
  assert.ok(ra8.end<stop.x && stop.x<pointById.P10.x);
  assert.deepEqual([p10.point,p11.point,home.station,home.track],['P10','P11','3E2',1]);
  assert.equal(service.spans.find(span=>span.track===2).start,stop.x);
  for(const [view,width] of [['compact',390],['compact',1080],['full',undefined]]){
    const scene=buildScene(incident,{services:[service]},view,width,true);
    const {path}=scene.routes[0];
    const [start,end]=path.lengths.slice(-5);
    assert.ok(end>start);
    const [approach,arrive,leave,reverse]=[start-2,start+1,end-1,end+2].map(t=>trainPose(path,t/path.total));
    assert.equal(arrive.y,railY(2));
    assert.equal(arrive.x,leave.x);
    assert.ok(approach.x>arrive.x && reverse.x>leave.x);
    assert.ok(arrive.x-scene.x(ra8.end)>14,'Train icon stays outside the RA8 outline');
  }
});

test('explicit eastern mission selection retains required-point and station-track restrictions',()=>{
  for(const mission of missions){
    const {service}=evaluateMovement(did(mission),scenario);
    for(const point of service.points){
      const entry=evaluateMovement(did(mission),{...scenario,failedPoints:[point]});
      assert.equal(entry.status,'blocked',mission+' '+point);
      assert.equal(entry.service,null);
      assert.ok(entry.reason.includes(point));
    }
    for(const block of [{station:'3E2',track:service.fromTrack},{station:'3F1',track:1},
      {station:'3F1',track:2},{station:'3K1',track:2}]){
      const entry=evaluateMovement(did(mission),{...scenario,blockedTracks:[...blockedTracks,block]});
      assert.equal(entry.status,'blocked',mission+' '+JSON.stringify(block));
      assert.equal(entry.service,null);
      assert.match(entry.reason,/blocked within the route/);
    }
    const pf1=evaluateMovement(did(mission),{...scenario,blockedTracks:[...blockedTracks,{station:'3K1',track:1}]});
    assert.equal(pf1.status,[1593,1595].includes(mission)?'candidate':'blocked',
      'The front 3K1 crossover turns before PF1; the rear crossover traverses it');
  }
  for(const mission of [1542,1575]){
    const entry=evaluateMovement(did(mission));
    assert.equal(entry.status,'review','An explicit selection does not resolve missing route geometry');
    assert.equal(entry.service,null);
  }
  assert.equal(evaluateMovement(did(1594),createScenarioFromPlan(23)).status,'blocked');
});

test('independent DID 1594 selection preserves ASP 09 source holds and all 23 original plans',()=>{
  const plansBefore=JSON.stringify(PLANS),missionsBefore=JSON.stringify(MISSIONS);
  const published=evaluate({plan:9});
  assert.deepEqual(published.services.map(service=>service.mission),[1541]);
  assert.ok(published.blocked.some(entry=>entry.title==='DID 1594'&&/3J1.*3K1/.test(entry.reason)));
  const copy=createScenarioFromPlan(9);
  assert.deepEqual(copy.movements,[did(1541)],'A source-plan copy retains only its supported initial services');
  for(const input of [scenario,{plan:9},copy]){
    const entry=evaluateMovement(did(1594),input);
    assert.equal(entry.status,'candidate');
    assert.equal(entry.service.mission,1594);
  }
  const plan=PLANS.find(record=>record.id===9),mission=MISSIONS.find(record=>record.id===1594);
  assert.match(plan.service,/3J1/);
  assert.match(plan.mission,/1594 from 3E2 to 3K1/);
  assert.equal(mission.row,84);
  assert.equal(mission.description,'3E2 PL1 TO 3K1 PL2 REVRT VIA 3E2 & 3K1 REAR CROSSOVER');
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),plansBefore);
  assert.equal(JSON.stringify(MISSIONS),missionsBefore);
  assert.deepEqual(evaluate({plan:9}),published,'Manual selection does not rewrite the published assessment');
});
