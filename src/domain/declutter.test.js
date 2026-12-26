import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPreferences,displayStorageKey} from '../map/displayPreferences.js';
import {diagramFocus,zoomPosition} from '../map/viewport.js';
import {HEIGHT} from '../map/geometry.js';

test('guest starts decluttered and each editor starts with both rows visible',()=>{
  for(const invalid of [null,'{','null','{"timer":true}','{"timer":false,"controls":0}']){
    assert.deepEqual(displayPreferences(undefined,invalid),{timer:false,controls:false,metrics:false});
    assert.deepEqual(displayPreferences(12,invalid),{timer:true,controls:true,metrics:false});
  }
  assert.equal(displayStorageKey(null),displayStorageKey(undefined));
  assert.notEqual(displayStorageKey(null),displayStorageKey('guest'));
  assert.notEqual(displayStorageKey('a'),displayStorageKey('b'));
});

test('only independent display choices are restored',()=>{
  for(const timer of [true,false])for(const controls of [true,false]){
    const saved=JSON.stringify({timer,controls,extra:'ignored'});
    for(const id of [undefined,'a'])assert.deepEqual(displayPreferences(id,saved),{timer,controls,metrics:false});
  }
});

test('zoom follows the cursor in scaled workspaces and only claims the visible artboard',()=>{
  const port={left:80,top:100,width:800,right:880,bottom:540};
  const art={left:40,top:160,right:1040,bottom:460,width:1000,height:300};
  for(const [x,y] of [[65,300],[90,130],[900,205],[325,487]]){
    assert.equal(diagramFocus({x,y},port,art,1000),null);
  }
  const focus=diagramFocus({x:640,y:310},port,art,1000);
  assert.deepEqual(focus,{u:.6,v:.5,x:700,y:262.5});
  assert.deepEqual(zoomPosition(focus,{width:2000,scene:{width:HEIGHT*2},clientWidth:1000,clientHeight:550}),{left:500,top:237.5});
});

test('a fully fitted axis stays centered, and a zoomed viewport is clamped at the edge',()=>{
  const bounds={width:800,scene:{width:HEIGHT*2},clientWidth:600,clientHeight:450};
  assert.deepEqual(zoomPosition({u:1,v:1,x:30,y:30},bounds),{left:200,top:0});
  assert.deepEqual(zoomPosition({u:0,v:0,x:50,y:50},bounds),{left:0,top:0});
});

test('displaying distance and time requires an explicit opt-in for each viewer',()=>{
  for(const id of [undefined,12]){
    for(const metrics of [false,true,1,'true',null]){
      const saved=JSON.stringify({timer:true,controls:false,metrics});
      assert.deepEqual(displayPreferences(id,saved),{timer:true,controls:false,metrics:metrics===true});
    }
  }
});
