import React, {useMemo, useState} from 'react';
import {Popover, PopoverButton, PopoverPanel} from '@headlessui/react';
import {Eye, EyeOff, PanelBottom, Pause, Play, Ruler, SlidersHorizontal, Timer} from 'lucide-react';
import {displayPreferences, displayStorageKey} from './displayPreferences.js';
import './declutter.css';

// Local to this browser and viewer. A sign-in or sign-out swaps preferences
// without remounting the map, resetting the timer, or editing a scenario.
export function useDisplayPreferences(viewerId) {
  const key=displayStorageKey(viewerId);
  const stored=useMemo(()=>{
    let value;
    try {value=localStorage.getItem(key);} catch { /* Private browsing */ }
    return displayPreferences(viewerId,value);
  },[key,viewerId]);
  const [overrides,setOverrides]=useState({});
  function change(next){
    setOverrides(previous=>({...previous,[key]:next}));
    try {localStorage.setItem(key,JSON.stringify(next));} catch { /* Keep the in-memory choice. */ }
  }
  return [overrides[key]??stored,change];
}

export function Declutter({display,onChange,playing,moving,onPlay,journeyPicker,children}){
  const hidden=!display.timer&&!display.controls;
  return <Popover className="l3-display">
    <PopoverButton type="button" className="l3-display-toggle" aria-label="Declutter" title="Declutter" data-active={!display.timer||!display.controls||display.metrics}>
      <SlidersHorizontal size={15} aria-hidden/><span>Declutter</span>
    </PopoverButton>
    <PopoverPanel className="l3-display-panel" data-metrics={display.metrics} aria-label="Diagram display" role="group">
      {({close})=><>
        <div className="l3-display-title">Diagram display</div>
        {[[Ruler,'Distance & time','metrics'],[Timer,'ASP timer','timer'],[PanelBottom,'Playback controls','controls']].map(([Icon,name,key])=>
          <React.Fragment key={key}>
            <button type="button" role="switch" className="l3-display-option" aria-checked={display[key]}
              onClick={()=>onChange({...display,[key]:!display[key]})}>
              <Icon size={16} aria-hidden/>{name}<span className="l3-display-switch" aria-hidden/>
            </button>
            {key==='metrics'&&display.metrics&&journeyPicker}
          </React.Fragment>)}
        <button type="button" className="l3-display-option l3-display-both"
          onClick={()=>{onChange({...display,timer:hidden,controls:hidden});close();}}>
          {hidden?<Eye size={16} aria-hidden/>:<EyeOff size={16} aria-hidden/>}{hidden?'Show timer & controls':'Hide timer & controls'}
        </button>
        {!display.controls&&<div className="l3-display-quick">
          {onPlay&&<button type="button" className="l3-display-option" disabled={!moving} onClick={onPlay}>
            {playing?<Pause size={15} aria-hidden/>:<Play size={15} aria-hidden/>}{playing?'Pause animation':'Play animation'}<kbd aria-hidden>Space</kbd>
          </button>}
          {children}
        </div>}
        <div className="l3-display-help">Scroll or pinch to zoom. Drag to pan. Double-click or double-tap empty space to reset zoom.</div>
      </>}
    </PopoverPanel>
  </Popover>;
}
