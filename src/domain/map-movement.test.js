import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PLANS, POINTS } from '../../tests/fixtures/published-engine.js';
import { AREAS, STATIONS, stationX, pointById } from './network.js';
import { loops } from './routes.js';
import { Gif } from '../map/gif.js';
import { STATION_BADGE_HEIGHT, buildScene, displayStationX, stationBadges, railY, trainPose } from '../map/geometry.js';

function assertMovement(route,scene){
  const service=route.service;
  if(service.animation!=='verified'){
    assert.equal(route.path,null,service.id);
    assert.ok(service.animationReason,service.id+' requires a source-specific explanation');
    assert.equal(route.animationReason,service.animationReason);
    return;
  }
  assert.ok(route.path,service.id);
  const waypoints=service.waypoints.map(v=>[scene.x(v.station?displayStationX(v.station,v.track):v.x),railY(v.track)]);
  assert.deepEqual(route.path.points,waypoints,service.id);
  assert.deepEqual(waypoints[0],waypoints.at(-1),service.id+' must close');
  assert.ok(waypoints.some(([x,y])=>x!==waypoints[0][0]||y!==waypoints[0][1]),service.id+' must move');
  for(const v of service.waypoints)assert.ok(scene.visible(v.x),service.id+' waypoint omitted from '+scene.view);
  for(const id of service.points)assert.ok(scene.points.some(p=>p.id===id),service.id+' missing '+id);
  for(const t of [0,.05,.25,.5,.75,.95,1]){
    const pose=trainPose(route.path,t);
    assert.ok([pose.x,pose.y,pose.angle].every(Number.isFinite),service.id);
  }
}

test('every selectable turnout displays its fault and renders the individually screened services in both views',()=>{
  for(const point of POINTS){
    const scenario={failedPoints:[point.id]},result=evaluate(scenario);
    for(const view of ['compact','full']){
      const scene=buildScene(scenario,result,view,532,true);
      assert.ok(scene.points.some(p=>p.id===point.id),point.id);
      assert.equal(scene.routes.length,result.services.length,point.id);
      for(const route of scene.routes)assertMovement(route,scene);
      assert.ok(scene.routes.some(r=>r.path)||result.checks.length>0,point.id+' needs a playable service or a documented reason');
    }
  }
});

test('registered mission candidates and published ASP patterns share rendering geometry with compact and full exports',()=>{
  const cases=[...[...loops.values()].map(service=>({services:[service]})),...PLANS.map(plan=>evaluate({plan:plan.id}))];
  for(const result of cases)for(const view of ['compact','full']){
    const scene=buildScene({},result,view);
    for(const route of scene.routes)assertMovement(route,scene);
  }
});

test('compact and full views show the entire western train corridor and both published shuttles in the P08 and ASP 08 patterns',()=>{
  const west=['3A1','3A2','3B1','3B2'];
  for(const scenario of [{failedPoints:['P08']},{plan:8,failedPoints:['P08']}]){
    const result=evaluate(scenario);
    for(const [view,width] of [['compact',532],['compact',undefined],['full',undefined]]){
      const scene=buildScene(scenario,result,view,width,true);
      const expectedStations=[...west,'3D1','3D2','3E2','3E3','3K1'];
      for(const code of expectedStations)assert.ok(scene.stations.includes(code),code+' omitted in '+view);
      if(view==='full')assert.deepEqual(scene.stations,STATIONS);
      assert.equal(scene.routes.filter(r=>r.path).length,4);
      const westernTrain=scene.routes.find(r=>r.service.trainMovementNote);
      assert.equal(westernTrain.service.mission,1533);
      assert.deepEqual(westernTrain.service.points,['P02','P01','P05','P06']);
      for(const route of scene.routes)assertMovement(route,scene);
      for(const code of west)for(const track of [1,2])assert.equal(scene.outages.has(code+'-'+track),false);
    }
  }
  const protectedWest={plan:8,ra:[1]};
  const scene=buildScene(protectedWest,evaluate(protectedWest));
  assert.equal(scene.routes.some(r=>r.service.mission===1533),false);
});

