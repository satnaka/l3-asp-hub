import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PLANS } from '../../tests/fixtures/published-engine.js';
import { STATIONS, stationX } from './network.js';
import { interstationSegments, normaliseStrandedTrains } from './strandedTrains.js';
import { loops, shuttle } from './routes.js';
import { buildScene, displayStationX, railY, strandedTrainLocationAtX, strandedTrainLocationAtPoint, strandedTrainLocationInSegment, strandedTrainPlacement, strandedTrainOccupiedIntervals } from '../map/geometry.js';

const modes = [
  ['Compact Dashboard', 'compact', 532, true],
  ['Compact GIF', 'compact', undefined, false],
  ['Full Line Dashboard', 'full', undefined, false],
  ['Full Line GIF', 'full-gif', undefined, false],
];
const positionX=(scene,segment,position)=>scene.x(displayStationX(segment.from,segment.track)+
  (displayStationX(segment.to,segment.track)-displayStationX(segment.from,segment.track))*position);

test('interstation click intervals follow real adjacent stations on both displayed rails', () => {
  for (const [, view, width, fit] of modes) {
    const scene = buildScene({}, { services: [] }, view, width, fit);
    assert.equal(scene.interstationSegments.length, (STATIONS.length - 1) * 2);
    for (const track of [1, 2]) {
      const actual = scene.interstationSegments.filter(segment => segment.track === track);
      assert.deepEqual(actual.map(({ from, to }) => [from, to]), interstationSegments(track).map(({ from, to }) => [from, to]));
      for (const segment of actual) {
        assert.equal(segment.x1, scene.x(displayStationX(segment.from, track)));
        assert.equal(segment.x2, scene.x(displayStationX(segment.to, track)));
        assert.equal(segment.y, railY(track));
        assert.ok(segment.x2 > segment.x1);
      }
    }
  }
});

test('stranded positions stay between their displayed endpoints in dashboard and GIF scenes', () => {
  for (const track of [1, 2]) for (const gap of interstationSegments(track)) {
    const marker = { id: 'stranded-test', from: gap.from, to: gap.to, track, position: .37 };
    const scenario = { strandedTrains: [marker] };
    for (const [name, view, width, fit] of modes) {
      const scene = buildScene(scenario, { services: [] }, view, width, fit);
      const rendered = scene.strandedTrains[0];
      const segment = scene.interstationSegments.find(item => item.from === gap.from && item.to === gap.to && item.track === track);
      assert.ok(scene.stations.includes(gap.from) && scene.stations.includes(gap.to), name);
      assert.ok(segment.visible, name);
      assert.ok(!scene.breaks.some(x => x > segment.x1 && x < segment.x2), name + ': no omitted section inside marker gap');
      assert.deepEqual(rendered.pose, { x: positionX(scene,segment,.37), y: railY(track), angle: 0 });
      assert.deepEqual(scene.alerts, [{ kind: 'stranded-train', id: marker.id, x: rendered.x, y: rendered.y }], name + ': marker-only scenes retain a GIF pulse');
      assert.deepEqual(scene.routes, []);
      assert.equal(scene.outages.size, 0);
    }
    assert.deepEqual(scenario, { strandedTrains: [marker] });
  }
});

test('stranded train markers do not alter plan evaluation, routes or blocked platforms', () => {
  const marker = { id: 'stranded-reference', from: '3F1', to: '3F2', track: 2, position: .5 };
  for (const plan of PLANS) {
    const original = { plan: plan.id };
    const marked = { ...original, strandedTrains: [marker] };
    const result = evaluate(original);
    assert.deepEqual(evaluate(marked), result, 'ASP ' + plan.id);
    const before = buildScene(original, result, 'full');
    const after = buildScene(marked, result, 'full');
    assert.deepEqual(after.routes, before.routes, 'ASP ' + plan.id + ': movement geometry unchanged');
    assert.deepEqual(after.outages, before.outages, 'ASP ' + plan.id + ': outage rules unchanged');
  }
});

test('invalid marker data is not rendered as a guessed position', () => {
  const scene = buildScene({ strandedTrains: [
    { id: 'bad-gap', from: '3A1', to: '3K1', track: 1, position: .5 },
    { id: 'bad-track', from: '3A1', to: '3A2', track: 0, position: .5 },
    { id: 'bad-position', from: '3A1', to: '3A2', track: 1, position: NaN },
  ] }, { services: [] });
  assert.deepEqual(scene.strandedTrains, []);
  assert.deepEqual(scene.alerts, []);
});

