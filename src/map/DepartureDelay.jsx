import React, {useState} from 'react';
import {RotateCcw} from 'lucide-react';
import {DESIGN_DEPARTURE_DELAY,MAX_DEPARTURE_DELAY,departureDelaySeconds} from './stationMetrics.js';
import './departureDelay.css';

// Both panels edit the same session setting. Keep incomplete input local so
// clearing a field mid-edit never changes the active journey or fleet count.
export function DepartureDelay({trip,onChange}){
  const seconds=departureDelaySeconds(trip);
  const [draft,setDraft]=useState(null);
  const reset='Reset departure delay to '+DESIGN_DEPARTURE_DELAY+' seconds';
  return <div className="departure-delay">
    <label>
      <span>Departure delay<small>All stations</small></span>
      <span className="departure-delay-field">
        <input type="number" min={0} max={MAX_DEPARTURE_DELAY} step={1} required inputMode="numeric"
          aria-label="Departure delay in seconds" aria-invalid={draft!==null}
          value={draft??seconds} onFocus={event=>event.currentTarget.select()}
          onChange={event=>{
            const input=event.currentTarget;
            if(!input.validity.valid){setDraft(input.value);return;}
            setDraft(null);
            onChange({...trip,departureDelay:input.valueAsNumber});
          }}
          onBlur={()=>setDraft(null)}
          onKeyDown={event=>{
            if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}
          }}/>
        <span aria-hidden="true">s</span>
      </span>
    </label>
    <button type="button" aria-label={reset} title={reset} disabled={seconds===DESIGN_DEPARTURE_DELAY}
      onClick={()=>onChange({...trip,departureDelay:DESIGN_DEPARTURE_DELAY})}><RotateCcw size={14} aria-hidden/></button>
    {draft!==null&&<small role="alert">Use whole seconds from 0 to 86,400.</small>}
  </div>;
}