test('unconfirmed, incomplete or stationary geometry cannot produce an animated train',()=>{
  const input={id:'unresolved',kind:'loop',points:[],from:'3A1',to:'3K1'};
  const cases=[
    {animation:'schematic',animationReason:'The source gives conflicting east-end turnback points.'},
    {animation:'verified',waypoints:[{x:40,track:2},{x:50,track:3}]},
    {animation:'verified',waypoints:[{x:40,track:1},{x:50,track:1}]},
    {animation:'verified',waypoints:[{x:40,track:1},{x:40,track:1}]},
  ];
  for(const patch of cases){
    const route=buildScene({},{services:[{...input,...patch}]}).routes[0];
    assert.equal(route.path,null);assert.ok(route.animationReason);
    if(patch.animationReason)assert.equal(route.animationReason,patch.animationReason);
  }
});

test('only unavailable platforms and failed points receive alert halos on the two-track P06 pattern',()=>{
  const scenario={failedPoints:['P06']},result=evaluate(scenario);
  for(const view of ['compact','full']){
    const scene=buildScene(scenario,result,view);
    assert.deepEqual([...scene.outages].sort(),['3B2-1','3B2-2','3C2-1','3C2-2','3D3-1','3D3-2']);
    assert.deepEqual(scene.alerts.filter(a=>a.kind==='point').map(a=>a.id),['P06']);
  }
  for(const scenario of [{ra:[1]},{tp:[1]},{blockedTracks:[{station:'3A1',track:1}]}]){
    const scene=buildScene(scenario,evaluate(scenario),'full');
    assert.ok(scene.outages.has('3A1-1'));
    assert.equal(scene.outages.has('3A1-2'),!scenario.blockedTracks);
    assert.ok(!scene.outages.has('3A2-1'));
  }
  assert.equal(buildScene({},evaluate({})).alerts.length,0);
  assert.equal(buildScene({plan:23},evaluate({plan:23}),'full').outages.size,44);
});


test('central stations show two platform badges with independent dashboard and GIF alerts',()=>{
  for(const station of ['3D1','3H1','3J2'])for(const tracks of [[1],[2],[1,2]]){
    const scenario={blockedTracks:tracks.map(track=>({station,track}))};
    for(const view of ['compact','full']){
      const scene=buildScene(scenario,evaluate(scenario),view,532,true);
      assert.ok(scene.stations.includes(station));
      const badges=stationBadges(station);
      assert.equal(badges.length,2);
      assert.deepEqual(badges.map(b=>b.tracks),[[2],[1]]);
      assert.ok(badges[0].y<badges[1].y);
      for(const badge of badges){
        assert.ok(badge.y-STATION_BADGE_HEIGHT/2>railY(2)&&badge.y+STATION_BADGE_HEIGHT/2<railY(1));
        assert.ok(badge.central);
      }
      if(station==='3D1'){
        const badge=badges[0],halfWidth=scene.condensed?16:21;
        const pocketArmAtBadgeTop=scene.x(pointById.P08.x)+(scene.x(pointById.P09.x)-scene.x(pointById.P08.x))*(badge.y-STATION_BADGE_HEIGHT/2-railY(2))/(railY(0)-railY(2));
        assert.ok(scene.x(badge.x)-halfWidth>pocketArmAtBadgeTop+1.4,'D1 badge clears the pocket arm');
      }
      assert.deepEqual([1,2].filter(track=>scene.outages.has(station+'-'+track)),tracks);
      assert.deepEqual(scene.alerts.filter(a=>a.station===station),badges.filter(b=>tracks.includes(b.tracks[0])).map(b=>
        ({kind:'platform',station,track:b.tracks[0],x:scene.x(b.x)+b.offsetX,y:b.y})));
    }
  }
  assert.deepEqual(stationBadges('3J1').map(b=>b.y),[45,249]);
});

