import React, {useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {motion, useReducedMotion} from 'motion/react';
import {TrainFront, Trash2} from 'lucide-react';
import {ActionButton} from '../components/ProUI';
import {EASE_OUT} from '../components/beui/lib/ease';
import './stranded-train-menu.css';

export function StrandedTrainMenu({menu,onClose,onAdd,onRemove}) {
  const ref=useRef(null),reduceMotion=useReducedMotion();
  const [position,setPosition]=useState(null);
  useLayoutEffect(()=>{
    const element=ref.current,rect=element.getBoundingClientRect();
    setPosition({left:Math.max(8,Math.min(menu.x,window.innerWidth-rect.width-8)),
      top:Math.max(8,Math.min(menu.y,window.innerHeight-rect.height-8))});
    element.querySelector('[role="menuitem"]')?.focus({preventScroll:true});
    const outside=event=>{if(!element.contains(event.target))onClose(false);};
    const dismiss=()=>onClose(false);
    document.addEventListener('pointerdown',outside);
    window.addEventListener('resize',dismiss);
    window.addEventListener('scroll',dismiss,true);
    window.addEventListener('blur',dismiss);
    return()=>{
      document.removeEventListener('pointerdown',outside);
      window.removeEventListener('resize',dismiss);
      window.removeEventListener('scroll',dismiss,true);
      window.removeEventListener('blur',dismiss);
    };
  },[menu,onClose]);
  const marker=menu.marker,location=marker||menu.location;
  return createPortal(<motion.div ref={ref} className="l3-train-context" role="menu" aria-label="Stranded Train Actions"
    style={{...position,visibility:position?'visible':'hidden'}}
    initial={reduceMotion?false:{opacity:0,y:3}} animate={{opacity:1,y:0}}
    transition={{duration:reduceMotion?0:.14,ease:EASE_OUT}}
    onContextMenu={event=>event.preventDefault()}
    onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);}
      else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();ref.current.querySelector('[role="menuitem"]')?.focus();}
      else if(event.key==='Tab'){onClose(true);}
    }}>
    <p>{location.from}–{location.to}<span>Track {location.track}</span></p>
    <ActionButton variant="plain" role="menuitem" type="button" className={marker?'is-remove':''}
      onClick={()=>{onClose(true);if(marker)onRemove?.(marker.id);else onAdd?.(menu.location);}}>
      {marker?<Trash2 size={16} aria-hidden/>:<TrainFront size={16} aria-hidden/>}
      {marker?'Remove Train':'Add Train'}
    </ActionButton>
  </motion.div>,document.body);
}
