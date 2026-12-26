import React, {useRef, useState} from 'react';
import {ArrowLeftRight,ChevronDown,ChevronLeft,ChevronRight,CornerUpLeft} from 'lucide-react';
import {Tip} from '../components/ProUI';
import {STATIONS} from '../domain/network.js';
import {departureDelaySeconds,departureNow,formatTravelTime,journeyPlatforms,stationMetrics} from './stationMetrics.js';
import {DepartureDelay} from './DepartureDelay.jsx';
import {ArrivalEstimate,ArrivalSummary} from './ArrivalEstimate.jsx';
import './stationMetrics.css';

function TravelTime({metrics,side,children}){
  const duration=formatTravelTime(metrics.seconds)+(metrics.dwellSeconds?' · Dwell '+formatTravelTime(metrics.dwellSeconds):'')+
    (metrics.delaySeconds?' · Departure delay '+formatTravelTime(metrics.delaySeconds):'');
  return <Tip label={duration} side={side}>
    <time className="l3-travel-time" dateTime={'PT'+metrics.seconds+'S'} aria-label={duration}>
      {metrics.minutes}{children}
    </time>
  </Tip>;
}

function StationSelect({label,value,platform,onChange,onPlatform}){
  return <div className="l3-trip-end">
    <label className="l3-trip-field">
      {label}
      <select aria-label={label+' station'} value={value} onChange={e=>onChange(e.target.value)}>
        <option value="">Select</option>
        {STATIONS.map(code=><option key={code} value={code}>{code}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden/>
    </label>
    <div className="l3-trip-platform" role="group" aria-label={label+' platform'}>
      {[1,2].map(pf=><button type="button" key={pf} disabled={!value}
        aria-pressed={platform===pf} onClick={()=>onPlatform(pf)}>PF{pf}</button>)}
    </div>
  </div>;
}

export function JourneyPicker({trip,onChange,journey}){
  const {from,to,includeDwell=false}=trip;
  const {fromPlatform,toPlatform}=journeyPlatforms(trip);
  function selectStation(end,value){
    const next={...trip,[end]:value,[end+'Platform']:undefined};
    if(includeDwell&&next.from&&next.to&&!trip.departure)next.departure=departureNow();
    onChange(next);
  }
  function selectPlatform(end,pf){
    const next={...trip,[end+'Platform']:pf};
    if(from===to)next[end==='from'?'toPlatform':'fromPlatform']=3-pf;
    onChange(next);
  }
  function swap(){
    // Reverse an automatic direct trip on the other track. Once explicitly
    // selected, a platform belongs to its station when the ends are swapped.
    const explicit=trip.fromPlatform||trip.toPlatform||from===to;
    onChange({...trip,from:to,to:from,fromPlatform:explicit?toPlatform:undefined,toPlatform:explicit?fromPlatform:undefined});
  }
  function toggleDwell(){
    onChange({...trip,includeDwell:!includeDwell,profile:trip.profile??'default',
      departure:trip.departure??departureNow()});
  }
  return <div className="l3-trip-picker" role="group" aria-label="Measure a journey">
    <div className="l3-trip-fields">
      <StationSelect label="From" value={from} platform={fromPlatform}
        onChange={value=>selectStation('from',value)} onPlatform={pf=>selectPlatform('from',pf)}/>
      <button type="button" className="l3-trip-swap" disabled={!journey} onClick={swap}
        aria-label="Swap stations" title="Swap stations"><ArrowLeftRight size={15} aria-hidden/></button>
      <StationSelect label="To" value={to} platform={toPlatform}
        onChange={value=>selectStation('to',value)} onPlatform={pf=>selectPlatform('to',pf)}/>
    </div>
    {journey?.turnbacks.length>0&&<div className="l3-trip-via" role="status">
      <CornerUpLeft size={14} aria-hidden/>
      <strong>{turnbackLabel(journey)}</strong>
      <span>{journey.turnbackSeconds/60} min</span>
    </div>}
    <DepartureDelay trip={trip} onChange={onChange}/>
    <button type="button" role="switch" className="l3-display-option l3-dwell-toggle" aria-checked={includeDwell}
      onClick={toggleDwell}>
      Include dwell time<span className="l3-display-switch" aria-hidden/>
    </button>
    {journey && includeDwell ? <ArrivalEstimate trip={trip} journey={journey} onChange={onChange}/> :
      <div role="status" aria-atomic="true">
        {journey?<JourneySummary trip={trip} journey={journey} inPanel/>:
          <p>Choose two stations to select the direct route, or pick the platforms yourself.</p>}
      </div>}
    <div className="l3-trip-note">
      <span>Normal service · FLOW times</span>
      {(from||to||trip.custom)&&<button type="button" onClick={()=>onChange({from:'',to:'',includeDwell,profile:'default',departureDelay:trip.departureDelay})}>Clear</button>}
    </div>
    {journey?.turnbacks.length>0&&<p>{journey.km?'Distance excludes the turnback track.':'No distance data for terminal movements.'}</p>}
    {includeDwell&&journey?.stops.length>0&&<p>Dwell applies to intermediate platforms only.</p>}
    {!includeDwell&&!journey?.turnbacks.length&&<p>Dashed lines include hidden stations.</p>}
  </div>;
}

function turnbackLabel({turnbacks}){
  return (turnbacks.length===1?'Turnback at ':'Turnbacks at ')+turnbacks.join(' → ');
}

export function JourneySummary({trip,journey,inPanel=false}){
  const {next,sections,fromPlatform,toPlatform}=journey;
  const route=trip.from+' PF'+fromPlatform+' → '+trip.to+' PF'+toPlatform;
  const via=journey.turnbacks.length>0&&!inPanel&&<span className="l3-trip-turnback">{turnbackLabel(journey)}</span>;
  if(trip.includeDwell)return <ArrivalSummary trip={trip} journey={journey} route={route} via={via}/>;
  const side=inPanel?'right':'top';
  return <div className="l3-trip-summary" data-panel={inPanel}>
    <div><strong>{inPanel?'Total':route}</strong>
      <span>{journey.km?journey.km+' km':'—'}</span><TravelTime metrics={journey} side={side}> min</TravelTime>
    </div>
    {via}
    {sections>1&&<div><strong>Next · {next.to} PF{next.platform}</strong>
      <span>{next.km?next.km+' km':'—'}</span><TravelTime metrics={next} side={side}> min</TravelTime>
    </div>}
  </div>;
}

// In a narrow view the ruler can be scrolled independently. Repeat the
// endpoint codes there so every measurement still has an unambiguous span.
export function StationMetrics({scene,width,availableWidth,trip,journey}){
  const strip=useRef(null);
  const [offset,setOffset]=useState(0);
  const platform=journey?.next.platform;
  const profile=trip.includeDwell?trip.profile:undefined;
  // If the first leg is a terminal change, first motion was on the
  // turnback itself. The following station interval still has its delay.
  const movingFrom=profile&&trip.startEvent==='moving'&&journey?.next.km?trip.from:undefined;
  const spans=stationMetrics(scene,width,profile,trip.custom,platform,departureDelaySeconds(trip),movingFrom);
  if(!spans.length)return null;
  // Check the gap between adjacent labels. One short interval (e.g. 3D1
  // to 3D2) still fits when there is space on either side of its midpoint.
  const narrow=width<510 || spans[0].left<40 || spans.some((s,i)=>{
    const next=spans[i+1];
    return next && (next.right-s.left)/2 < (s.skipped||next.skipped?35:27);
  });
  const room=Math.max(80,availableWidth-48);
  const page=Math.min(spans.length,Math.floor(room/80));
  const spacing=room/page;
  const inlineUnits=narrow || spans.every(s=>s.right-s.left>=64);
  const overflow=narrow && page<spans.length;
  return <div className="l3-distance-wrap">
    <div ref={strip} className="l3-distances" data-strip={narrow} data-dense={!narrow&&width<1150} role="group"
    onScroll={event=>setOffset(event.currentTarget.scrollLeft)}
    tabIndex={narrow?0:undefined} aria-label="Distance in kilometres and travel time in minutes between stations">
    <div className="l3-distance-axis" style={{width:narrow?spacing*spans.length+48:width}}>
      {!inlineUnits&&<div className="l3-distance-units" style={{marginLeft:spans[0].left-40}} aria-hidden="true"><b>km</b><span>min</span></div>}
      {spans.map((span,i)=>{
        const {from,to,left,right,km,seconds,skipped}=span;
        const label=(platform===2?to+' to '+from:from+' to '+to)+' · '+km+' km · '+formatTravelTime(seconds)+
          (skipped?' · Total across '+(skipped+1)+' sections':'')+
          (span.dwellSeconds?' · Includes '+formatTravelTime(span.dwellSeconds)+' dwell':'')+
          (span.delaySeconds?' · Departure delay '+formatTravelTime(span.delaySeconds):'');
        return <div className="l3-distance" key={from} data-total={skipped>0}
          style={{left:narrow?24+i*spacing:left,width:narrow?spacing:right-left}}
          role="img" aria-label={label}>
          <i aria-hidden="true">{narrow&&from}</i>
          {!!skipped&&(narrow||right-left>=76)&&<small>Total</small>}
          <b title={label}>{km}{inlineUnits&&<em> km</em>}</b>
          <TravelTime metrics={span} side="bottom">{inlineUnits&&<em> min</em>}</TravelTime>
          {i===spans.length-1&&<i className="l3-distance-last" aria-hidden="true">{narrow&&to}</i>}
        </div>;
      })}
    </div>
    </div>
    {overflow&&<>
      <button type="button" aria-label="Previous stations" title="Previous stations" disabled={offset<1}
        onClick={()=>strip.current.scrollBy({left:-room})}><ChevronLeft size={16} aria-hidden/></button>
      <button type="button" aria-label="Next stations" title="Next stations" disabled={offset>=(spans.length-page)*spacing-1}
        onClick={()=>strip.current.scrollBy({left:room})}><ChevronRight size={16} aria-hidden/></button>
    </>}
  </div>;
}