test('RA and TP previews retain exact family bounds without activating protections or changing services',()=>{
  const scenario={failedPoints:[],ra:[],tp:[],blockedTracks:[]};
  const result=evaluate(scenario),before=JSON.stringify({scenario,result});
  for(const type of ['ra','tp'])for(const area of AREAS[type])for(const mode of ['compact','full']){
    const scene=buildScene(scenario,result,mode,532,true,{type,id:area.id});
    assert.deepEqual([scene.areaPreview.type,scene.areaPreview.id,scene.areaPreview.start,scene.areaPreview.end],
      [type,area.id,area.start,area.end]);
    assert.ok(scene.visible(area.start)&&scene.visible(area.end));
    assert.ok(scene.x(area.end)>scene.x(area.start));
    assert.deepEqual(scene.areas,[]);
    assert.equal(scene.outages.size,0);
    assert.deepEqual(scene.alerts,[]);
    assert.deepEqual(scene.routes.map(route=>route.service),result.services);
  }
  assert.equal(JSON.stringify({scenario,result}),before);
  assert.equal(buildScene(scenario,result).areaPreview,null);
  assert.equal(buildScene(scenario,result,'compact',532,true,{type:'ra',id:99}).areaPreview,null);
});

test('platform display anchors separate D1 stops from the pocket and preserve the requested station alignment',()=>{
  const aligned=[];
  for(const station of STATIONS)for(const track of [1,2]){
    const raw=stationX(station,track),display=displayStationX(station,track);
    if(display!==raw)aligned.push([station,track,raw,display]);
  }
  assert.deepEqual(aligned,[['3D1',1,594,618],['3D1',2,594,618],
    ['3F1',2,1165,1181],['3J1',2,1632,1649],['3K1',2,1815,1800]]);
  const check={failedPoints:['P07','P08','P09'],blockedTracks:[{station:'3D1',track:1},{station:'3D1',track:2}]};
  for(const mode of ['compact','full']){
    const scene=buildScene(check,evaluate(check),mode,532,true);
    for(const [track,id] of [[1,'P07'],[2,'P08']]){
      assert.ok(scene.x(displayStationX('3D1',track))>scene.alerts.find(a=>a.id===id).x);
      assert.equal(scene.alerts.find(a=>a.station==='3D1'&&a.track===track).x,scene.x(displayStationX('3D1',track)));
    }
    assert.deepEqual(scene.alerts.find(a=>a.id==='P09'),{kind:'point',id:'P09',x:scene.x(545),y:railY(0)});
  }
});


test('animated GIF output includes an infinite loop and timed, distinct frames',async()=>{
  const palette=new Uint8Array(768);
  palette.set([255,0,0,0,0,255],3);
  const gif=new Gif(2,1,palette);
  gif.frame(Uint8Array.of(1,2),0,0,2,1,5,false);
  gif.frame(Uint8Array.of(2,1),0,0,2,1,5,true);
  const output=gif.finish();
  assert.equal(output.type,'image/gif');
  const bytes=Buffer.from(await output.arrayBuffer());
  assert.equal(bytes.toString('ascii',0,6),'GIF89a');
  const loop=bytes.indexOf('NETSCAPE2.0');
  assert.ok(loop>=0);
  assert.deepEqual([...bytes.subarray(loop+11,loop+16)],[3,1,0,0,0]);
  const control=Buffer.from([0x21,0xf9,4]);
  const first=bytes.indexOf(control,loop+16),second=bytes.indexOf(control,first+control.length);
  assert.ok(first>loop&&second>first);
  for(const offset of [first,second]){
    assert.equal(bytes.readUInt16LE(offset+4),5);
    assert.equal(bytes[offset+8],0x2c);
  }
  assert.notDeepEqual(bytes.subarray(first+18,second),bytes.subarray(second+18,-1));
  assert.equal(bytes.at(-1),0x3b);
});
