import test from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS} from './network.js';
import {buildScene} from '../map/geometry.js';
import {arrivalClock,departureNow,journeyMetrics,platformDwells,stationMetrics} from '../map/stationMetrics.js';

test('The platform reference covers only passenger stations and keeps separate terminal values',()=>{
  assert.deepEqual(Object.keys(platformDwells),STATIONS);
  assert.deepEqual(platformDwells['3A1'],[
    {default:40,minimum:28,maximum:900},{default:60,minimum:40,maximum:900},
  ]);
  assert.deepEqual(platformDwells['3K1'],[
    {default:60,minimum:40,maximum:900},{default:30,minimum:28,maximum:900},
  ]);
});

test('An adjustment shifts later arrivals, never the arrival at the edited stop or the reference',()=>{
  const edits={'3D3':45,'3D1':21,'3C2':60,'3D2':60};
  const trip=journeyMetrics('3C2','3D2','custom',edits);
  assert.deepEqual(trip.stops.map(s=>[s.station,s.arrivalSeconds,s.dwellSeconds]),[
    ['3D3',90,45],['3D1',308,21],
  ]);
  assert.equal(trip.seconds,418);
  assert.equal(journeyMetrics('3D2','3C2','custom',edits).seconds,418);
  assert.equal(journeyMetrics('3C2','3D2','default',edits).seconds,412);
  assert.equal(journeyMetrics('3C2','3D2','default').seconds,412);
  const scene=buildScene({}, {}, 'compact',880,true);
  assert.equal(stationMetrics(scene,880,'custom',{'3D3':45}).find(s=>s.from==='3B2').seconds,2220);
});

test('Custom dwell respects fixed stops, range limits and whole seconds',()=>{
  for(const value of [20,61,22.5,'44',NaN,null]){
    assert.equal(journeyMetrics('3A1','3B1','custom',{'3A2':value}).dwellSeconds,30);
  }
  assert.equal(journeyMetrics('3E3','3E1','custom',{'3E2':30}).dwellSeconds,50);
  assert.equal(journeyMetrics('3H1','3J2','custom',{'3J1':180}).dwellSeconds,180);
  assert.equal(journeyMetrics('3J2','3H1','custom',{'3J1':181}).dwellSeconds,40);
});

test('Riyadh estimates accept minute or second precision and flag midnight rollover',()=>{
  assert.equal(departureNow(Date.UTC(2026,11,26,21,2,5)),'00:02:05');
  assert.equal(arrivalClock('08:00',3176),'08:52:56');
  assert.equal(arrivalClock('23:59:05',55),'00:00:00 +1d');
  assert.equal(arrivalClock('23:59:59',3856),'01:04:15 +1d');
  assert.equal(arrivalClock('',3176),'');
});

test('Full-line estimates add the 20 intermediate dwells in either direction',()=>{
  for(const [from,to] of [['3A1','3K1'],['3K1','3A1']]){
    for(const [profile,dwell,total] of [['minimum',456,3002],['default',630,3176],['maximum',1310,3856]]){
      const trip=journeyMetrics(from,to,profile);
      assert.equal(trip.runningSeconds,2546);
      assert.equal(trip.dwellSeconds,dwell);
      assert.equal(trip.seconds,total);
      assert.equal(trip.minutes,(total/60).toFixed(2));
      assert.equal(trip.stops.length,20);
    }
    assert.equal(journeyMetrics(from,to).seconds,2546);
  }
});

test('Arrival precedes the dwell at each stop, following line order through 3D3',()=>{
  for(const [from,to,expected] of [
    ['3C2','3D2',[['3D3',90,30],['3D1',293,30]]],
    ['3D2','3C2',[['3D1',89,30],['3D3',292,30]]],
  ]){
    const trip=journeyMetrics(from,to,'default');
    assert.deepEqual(trip.stops.map(s=>[s.station,s.arrivalSeconds,s.dwellSeconds]),expected);
    assert.equal(trip.seconds,412);
  }
});

test('All passenger pairs exclude both endpoints and preserve the first leg',()=>{
  for(const from of STATIONS)for(const to of STATIONS){
    const run=journeyMetrics(from,to);
    for(const [profile,ordinary,j1] of [['minimum',21,28],['default',30,40],['maximum',60,180]]){
      const trip=journeyMetrics(from,to,profile);
      if(from===to){assert.equal(trip,null);continue;}
      const [a,b]=[STATIONS.indexOf(from),STATIONS.indexOf(to)].sort((x,y)=>x-y);
      const stops=STATIONS.slice(a+1,b);
      const dwell=stops.reduce((sum,s)=>sum+(s==='3E2'?50:s==='3J1'?j1:ordinary),0);
      assert.equal(trip.seconds,run.seconds+dwell,from+' → '+to+' '+profile);
      assert.equal(trip.km,run.km);
      assert.equal(trip.next.seconds,run.next.seconds);
      assert.equal(trip.stops.length,stops.length);
    }
  }
  assert.equal(journeyMetrics('TT1','3K1','default'),null);
  assert.equal(journeyMetrics('3A1','TT2','default'),null);
});

test('Compact intervals include only hidden dwells when requested',()=>{
  const scene=buildScene({}, {}, 'compact',880,true);
  // 3B2 to 3J1 spans fourteen ordinary stops plus the fixed 50 seconds at 3E2.
  for(const [profile,seconds] of [[undefined,1735],['minimum',2079],['default',2205],['maximum',2625]]){
    const span=stationMetrics(scene,880,profile).find(s=>s.from==='3B2');
    assert.equal(span.to,'3J1');
    assert.equal(span.seconds,seconds);
    assert.equal(span.minutes,(seconds/60).toFixed(2));
  }
});
