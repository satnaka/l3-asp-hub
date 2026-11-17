import assert from 'node:assert/strict';
import test from 'node:test';
import {canvasViewport,viewportAnchor,viewportPosition} from '../map/viewport.js';
import {HEIGHT,buildScene} from '../map/geometry.js';
import {evaluate} from '../../tests/fixtures/published-engine.js';

test('fitted diagrams stay inside fractional laptop slots with native or overlay scrollbars',()=>{
  for(const gutter of [0,10,14,17])for(const [w,h] of [[532.6,270.5],[690.5,294.6],[924.5,260.6]]){
    const viewport=canvasViewport(w,h,gutter);
    for(const scenario of [{},{failedPoints:['P06']},{failedPoints:['P08'],ra:[7],tp:[8]}]){
      const scene=buildScene(scenario,evaluate(scenario),'compact',viewport.width,true);
      const width=Math.floor(Math.min(viewport.width,viewport.height*scene.width/HEIGHT));
      assert.ok(width<w-gutter);
      assert.ok(width*HEIGHT/scene.width<h-gutter);
    }
    // Horizontal overflow changes the inner scrollport, not the measured slot.
    const scene=buildScene({},evaluate({}),'full');
    const width=Math.floor(Math.min(Math.max(viewport.width,scene.width),viewport.height*scene.width/HEIGHT));
    assert.ok(width*HEIGHT/scene.width<h-gutter);
  }
});

test('hidden mobile panes do not replace the last useful canvas measurement',()=>{
  assert.equal(canvasViewport(0,0),null);
  assert.equal(canvasViewport(500,0),null);
  assert.equal(canvasViewport(NaN,300),null);
});

test('a user viewport stays on the same infrastructure through faults and protection previews',()=>{
  const original=buildScene({},evaluate({}),'compact',900,true);
  const slot={clientWidth:500,clientHeight:200};
  const width=original.width*1.8;
  const before={scene:original,width,...slot,left:original.x(950)*1.8-250,top:80};
  const anchor=viewportAnchor(before);
  const scenarios=[{failedPoints:['P06']},{ra:[7],tp:[8]}];
  const changed=scenarios.map(scenario=>buildScene(scenario,evaluate(scenario),'compact',900,true));
  changed.push(buildScene({},evaluate({}),'compact',900,true,{type:'ra',id:8}));
  for(const scene of changed){
    const next={scene,width:scene.width*1.8,...slot};
    const position=viewportPosition(anchor,next);
    const restored=viewportAnchor({...next,...position});
    assert.ok(Math.abs(restored.location-anchor.location)<1e-6);
    assert.ok(Math.abs(restored.y-anchor.y)<1e-6);
  }
});

test('zooming a fitted diagram keeps its central infrastructure in view',()=>{
  const scene=buildScene({},evaluate({}),'full');
  const slot={clientWidth:900,clientHeight:400};
  const fitted={scene,width:800,...slot,left:0,top:0};
  const anchor=viewportAnchor(fitted);
  const zoomed={scene,width:1600,...slot};
  const position=viewportPosition(anchor,zoomed);
  const restored=viewportAnchor({...zoomed,...position});
  assert.ok(Math.abs(restored.location-anchor.location)<1e-6);
  assert.ok(Math.abs(restored.y-anchor.y)<1e-6);
});

test('restoring a viewport clamps to the drawing bounds',()=>{
  const scene=buildScene({},evaluate({}),'full');
  const slot={scene,width:600,clientWidth:800,clientHeight:400};
  assert.deepEqual(viewportPosition({location:0,y:0},slot),{left:0,top:0});
  assert.deepEqual(viewportPosition({location:1900,y:HEIGHT},slot),{left:0,top:0});
});
