import React, {useEffect, useRef} from 'react';
import {ChevronDown, MapPin, RotateCcw, SlidersHorizontal, X} from 'lucide-react';
import {Tip} from '../components/ProUI';
import {STATIONS} from '../domain/network.js';
import {assignmentScope, fleetTemplate, headwaySeconds, secondsInput, servicePeriods} from './fleetPlanning.js';
import {DESIGN_DEPARTURE_DELAY} from './stationMetrics.js';
import {DepartureDelay} from './DepartureDelay.jsx';
import './fleetPanel.css';

function duration(seconds){
  if(seconds==null)return '—';
  const s=Math.ceil(seconds);
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}

function targetTime(seconds){
  if(!seconds)return 'Check target';
  if(seconds<60)return seconds+' sec';
  return Math.floor(seconds/60)+' min'+(seconds%60?' '+seconds%60+' sec':'');
}

function Headway({value='',placeholder,onChange,optional=false}){
  const invalid=(!optional||value!=='')&&!headwaySeconds(value);
  const label=optional?'Route headway':'Headway';
  return <label className="fp-field fp-headway">{label}
    <span><input type="text" inputMode="decimal" aria-label={label+' in minutes'} maxLength={8}
      placeholder={placeholder} value={value} aria-invalid={invalid} onFocus={e=>e.target.select()}
      onChange={e=>onChange(e.target.value.trim())}/><small>min</small></span>
  </label>;
}

function Seconds({label,context='',value='',placeholder,optional,allowZero,disabled,onChange,min=0,max=86400}){
  const input=secondsInput(value,allowZero);
  const invalid=!disabled&&(!optional||value!=='')&&(input===null||input<min||input>max);
  return <label className="fp-field">{label}
    <span><input inputMode="numeric" type="text" aria-label={context+label+' in seconds'} maxLength={5}
      placeholder={placeholder} value={value} disabled={disabled} aria-invalid={invalid}
      onChange={e=>onChange(e.target.value.trim())}/><small>s</small></span>
  </label>;
}

function TrainSelector({profile,allocation,onSelect,onUpdate,onMove}){
  const train=profile.trains.find(t=>t.id===profile.selectedId);
  const {id,track,position,excluded}=train;
  const index=Math.floor(position),next=STATIONS[index+1];
  const percent=Math.round((position-index)*100);
  const choices=allocation.eligibleById[id];
  const assigned=allocation.sectors.find(s=>s.trainIds.includes(id));
  function changeTrain(fields){
    onUpdate(p=>({...p,adjusted:true,trains:p.trains.map(t=>t.id===id?{...t,...fields}:t)}));
  }
  function reset(){
    onUpdate(p=>({...p,trains:fleetTemplate(p.trains.length),selectedId:'01',adjusted:false}));
  }
  const t1=profile.trains.filter(t=>t.track===1).length;
  return <div className="fp-tool">
    <div className="fp-editor">
      <select aria-label="Select train" value={id} onChange={e=>onSelect(e.target.value)}>
        {profile.trains.map(t=><option key={t.id} value={t.id}>Train {t.id}</option>)}
      </select>
      <select aria-label="Train track" value={track} onChange={e=>onMove(id,Number(e.target.value),position)}>
        <option value={1}>Track 1</option><option value={2}>Track 2</option>
      </select>
      <select aria-label="Train station" value={index} onChange={e=>onMove(id,track,Number(e.target.value))}>
        {STATIONS.map((s,i)=><option key={s} value={i}>{s}</option>)}
      </select>
      <label className="fp-position" title="Approximate position on the diagram towards the next station">
        <input aria-label="Position between stations" type="range" min="0" max="99" value={percent}
          disabled={!next} onChange={e=>onMove(id,track,index+Number(e.target.value)/100)}/>
        {next?percent+'% → '+next:'End of line'}
      </label>
      {choices?<select className="fp-assign" aria-label="Assign train to route" value={assigned?.key??''}
        onChange={e=>changeTrain({assignment:e.target.value?{key:e.target.value,scope:assignmentScope(choices)}:null})}>
        <option value="">Assign route…</option>
        {allocation.sectors.filter(s=>choices.includes(s.key)).map(s=>
          <option key={s.key} value={s.key}>{s.label} · {s.from} ↔ {s.to}</option>)}
      </select>:<span className="fp-assignment" data-review={!assigned}>
        {assigned?assigned.label+' · '+assigned.from+' ↔ '+assigned.to:excluded?'Excluded':allocation.blocked.includes(id)?'Blocked':'Outside routes'}
      </span>}
      <label className="fp-exclude"><input type="checkbox" checked={!!excluded}
        onChange={e=>changeTrain({excluded:e.target.checked,assignment:null})}/>Exclude</label>
      <button type="button" className="fp-icon" aria-label="Reset fleet positions and assignments" title="Reset positions and assignments"
        disabled={!profile.adjusted} onClick={reset}><RotateCcw size={14} aria-hidden/></button>
    </div>
    <p><b>Track 1 · {t1}</b> &nbsp; <b>Track 2 · {profile.trains.length-t1}</b> &nbsp; Drag a train or choose its position here. Occupied positions swap.</p>
  </div>;
}

