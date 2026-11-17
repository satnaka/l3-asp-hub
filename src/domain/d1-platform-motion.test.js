import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../../tests/fixtures/published-engine.js';
import { pointById, stationX } from './network.js';
import { loops, D1_POCKET_END_X } from './routes.js';
import { buildScene, displayStationX, railY, routePose, stationBadges, trainPose } from '../map/geometry.js';

const d1Services=[...loops.values()].filter(service=>service.waypoints&&service.points.includes('P09'));
const samePosition=(pose,x,y)=>Math.abs(pose.x-x)<1e-7&&Math.abs(pose.y-y)<1e-7;

function platformDwellIndex(service,track){
  return service.waypoints.findIndex((step,index)=>index>0&&step.station==='3D1'&&step.track===track&&
    service.waypoints[index-1].station==='3D1'&&service.waypoints[index-1].track===track);
}

test('each confirmed D1 pocket route stops at both platform badges before continuing its turnback',()=>{
  for(const service of d1Services)for(const [view,width,fit] of [
    ['compact',532,true],['compact',1100,true],['compact',undefined,false],['full',undefined,false],
  ]){
    const scene=buildScene({},{services:[service]},view,width,fit),route=scene.routes[0];
    for(const track of [1,2]){
      const index=platformDwellIndex(service,track);
      assert.ok(index>0,service.id+' PF'+track+' has a dwell');
      const badge=stationBadges('3D1').find(item=>item.tracks[0]===track);
      const x=scene.x(badge.x)+badge.offsetX,y=railY(track);
      assert.equal(x,scene.x(displayStationX('3D1',track)),'badge and rail stop share their anchor');
      assert.deepEqual(route.path.points[index],[x,y]);
      assert.deepEqual(route.path.points[index-1],[x,y]);
      const begin=route.path.lengths[index-1],end=route.path.lengths[index];
      assert.ok(end>begin,'the station stop has nonzero animation duration');
      for(const fraction of [.1,.5,.9]){
        const pose=trainPose(route.path,(begin+(end-begin)*fraction)/route.path.total);
        assert.ok(samePosition(pose,x,y),service.id+' stays exactly at PF'+track+' throughout the stop');
      }
      assert.ok(x>scene.x(pointById[track===1?'P07':'P08'].x),'the platform stop is beyond the pocket point');
      assert.ok(x<scene.x(displayStationX('3D2',track)),'D1 stays before D2');
    }
    for(const id of ['P07','P09','P08']){
      const index=service.waypoints.findIndex(step=>step.point===id),point=pointById[id];
      assert.deepEqual(route.path.points[index],[scene.x(point.x),railY(point.track)],id+' keeps its infrastructure anchor');
    }
  }
});

test('ASP 09 and ASP 10 retain the PF1 to pocket to PF2 sequence and source-coordinate protection footprint',()=>{
  for(const plan of [9,10]){
    const service=evaluate({plan}).services.find(item=>item.mission===1541);
    assert.ok(service);
    const first=service.waypoints.findIndex(step=>step.station==='3D1');
    assert.deepEqual(service.waypoints.slice(first,first+10).map(step=>step.station?'PF'+step.track:step.point||'pocket'),
      ['PF1','PF1','P07','P09','pocket','pocket','P09','P08','PF2','PF2']);
    for(const step of service.waypoints.filter(step=>step.station==='3D1'))assert.equal(step.x,stationX('3D1',step.track));
    for(const track of [1,2])assert.equal(service.spans.find(span=>span.track===track).end,stationX('3D1',track));
    assert.deepEqual(service.spans.find(span=>span.track===0),{track:0,start:D1_POCKET_END_X,end:pointById.P07.x});
  }
  for(const mission of [1553,1554]){
    const service=loops.get(mission);
    assert.deepEqual(service.waypoints.slice(-10).map(step=>step.station?'PF'+step.track:step.point||'pocket'),
      ['PF2','PF2','P08','P09','pocket','pocket','P09','P07','PF1','PF1']);
    for(const track of [1,2])assert.equal(service.spans.find(span=>span.track===track).start,pointById.P07.x);
  }
});

test('compact and full GIF frame sampling preserves stationary frames at both D1 platform stops',()=>{
  for(const plan of [4,9,10])for(const view of ['compact','full']){
    // exportGif builds the same native-size scene and samples routePose at 20 fps.
    const scene=buildScene({plan},evaluate({plan}),view);
    const route=scene.routes.find(item=>item.service.points.includes('P09'));
    const frames=scene.cycleSeconds*20;
    const poses=Array.from({length:frames},(_,frame)=>routePose(route,frame/frames));
    for(const track of [1,2]){
      const x=scene.x(displayStationX('3D1',track)),y=railY(track);
      assert.ok(poses.some((pose,index)=>index>0&&samePosition(pose,x,y)&&samePosition(poses[index-1],x,y)),
        'ASP '+plan+' '+view+' exports consecutive stationary PF'+track+' frames');
    }
  }
});
