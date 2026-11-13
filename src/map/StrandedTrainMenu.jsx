import React, {useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {motion, useReducedMotion} from 'motion/react';
import {Save, TrainFront, Trash2} from 'lucide-react';
import {ActionButton} from '../components/ProUI';
import {Input} from '../components/beui/motion/input';
import {EASE_OUT} from '../components/beui/lib/ease';
import {MAX_TRAIN_ID_LENGTH,normaliseTrainId} from '../domain/strandedTrains';
import './stranded-train-menu.css';

export function StrandedTrainMenu({menu,placement={allowed:true},onClose,onAdd,onRemove,onUpdateId}) {
  const ref=useRef(null),reduceMotion=useReducedMotion(),descriptionId=useId();
  const marker=menu.marker,location=marker||menu.location;
  const [trainId,setTrainId]=useState(marker?.trainId||'');
  const [position,setPosition]=useState(null);
  const normalizedId=normaliseTrainId(trainId);
  const invalid=normalizedId===null;
  useLayoutEffect(()=>{
    const element=ref.current,rect=element.getBoundingClientRect();
    setPosition({left:Math.max(8,Math.min(menu.x,window.innerWidth-rect.width-8)),
      top:Math.max(8,Math.min(menu.y,window.innerHeight-rect.height-8))});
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
  useLayoutEffect(()=>{
    if(!position)return;
    const input=ref.current?.querySelector('input');
    input?.focus({preventScroll:true});
    if(marker)input?.select();
  },[position,marker]);
  return createPortal(<motion.div ref={ref} className="l3-train-context" role="dialog" aria-label="Stranded Train" aria-describedby={!placement.allowed?descriptionId:undefined}
    style={{...position,visibility:position?'visible':'hidden'}}
    initial={reduceMotion?false:{opacity:0,y:3}} animate={{opacity:1,y:0}}
    transition={{duration:reduceMotion?0:.14,ease:EASE_OUT}}
    onContextMenu={event=>event.preventDefault()}
    onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);}
    }}>
    <p className="l3-train-context-location">{location.from}–{location.to}<span>Track {location.track}</span></p>
    <form onSubmit={event=>{
      event.preventDefault();
      if(invalid||!placement.allowed)return;
      onClose(true);
      if(marker)onUpdateId?.(marker.id,normalizedId);
      else onAdd?.({...menu.location,...(normalizedId?{trainId:normalizedId}:{})});
    }}>
      <Input label="Train ID" value={trainId} onChange={setTrainId} maxLength={MAX_TRAIN_ID_LENGTH}
        placeholder="Optional, e.g. T07" autoComplete="off" spellCheck={false}
        classNames={{root:'l3-train-id-field',field:'l3-train-id-input'}}
        error={invalid?'Use up to 24 characters on one line.':false}/>
      {!placement.allowed&&<p id={descriptionId} className="l3-train-context-reason">{placement.reason}</p>}
      <ActionButton variant="plain" type="submit" disabled={invalid||!placement.allowed}>
        {marker?<Save size={16} aria-hidden/>:<TrainFront size={16} aria-hidden/>}
        {marker?'Save Train ID':'Add Train'}
      </ActionButton>
    </form>
    {marker&&<ActionButton variant="plain" type="button" className="is-remove"
      onClick={()=>{onClose(true);onRemove?.(marker.id);}}>
      <Trash2 size={16} aria-hidden/>Remove Train
    </ActionButton>}
  </motion.div>,document.body);
}