function TrainList({ids,onSelect}){
  return ids.map(id=><button key={id} type="button" className="fp-id" aria-label={'Select train '+id}
    onClick={()=>onSelect(id)}>{id}</button>);
}

function Balance({sector:{balance,provisional,partial,cycle}}){
  if(balance===null)return <span className="fp-note">{partial&&!cycle?'Set cycle':'Check inputs'}</span>;
  if(balance<0)return <b className="fp-short">{provisional?'Add at least ':'Add '}{-balance}</b>;
  if(balance>0)return <b className="fp-extra">{provisional?'Reduce by up to ':'Reduce by '}{balance}</b>;
  return <b className={provisional?'fp-note':'fp-even'}>{provisional?'No surplus':'No change'}</b>;
}

function Sector({sector,positions,profile,onUpdate,onSelect,color,open,onToggle}){
  const {key,from,to,label,cycle,target,available,required,gap,base,provisional,partial,shared,ends,minCycle,design}=sector;
  const {departures,delay,delayAdjustment}=sector;
  const edit=profile.overrides[key]??{};
  function update(fields){
    onUpdate(p=>({...p,overrides:{...p.overrides,[key]:fields}}));
  }
  const prefix=provisional?'≥ ':'';
  return <div className="fp-sector">
    <button type="button" className="fp-columns" aria-expanded={open} onClick={onToggle}>
      <span className="fp-route">
        <i style={{background:color}} aria-hidden/>
        <span><b>{from} ↔ {to}</b>
          <small>{label}{shared?' · Shared':''}{partial?' · Partial':''}{edit.headwayMinutes?' · '+targetTime(target):''}</small>
        </span>
      </span>
      {positions?<span className="fp-number"><small>On route</small>{available}</span>:
        <span className="fp-number fp-cycle"><small>Cycle (min:sec)</small>{cycle?prefix+duration(cycle):partial?'Set cycle':'Check timing'}</span>}
      <span className="fp-number"><small>Required</small>{required?prefix+required:'—'}</span>
      {positions&&<span className="fp-balance"><Balance sector={sector}/></span>}
      <ChevronDown className="fp-chevron" size={15} aria-hidden/>
    </button>
    {open&&<div className="fp-details">
      <div className="fp-stats">
        <span>Target <b>{duration(target)}</b></span>
        <span>Cycle <b>{cycle?prefix+duration(cycle):'—'}</b></span>
        {positions&&<span>Avg. gap <b>{gap?prefix+duration(gap):'—'}</b></span>}
        <span>min:sec</span>
      </div>
      <div className="fp-fields">
        <Headway optional value={edit.headwayMinutes} placeholder={profile.headwayMinutes}
          onChange={headwayMinutes=>update({...edit,headwayMinutes})}/>
        <Seconds label="Route recovery" optional allowZero disabled={!!edit.cycle||partial}
          value={edit.allowance} placeholder={profile.allowance||(design?'0':'—')} onChange={allowance=>update({...edit,allowance})}/>
        <Seconds label="Full cycle" optional={!partial} value={edit.cycle} min={minCycle}
          placeholder="—" onChange={cycle=>update({...edit,cycle})}/>
        <button type="button" className="fp-clear" onClick={()=>update({})}>Use defaults</button>
      </div>
      {!partial&&!edit.cycle&&<div className="fp-ends">
        {ends.map(end=><div className="fp-end" key={end.station}>
          <b>{end.station}</b>
          {end.turnback!==null?<>
            <span>{duration(end.turnback)} turnback</span>
            {end.dwells.map(({key:field,limits,fallback,invalid},i)=><React.Fragment key={field}>
              <Seconds label={'PF'+(i+1)} context={end.station+' '} optional value={edit[field]} placeholder={fallback}
                min={limits.minimum} max={limits.maximum} onChange={value=>update({...edit,[field]:value})}/>
              {invalid&&<span role="alert">{limits.minimum}–{limits.maximum} s</span>}
            </React.Fragment>)}
            {!end.invalid&&<b>= {duration(end.seconds)}</b>}
          </>:<Seconds label="Turnback + dwell" context={end.station+' '} optional allowZero value={edit[end.station]} placeholder="—"
            onChange={value=>update({...edit,[end.station]:value})}/>}
        </div>)}
      </div>}
      {edit.cycle&&!cycle&&<p role="alert">Enter a full cycle of at least {minCycle} seconds.</p>}
      {!edit.cycle&&<p>{partial?'Enter the full cycle for this partial route.':design?
        'Design cycle · T1 '+design[0]+' min + T2 '+design[1]+' min + 2 × 2 min = '+(design[0]+design[1]+4).toFixed(2)+' min. Includes default dwell and '+DESIGN_DEPARTURE_DELAY+' s per departure.':
        'Running time + intermediate dwell both ways = '+duration(base)+' ('+base+' s).'}
        {provisional&&' Fill in missing turnback and recovery times. Enter 0 only for a confirmed zero.'}</p>}
      {!partial&&!edit.cycle&&<p className="fp-delay-note">
        Departure delay · {departures} × {design?'('+delay+' − '+DESIGN_DEPARTURE_DELAY+')':delay} s = <b>{delayAdjustment>0?'+':''}{delayAdjustment} s</b> per cycle.
        {!design&&' Each end counts one departure, or two when both platform dwells are shown.'}
      </p>}
      <p>A full cycle overrides all timings, including delay. Required trains = cycle ÷ headway, rounded up.{positions&&' Average gap assumes even spacing.'}</p>
      {positions&&<div className="fp-trains">Counted trains {available?<TrainList ids={sector.trainIds} onSelect={onSelect}/>:'· None'}</div>}
    </div>}
  </div>;
}

