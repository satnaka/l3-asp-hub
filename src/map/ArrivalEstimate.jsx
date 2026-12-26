import React, {useState} from 'react';
import {ChevronDown, Clock3} from 'lucide-react';
import {arrivalClock,departureNow,formatTravelTime} from './stationMetrics.js';
import './arrivalEstimate.css';

const profiles={minimum:'Min',default:'Default',maximum:'Max',custom:'Custom'};

function Duration({seconds}){
  return <time dateTime={'PT'+seconds+'S'} aria-label={formatTravelTime(seconds)}>
    {Math.floor(seconds/60)}m {String(seconds%60).padStart(2,'0')}s
  </time>;
}

function DwellField({stop,onAdjust}){
  const {station,platform,key,dwellSeconds,limits:{minimum,maximum}}=stop;
  const [draft,setDraft]=useState(null);
  if(minimum===maximum)return <span className="l3-fixed-dwell">{dwellSeconds}s <small>Fixed</small></span>;
  const hint=minimum+'–'+maximum+'s';
  return <label className="l3-dwell-field">
    <input type="number" inputMode="numeric" step="1" min={minimum} max={maximum} required
      aria-label={station+' PF'+platform+' dwell in seconds, '+minimum+' to '+maximum} aria-invalid={draft!==null}
      value={draft??dwellSeconds} onFocus={event=>{
        event.currentTarget.scrollIntoView({block:'nearest'});
        event.currentTarget.select();
      }}
      onKeyDown={event=>{
        if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}
      }}
      onChange={event=>{
        const input=event.target;
        // Do not push a partial number into downstream arrival times.
        if(!input.validity.valid){setDraft(input.value);return;}
        setDraft(null);
        onAdjust(key,input.valueAsNumber);
      }}
      onBlur={()=>setDraft(null)}/>
    <small>{draft!==null?'Use ':''}{hint}</small>
  </label>;
}

function StopList({trip,journey,onChange}){
  const {stops,seconds}=journey;
  const {departure,to}=trip;
  if(!stops.length)return <p className="l3-direct-trip">No intermediate stops. Dwell time is zero.</p>;
  function adjust(key,value){
    // Start from the displayed values so editing one station never switches
    // all other stops back to the defaults when comparing min and max.
    const custom={...trip.custom,...Object.fromEntries(stops.map(stop=>[stop.key,stop.dwellSeconds]))};
    custom[key]=value;
    onChange({...trip,profile:'custom',custom});
  }
  function showStops(event){
    const details=event.currentTarget;
    const panel=details.closest('.l3-display-panel');
    if(!panel)return;
    // Keep the adjustable rows and ETA together on short displays. Only
    // scroll this popover, leaving the diagram and page where they were.
    const target=details.open?details:details.closest('.l3-trip-picker');
    panel.scrollTop=target.offsetTop-8;
  }
  return <details className="l3-estimate-stops" onToggle={showStops}>
    <summary>{stops.some(s=>s.limits.minimum!==s.limits.maximum)?'Adjust dwell times':'Dwell details'} · {stops.length} {stops.length===1?'stop':'stops'}<ChevronDown size={14} aria-hidden/></summary>
    <div className="l3-stop-heading">
      <span>{to} PF{journey.toPlatform} {departure&&<>ETA <b>{arrivalClock(departure,seconds)}</b></>}</span>
      <Duration seconds={seconds}/>
      <button type="button" disabled={!trip.custom&&trip.profile==='default'} aria-label="Reset dwell times"
        onClick={()=>onChange({...trip,profile:'default',custom:undefined})}>Reset</button>
    </div>
    <table aria-label="Intermediate stops in journey order">
      <thead><tr><th>Stop</th><th>Arrive</th><th>Dwell (s)</th><th>Depart</th></tr></thead>
      <tbody>{stops.map(stop=>
        <tr key={stop.key}>
          <th scope="row">{stop.station} <small>PF{stop.platform}</small></th>
          <td>{arrivalClock(departure,stop.arrivalSeconds)||'–'}</td>
          <td><DwellField stop={stop} onAdjust={adjust}/></td>
          <td>{arrivalClock(departure,stop.departureSeconds)||'–'}</td>
        </tr>)}</tbody>
    </table>
  </details>;
}