test('dragging a marker resolves adjacent gaps on the same track in either direction', () => {
  for(const [,view,width,fit] of modes)for(const track of [1,2]){
    const marker={id:'drag-test',from:'3F1',to:'3F2',track,position:.5};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},view,width,fit);
    for(const segment of scene.interstationSegments.filter(item=>item.track===track)){
      const moved=strandedTrainLocationAtX(scene,scene.strandedTrains[0],positionX(scene,segment,.73));
      assert.equal(moved.id,marker.id);
      assert.equal(moved.track,track);
      assert.deepEqual([moved.from,moved.to],[segment.from,segment.to]);
      assert.ok(Math.abs(moved.position-.73)<1e-10);
      assert.deepEqual(normaliseStrandedTrains([moved]),[moved]);
    }
    assert.deepEqual(scene.scenario.strandedTrains,[marker]);
  }
});

test('vertical and diagonal drags reach either track while retaining the marker and Train ID', () => {
  for(const [,view,width,fit] of modes)for(const track of [1,2]){
    const targetTrack=3-track;
    for(const gap of interstationSegments(track)){
      const marker={id:'cross-track',trainId:'001aB',from:gap.from,to:gap.to,track,position:.37};
      const scene=buildScene({strandedTrains:[marker]},{services:[]},view,width,fit);
      const rendered=scene.strandedTrains[0];
      const vertical=strandedTrainLocationAtPoint(scene,rendered,rendered.x,railY(targetTrack));
      assert.deepEqual([vertical.id,vertical.trainId,vertical.from,vertical.to,vertical.track],
        [marker.id,marker.trainId,marker.from,marker.to,targetTrack]);
      assert.ok(Math.abs(vertical.position-marker.position)<1e-10);
      const destination=scene.interstationSegments.find(item=>item.track===targetTrack&&item.from==='3E6');
      const diagonal=strandedTrainLocationAtPoint(scene,rendered,positionX(scene,destination,.81),railY(targetTrack));
      assert.deepEqual([diagonal.from,diagonal.to,diagonal.track],['3E6','3F1',targetTrack]);
      assert.ok(Math.abs(diagonal.position-.81)<1e-10);
      assert.equal(diagonal.trainId,marker.trainId);
      assert.deepEqual(scene.scenario.strandedTrains,[marker],'drag resolution does not mutate the scenario');
    }
  }
});

test('cross-track snapping chooses the nearest rail, keeps midpoint ties, and rejects invalid coordinates', () => {
  const middle=(railY(1)+railY(2))/2;
  for(const track of [1,2]){
    const marker={id:'snap-track',from:'3A1',to:'3A2',track,position:.5};
    const scene=buildScene({strandedTrains:[marker]},{services:[]});
    const x=scene.strandedTrains[0].x;
    assert.equal(strandedTrainLocationAtPoint(scene,marker,x,middle).track,track);
    assert.equal(strandedTrainLocationAtPoint(scene,marker,x,middle-1).track,2);
    assert.equal(strandedTrainLocationAtPoint(scene,marker,x,middle+1).track,1);
    for(const bad of [NaN,Infinity,-Infinity,undefined,null,'100']){
      assert.equal(strandedTrainLocationAtPoint(scene,marker,bad,railY(2)),null);
      assert.equal(strandedTrainLocationAtPoint(scene,marker,x,bad),null);
    }
    assert.equal(strandedTrainLocationAtPoint(null,marker,x,railY(2)),null);
    assert.equal(strandedTrainLocationAtPoint(scene,{...marker,track:0},x,railY(2)),null);
  }
});

test('cross-track placement checks the destination service and allows leaving an occupied source track', () => {
  for(const [,view,width,fit] of modes)for(const track of [1,2]){
    const targetTrack=3-track;
    const marker={id:'cross-service',from:'3A2',to:'3B1',track,position:.5};
    const destinationService=buildScene({strandedTrains:[marker]},{services:[shuttle('3A1','3B2',targetTrack)]},view,width,fit);
    const blocked=strandedTrainLocationAtPoint(destinationService,marker,destinationService.strandedTrains[0].x,railY(targetTrack));
    assert.equal(strandedTrainPlacement(destinationService,marker).allowed,true);
    assert.equal(strandedTrainPlacement(destinationService,blocked).allowed,false);
    const sourceService=buildScene({strandedTrains:[marker]},{services:[shuttle('3A1','3B2',track)]},view,width,fit);
    const clear=strandedTrainLocationAtPoint(sourceService,marker,sourceService.strandedTrains[0].x,railY(targetTrack));
    assert.equal(strandedTrainPlacement(sourceService,marker).allowed,false);
    assert.equal(strandedTrainPlacement(sourceService,clear).allowed,true);
    const mission=buildScene({strandedTrains:[marker]},{services:[loops.get(1533)]},view,width,fit);
    const missionDrop=strandedTrainLocationAtPoint(mission,marker,mission.strandedTrains[0].x,railY(targetTrack));
    assert.equal(strandedTrainPlacement(mission,missionDrop).allowed,false,'active Mission ID occupies destination');
    const freeGap=mission.interstationSegments.find(item=>item.track===targetTrack&&item.from==='3C2');
    const freeDrop=strandedTrainLocationAtPoint(mission,marker,positionX(mission,freeGap,.5),railY(targetTrack));
    assert.equal(strandedTrainPlacement(mission,freeDrop).allowed,true,'service elsewhere does not block the whole destination track');
  }
});

