import test from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS} from './network.js';
import {buildScene,displayStationX} from '../map/geometry.js';
import {formatTravelTime,journeyMetrics,stationMetrics} from '../map/stationMetrics.js';

test('Journey totals round once after adding all sections and the next station follows direction',()=>{
  const total={km:'38.7',minutes:'42.43',seconds:2546,sections:21};
  assert.deepEqual(journeyMetrics('3A1','3K1'),{...total,next:{to:'3A2',km:'2.4',minutes:'2.58',seconds:155}});
  assert.deepEqual(journeyMetrics('3K1','3A1'),{...total,next:{to:'3J2',km:'1.6',minutes:'1.88',seconds:113}});
});

test('Travel time tooltips show exact minutes and seconds for the total and next stop',()=>{
  const trip=journeyMetrics('3A1','3K1');
  assert.equal(formatTravelTime(trip.seconds),'42 min 26 sec');
  assert.equal(formatTravelTime(trip.next.seconds),'2 min 35 sec');
  assert.equal(formatTravelTime(journeyMetrics('3K1','3A1').next.seconds),'1 min 53 sec');
  assert.equal(formatTravelTime(journeyMetrics('3E1','3E2').seconds),'0 min 55 sec');
  assert.equal(formatTravelTime(journeyMetrics('3E4','3E3').seconds),'1 min 0 sec');
});

test('The next station follows line order even when hidden in Compact',()=>{
  const total={km:'25.8',minutes:'28.92',seconds:1735,sections:16};
  assert.deepEqual(journeyMetrics('3B2','3J1'),{...total,next:{to:'3C2',km:'3.6',minutes:'3.20',seconds:192}});
  assert.deepEqual(journeyMetrics('3J1','3B2'),{...total,next:{to:'3H1',km:'3.5',minutes:'2.30',seconds:138}});
  assert.deepEqual(journeyMetrics('3D1','3D3'),{
    km:'3.5',minutes:'2.88',seconds:173,sections:1,next:{to:'3D3',km:'3.5',minutes:'2.88',seconds:173},
  });
});

test('A journey requires two distinct valid station codes',()=>{
  for(const pair of [[],['3A1'],['','3K1'],['3E2','3E2'],['3A1','unknown'],['unknown','3K1']]){
    assert.equal(journeyMetrics(...pair),null);
  }
});

test('Full Line reports reference distances and minutes for all adjacent pairs',()=>{
  const scene=buildScene({}, {}, 'full');
  const metrics=stationMetrics(scene,scene.width);
  assert.equal(metrics.length,21);
  assert.deepEqual(metrics.map(s=>s.from),STATIONS.slice(0,-1));
  assert.deepEqual(metrics.map(s=>s.to),STATIONS.slice(1));
  assert.ok(metrics.every(s=>s.skipped===0&&s.left<s.right&&s.left===scene.x(displayStationX(s.from,1))));
  assert.deepEqual(metrics.map(s=>Number(s.km)),[2.4,3.2,3.4,3.6,1.2,3.5,1.2,1.7,0.4,0.7,0.5,0.7,1.1,0.5,1.2,2.2,2,1.8,3.5,2.3,1.6]);
  const referenceSeconds=[155,187,210,192,90,173,89,139,55,70,60,72,90,65,99,155,123,125,138,146,113];
  assert.deepEqual(metrics.map(s=>s.seconds),referenceSeconds);
  assert.deepEqual(metrics.map(s=>s.minutes),referenceSeconds.map(seconds=>(seconds/60).toFixed(2)));
});

test('Compact totals include all hidden stops and stay unchanged with zoom and incidents',()=>{
  for(const incident of [{},{ra:[7],tp:[8],failedPoints:['P08']},{failedPoints:['P10','P23']}]){
    const scene=buildScene(incident,{},'compact',880,true);
    const steps=stationMetrics(scene,880);
    assert.equal(steps.reduce((sum,s)=>sum+Math.round(Number(s.km)*10),0),387);
    assert.equal(steps.reduce((sum,s)=>sum+s.seconds,0),2546);

    assert.deepEqual(stationMetrics(scene,1760),steps.map(s=>({...s,left:s.left*2,right:s.right*2})));
    if(!incident.failedPoints){
      const span=steps.find(s=>s.from==='3B2');
      assert.equal(span.to,'3J1');
      assert.equal(span.km,'25.8');
      assert.equal(span.minutes,'28.92');
      assert.equal(formatTravelTime(span.seconds),'28 min 55 sec');
      assert.equal(span.skipped,15);
    }
  }
});
