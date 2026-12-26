import test from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS} from './network.js';
import {buildScene,displayStationX,railY} from '../map/geometry.js';
import {fleetAxis,fleetKeyMove,fleetLocation,fleetX} from '../map/fleetPosition.js';

const scene=buildScene({}, {}, 'full');
const axes={1:fleetAxis(scene,1),2:fleetAxis(scene,2)};

test('Fleet markers align with the actual platform dots on both tracks',()=>{
  for(const track of [1,2])for(const [index,station] of STATIONS.entries()){
    const x=scene.x(displayStationX(station,track));
    assert.equal(fleetX(axes[track],index),x);
    assert.deepEqual(fleetLocation(axes,x,railY(track)),{track,position:index});
    if(index===STATIONS.length-1)continue;
    const halfway=fleetX(axes[track],index+.5);
    assert.deepEqual(fleetLocation(axes,halfway,railY(track)),{track,position:index+.5});
  }
});

test('A drag can move across tracks, snap near a station and stop at either terminus',()=>{
  const move=position=>fleetLocation(axes,fleetX(axes[1],position),railY(2));
  assert.deepEqual(move(6.07),{track:2,position:6});
  assert.deepEqual(move(6.38),{track:2,position:6.38});
  assert.deepEqual(move(6.93),{track:2,position:7});
  assert.equal(fleetLocation(axes,-10,railY(1)).position,0);
  assert.equal(fleetLocation(axes,scene.width+10,railY(1)).position,STATIONS.length-1);
});

test('Arrow keys select the nearest station in that direction or adjust fractions with Shift',()=>{
  const train={track:1,position:2.5};
  assert.deepEqual(fleetKeyMove(train,'ArrowUp'),{track:2,position:2.5});
  assert.equal(fleetKeyMove(train,'ArrowLeft').position,2);
  assert.equal(fleetKeyMove(train,'ArrowRight').position,3);
  assert.equal(fleetKeyMove(train,'ArrowRight',true).position,2.6);
  assert.equal(fleetKeyMove({track:1,position:0},'ArrowLeft').position,0);
  assert.equal(fleetKeyMove(train,'Tab'),null);
});
