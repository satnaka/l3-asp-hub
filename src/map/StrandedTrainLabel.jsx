import React, {useLayoutEffect, useRef, useState} from 'react';
import {Input} from '../components/beui/motion/input';
import {MAX_TRAIN_ID_LENGTH,normaliseTrainId} from '../domain/strandedTrains';

// Only the live dashboard supplies onSave. GIF rendering always emits SVG text.
export function StrandedTrainLabel({marker,trainId,x,y,width,height,canvasWidth,colors,fontFamily,fontSize=10,onSave}) {
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(trainId);
  const input=useRef(null),label=useRef(null),finished=useRef(false);
  const editable=typeof onSave==='function';
  const normalized=normaliseTrainId(draft);
  const shownWidth=editing?Math.max(32,draft.length*6.1+14):width;
  const shownX=Math.max(6,Math.min(canvasWidth-shownWidth-6,x+width/2-shownWidth/2));
  useLayoutEffect(()=>{
    if(editing&&editable){input.current?.focus({preventScroll:true});input.current?.select();}
  },[editing,editable]);
  useLayoutEffect(()=>{setEditing(false);},[trainId,editable]);
  const stop=event=>event.stopPropagation();
  function begin(event){
    event.preventDefault();event.stopPropagation();
    if(!editable||editing)return;
    finished.current=false;setDraft(trainId);setEditing(true);
  }
  function finish(save,restoreFocus=true){
    if(finished.current||!editing||save&&normalized===null)return;
    finished.current=true;
    if(restoreFocus)label.current?.closest('.l3-stranded-train')?.querySelector('.l3-stranded-train-control')?.focus({preventScroll:true});
    setEditing(false);
    if(save&&normalized!==trainId)onSave?.(marker.id,normalized);
  }
  return <g ref={label} className="l3-stranded-train-label" data-stranded-train-label={marker.id}
    data-editing={editing&&editable?'true':undefined}
    role={editable&&!editing?'button':undefined} tabIndex={editable&&!editing?0:undefined}
    aria-label={editable&&!editing?'Edit Train ID '+trainId:undefined}
    onPointerDown={editable?stop:undefined} onPointerMove={editable?stop:undefined} onPointerUp={editable?stop:undefined}
    onContextMenu={editing?stop:undefined}
    onClick={editable&&!editing?begin:editable?stop:undefined}
    onKeyDown={editable?event=>{
      event.stopPropagation();
      if(event.nativeEvent.isComposing||event.keyCode===229)return;
      if(editing){
        if(event.key==='Enter'){event.preventDefault();finish(true);}
        else if(event.key==='Escape'){event.preventDefault();finish(false);}
      }else if(['Enter',' '].includes(event.key)){event.preventDefault();if(!event.repeat)begin(event);}
    }:undefined}>
    <rect x={shownX} y={y} width={shownWidth} height={height} rx="5" fill={colors.badge} stroke={colors.edge} strokeWidth=".8"/>
    {editing&&editable?<foreignObject x={shownX+1} y={y+1} width={shownWidth-2} height={height-2}>
      <Input ref={input} value={draft} onChange={setDraft} aria-label="Train ID" aria-description="Enter to save. Escape to cancel."
        maxLength={MAX_TRAIN_ID_LENGTH} autoComplete="off" spellCheck={false} enterKeyHint="done"
        onBlur={()=>finish(false,false)} error={normalized===null}
        classNames={{root:'l3-inline-id-root',field:'l3-inline-id-field',input:'l3-inline-id-input'}}
        style={{fontFamily,color:colors.ink,caretColor:colors.ink}}/>
    </foreignObject>:<text x={x+7} y={y+height/2+fontSize*.35} textLength={width-14} lengthAdjust="spacingAndGlyphs"
      fontFamily={fontFamily} fontSize={fontSize} fontWeight="600" fill={colors.ink}>{trainId}</text>}
  </g>;
}