test('a cross-track drop retains its destination and ID in compact and full GIF scenes', () => {
  for(const track of [1,2]){
    const marker={id:'cross-export',trainId:'007X',from:'3A1',to:'3A2',track,position:.25};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},'compact',532,true);
    const targetTrack=3-track;
    const destination=scene.interstationSegments.find(item=>item.track===targetTrack&&item.from==='3E6');
    const moved=strandedTrainLocationAtPoint(scene,marker,positionX(scene,destination,.6),railY(targetTrack));
    const saved=JSON.parse(JSON.stringify({strandedTrains:[moved]}));
    for(const [name,view,width,fit] of modes){
      const restored=buildScene(saved,{services:[]},view,width,fit);
      const actual=restored.strandedTrains[0];
      assert.equal(actual.track,targetTrack,name);
      assert.equal(actual.y,railY(targetTrack),name);
      assert.equal(actual.trainId,marker.trainId,name);
      assert.ok(Math.abs(actual.x-positionX(restored,destination,.6))<1e-8,name);
      assert.deepEqual(strandedTrainLocationAtPoint(restored,actual,actual.x,actual.y),moved,name);
    }
  }
});

test('drag positions clamp at the mainline station extent and retain boundary/no-op identity', () => {
  for(const track of [1,2])for(const [,view,width,fit] of modes){
    const marker={id:'drag-clamp',from:'3F1',to:'3F2',track,position:.42};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},view,width,fit);
    const rail=scene.interstationSegments.filter(item=>item.track===track);
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,-10000),{id:marker.id,from:rail[0].from,to:rail[0].to,track,position:0});
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,10000),{id:marker.id,from:rail.at(-1).from,to:rail.at(-1).to,track,position:1});
    assert.deepEqual(strandedTrainLocationAtX(scene,scene.strandedTrains[0],scene.strandedTrains[0].x),marker);
    const current=rail.find(item=>item.from===marker.from&&item.to===marker.to);
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,current.x1),{...marker,position:0});
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,current.x2),{...marker,position:1});
  }
});

test('dragging into an omitted compact gap persists through save and both GIF scene formats', () => {
  for(const track of [1,2]){
    const marker={id:'drag-compact',from:'3A1',to:'3A2',track,position:.25};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},'compact',532,true);
    const gap=scene.interstationSegments.find(item=>item.track===track&&item.from==='3E4'&&item.to==='3E5');
    assert.equal(gap.visible,false,'test destination is initially omitted');
    const moved=strandedTrainLocationAtX(scene,marker,positionX(scene,gap,.6));
    const saved=JSON.parse(JSON.stringify({strandedTrains:[moved]}));
    for(const [name,view,width,fit] of modes){
      const restored=buildScene(saved,{services:[]},view,width,fit);
      const target=restored.interstationSegments.find(item=>item.track===track&&item.from===moved.from&&item.to===moved.to);
      const actual=restored.strandedTrains[0];
      assert.ok(target.visible,name);
      assert.ok(Math.abs(actual.x-positionX(restored,target,.6))<1e-8,name);
      assert.equal(actual.y,railY(track));
      assert.deepEqual(strandedTrainLocationAtX(restored,actual,actual.x),moved);
      assert.equal(restored.alerts[0].kind,'stranded-train');
    }
  }
});

