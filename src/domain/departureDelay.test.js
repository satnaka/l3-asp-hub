import test from 'node:test';
import assert from 'node:assert/strict';
import {loops,shuttle} from './routes.js';
import {buildScene} from '../map/geometry.js';
import {arrivalClock,departureDelaySeconds,platformJourney,stationMetrics} from '../map/stationMetrics.js';
import {fleetProfile,initialPlanner,planFleet} from '../map/fleetPlanning.js';

const trip={from:'3A1',to:'3A2',includeDwell:true,profile:'default'};

test('3A1 to 3A2 distinguishes dwell expiry from a recorded first movement',()=>{
  const ready=platformJourney(trip);
  const moving=platformJourney({...trip,startEvent:'moving'});
  assert.equal(initialPlanner().trip.departureDelay,5);
  assert.equal(ready.runningSeconds,155);
  assert.equal(ready.delaySeconds,5);
  assert.equal(ready.next.seconds,160);
  assert.equal(arrivalClock('10:29:34',ready.seconds),'10:32:14');
  assert.equal(arrivalClock('10:29:34',moving.seconds),'10:32:09');
  assert.equal(arrivalClock('10:29:39',moving.seconds),'10:32:14');
  assert.equal(arrivalClock('23:57:20',ready.seconds),'00:00:00 +1d');
});

test('The stop list adds delay after each intermediate dwell, never after arrival at the destination',()=>{
  const route={...trip,to:'3B1',departureDelay:10};
  for(const [startEvent,first] of [['ready',165],['moving',155]]){
    const result=platformJourney({...route,startEvent});
    assert.equal(result.next.seconds,first);
    assert.deepEqual(result.stops.map(s=>[s.arrivalSeconds,s.departureSeconds]),[[first,first+30+10]]);
    assert.equal(result.seconds,first+30+10+187);
    assert.equal(result.seconds,result.runningSeconds+result.dwellSeconds+result.delaySeconds);
  }
  for(const profile of ['minimum','default','maximum','custom']){
    const result=platformJourney({...route,profile,custom:{'3A2-1':45}});
    assert.equal(result.seconds,342+20+result.dwell[profile]);
  }
  assert.equal(platformJourney({...route,includeDwell:false}).seconds,342+20);
  assert.equal(platformJourney({...route,departureDelay:0}).seconds,342+30);
  for(const value of [undefined,null,-1,1.5,Infinity,NaN,'0',86401]){
    assert.equal(departureDelaySeconds({departureDelay:value}),5);
  }
});

test('Compact and full rulers count hidden departures in either direction and only skip first motion once',()=>{
  for(const view of ['compact','full']){
    const scene=buildScene({}, {},view,880,true);
    for(const platform of [1,2]){
      const origin=platform===1?'3A1':'3K1';
      const intervals=stationMetrics(scene,880,undefined,{},platform,5,origin);
      assert.equal(intervals.reduce((sum,s)=>sum+s.seconds,0),2546+20*5);
      assert.equal(intervals.reduce((sum,s)=>sum+s.delaySeconds,0),20*5);
      if(view==='compact'){
        const span=stationMetrics(scene,880,'default',{},platform,5).find(s=>s.from==='3B2');
        assert.equal(span.seconds,2205+16*5);
      }
    }
  }
});

test('Design time includes 5 seconds at 44 departures. Both fleet views adjust only the difference',()=>{
  for(const size of [20,40])for(const positions of [true,false]){
    const profile=fleetProfile(size);
    const full=departureDelay=>planFleet(profile,[loops.get(1539)],[],[],{departureDelay},positions).sectors[0];
    for(const delay of [0,5,10]){
      const result=full(delay);
      assert.equal(result.departures,44);
      assert.equal(result.delayAdjustment,(delay-5)*44);
      assert.equal(result.cycle,7051.8+(delay-5)*44);
      assert.equal(result.required,Math.ceil(result.cycle/(size===20?360:180)));
    }
    profile.overrides[full(5).key]={cycle:'7200'};
    assert.equal(full(20).cycle,7200);
    assert.equal(full(20).delayAdjustment,0);
  }
});

test('Section-based ASPs count each departure separately from terminal timing and user-supplied cycles',()=>{
  const services=[loops.get(1533),loops.get(1594)];
  const profile=fleetProfile(40);
  for(const delay of [0,5,10]){
    const {sectors:[west,east]}=planFleet(profile,services,[],[],{departureDelay:delay});
    assert.equal(west.cycle,1444+7*delay);
    assert.equal(east.cycle,3402+25*delay);
    assert.equal(west.provisional,true);
    assert.equal(east.provisional,true);
  }
  const servicesWithShuttle=[shuttle('3A1','3B1',2)];
  const result=planFleet(profile,servicesWithShuttle,[],[],{departureDelay:10,includeDwell:true,
    profile:'custom',custom:{'3A2-1':25,'3A2-2':45}});
  assert.equal(result.sectors[0].cycle,2*(155+187+45)+4*10);
});
