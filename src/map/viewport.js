import { HEIGHT } from './geometry.js';

// Work in unzoomed CSS pixels. clientWidth/clientHeight round fractional sizes
// up on some display scales, putting fitted SVGs just over the scrollbar edge.
// Reserve the native scrollbar gutter on both axes, even before overflow.
export function canvasViewport(width,height,gutter=0) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
  const reserve=Math.max(0,gutter)+1;
  return {width:Math.max(1,Math.floor(width-reserve)),height:Math.max(1,Math.floor(height-reserve))};
}

// Store the infrastructure location at the viewport centre, rather than a
// fraction of the compact drawing: its omitted sections can change on edits.
export function viewportAnchor({scene,width,clientWidth,clientHeight,left,top}) {
  const scale=width/scene.width;
  const diagramX=(left+clientWidth/2-Math.max(0,(clientWidth-width)/2))/scale;
  let lo=0,hi=1900;
  for(let i=0;i<40;i++){
    const mid=(lo+hi)/2;
    if(scene.x(mid)<diagramX)lo=mid;else hi=mid;
  }
  return {location:(lo+hi)/2,y:(top+clientHeight/2-Math.max(0,(clientHeight-HEIGHT*scale)/2))/scale};
}

export function viewportPosition(anchor,{scene,width,clientWidth,clientHeight}) {
  const scale=width/scene.width;
  return {
    left:Math.max(0,Math.min(Math.max(0,width-clientWidth),scene.x(anchor.location)*scale-clientWidth/2)),
    top:Math.max(0,Math.min(Math.max(0,HEIGHT*scale-clientHeight),anchor.y*scale-clientHeight/2)),
  };
}

// Pointer and gesture locations are client pixels. Scroll positions are layout
// pixels, including on laptops where the entire workspace uses CSS zoom.
export function diagramFocus(point,port,art,layoutWidth) {
  const {x,y}=point;
  if(!art.width||!art.height||!port.width||!layoutWidth||
    x<Math.max(port.left,art.left)||x>Math.min(port.right,art.right)||
    y<Math.max(port.top,art.top)||y>Math.min(port.bottom,art.bottom))return null;
  const scale=layoutWidth/port.width;
  return {u:(x-art.left)/art.width,v:(y-art.top)/art.height,
    x:(x-port.left)*scale,y:(y-port.top)*scale};
}

export function zoomPosition(focus,{scene,width,clientWidth,clientHeight}){
  const height=width*HEIGHT/scene.width;
  const offset=(size,slot,fraction,position)=>Math.max(0,Math.min(size-slot,fraction*size-position));
  return {left:offset(width,clientWidth,focus.u,focus.x),top:offset(height,clientHeight,focus.v,focus.y)};
}
