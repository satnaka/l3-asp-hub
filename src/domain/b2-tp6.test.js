import assert from 'node:assert/strict';
import test from 'node:test';
import {PLANS} from '../../tests/fixtures/published-plans.js';
import { evaluateMovement } from './manualMovements.js';
import { AREAS, pointById, stationX } from './network.js';
import { buildScene, railY, stationBadges } from '../map/geometry.js';

const missions=[1533,1557];
const tp6=AREAS.tp.find(area=>area.id===6);
const views=[['compact'],['compact',532,true],['compact',960,true],['full']];

test('the 3B2 loops reverse beyond P05 within TP5 and retain their complete screening footprint',()=>{
  for(const mission of missions){
    const {service,status}=evaluateMovement({kind:'mission',mission},{tp:[6]});
    assert.equal(status,'candidate',String(mission));
    const crossing=service.waypoints.findIndex(vertex=>vertex.point==='P05');
    const reversal=service.waypoints[crossing-1];
    assert.deepEqual(reversal,{x:364.5,track:1});
    assert.deepEqual(service.waypoints[crossing-2],reversal,'Dwell before reversing through P05');
    assert.ok(reversal.x>pointById.P05.x);
    assert.ok(reversal.x<tp6.start);
    assert.equal(service.spans.find(span=>span.track===1).end,reversal.x);
    assert.equal(service.spans.find(span=>span.track===2).end,pointById.P06.x);
    assert.deepEqual(service.waypoints[0],service.waypoints.at(-1));
    for(const vertex of service.waypoints){
      assert.ok(service.spans.some(span=>span.track===vertex.track&&span.start<=vertex.x&&vertex.x<=span.end),
        'Screen every displayed approach, reversal and return vertex');
    }
  }
});

test('TP6 and RA6 leave both 3B2 loops available while their actual route restrictions still block them',()=>{
  const clear=[{tp:[6]},{ra:[6]},{tp:[6],ra:[6]},
    {tp:[6],blockedTracks:[{station:'3C2',track:1},{station:'3C2',track:2}]}];
  const blocked=[{tp:[5]},{ra:[5]},{tp:[5,6]},{ra:[5,6]},
    ...['P05','P06'].map(point=>({tp:[6],failedPoints:[point]})),
    ...['3A1','3A2','3B1','3B2'].flatMap(station=>[1,2].map(track=>({tp:[6],blockedTracks:[{station,track}]})))];
  for(const mission of missions){
    const spec={kind:'mission',mission};
    for(const scenario of clear){
      const result=evaluateMovement(spec,scenario);
      assert.equal(result.status,'candidate',mission+' '+JSON.stringify(scenario));
      assert.equal(result.service.mission,mission);
    }
    for(const scenario of blocked){
      const result=evaluateMovement(spec,scenario);
      assert.equal(result.status,'blocked',mission+' '+JSON.stringify(scenario));
      assert.equal(result.service,null);
    }
  }
});

test('compact and full diagrams keep the reversal before TP6 and separate both 3C2 platforms from P05',()=>{
  const scenario={tp:[6]};
  for(const mission of missions){
    const {service}=evaluateMovement({kind:'mission',mission},scenario);
    for(const [view,width,fit] of views){
      const scene=buildScene(scenario,{services:[service]},view,width,fit);
      const route=scene.routes[0];
      const turnX=Math.max(...route.path.points.filter(([,y])=>y===railY(1)).map(([x])=>x));
      const boundaryX=scene.x(tp6.start);
      assert.equal(turnX,scene.x(364.5));
      assert.ok(scene.x(pointById.P05.x)<turnX&&turnX<boundaryX);
      assert.ok(route.path.points.every(([x])=>x<boundaryX),'The full animated path stays west of TP6');
      assert.deepEqual(route.path.points[0],route.path.points.at(-1));

      // Estimate the unchanged local scale west of P05, then require meaningful
      // additional separation without fixing a particular rendering width.
      const scale=(scene.x(pointById.P05.x)-scene.x(pointById.P06.x))/(pointById.P05.x-pointById.P06.x);
      for(const track of [1,2]){
        const badge=stationBadges('3C2').find(item=>item.tracks.includes(track));
        const platformX=scene.x(badge.x)+(badge.offsetX||0);
        const originalGap=(stationX('3C2',track)-pointById.P05.x)*scale;
        assert.ok(platformX-scene.x(pointById.P05.x)>originalGap+20*scale,
          view+' Track '+track+' has additional space after P05');
        assert.ok(boundaryX<platformX&&platformX<scene.x(stationX('3D3',track)));
        assert.equal(scene.alerts.find(alert=>alert.station==='3C2'&&alert.track===track).x,platformX);
        assert.ok(scene.outages.has('3C2-'+track));
        assert.ok(!scene.outages.has('3B2-'+track));
        const segment=scene.interstationSegments.find(item=>item.from==='3B2'&&item.to==='3C2'&&item.track===track);
        assert.equal(segment.x2,platformX,'Rail interval and platform share the same display axis');
      }
      for(const edge of [pointById.P05.x,tp6.start]){
        const delta=scene.x(edge+1e-6)-scene.x(edge-1e-6);
        assert.ok(delta>0&&delta<.001,'Added spacing is continuous at each boundary');
      }
    }
  }
});

test('3B2 turnback and diagram changes preserve source areas, platform coordinates and all 23 ASPs',()=>{
  const sourceAreas=JSON.stringify(AREAS),sourcePlans=JSON.stringify(PLANS);
  assert.deepEqual(AREAS.tp.slice(4,6).map(({id,start,end,stations,points})=>({id,start,end,stations,points})),[
    {id:5,start:297,end:369,stations:['3B2'],points:['P05','P06']},
    {id:6,start:369,end:439,stations:['3C2'],points:[]},
  ]);
  assert.deepEqual(AREAS.ra.slice(4,6).map(({id,start,end})=>({id,start,end})),[
    {id:5,start:294,end:411},{id:6,start:369,end:488},
  ]);
  for(const id of ['P05','P06']){
    assert.deepEqual(pointById[id].tp,[5]);
    assert.deepEqual(pointById[id].ra,[5]);
  }
  assert.deepEqual([stationX('3C2',1),stationX('3C2',2)],[394,394]);
  assert.deepEqual(PLANS.map(plan=>plan.id),Array.from({length:23},(_,index)=>index+1));
  for(const mission of missions)for(const [view,width,fit] of views){
    const scenario={ra:[6],tp:[6]};
    const {service}=evaluateMovement({kind:'mission',mission},scenario);
    buildScene(scenario,{services:[service]},view,width,fit);
  }
  assert.equal(JSON.stringify(AREAS),sourceAreas);
  assert.equal(JSON.stringify(PLANS),sourcePlans);
});
