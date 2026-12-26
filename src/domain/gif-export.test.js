import test from 'node:test';
import assert from 'node:assert/strict';
import {AREAS,POINTS,STATIONS} from './network.js';
import {loops,shuttle} from './routes.js';
import {buildGifScene,buildScene,railY,routePose,stationBadges} from '../map/geometry.js';
import {gifDetails,gifMovements,gifTitle} from '../map/gifLabels.js';

const views=['compact','full'];
const sceneFor=(services,view='full')=>buildGifScene({},{services},view);

test('only the Full Line GIF uses the phone layout, leaving the live view and Compact GIF unchanged',()=>{
  const services=[loops.get(1539)];
  const compact=sceneFor(services,'compact'),full=sceneFor(services,'full');
  const liveFull=buildScene({},{services},'full');
  assert.equal(compact.phone,false);
  assert.ok(compact.breaks.length);
  assert.equal(full.phone,true);
  assert.equal(liveFull.phone,false);
  assert.ok(full.width<liveFull.width);
  assert.throws(()=>sceneFor(services,'unknown'),RangeError);
});

test('ASP downloads use the identifier alone and keep incident markings in the diagram',()=>{
  const scenario={failedPoints:['P02','P12'],ra:[8],tp:[8],blockedTracks:[1,2].map(track=>({station:'3E2',track}))};
  for(const [name,code] of [['ASP 07 · TP8','ASP07'],['asp 13a','ASP13A'],['ASP3B','ASP3B'],['ASP 18 - DID 1618','ASP18']]){
    assert.equal(gifTitle(name),code);
    assert.deepEqual(gifDetails(code,scenario,[]),[]);
  }
  assert.equal(gifTitle('Independent Mission Preview · DID 1539'),'INDEPENDENT MISSION PREVIEW');
  assert.deepEqual(gifDetails('NEW SCENARIO',scenario,[]),['3E2 PF1 & PF2 - Out Of Service']);
  for(const view of views){
    const scene=buildGifScene(scenario,{},view);
    assert.deepEqual(scene.areas.map(a=>a.type+a.id),['ra8','tp8']);
    assert.deepEqual(scene.alerts.filter(a=>a.kind==='point').map(a=>a.id),scenario.failedPoints);
    assert.ok(scene.outages.has('3E2-1')&&scene.outages.has('3E2-2'));
  }
});

test('modified and unsaved ASPs export their own movements with no written point or key summary',()=>{
  const incident={failedPoints:['P08'],ra:[7],tp:[7,8]};
  for(const name of ['Modified ASP 08','ASP 08 with modification','Modified ASP 08 · Point 08 Failure']){
    assert.equal(gifTitle(name),'MODIFIED ASP08');
    assert.deepEqual(gifDetails(gifTitle(name),incident,[]),[]);
  }
  for(const name of ['New Scenario','Movement Preview']){
    assert.equal(gifTitle(name),'CUSTOM ASP');
    assert.deepEqual(gifDetails(gifTitle(name),incident,[]),[]);
  }
  const services=[loops.get(1594),loops.get(1533),shuttle('3B2','3C2',2),shuttle('3E1','3E2',1)];
  for(const view of views){
    const scene=buildGifScene(incident,{services},view);
    assert.deepEqual(scene.areas.map(a=>a.type+a.id),['ra7','tp7','tp8']);
    assert.ok(scene.alerts.some(a=>a.id==='P08'));
    assert.deepEqual(gifMovements(scene.routes).map(m=>m.endpoints),
      ['3E2 ↔ 3K1','3A1 ↔ 3B2','3B2 ↔ 3C2','3E1 ↔ 3E2']);
  }
});

test('turnbacks and shuttles count independently and omit DID numbers in all GIF formats',()=>{
  const first={...shuttle('3G2','3H1',2),mission:1332};
  const second=shuttle('3G1','3G2',1);
  const names=(services,view)=>gifMovements(sceneFor(services,view).routes)
    .map(m=>m.label+' - '+m.endpoints+' ('+m.tracks+')');
  for(const view of views){
    assert.deepEqual(names([first,loops.get(1539)],view),
      ['Turnback - 3A1 ↔ 3K1 (both tracks)','Shuttle - 3G2 ↔ 3H1 (Track 2)']);
    assert.deepEqual(names([loops.get(1533),loops.get(1594)],view),
      ['Turnback 1 - 3A1 ↔ 3B2 (both tracks)','Turnback 2 - 3E2 ↔ 3K1 (both tracks)']);
    assert.deepEqual(names([first,loops.get(1618),second,loops.get(1569)],view),[
      'Turnback 1 - 3J1 ↔ 3K1 (both tracks)','Turnback 2 - 3A1 ↔ 3G1 (both tracks)',
      'Shuttle 1 - 3G2 ↔ 3H1 (Track 2)','Shuttle 2 - 3G1 ↔ 3G2 (Track 1)',
    ]);
  }
});

test('one shuttle label can represent both tracks without merging the trains or losing their markers',()=>{
  const services=[shuttle('3E4','3E6',1),shuttle('3E6','3E4',2)];
  const {routes}=sceneFor(services);
  const before=structuredClone(routes);
  assert.deepEqual(gifMovements(routes),[{label:'Shuttle',endpoints:'3E4 ↔ 3E6',tracks:'both tracks',color:'shuttle',markers:[]}]);
  assert.deepEqual(gifMovements(routes,true)[0].markers,routes.map(r=>r.markerCode));
  assert.deepEqual(routes,before);
  assert.equal(routes.length,2);
});

test('Full Line GIF preserves all 22 stations and every point in a single continuous row',()=>{
  const scene=sceneFor([loops.get(1539)]);
  assert.deepEqual(scene.stations,STATIONS);
  assert.deepEqual(scene.points,POINTS);
  assert.deepEqual(scene.breaks,[]);
  const last=new Map();
  for(const station of scene.stations)for(const b of stationBadges(station)){
    const position=scene.x(b.x);
    if(last.has(b.y))assert.ok(position-last.get(b.y)>=50,'label clearance at '+station);
    last.set(b.y,position);
  }
  const [route]=scene.routes;
  let previous=routePose(route,0);
  for(let i=1;i<=800;i++){
    const pose=routePose(route,i/800);
    assert.ok(pose.y>=railY(2)&&pose.y<=railY(1));
    assert.ok(Math.hypot(pose.x-previous.x,pose.y-previous.y)<6);
    previous=pose;
  }
  const incident=buildGifScene({ra:[8],tp:[8]},{services:[loops.get(1533),loops.get(1594)]},'full');
  const stop=incident.routes[1].path.points.at(-5);
  assert.ok(stop[0]-incident.x(AREAS.ra.find(area=>area.id===8).end)>14);
});
