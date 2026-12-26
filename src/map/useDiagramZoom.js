import {useLayoutEffect, useRef, useState} from 'react';
import {diagramFocus} from './viewport.js';
import {diagramReset,isDiagramSpace} from './diagramReset.js';

const touchPair=touches=>{
  const [a,b]=touches;
  return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
    distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
};

// Non-passive listeners belong to the map only. Keep a single subscription
// through each pinch, even as zoom and the visible part of the drawing change.
export function useDiagramZoom(scroll,{zoom,onZoom,onFit,onPlay}){
  const camera=useRef(null);
  const focus=useRef(null);
  const [hint,setHint]=useState(null);
  useLayoutEffect(()=>{camera.current={zoom,onZoom,onFit,onPlay};});
  useLayoutEffect(()=>{
    const el=scroll.current;
    if(!el)return;
    const art=el.querySelector('.l3-artboard');
    let gesture=null,pointer=null,hintTimer,blankTap=false;
    function fit(){
      clearTimeout(hintTimer);
      focus.current=null;
      setHint(null);
      camera.current.onFit();
    }
    const taps=diagramReset(event=>!gesture&&isDiagramSpace(el,art,event),fit);
    const locate=point=>diagramFocus(point,el.getBoundingClientRect(),art.getBoundingClientRect(),el.offsetWidth);
    function apply(value,anchor){
      const next=Math.max(.2,Math.min(2.5,value));
      if(!Number.isFinite(next)||Math.abs(camera.current.zoom-next)<1e-6)return;
      focus.current=anchor;
      camera.current.onZoom(next);
      setHint(Math.round(100*next));
      clearTimeout(hintTimer);
      hintTimer=setTimeout(()=>setHint(null),850);
    }
    function wheel(event){
      taps.cancel();
      if(gesture){event.preventDefault();return;}
      if(event.shiftKey||!event.deltaY||(!event.ctrlKey&&Math.abs(event.deltaX)>Math.abs(event.deltaY)))return;
      const anchor=locate({x:event.clientX,y:event.clientY});
      if(!anchor)return;
      event.preventDefault();
      const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?el.clientHeight:1);
      const amount=-pixels*(event.ctrlKey?0.01:0.0022);
      apply(camera.current.zoom*Math.exp(Math.max(-.33,Math.min(.33,amount))),anchor);
    }
    function remember(event){taps.move(event);pointer={x:event.clientX,y:event.clientY};}
    function release(event){
      blankTap=taps.up(event)&&event.pointerType==='touch';
    }
    function leave(){pointer=null;}
    function reset(){gesture=null;pointer=null;taps.cancel();}
    // Safari on macOS reports cumulative scale via GestureEvent. Some
    // trackpads omit client coordinates, so retain the last cursor position.
    function start(event){
      taps.cancel();
      if(gesture?.kind==='touch'){event.preventDefault();return;}
      const rect=art.getBoundingClientRect(),port=el.getBoundingClientRect();
      const center={x:(Math.max(port.left,rect.left)+Math.min(port.right,rect.right))/2,
        y:(Math.max(port.top,rect.top)+Math.min(port.bottom,rect.bottom))/2};
      const point=event.clientX||event.clientY?{x:event.clientX,y:event.clientY}:pointer??(art.contains(event.target)?center:null);
      const anchor=point&&locate(point);
      if(!anchor)return;
      event.preventDefault();
      gesture={kind:'safari',anchor,base:camera.current.zoom/(event.scale||1)};
    }
    function change(event){
      if(!gesture)return;
      event.preventDefault();
      if(gesture.kind==='safari')apply(gesture.base*event.scale,gesture.anchor);
    }
    function end(event){
      if(!gesture)return;
      event.preventDefault();
      if(gesture.kind==='safari')gesture=null;
    }
    // Prefer touch coordinates on iOS. A single finger remains native pan.
    function touchStart(event){
      blankTap=false;
      if(event.touches.length!==2)return;
      taps.cancel();
      const pair=touchPair(event.touches),anchor=locate(pair);
      if(!anchor||!pair.distance)return;
      event.preventDefault();
      gesture={kind:'touch',anchor,base:camera.current.zoom/pair.distance};
    }
    function touchMove(event){
      if(gesture?.kind!=='touch'||event.touches.length!==2)return;
      event.preventDefault();
      apply(gesture.base*touchPair(event.touches).distance,gesture.anchor);
    }
    function touchEnd(event){
      // WebKit can redirect the synthetic click from a blank tap to a nearby station.
      if(blankTap&&event.cancelable)event.preventDefault();
      blankTap=false;
      if(event.touches.length<2&&gesture?.kind==='touch')gesture=null;
    }
    function key(event){
      if(event.target!==el||event.ctrlKey||event.metaKey||event.altKey)return;
      if(event.code==='Space'&&camera.current.onPlay){event.preventDefault();if(!event.repeat)camera.current.onPlay();}
      if(event.key==='0'){event.preventDefault();fit();}
      if(['+','=','-'].includes(event.key)){
        event.preventDefault();
        apply(camera.current.zoom*(event.key==='-'?0.8:1.25),null);
      }
    }
    const events={wheel,gesturestart:start,gesturechange:change,gestureend:end,
      touchstart:touchStart,touchmove:touchMove,touchend:touchEnd,touchcancel:reset,
      pointerdown:taps.down,pointerup:release,pointercancel:taps.cancel,dblclick:taps.doubleClick,
      pointerenter:remember,pointermove:remember,pointerleave:leave,keydown:key};
    for(const [type,fn] of Object.entries(events))el.addEventListener(type,fn,{passive:false});
    window.addEventListener('blur',reset);
    return ()=>{
      window.removeEventListener('blur',reset);
      for(const [type,fn] of Object.entries(events))el.removeEventListener(type,fn);
      clearTimeout(hintTimer);focus.current=null;
    };
  },[scroll]);
  return {focus,hint};
}
