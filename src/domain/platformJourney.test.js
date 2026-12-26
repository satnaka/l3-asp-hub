import test from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS} from './network.js';
import {journeyMetrics,platformJourney,stationMetrics} from '../map/stationMetrics.js';
import {buildScene} from '../map/geometry.js';
import {fleetProfile,planFleet} from '../map/fleetPlanning.js';
import {loops} from './routes.js';

test('All 44 × 43 platform journeys follow the normal loop except direct terminal changes',()=>{
  const loop=[
    ...STATIONS.map(station=>[station,1]),
    ...[...STATIONS].reverse().map(station=>[station,2]),
  ];
  assert.equal(loop.length,44);
  for(const [a,[from,fromPlatform]] of loop.entries())for(const [b,[to,toPlatform]] of loop.entries()){
    const trip=platformJourney({from,fromPlatform,to,toPlatform,includeDwell:true,profile:'default'});
    const label=from+' PF'+fromPlatform+' → '+to+' PF'+toPlatform;
    if(a===b){assert.equal(trip,null,label);continue;}
    const terminalChange=from===to && (from==='3A1'||from==='3K1');
    const path=terminalChange ? [loop[a],loop[b]] : loop.concat(loop).slice(a,b+(b<a?44:0)+1);
    const turns=path.slice(1).filter(([station],i)=>station===path[i][0]);
    assert.equal(trip.sections,path.length-1,label);
    assert.deepEqual(trip.turnbacks,turns.map(([station])=>station),label);
    assert.deepEqual([trip.next.to,trip.next.platform],path[1],label);
    assert.deepEqual(trip.stops.map(s=>[s.station,s.platform]),path.slice(1,-1),label);
    // Complementary journeys cover every FLOW interval twice plus two turnbacks.
    if(a<b && !terminalChange){
      const back=platformJourney({from:to,fromPlatform:toPlatform,to:from,toPlatform:fromPlatform});
      assert.equal(trip.delaySeconds,5*trip.sections,label);
      assert.equal(trip.seconds-trip.dwellSeconds+back.seconds,2*2546+2*120+44*5,label);
      assert.equal((Number(trip.km)+Number(back.km)).toFixed(1),'77.4',label);
    }
  }
});

test('Zero delay preserves the FLOW reference, distance and first leg in both directions',()=>{
  for(const from of STATIONS)for(const to of STATIONS){
    if(from===to)continue;
    for(const profile of [undefined,'minimum','default','maximum']){
      const direct=journeyMetrics(from,to,profile);
      const trip=platformJourney({from,to,profile,includeDwell:!!profile,departureDelay:0});
      for(const key of ['km','seconds','minutes','sections'])assert.equal(trip[key],direct[key]);
      for(const key of ['to','km','seconds'])assert.equal(trip.next[key],direct.next[key]);
      assert.deepEqual(trip.turnbacks,[]);
    }
  }
});

test('Invalid platforms and non-passenger endpoints are rejected',()=>{
  for(const change of [{from:'TT1'},{to:'TT2'},{fromPlatform:0},{toPlatform:3},{toPlatform:1.5}]){
    assert.equal(platformJourney({from:'3A1',to:'3B1',...change}),null);
  }
});

test('Platform edits follow their own track on the compact ruler and count once per fleet cycle',()=>{
  const scene=buildScene({}, {}, 'compact',880,true);
  const custom={'3D3-1':45,'3D3-2':25};
  const span=pf=>stationMetrics(scene,880,'custom',custom,pf).find(s=>s.from==='3B2');
  assert.equal(span(1).seconds,2205+15);
  assert.equal(span(2).seconds,2205-5);
  const trip={from:'3B2',to:'3J1',fromPlatform:1,toPlatform:2,includeDwell:true,profile:'custom',custom};
  const fleet=planFleet(fleetProfile(20),[loops.get(1539)],[],[],trip);
  assert.equal(fleet.sectors[0].cycle,7051.8+15-5);
});

test('Terminal changes keep 120 seconds of movement separate from the departure delay',()=>{
  for(const from of ['3A1','3K1'])for(const fromPlatform of [1,2]){
    const trip=platformJourney({from,to:from,fromPlatform,toPlatform:3-fromPlatform,includeDwell:true,profile:'default'});
    assert.deepEqual([trip.km,trip.seconds,trip.runningSeconds,trip.dwellSeconds],[null,125,120,0]);
    assert.deepEqual([trip.next.km,trip.next.seconds],[null,125]);
  }
});

test('3A2 PF2 to PF1 turns at 3A1 and each terminal dwell precedes the next movement',()=>{
  const route={from:'3A2',fromPlatform:2,to:'3A2',toPlatform:1};
  const run=platformJourney(route);
  assert.deepEqual([run.km,run.seconds,run.sections,run.turnbacks],['4.8',445,3,['3A1']]);
  assert.deepEqual([run.next.to,run.next.platform,run.next.km,run.next.seconds],['3A1',2,'2.4',160]);
  const trip=platformJourney({...route,includeDwell:true,profile:'default'});
  assert.deepEqual(trip.stops.map(s=>[s.key,s.arrivalSeconds,s.dwellSeconds]),[
    ['3A1-2',160,60],['3A1-1',345,40],
  ]);
  assert.equal(trip.seconds,545);
  const custom={'3A1-2':75,'3A1-1':50,'3A2-1':60,'3A2-2':60};
  const edited=platformJourney({...route,includeDwell:true,profile:'custom',custom});
  assert.deepEqual(edited.stops.map(s=>s.arrivalSeconds),[160,360]);
  assert.equal(edited.seconds,570);
});

test('3B1 PF1 to 3B2 PF2 passes 3B2 PF1 and returns via 3K1',()=>{
  const trip=platformJourney({from:'3B1',fromPlatform:1,to:'3B2',toPlatform:2,includeDwell:true,profile:'default'});
  assert.deepEqual(trip.turnbacks,['3K1']);
  assert.equal(trip.stops[0].key,'3B2-1');
  assert.deepEqual([trip.km,trip.runningSeconds,trip.dwellSeconds,trip.delaySeconds,trip.seconds],['62.8',4318,1200,190,5708]);
});

test('A destination behind the train on the same track requires both turns and separate dwell edits',()=>{
  const route={from:'3B2',fromPlatform:1,to:'3B1',toPlatform:1,includeDwell:true,profile:'custom'};
  const trip=platformJourney({...route,custom:{'3A2-1':45,'3A2-2':21}});
  assert.deepEqual(trip.turnbacks,['3K1','3A1']);
  assert.deepEqual([trip.km,trip.runningSeconds],['74.0',2*2546+2*120-210]);
  assert.deepEqual(trip.stops.filter(s=>s.station==='3A2').map(s=>[s.key,s.dwellSeconds]),[
    ['3A2-2',21],['3A2-1',45],
  ]);
  assert.equal(trip.dwellSeconds,1390+15-9);
});
