import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { gifDetails, gifHeader, gifMovements, gifTitle } from './gifLabels.js';
import { TrackDrawing } from './TrackDrawing.jsx';
import { buildGifScene, colorsFor, HEIGHT, trainColor, routePose } from './geometry.js';
import { Gif, makePalette } from './gif.js';
import { protectionAreaPulseRegions } from './protectionAreas.js';
import { MARKER_CENTER_Y, MARKER_HEIGHT, markerWidth } from './trainMarkers.js';

const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
function drawCar(ctx,pose,color){
  ctx.save();ctx.translate(pose.x,pose.y);ctx.rotate(pose.angle*Math.PI/180);
  ctx.fillStyle=color;ctx.strokeStyle='#ffffff';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.roundRect(-12.5,-5.6,25,11.2,4.4);ctx.fill();ctx.stroke();
  ctx.lineCap='round';ctx.lineWidth=1;
  ctx.strokeStyle='rgba(255,255,255,.62)';ctx.beginPath();ctx.moveTo(-9,-3.8);ctx.lineTo(8,-3.8);ctx.stroke();
  ctx.strokeStyle='rgba(16,41,56,.32)';ctx.beginPath();ctx.moveTo(-9,3.7);ctx.lineTo(8,3.7);ctx.stroke();
  ctx.fillStyle='#eff7ff';
  for(const x of [-7.8,-2.1,3.6]){ctx.beginPath();ctx.roundRect(x,-2.7,3.7,5.4,.9);ctx.fill();}
  ctx.fillStyle='#fff5cc';ctx.beginPath();ctx.arc(9.1,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
}
function drawMarker(ctx,pose,code,color,ink){
  const width=markerWidth(code),y=pose.y+MARKER_CENTER_Y;
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(pose.x-width/2,y-MARKER_HEIGHT/2,width,MARKER_HEIGHT,4);ctx.fill();
  ctx.strokeStyle=ink;ctx.lineWidth=1;ctx.stroke();
  ctx.font='700 10px Arial, sans-serif';ctx.textAlign='center';ctx.fillStyle=ink;
  ctx.fillText(code,pose.x,y+3.6);
}
function newCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function awaitImage(url) {
  return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('Diagram could not be rasterized'));i.src=url;});
}
// Both layouts use the current diagram, including unsaved movements. No ASP
// identifier, library match or network request is required.
export async function exportGif({scenario,result,titleOverride,view,theme,onProgress,signal,showPoints=true,showTrainMarkers=false}) {
  const scene=buildGifScene(scenario,result,view),c=colorsFor(theme,scene.routes);
  const {phone}=scene;
  const planning=scene.routes.filter(r=>r.path&&!r.service.glance);
  if(!planning.length&&!scene.alerts.length&&!scene.areas.length)throw new Error('No movement or alerts to animate.');
  const title=gifTitle(titleOverride??result.title);
  const details=gifDetails(title,scenario,scene.strandedTrains);
  const movements=gifMovements(scene.routes,showTrainMarkers);
  const header=gifHeader(newCanvas(1,1).getContext('2d'),{title,details,movements,width:scene.width,colors:c});
  const headerHeight=header.height;
  const width=phone?1920:Math.min(3000,Math.round(scene.width*1.6));
  const zoom=width/scene.width,height=Math.ceil((HEIGHT+headerHeight)*zoom);
  async function raster(strength){
    const svg=renderToStaticMarkup(<TrackDrawing scene={scene} colors={c} showPoints={showPoints} pulseStrength={strength}/>);
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=UTF-8'}));
    const canvas=newCanvas(width,height),ctx=canvas.getContext('2d',{willReadFrequently:true});
    try{
      const img=await awaitImage(url);
      ctx.fillStyle=c.paper;ctx.fillRect(0,0,width,height);
      ctx.scale(zoom,zoom);ctx.drawImage(img,0,headerHeight);header.draw(ctx);
      return canvas;
    }finally{URL.revokeObjectURL(url);}
  }
  const base=await raster(0),peak=scene.alerts.length||scene.areas.length?await raster(.88):null;
  signal?.throwIfAborted();
  const blob=await makeGif({base,peak,zoom,headerHeight,planning,c,showTrainMarkers,signal,onProgress,scene,phone});
  signal?.throwIfAborted();
  const download=URL.createObjectURL(blob),a=document.createElement('a');
  const filename=title.replace(/[^\p{L}\p{M}\p{N}-]+/gu,'-').slice(0,90);
  a.href=download;a.download='Line-3-'+filename+'-'+view+'.gif';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(download),60000);
  return blob;
}

