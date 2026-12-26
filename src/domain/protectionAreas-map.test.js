import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {AREAS} from './network.js';
import {evaluate} from '../../tests/fixtures/published-engine.js';
import {buildGifScene,buildScene,colorsFor,HEIGHT} from '../map/geometry.js';
import {protectionAreaBounds,protectionAreaPulseRegions} from '../map/protectionAreas.js';

const attributes=tag=>Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([,name,value])=>[name,value]));
const group=(svg,attribute,id)=>svg.match(new RegExp('<g[^>]*'+attribute+'="'+id+'"[^>]*>([\\s\\S]*?)</g>'))?.[1];
const outline=group=>attributes(group.match(/<rect\b[^>]*stroke-dasharray="6 4"[^>]*>/)?.[0]||'');

test('all active RA and TP keys retain hover-matched dashed boundaries in dashboard and GIF SVGs',async()=>{
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const cacheDir=await mkdtemp(join(tmpdir(),'line3-protection-test-'));
  const server=await createServer({root,configFile:false,cacheDir,
    resolve:{alias:{'@':join(root,'src')}},optimizeDeps:{noDiscovery:true,include:[]},
    server:{middlewareMode:true,watch:null},appType:'custom'});
  try{
    const {TrackDrawing}=await server.ssrLoadModule('/src/map/TrackDrawing.jsx');
    for(const type of ['ra','tp'])for(const area of AREAS[type])for(const theme of ['light','dark']){
      const scenario={[type]:[area.id]},result=evaluate(scenario),before=JSON.stringify({scenario,result});
      for(const [view,width,studio] of [['compact',532,true],['compact',undefined,false],['full-gif',undefined,false]]){
        const scene=buildScene(scenario,result,view,width,studio,{type,id:area.id}),colors=colorsFor(theme,scene.routes);
        const label=type.toUpperCase()+area.id;
        const render=strength=>renderToStaticMarkup(React.createElement(TrackDrawing,{scene,colors,studio,pulseStrength:strength}));
        const svg=render(0),active=group(svg,'data-protection-area',label),preview=group(svg,'data-area-preview',label);
        assert.ok(active&&preview,label+' includes active and hover boundaries');
        assert.equal(active.includes('<path'),false,label+' has no old bracket caps');
        const a=outline(active),p=outline(preview);
        for(const attr of ['x','y','width','height','rx','stroke','stroke-width','stroke-dasharray'])assert.equal(a[attr],p[attr],label+' '+attr);
        assert.equal(a.stroke,type==='ra'?colors.fail:colors.amber);
        assert.equal(a.fill,'none');
        assert.equal(a.opacity,'0.7',label+' stays visible at the dimmest pulse');
        assert.equal(outline(group(render(1),'data-protection-area',label)).opacity,'1');
        assert.equal(a.class,studio?'l3-protection-pulse':undefined);
        assert.match(active,/<text[^>]+>\w+<\/text>/,label+' label remains present');
      }
      assert.equal(JSON.stringify({scenario,result}),before,'presentation does not change restrictions or routes');
    }
  }finally{await server.close();await rm(cacheDir,{recursive:true,force:true});}
});

function perimeter({x,y,width,height,rx}){
  const points=[];
  for(let step=0;step<=100;step++){
    const fraction=step/100;
    for(const edge of [-1.2,0,1.2]){
      points.push([x+rx+(width-2*rx)*fraction,y+edge],[x+rx+(width-2*rx)*fraction,y+height+edge],
        [x+edge,y+rx+(height-2*rx)*fraction],[x+width+edge,y+rx+(height-2*rx)*fraction]);
    }
  }
  for(const [cx,cy,start] of [[x+rx,y+rx,Math.PI],[x+width-rx,y+rx,1.5*Math.PI],
    [x+width-rx,y+height-rx,0],[x+rx,y+height-rx,.5*Math.PI]]){
    for(let step=0;step<=20;step++)for(const radius of [rx-1.2,rx,rx+1.2]){
      const angle=start+step/20*Math.PI/2;
      points.push([cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius]);
    }
  }
  return points;
}

test('GIF edge tiles cover every dashed boundary and rounded corner within the existing scratch canvas',()=>{
  for(const type of ['ra','tp'])for(const area of AREAS[type])for(const view of ['compact','full']){
    const scene=buildGifScene({[type]:[area.id]},{services:[]},view),header=110;
    const zoom=(scene.phone?1920:Math.min(3000,Math.round(scene.width*1.6)))/scene.width;
    const regions=protectionAreaPulseRegions(scene,zoom,header);
    assert.ok(regions.length);
    for(const r of regions){
      assert.ok(Number.isInteger(r.x)&&Number.isInteger(r.y)&&r.w>0&&r.h>0);
      assert.ok(r.w<=Math.ceil(58*zoom)&&r.h<=Math.ceil(42*zoom),'fits exporter scratch canvas');
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=Math.round(scene.width*zoom)&&r.y+r.h<=Math.round((HEIGHT+header)*zoom),'within GIF bounds');
    }
    for(const [x,y] of perimeter(protectionAreaBounds(area,scene.x))){
      const px=x*zoom,py=(y+header)*zoom;
      assert.ok(regions.some(r=>px>=r.x&&px<r.x+r.w&&py>=r.y&&py<r.y+r.h),type+area.id+' '+view+' outline pixel is repainted');
    }
  }
});

test('overlapping RA6 and TP6 retain both outlines and interstation-only TP keys have export pulse tiles',()=>{
  for(const view of ['compact','full']){
    const scene=buildGifScene({ra:[6],tp:[6]},evaluate({ra:[6],tp:[6]}),view);
    const all=protectionAreaPulseRegions(scene,1.6,100);
    const separate=scene.areas.flatMap(area=>protectionAreaPulseRegions({...scene,areas:[area]},1.6,100));
    assert.deepEqual(all,separate,'overlaps keep the update regions of both independently bounded keys');
    for(const id of [4,14]){
      const only=buildGifScene({tp:[id]},{services:[]},view);
      assert.equal(only.alerts.length,0,'interstation area has no platform/point alert');
      assert.ok(protectionAreaPulseRegions(only,1.6,100).length,'the dashed area itself supplies animated GIF updates');
    }
  }
});