test('moving a marker to the other track preserves all 23 plan evaluations and routing geometry', () => {
  const marker={id:'drag-plan',from:'3A1',to:'3A2',track:1,position:.5};
  for(const plan of PLANS){
    const scenario={plan:plan.id,strandedTrains:[marker]},result=evaluate(scenario);
    const before=buildScene(scenario,result,'full');
    const gap=before.interstationSegments.find(item=>item.track===2&&item.to==='3K1');
    const moved=strandedTrainLocationAtPoint(before,marker,(gap.x1+gap.x2)/2,railY(2));
    assert.equal(moved.track,2);
    const updated={...scenario,strandedTrains:[moved]};
    assert.deepEqual(evaluate(updated),result,'ASP '+plan.id);
    const after=buildScene(updated,result,'full');
    assert.deepEqual(after.routes,before.routes);
    assert.deepEqual(after.outages,before.outages);
  }
});

test('drag helper rejects invalid coordinates, malformed markers and missing same-track geometry', () => {
  const marker={id:'drag-invalid',from:'3A1',to:'3A2',track:1,position:.5};
  const scene=buildScene({strandedTrains:[marker]},{services:[]});
  for(const x of [NaN,Infinity,-Infinity,undefined,null,'100'])assert.equal(strandedTrainLocationAtX(scene,marker,x),null);
  assert.equal(strandedTrainLocationAtX(scene,{...marker,track:0},100),null);
  assert.equal(strandedTrainLocationAtX(scene,{...marker,to:'3K1'},100),null);
  assert.equal(strandedTrainLocationAtX(null,marker,100),null);
  assert.equal(strandedTrainLocationAtX({interstationSegments:scene.interstationSegments.filter(item=>item.track===2)},marker,100),null);
});

test('placement excludes only the same-track shuttle section, including its endpoints', () => {
  for(const [,view,width,fit] of modes){
    const scene=buildScene({},{services:[shuttle('3A2','3B2',1)]},view,width,fit);
    const location={from:'3A2',to:'3B1',track:1,position:.5};
    assert.equal(strandedTrainPlacement(scene,location).allowed,false);
    assert.equal(strandedTrainPlacement(scene,{...location,track:2}).allowed,true);
    assert.equal(strandedTrainPlacement(scene,{from:'3B2',to:'3C2',track:1,position:.5}).allowed,true);
    assert.equal(strandedTrainPlacement(scene,{from:'3B2',to:'3C2',track:1,position:0}).allowed,false);
    assert.equal(strandedTrainPlacement(scene,{from:'3B2',to:'3C2',track:1,position:.001}).allowed,true);
    assert.deepEqual(strandedTrainOccupiedIntervals(scene,2),[]);
  }
});

test('committed loop paths leave the actual gap between western and eastern services available', () => {
  for(const [,view,width,fit] of modes){
    const scene=buildScene({},{services:[loops.get(1533),loops.get(1606)]},view,width,fit);
    for(const track of [1,2]){
      assert.equal(strandedTrainPlacement(scene,{from:'3A2',to:'3B1',track,position:.5}).allowed,false);
      assert.equal(strandedTrainPlacement(scene,{from:'3F1',to:'3F2',track,position:.5}).allowed,false);
      assert.equal(strandedTrainPlacement(scene,{from:'3C2',to:'3D3',track,position:.5}).allowed,true);
    }
  }
});

test('schematic spans cover only their plotted fraction and do not override verified path geometry', () => {
  const start=stationX('3A1',1),end=(start+stationX('3A2',1))/2;
  const schematic={id:'schematic-test',from:'3A1',to:'3A2',points:[],animation:'schematic',spans:[{start,end,track:1}]};
  for(const [,view,width,fit] of modes){
    const scene=buildScene({},{services:[schematic]},view,width,fit);
    const location={from:'3A1',to:'3A2',track:1,position:.25};
    assert.equal(strandedTrainPlacement(scene,location).allowed,false);
    assert.equal(strandedTrainPlacement(scene,{...location,position:.75}).allowed,true);
    assert.equal(strandedTrainPlacement(scene,{...location,track:2}).allowed,true);
    const actual=shuttle('3A1','3A2',1);
    const plotted=buildScene({},{services:[{...actual,spans:[{start,end:stationX('3K1',1),track:1}]}]},view,width,fit);
    assert.equal(strandedTrainPlacement(plotted,{from:'3F1',to:'3F2',track:1,position:.5}).allowed,true);
  }
});

test('crossover diagonals do not occupy their projected horizontal span on the opposite rail', () => {
  const service={id:'crossing-test',from:'3A1',to:'3C2',points:[],animation:'verified',waypoints:[
    {x:102,track:1},{x:200,track:2},{x:300,track:2},{x:394,track:1},{x:102,track:1},
  ]};
  const scene=buildScene({},{services:[service]},'full');
  const marker={id:'crossing-marker',from:'3A1',to:'3A2',track:2,position:.5};
  for(const [x,allowed] of [[150,true],[200,false],[250,false],[300,false],[350,true]]){
    const location=strandedTrainLocationAtX(scene,marker,scene.x(x));
    assert.equal(strandedTrainPlacement(scene,location).allowed,allowed,'Track 2 at '+x);
  }
});

