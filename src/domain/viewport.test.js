import assert from 'node:assert/strict';
import test from 'node:test';
import {canvasViewport} from '../map/viewport.js';
import {HEIGHT,buildScene} from '../map/geometry.js';
import {evaluate} from './engine.js';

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