export function ArrivalEstimate({trip,journey,onChange}){
  const {departure,to,profile}=trip;
  const {km,runningSeconds,dwell,dwellSeconds,delaySeconds,seconds,stops}=journey;
  const arrival=arrivalClock(departure,seconds);
  return <div className="l3-estimate">
    <div className="l3-departure">
      <div className="l3-time-event">
        <select aria-label="Journey start event" value={trip.startEvent??'ready'}
          onChange={event=>onChange({...trip,startEvent:event.target.value})}>
          <option value="ready">Dwell ends</option>
          <option value="moving">Train moves</option>
        </select>
        <ChevronDown size={13} aria-hidden/>
      </div>
      <input type="time" step="1" value={departure} aria-label="Journey start time in Riyadh"
        onChange={event=>onChange({...trip,departure:event.target.value})}/>
      <button type="button" onClick={()=>onChange({...trip,departure:departureNow()})}>Now</button>
    </div>
    <p className="l3-estimate-hint">Riyadh time · {trip.startEvent==='moving'?'Origin delay excluded':'Origin delay included'}</p>
    <div className="l3-estimate-result" role="status" aria-atomic="true">
      <div>Estimated arrival<strong>{to} PF{journey.toPlatform}{km&&' · '+km+' km'}</strong></div>
      <b>{arrival||'–'}</b>
      {(stops.length>0||delaySeconds>0)&&<div className="l3-estimate-sum">
        {km&&<span>Run <Duration seconds={runningSeconds-journey.turnbackSeconds}/></span>}
        {journey.turnbackSeconds>0&&<span>{km&&'+ '}Turnback <Duration seconds={journey.turnbackSeconds}/></span>}
        {stops.length>0&&<span>+ Dwell <Duration seconds={dwellSeconds}/></span>}
        {delaySeconds>0&&<span>+ Delay <Duration seconds={delaySeconds}/></span>}
      </div>}
    </div>
    {!departure&&<p>Enter a departure time or choose Now.</p>}
    {stops.length>0?<>
    <p className="l3-estimate-label">Journey time by dwell setting</p>
    <div className="l3-estimate-options" role="group" aria-label="Journey time by dwell setting">
      {Object.entries(profiles).map(([key,label])=>(key!=='custom'||trip.custom)&&
        <button type="button" key={key} aria-pressed={profile===key}
          aria-label={key+' dwell, '+formatTravelTime(runningSeconds+delaySeconds+dwell[key])+' total'}
          onClick={()=>onChange({...trip,profile:key})}>
          {label}<Duration seconds={runningSeconds+delaySeconds+dwell[key]}/>
        </button>)}
    </div></>:<div className="l3-direct-trip">Journey time <Duration seconds={seconds}/></div>}
    <StopList trip={trip} journey={journey} onChange={onChange}/>
  </div>;
}

export function ArrivalSummary({trip,journey,route,via}){
  const arrival=arrivalClock(trip.departure,journey.seconds);
  return <div className="l3-estimate-summary" aria-label="Journey estimate">
    <div>
      <strong>{route}</strong>
      {journey.km&&<b>{journey.km} km</b>}
      <Duration seconds={journey.seconds}/>
      {via}
      {journey.km&&<span>{journey.stops.length?profiles[trip.profile]+' dwell':'Nonstop'}</span>}
    </div>
    {arrival&&<div>
      <Clock3 size={13} aria-hidden/>
      <span><span className="l3-clock-event">{trip.startEvent==='moving'?'Train moves':'Dwell ends'} · </span>Riyadh</span> {trip.departure} → <b>ETA {arrival}</b>
    </div>}
    {journey.sections>1&&<div>
      <span>Next · {journey.next.to} PF{journey.next.platform}</span>
      {journey.next.km&&journey.next.km+' km'} <Duration seconds={journey.next.seconds}/>
    </div>}
  </div>;
}
