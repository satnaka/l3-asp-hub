import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from '../../tests/fixtures/published-engine.js';
import { loops, shuttle } from './routes.js';
import { buildScene, colorsFor, trainColor } from '../map/geometry.js';
import { makePalette } from '../map/gif.js';

function routePalette(result,view,theme,width) {
  const scene=buildScene({},result,view,width,true),colors=colorsFor(theme,scene.routes);
  return {scene,colors,byId:Object.fromEntries(scene.routes.map(r=>[r.service.id,colors[r.color]]))};
}

test('DID loops stay distinct while all shuttles share a matching route and train color',()=>{
  for(const scenario of [{failedPoints:['P06']},{failedPoints:['P08']}]){
    const result=evaluate(scenario);
    for(const theme of ['light','dark']){
      const {scene,colors,byId}=routePalette(result,'compact',theme,532);
      const loops=scene.routes.filter(r=>r.service.kind!=='shuttle');
      const shuttles=scene.routes.filter(r=>r.service.kind==='shuttle');
      assert.equal(new Set(Object.values(byId)).size,loops.length+1);
      for(const route of shuttles)assert.equal(colors[route.color],colors.shuttle);
      for(const route of scene.routes)assert.equal(trainColor(route,colors),byId[route.service.id]);
      assert.deepEqual(routePalette(result,'compact',theme).byId,byId);
      assert.deepEqual(routePalette(result,'full',theme).byId,byId);
    }
  }
});

test('large mixed selections do not recycle colors and GIF quantization preserves every swatch',()=>{
  const services=[...loops.values()].slice(0,18).map(s=>({...s,manualSelection:true}));
  services.push(shuttle('3A1','3B1',1),shuttle('3A1','3B1',2));
  for(const theme of ['light','dark']){
    const {scene,colors,byId}=routePalette({services},'compact',theme,532);
    assert.equal(new Set(Object.values(byId)).size,services.length-1);
    assert.deepEqual(routePalette({services:[...services].reverse()},'full',theme).byId,byId);
    const preview={...services[0],id:'glance-'+services[0].id,glance:true};
    const withPreview=routePalette({services:[preview,...services]},'compact',theme);
    for(const route of scene.routes)assert.equal(withPreview.byId[route.service.id],byId[route.service.id]);
    assert.ok(!Object.values(byId).includes(withPreview.byId[preview.id]));
    const {palette,convert}=makePalette(colors);
    for(const color of Object.values(byId)){
      const rgb=color.slice(1).match(/../g).map(v=>parseInt(v,16));
      const index=convert([...rgb,255])[0];
      assert.deepEqual([...palette.slice(index*3,index*3+3)],rgb);
    }
  }
});

test('light-theme infrastructure keeps its high-contrast gray in GIF conversion',()=>{
  const colors=colorsFor('light');
  assert.equal(colors.rail,'#4B5563');
  const rgb=[75,85,99];
  const {palette,convert}=makePalette(colors),index=convert([...rgb,255])[0];
  assert.notEqual(index,0,'Rails must not use the transparent GIF index');
  assert.deepEqual([...palette.slice(index*3,index*3+3)],rgb);
});
