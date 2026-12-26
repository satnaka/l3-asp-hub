import React,{useEffect,useMemo,useRef,useState} from 'react';
import {STATIONS} from '../domain/network.js';
import {HEIGHT,railY} from './geometry.js';
import {fleetAxis,fleetKeyMove,fleetLocation,fleetX} from './fleetPosition.js';
import './fleetOverlay.css';

function describe({position,track}){
  const index=Math.floor(position);
  const station=Number.isInteger(position)?STATIONS[index]:
    STATIONS[index]+' – '+STATIONS[index+1]+' ('+Math.round((position-index)*100)+'%)';
  return station+' · Track '+track;
}

// Use the actual rendered rectangle for zoom, horizontal scrolling and the
// scaled laptop layout. Only the local preview moves until pointer release.
function positionAt(drag){
  const rect=drag.layer.getBoundingClientRect();
  const x=(drag.x-drag.dx-rect.left)*drag.width/rect.width;
  const y=(drag.y-drag.dy-rect.top)*HEIGHT/rect.height;
  return fleetLocation(drag.axes,x,y);
}

export function FleetOverlay({scene,trains,selectedId,onSelect,onInspect,onMove,flaggedIds=[]}){
  const axes=useMemo(()=>({1:fleetAxis(scene,1),2:fleetAxis(scene,2)}),[scene]);
  const drag=useRef(null);
  const [preview,setPreview]=useState(null);

  function cancel(){
    const d=drag.current;
    if(!d)return;
    drag.current=null;
    cancelAnimationFrame(d.frame);
    if(d.node.hasPointerCapture(d.pointerId))d.node.releasePointerCapture(d.pointerId);
    setPreview(null);
  }
  useEffect(()=>{
    const escape=e=>{
      if(drag.current&&e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}
    };
    const pinch=e=>{if(!e.isPrimary)cancel();};
    window.addEventListener('keydown',escape,true);
    window.addEventListener('pointerdown',pinch,true);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('pointerdown',pinch,true);
      window.removeEventListener('blur',cancel);
      window.removeEventListener('resize',cancel);
      cancel();
    };
  },[trains.length]);

  function start(e,train){
    e.stopPropagation();
    if(e.button!==0||!e.isPrimary)return;
    e.preventDefault();
    cancel();
    const node=e.currentTarget,rect=node.getBoundingClientRect();
    const d={node,layer:node.parentElement,host:node.closest('.l3-scroll'),pointerId:e.pointerId,
      axes,width:scene.width,id:train.id,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,
      dx:e.clientX-rect.left-rect.width/2,dy:e.clientY-rect.top-rect.height/2};
    drag.current=d;
    node.focus({preventScroll:true});
    node.setPointerCapture(e.pointerId);
    onSelect(train.id);
    function paint(time){
      if(drag.current!==d)return;
      if(d.moved){
        // Pan along the mainline while holding a marker at a viewport edge.
        if(d.host&&d.host.scrollWidth>d.host.clientWidth){
          const bounds=d.host.getBoundingClientRect();
          const dir=d.x<bounds.left+24?-1:d.x>bounds.right-24?1:0;
          if(dir)d.host.scrollLeft+=dir*Math.min(32,time-(d.last??time))*.5*d.host.offsetWidth/bounds.width;
        }
        const location=positionAt(d);
        if(location.track!==d.location?.track||location.position!==d.location?.position){
          d.location=location;
          setPreview({id:d.id,...location});
        }
      }
      d.last=time;
      d.frame=requestAnimationFrame(paint);
    }
    d.frame=requestAnimationFrame(paint);
  }
  function move(e){
    const d=drag.current;
    if(!d||e.pointerId!==d.pointerId)return;
    e.stopPropagation();
    d.x=e.clientX;d.y=e.clientY;
    if(Math.hypot(d.x-d.startX,d.y-d.startY)>=3)d.moved=true;
  }
  function finish(e){
    const d=drag.current;
    if(!d||e.pointerId!==d.pointerId)return;
    move(e);
    const location=d.moved&&positionAt(d);
    cancel();
    if(location)onMove(d.id,location.track,location.position);
    else if(!d.moved)onInspect();
  }
  function keyMove(e,train){
    if(e.altKey||e.metaKey||e.ctrlKey||drag.current)return;
    const next=fleetKeyMove(train,e.key,e.shiftKey);
    if(!next)return;
    e.preventDefault();e.stopPropagation();
    onSelect(train.id);
    onMove(train.id,next.track,next.position);
    const node=e.currentTarget;
    requestAnimationFrame(()=>node.scrollIntoView({block:'nearest',inline:'nearest'}));
  }
  return <div className="l3-fleet-overlay" role="group" aria-label="Fleet positions">
    {trains.map(train=>{
      const id=train.id,dragging=preview?.id===id,flagged=flaggedIds.includes(id);
      const location=dragging?preview:train;
      const {track,position}=location;
      const description='Train '+id+' · '+describe(location)+(flagged&&!dragging?' · Review position':'');
      return <button key={id} type="button" className="l3-fleet-marker"
        data-fleet-id={id} data-track={track} data-position={position}
        data-flagged={flagged} data-dragging={dragging}
        aria-pressed={id===selectedId} title={description} aria-label={description}
        aria-description="Select to edit this train. Drag to either track. Left and right move to the next station. Hold Shift for a smaller step. Up and down change tracks."
        style={{left:100*fleetX(axes[track],position)/scene.width+'%',top:100*railY(track)/HEIGHT+'%'}}
        onClick={e=>{e.stopPropagation();if(!e.detail){onSelect(id);onInspect();}}}
        onPointerDown={e=>start(e,train)} onPointerMove={move} onPointerUp={finish}
        onLostPointerCapture={cancel} onPointerCancel={cancel} onKeyDown={e=>keyMove(e,train)}>
        {id}
      </button>;
    })}
  </div>;
}