function Timing({profile,trip,onUpdate,onTripChange,design}){
  return <div className="fp-tool">
    <div className="fp-fields">
      <DepartureDelay trip={trip} onChange={onTripChange}/>
      <Seconds label="Recovery" value={profile.allowance} allowZero optional placeholder={design?'0':'—'}
        onChange={allowance=>onUpdate(p=>({...p,allowance}))}/>
      <span>Dwell · {trip.includeDwell?trip.profile:'default'}</span>
    </div>
    <p>Delay is shared with Distance &amp; time.{design&&' The design cycle already includes '+DESIGN_DEPARTURE_DELAY+' s per departure.'} Recovery covers both ends per cycle.</p>
  </div>;
}

const reviewGroups=[['ambiguous','Assign a route'],['blocked','Blocked'],['unassigned','Outside routes'],['excluded','Excluded']];

export function FleetPanel({id,period,profile,allocation,trip,onTripChange,routeColors,positions,onPositions,tool,onTool,onPeriod,
  onUpdate,onSelect,onMove,onClose,unavailable,stranded}){
  const {sectors,totals,review=[]}=allocation;
  const panel=useRef(null);
  const invalidTarget=!headwaySeconds(profile.headwayMinutes);
  const invalidRecovery=!!profile.allowance&&secondsInput(profile.allowance,true)===null;
  const reviewing=tool==='review'&&review.length>0;
  function toggle(name){
    onTool(tool===name?(positions?'positions':null):name);
  }
  function inspect(id){
    onSelect(id);
    onTool('positions');
    requestAnimationFrame(()=>{
      const editor=panel.current?.querySelector('.fp-editor');
      const field=editor?.querySelector('.fp-assign')??editor?.querySelector('select');
      field?.focus({preventScroll:true});
    });
  }
  useEffect(()=>{
    const expanded=panel.current.querySelector('.fp-tool,.fp-details');
    (expanded??panel.current.querySelector('.fp-header')).scrollIntoView({block:'nearest'});
  },[tool]);
  return <section ref={panel} id={id} className="fp" data-positions={positions} aria-label="Fleet and headway planner">
    <div className="fp-header">
      <div className="fp-profile">
        <label className="fp-period">
          <span><select aria-label="Service period" value={period} onChange={e=>onPeriod(e.target.value)}>
            {Object.entries(servicePeriods).map(([key,{label}])=><option key={key} value={key}>{label}</option>)}
          </select><ChevronDown size={14} aria-hidden/></span>
          {profile.trains.length} trains
        </label>
        <Headway value={profile.headwayMinutes} onChange={headwayMinutes=>onUpdate(p=>({...p,headwayMinutes}))}/>
      </div>
      {!positions&&<div className="fp-estimate" role="status" aria-atomic="true">
        {unavailable?<span className="fp-note">Incomplete routes</span>:totals?<>
          <span><b>{totals.provisional?'≥ ':''}{totals.required}</b> required</span>
          <span className="fp-balance"><Balance sector={totals}/></span>
        </>:<span>{sectors.length?'Check timing':'No active routes'}</span>}
      </div>}
      <div className="fp-tools">
        {review.length>0&&<button type="button" className="fp-review" aria-expanded={reviewing} onClick={()=>toggle('review')}>
          {review.length} not counted <ChevronDown size={14} className="fp-chevron" aria-hidden/>
        </button>}
        <button type="button" aria-pressed={positions} onClick={()=>onPositions(!positions)}>
          <MapPin size={15} aria-hidden/>Positions
        </button>
        <button type="button" aria-expanded={tool==='timing'} onClick={()=>toggle('timing')}>
          <SlidersHorizontal size={15} aria-hidden/>Timing
        </button>
      </div>
      <Tip label="Hide Fleet & Headway">
        <button type="button" className="fp-icon" aria-label="Hide fleet" onClick={onClose}><X size={16} aria-hidden/></button>
      </Tip>
    </div>
    {tool==='positions'&&<TrainSelector {...{profile,allocation,onSelect,onMove,onUpdate}}/>}
    {tool==='timing'&&<Timing {...{profile,trip,onUpdate,onTripChange}} design={sectors.length===1&&sectors[0].design}/>}
    {reviewing&&<div className="fp-tool fp-review-list">
      {reviewGroups.map(([key,name])=>allocation[key].length>0&&<div className="fp-trains" key={key}>
        {name} · {allocation[key].length} <TrainList ids={allocation[key]} onSelect={inspect}/>
      </div>)}
    </div>}
    {sectors.length?<div className="fp-grid">
      <div className="fp-columns fp-labels" aria-hidden>
        <span>Route</span><span>{positions?'On route':'Cycle (min:sec)'}</span><span>Required</span>{positions&&<span>Est. change</span>}
      </div>
      {sectors.map(s=><Sector key={s.key} sector={s} positions={positions} profile={profile} color={routeColors.get(s.services[0].id)}
        open={tool===s.key} onToggle={()=>toggle(s.key)} onUpdate={onUpdate} onSelect={inspect}/>)}
    </div>:<p className="fp-empty">Select an ASP or add a verified movement to see route estimates.</p>}
    <div className="fp-footer">
      {positions?<p>{profile.adjusted?'Manual':'Sample'} positions · Select or drag a train to adjust.</p>:
        <p>Compared with normal service · Locations excluded.</p>}
      {invalidTarget&&<p role="alert">Enter a valid headway in minutes, e.g. 4.5.</p>}
      {invalidRecovery&&<p role="alert">Enter recovery in whole seconds from 0 to 86,400.</p>}
      {unavailable&&<p className="fp-note">Unverified or unavailable movements omitted.</p>}
      {stranded&&positions&&<p className="fp-note">Exclude stranded trains manually.</p>}
      {sectors.some(s=>s.provisional)&&<p className="fp-note">Minimums only · Open a route to complete timing.</p>}
      {sectors.some(s=>s.shared||s.tracks.length===1)&&<p className="fp-note">Check shared and single-track capacity separately.</p>}
    </div>
  </section>;
}