async function makeGif({base,peak,zoom,headerHeight,planning,c,showTrainMarkers,signal,onProgress,scene,phone}){
  const {width,height}=base;
  const {palette,convert}=makePalette(c);const gif=new Gif(width,height,palette);
  const baseIndices=convert(base.getContext('2d').getImageData(0,0,width,height).data);
  // Scene and GIF share one complete movement cycle. Long schedules use fewer
  // samples per second while the frame delays preserve their actual duration.
  const duration=planning.length?Math.round(scene.cycleSeconds*100):180;
  const frames=Math.min(1200,Math.max(1,Math.round(duration/(phone?8:5))));
  const tileSize=Math.ceil(36*zoom)+2,levels=12;
  // Extend each dirty rectangle upward so moving badges also erase their previous pixels.
  const markerRoom=showTrainMarkers?Math.ceil((-MARKER_CENTER_Y+MARKER_HEIGHT/2-18)*zoom)+2:0;
  const trainTileHeight=tileSize+markerRoom;
  const scratch=newCanvas(Math.ceil(58*zoom)+2,Math.max(Math.ceil(42*zoom)+2,trainTileHeight)),ctx=scratch.getContext('2d',{willReadFrequently:true});
  function paintTile(r,level){
    ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
    ctx.drawImage(base,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
    if(peak&&level){
      ctx.globalAlpha=level/levels;ctx.drawImage(peak,r.x,r.y,r.w,r.h,0,0,r.w,r.h);ctx.globalAlpha=1;
    }
  }
  const pixels=r=>convert(ctx.getImageData(0,0,r.w,r.h).data);
  // Train ID labels stay in the static base; only their icons pulse.
  // Cache badge/turnout halos and the small tiles around each protection
  // outline, never one full area or full diagram image per pulse level.
  const pulseRegions=scene.alerts.map(p=>{
    const halfWidth=p.kind==='platform'?27:p.kind==='stranded-train'?16:15,halfHeight=p.kind==='platform'?18:15;
    return {x:Math.floor((p.x-halfWidth)*zoom),y:Math.floor((headerHeight+p.y-halfHeight)*zoom),
      w:Math.ceil(2*halfWidth*zoom)+2,h:Math.ceil(2*halfHeight*zoom)+2};
  });
  pulseRegions.push(...protectionAreaPulseRegions(scene,zoom,headerHeight));
  const pulses=pulseRegions.map(r=>{
    const states=Array.from({length:levels+1},(_,step)=>{paintTile(r,step);return pixels(r);});
    return {...r,states};
  });
  function copyPatch(data,bounds,r,from,prior){
    for(let y=0;y<r.h;y++){
      const src=y*r.w,dst=(r.y+y-bounds.y)*bounds.w+r.x-bounds.x;
      if(!prior)data.set(from.subarray(src,src+r.w),dst);
      else for(let x=0;x<r.w;x++)if(from[src+x]!==prior[src+x])data[dst+x]=from[src+x];
    }
  }
  const periods=Math.max(1,Math.round(duration/180));
  let previous=[],lastLevel=0;
  for(let f=0;f<frames;f++){
    if(signal?.aborted)throw new DOMException('Canceled','AbortError');
    const level=Math.round(levels*(1-Math.cos(2*Math.PI*f*periods/frames))/2);
    const trains=[];
    for(const r of planning){
      const pose=routePose(r,f/frames);
      if(pose.visible===false)continue;
      trains.push({pose,color:trainColor(r,c),markerCode:showTrainMarkers?r.markerCode:null,x:Math.floor(pose.x*zoom-tileSize/2),y:Math.floor((headerHeight+pose.y)*zoom-tileSize/2)-markerRoom,w:tileSize,h:trainTileHeight});
    }
    const changed=level===lastLevel?[]:pulses;
    const dirty=[...previous,...trains,...changed];
    let bounds={x:0,y:0,w:width,h:height},data;
    if(!f)data=baseIndices.slice();
    else if(!dirty.length){bounds={x:0,y:0,w:1,h:1};data=new Uint8Array(1);}
    else{
      const x=Math.min(...dirty.map(r=>r.x)),y=Math.min(...dirty.map(r=>r.y));
      bounds={x,y,w:Math.max(...dirty.map(r=>r.x+r.w))-x,h:Math.max(...dirty.map(r=>r.y+r.h))-y};
      data=new Uint8Array(bounds.w*bounds.h);
    }
    for(const r of previous){paintTile(r,level);copyPatch(data,bounds,r,pixels(r));}
    for(const r of changed)copyPatch(data,bounds,r,r.states[level],r.states[lastLevel]);
    for(const r of trains){
      paintTile(r,level);
      ctx.setTransform(zoom,0,0,zoom,-r.x,headerHeight*zoom-r.y);
      for(const a of trains)if(Math.abs(a.x-r.x)<tileSize&&Math.abs(a.y-r.y)<trainTileHeight){
        drawCar(ctx,a.pose,a.color);
        if(a.markerCode)drawMarker(ctx,a.pose,a.markerCode,a.color,c.paper);
      }
      copyPatch(data,bounds,r,pixels(r));
    }
    const delay=Math.round((f+1)*duration/frames)-Math.round(f*duration/frames);
    gif.frame(data,bounds.x,bounds.y,bounds.w,bounds.h,delay,f!==0);
    previous=trains;lastLevel=level;
    if(f%8===0||f===frames-1){onProgress?.((f+1)/frames);await wait();}
  }
  signal?.throwIfAborted();
  return gif.finish();
}