test('transient mission glances do not prevent placement or remove an existing marker', () => {
  const marker={id:'saved-marker',from:'3A1',to:'3A2',track:2,position:.5};
  for(const [,view,width,fit] of modes){
    const service=shuttle('3A1','3B2',2);
    const scene=buildScene({strandedTrains:[marker]},{services:[{...service,glance:true}]},view,width,fit);
    assert.equal(strandedTrainPlacement(scene,marker).allowed,true);
    assert.deepEqual(strandedTrainOccupiedIntervals(scene,2),[]);
    const active=buildScene({strandedTrains:[marker]},{services:[service]},view,width,fit);
    assert.equal(strandedTrainPlacement(active,marker).allowed,false);
    assert.equal(active.strandedTrains[0].id,marker.id,'existing marker is preserved');
    assert.ok(active.alerts.some(alert=>alert.kind==='stranded-train'&&alert.id===marker.id),'existing marker remains in GIF output');
  }
});

test('train IDs persist when dragged into another gap and through GIF scene construction', () => {
  const marker={id:'identified-train',trainId:'  0016-A  ',from:'3A1',to:'3A2',track:1,position:.5};
  const scene=buildScene({strandedTrains:[marker]},{services:[]},'compact',532,true);
  const target=scene.interstationSegments.find(item=>item.track===1&&item.from==='3F1');
  const moved=strandedTrainLocationAtX(scene,scene.strandedTrains[0],(target.x1+target.x2)/2);
  assert.equal(moved.trainId,'0016-A');
  for(const view of ['compact','full']){
    const saved=JSON.parse(JSON.stringify({strandedTrains:[moved]}));
    const exported=buildScene(saved,{services:[]},view);
    assert.equal(exported.strandedTrains[0].trainId,'0016-A');
  }
});

test('Add Train converts rendered clicks back to the same logical position across all views', () => {
  for(const [,view,width,fit] of modes){
    const scene=buildScene({},{services:[]},view,width,fit);
    for(const segment of scene.interstationSegments)for(const position of [.15,.55,.85]){
      const location=strandedTrainLocationInSegment(scene,segment,positionX(scene,segment,position));
      assert.deepEqual([location.from,location.to,location.track],[segment.from,segment.to,segment.track]);
      assert.ok(Math.abs(location.position-position)<1e-10);
      const marker={id:'click-marker',...location};
      const full=buildScene({strandedTrains:[marker]},{services:[]},'full');
      assert.ok(Math.abs(full.strandedTrains[0].x-positionX(full,segment,position))<1e-8);
    }
    const segment=scene.interstationSegments[0];
    assert.equal(strandedTrainLocationInSegment(scene,segment,segment.x1-1).position,0);
    assert.equal(strandedTrainLocationInSegment(scene,segment,segment.x2+1).position,1);
    assert.equal(strandedTrainLocationInSegment(scene,segment,NaN),null);
    assert.equal(strandedTrainLocationInSegment(scene,{...segment,to:'3K1'},segment.x1),null);
  }
});

test('compact placement matches full-line placement at each registered loop approach and crossover boundary', () => {
  for(const service of loops.values()){
    const full=buildScene({},{services:[service]},'full');
    const compact=buildScene({},{services:[service]},'compact',532,true);
    for(const vertex of service.waypoints||[]){
      if(vertex.track!==1&&vertex.track!==2)continue;
      const marker={id:'boundary-marker',from:'3A1',to:'3A2',track:vertex.track,position:.5};
      const raw=vertex.station?displayStationX(vertex.station,vertex.track):vertex.x;
      for(const offset of [-.00001,0,.00001]){
        const location=strandedTrainLocationAtX(full,marker,full.x(raw+offset));
        assert.equal(strandedTrainPlacement(compact,location).allowed,strandedTrainPlacement(full,location).allowed,
          'DID '+service.mission+' Track '+vertex.track+' at '+(raw+offset));
      }
    }
  }
  const scene=buildScene({},{services:[loops.get(1544)]},'compact',532,true);
  assert.equal(strandedTrainPlacement(scene,{from:'3B2',to:'3C2',track:1,position:.6}).allowed,false,
    'previous compact/full discrepancy is rejected consistently');
});
