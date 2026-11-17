import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../../tests/fixtures/published-engine.js';
import { pointById, stationX } from './network.js';
import { D1_POCKET_END_X } from './routes.js';
import { buildScene, displayStationX, railY } from '../map/geometry.js';

test('ASP 04 compact and full views show the service gap, two western shuttles and the eastern pocket reversal',()=>{
  for(const scenario of [{failedPoints:['P06']},{plan:4}]){
    const result=evaluate(scenario);
    for(const view of ['compact','full']){
      const scene=buildScene(scenario,result,view,532,true);
      assert.deepEqual(scene.stations.filter(s=>['3B2','3C2','3D3'].includes(s)),['3B2','3C2','3D3']);
      assert.ok(scene.visible(D1_POCKET_END_X));
      if(view==='compact')assert.ok(scene.width<=532);
      else assert.equal(scene.stations.length,22);
      const shuttles=scene.routes.filter(r=>r.service.kind==='shuttle');
      assert.deepEqual(shuttles.map(r=>r.service.fromTrack).sort(),[1,2]);
      assert.ok(shuttles.every(r=>r.path.points.every(([,y])=>y===railY(r.service.fromTrack))));
      const east=scene.routes.find(r=>r.service.mission===1554);
      assert.equal(east.service.label,'3D1 PL1 ↔ 3K1 PL2');
      const pos=(raw,t)=>[scene.x(raw),railY(t)];
      const point=id=>pos(pointById[id].x,pointById[id].track);
      const stub=pos(D1_POCKET_END_X,0);
      assert.deepEqual(east.path.points.slice(1,4),[pos(stationX('3K1',1),1),point('P31'),point('P26')]);
      const pf1=pos(displayStationX('3D1',1),1),pf2=pos(displayStationX('3D1',2),2);
      assert.deepEqual(east.path.points.slice(-10),[pf2,pf2,point('P08'),point('P09'),stub,stub,point('P09'),point('P07'),pf1,pf1]);
      assert.deepEqual(east.path.points[0],east.path.points.at(-1));
      assert.ok(scene.routes.every(r=>r.path.points.every(([x])=>x<scene.x(stationX('3B2',1))||x>scene.x(stationX('3D3',1)))));
    }
  }
});

test('1554 screens the reversing stub as a pocket separately from either platform track',()=>{
  const service=selected=>evaluate({failedPoints:['P06'],...selected}).services.find(r=>r.mission===1554);
  const loop=service({blockedTracks:[{station:'3D3',track:1}]});
  assert.deepEqual(loop.spans.find(s=>s.track===0),{track:0,start:D1_POCKET_END_X,end:pointById.P08.x});
  assert.ok(loop.spans.filter(s=>s.track>0).every(s=>s.start===pointById.P08.x));
  for(const selected of [{ra:[7]},{ra:[8]},{tp:[8]},{failedPoints:['P06','P09']}])assert.equal(service(selected),undefined);
});
