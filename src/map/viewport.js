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
