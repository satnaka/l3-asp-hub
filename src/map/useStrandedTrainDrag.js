import {useCallback, useEffect, useRef} from 'react';
import {railY,strandedTrainLocationAtX,strandedTrainLocationAtPoint,strandedTrainPlacement} from './geometry.js';

// Preview the marker in place, then commit once on release. Rebuilding the
// compact axis on every pointer move would shift the diagram under the cursor.
export function useStrandedTrainDrag({scene,scroll,readOnly,onMove}) {
  const drag=useRef(null),move=useRef(onMove);
  move.current=onMove;
  const finish=useCallback((commit=false)=>{
    const current=drag.current;if(!current)return;
    drag.current=null;cancelAnimationFrame(current.frame);
    current.node.removeAttribute('transform');current.node.removeAttribute('data-dragging');current.node.removeAttribute('data-drop-invalid');
    if(current.node.hasPointerCapture(current.pointerId))current.node.releasePointerCapture(current.pointerId);
    if(commit&&current.moved&&current.location)move.current?.(current.marker.id,current.location);
  },[]);
  useEffect(()=>{
    finish();
    const cancel=()=>finish();
    const escape=event=>{
      if(drag.current&&event.key==='Escape'){event.preventDefault();event.stopPropagation();finish();}
    };
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    window.addEventListener('keydown',escape,true);
    return()=>{
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',cancel);
      window.removeEventListener('keydown',escape,true);finish();
    };
  },[scene,readOnly,finish]);
  const paint=useCallback(current=>{
    const matrix=current.svg.getScreenCTM();if(!matrix)return;
    const local=new DOMPoint(current.clientX,current.clientY).matrixTransform(matrix.inverse());
    current.location=strandedTrainLocationAtPoint(current.scene,current.marker,local.x-current.offsetX,local.y-current.offsetY);
    if(!current.location)return;
    const segments=current.scene.interstationSegments.filter(segment=>segment.track===current.location.track);
    const x=Math.max(segments[0].x1,Math.min(segments.at(-1).x2,local.x-current.offsetX));
    current.node.setAttribute('data-drop-invalid',String(!strandedTrainPlacement(current.scene,current.location).allowed));
    current.node.setAttribute('transform','translate('+(x-current.marker.x)+' '+(railY(current.location.track)-current.marker.y)+')');
  },[]);
  const onPointerDown=useCallback((event,marker)=>{
    event.stopPropagation();
    if(readOnly||event.button!==0||!event.isPrimary)return;
    const node=event.currentTarget,svg=node.ownerSVGElement,matrix=svg?.getScreenCTM();
    if(!matrix)return;
    event.preventDefault();finish();node.querySelector('.l3-stranded-train-control')?.focus({preventScroll:true});
    const local=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    const current={node,svg,scene,marker,pointerId:event.pointerId,offsetX:local.x-marker.x,offsetY:local.y-marker.y,
      startX:event.clientX,startY:event.clientY,clientX:event.clientX,clientY:event.clientY,moved:false,frame:0,lastTime:null};
    drag.current=current;node.setPointerCapture(event.pointerId);
    const tick=time=>{
      if(drag.current!==current)return;
      if(current.moved){
        const host=scroll.current,rect=host?.getBoundingClientRect();
        if(rect){
          const edge=32,scale=rect.width/host.offsetWidth;
          const velocity=current.clientX<rect.left+edge?-1:current.clientX>rect.right-edge?1:0;
          host.scrollLeft+=velocity*Math.min(32,time-(current.lastTime??time))*.6/scale;
        }
        paint(current);
      }
      current.lastTime=time;current.frame=requestAnimationFrame(tick);
    };
    current.frame=requestAnimationFrame(tick);
  },[readOnly,scene,scroll,finish,paint]);
  const onPointerMove=useCallback(event=>{
    const current=drag.current;if(!current||event.pointerId!==current.pointerId)return;
    event.preventDefault();event.stopPropagation();
    current.clientX=event.clientX;current.clientY=event.clientY;
    if(Math.hypot(event.clientX-current.startX,event.clientY-current.startY)>=3){current.moved=true;current.node.setAttribute('data-dragging','true');}
    if(current.moved)paint(current);
  },[paint]);
  const onPointerUp=useCallback(event=>{
    const current=drag.current;if(!current||event.pointerId!==current.pointerId)return;
    event.stopPropagation();
    current.clientX=event.clientX;current.clientY=event.clientY;
    if(current.moved)paint(current);
    finish(true);
  },[paint,finish]);
  const onPointerCancel=useCallback(event=>{if(drag.current?.pointerId===event.pointerId)finish();},[finish]);
  const onKeyDown=useCallback((event,marker)=>{
    if(readOnly||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const vertical=event.key==='ArrowUp'||event.key==='ArrowDown';
    const next=vertical?strandedTrainLocationAtPoint(scene,marker,marker.x,railY(event.key==='ArrowUp'?2:1)):
      strandedTrainLocationAtX(scene,marker,marker.x+(event.key==='ArrowRight'?1:-1)*(event.shiftKey?24:8));
    if(next)move.current?.(marker.id,next);
  },[scene,readOnly]);
  return {onPointerDown,onPointerMove,onPointerUp,onPointerCancel,onLostPointerCapture:onPointerCancel,onKeyDown};
}
