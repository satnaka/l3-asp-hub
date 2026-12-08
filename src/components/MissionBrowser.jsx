import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {ArrowLeft, Eye, GripHorizontal, Plus, Search, X} from 'lucide-react';
import {MISSIONS} from '../domain/catalog';
import {evaluateMovement} from '../domain/manualMovements';
import {missionClarifications, missionDescription} from '../domain/missionClarifications';
import {searchMissions} from '../domain/missionSearch';
import {missionScenarioMatches} from '../domain/unpublishedSuggestions.js';
import {MissionRouteUsage} from './MissionRouteUsage.jsx';
import {STATIONS} from '../domain/network';
import {ActionButton} from './ProUI';
import {Checkbox} from './beui/motion/checkbox';
import {AnimatedSelect} from './beui/premium/animated-select/animated-select';
import {useAnimatedSelect} from './beui/premium/animated-select/animated-select-context';
import {EASE_OUT} from './beui/lib/ease';

function AvailabilityChoices({resultsId}) {
  const {value,choose}=useAnimatedSelect('Mission availability');
  return <div role="group" aria-label="Mission availability" className="si-mission-availability">
    {[['all','All missions'],['available','Available for this scenario']].map(([id,label])=>
      <ActionButton key={id} type="button" size="sm" variant="ghost" aria-controls={resultsId}
        aria-pressed={value===id} onClick={()=>choose(id)}>{label}</ActionButton>)}
  </div>;
}

export function MissionBrowser({titleId,scenario,assessment,movements,onAdd,onClose,onPreview,glance,onShowCanvas,replacing=null,floating=false,missionLookup,canQueryMissions=false}) {
  const reduceMotion=useReducedMotion();
  const entryMotion={initial:reduceMotion?false:{opacity:0},animate:{opacity:1},transition:{duration:reduceMotion?0:0.14,ease:EASE_OUT}};
  const [query,setQuery]=useState('');
  const [scope,setScope]=useState('start');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [availability,setAvailability]=useState('all');
  const [selected,setSelected]=useState([]);
  const search=useRef(null);
  const results=useRef(null);
  const added=new Set(movements.filter(item=>item.spec.kind==='mission'&&item.key!==replacing?.key).map(item=>item.spec.mission));
  const screened=useMemo(()=>new Map(MISSIONS.map(({id})=>[id,
    evaluateMovement({kind:'mission',mission:id},scenario,assessment)])),[scenario,assessment]);
  const onlyAvailable=availability==='available';
  const pending=selected.filter(id=>!added.has(id)&&(!onlyAvailable||screened.get(id)?.service));
  const searchResult=useMemo(()=>searchMissions(query,scope,{from,to}),[query,scope,from,to]);
  const {station,exactId}=searchResult;
  const matches=useMemo(()=>onlyAvailable?searchResult.matches.filter(item=>screened.get(item.id)?.service)
    :searchResult.matches,[onlyAvailable,screened,searchResult]);
  const repeatLookup=canQueryMissions&&!replacing&&added.has(exactId);
  const canApplyTypedId=exactId!==null&&(!added.has(exactId)||repeatLookup)&&(!onlyAvailable||Boolean(screened.get(exactId)?.service));
  let submitIds=pending;
  if(canApplyTypedId)submitIds=replacing?[exactId]:[...new Set([...pending,exactId])];
  const lookupOnly=repeatLookup&&canApplyTypedId&&!pending.length;
  const currentIds=missionLookup?.missionIds;
  const replacementId=replacing?.spec.mission;
  const lookupIds=useMemo(()=>{
    if(!currentIds||(!selected.length&&exactId===null))return [];
    const existing=currentIds.filter(id=>id!==replacementId);
    const picking=replacementId ? [canApplyTypedId?exactId:selected[0]??exactId] : [...selected,...(exactId===null?[]:[exactId])];
    return [...new Set([...existing,...picking])];
  },[currentIds,replacementId,selected,exactId,canApplyTypedId]);
  const usage=useMemo(()=>lookupIds.length?missionScenarioMatches(lookupIds,missionLookup.records):[],[lookupIds,missionLookup?.records]);
  useLayoutEffect(()=>{if(results.current)results.current.scrollTop=0;},[query,scope,from,to,availability]);
  useEffect(()=>{search.current?.focus();return()=>onPreview(null);},[onPreview]);
  useEffect(()=>{onPreview(query.trim()||from||to?matches[0]?.id??null:null);},[query,from,to,matches,onPreview]);
  const record=MISSIONS.find(item=>item.id===glance?.spec?.mission);
  const clarification=missionClarifications[record?.id];
  function toggle(id,checked){setSelected(previous=>checked?replacing?[id]:[...new Set([...previous,id])]:previous.filter(value=>value!==id));onPreview(id);}

  function apply(ids){if(ids.length)onAdd(ids.map(mission=>({kind:'mission',mission})));}
  function enterMission(event){
    if(event.key!=='Enter'||event.nativeEvent.isComposing||event.keyCode===229)return;
    // A station or partial search may preview a route, but only a complete ID
    // can add a mission without an explicit selection.
    event.preventDefault();
    if(event.repeat)return;
    const hasVisibleSelection=exactId===null&&(!query.trim()||matches.some(item=>pending.includes(item.id)));
    if(canApplyTypedId||hasVisibleSelection)apply(submitIds);
  }

  return <form className="si-mission-browser" aria-label="Mission ID Browser" onKeyDown={event=>{
    if(event.key==='Escape'){event.preventDefault();onClose();}
  }} onSubmit={event=>{event.preventDefault();apply(submitIds);}}>
      <header className="si-head si-mission-head" data-movement-drag-handle={floating || undefined} tabIndex={floating ? 0 : undefined}
        role={floating ? 'group' : undefined} aria-label={floating ? 'Move Mission ID Popup' : undefined}
        aria-description={floating ? 'Drag to move, or use the arrow keys.' : undefined}>
      <ActionButton variant="ghost" size="icon" aria-label="Close Mission Browser" onClick={onClose}>{floating?<X size={16}/>:<ArrowLeft size={16}/>}</ActionButton>
      <div><h2 id={titleId}>{replacing?'Replace Mission ID':'Mission ID'}</h2><p>{replacing?'Enter a Mission ID to replace '+replacing.title+'.':'Type a Mission ID and press Enter, or select several missions.'}</p></div>
        {floating && <GripHorizontal className="si-popup-grip" size={16} aria-hidden/>}
    </header>
    <div className="si-mission-body">
    <div className="si-mission-search">
      <div className="si-station-fields">
        <label className="form-field">From Station
          <select value={from} aria-controls={titleId+'-results'} onChange={event=>setFrom(event.target.value)}>
            <option value="">Any Station</option>
            {STATIONS.map(station=><option key={station}>{station}</option>)}
          </select>
        </label>
        <label className="form-field">To Station
          <select value={to} aria-controls={titleId+'-results'} onChange={event=>setTo(event.target.value)}>
            <option value="">Any Station</option>
            {STATIONS.map(station=><option key={station}>{station}</option>)}
          </select>
        </label>
      </div>
      <label className="form-field">Search Missions
        <input ref={search} type="search" placeholder="Start station (3F1), DID or route" autoComplete="off" enterKeyHint="go" onKeyDown={enterMission}
          aria-controls={titleId+'-results'} value={query} onChange={event=>setQuery(event.target.value)}/>
      </label>
      {station&&!from&&<div className="si-mission-scope" role="group" aria-label="Station Search Scope">
        <ActionButton variant="ghost" size="sm" aria-pressed={scope==='start'} onClick={()=>setScope('start')}>Starts At {station}</ActionButton>
        <ActionButton variant="ghost" size="sm" aria-pressed={scope==='anywhere'} onClick={()=>setScope('anywhere')}>Anywhere</ActionButton>
      </div>}
      <AnimatedSelect value={availability} onValueChange={value=>{
        setAvailability(value);
        if(value==='available')setSelected(ids=>ids.filter(id=>screened.get(id)?.service));
      }}>
        <AvailabilityChoices resultsId={titleId+'-results'}/>
      </AnimatedSelect>
      <small className="si-mission-count" role="status" aria-atomic="true">{matches.length} {matches.length===1?'match':'matches'} · {pending.length} selected{added.size?' · '+added.size+' added':''}</small>
      {missionLookup&&<MissionRouteUsage {...missionLookup} missionIds={lookupIds} results={usage}/>}
      {pending.length>0&&<ul className="si-mission-picks" aria-label={replacing?'Replacement Mission':'Missions to Add'}>{pending.map(id=><motion.li key={id} {...entryMotion}>
        <ActionButton variant="outline" size="sm" aria-label={'Remove DID '+id+' from selection'} onClick={()=>setSelected(ids=>ids.filter(value=>value!==id))}>DID {id}<X size={11}/></ActionButton>
      </motion.li>)}</ul>}
    </div>
    <div ref={results} id={titleId+'-results'} className="si-mission-results" role="group" aria-label="Mission Search Results">
      {matches.map(item=><motion.div key={item.id} {...entryMotion} className="si-mission-option" data-preview={glance?.spec?.mission===item.id||undefined}
        onMouseEnter={()=>onPreview(item.id)} onFocus={()=>onPreview(item.id)}>
        <Checkbox checked={pending.includes(item.id)||added.has(item.id)} disabled={added.has(item.id)}
          aria-label={'DID '+item.id} label={'DID '+item.id+(added.has(item.id)?' · Added':'')}
          description={missionDescription(item)} className="si-mission-choice" onCheckedChange={checked=>toggle(item.id,checked)}/>
        <div className="si-mission-row-meta">
          {!screened.get(item.id).service&&<small>{screened.get(item.id).reason.replace(/^Workbook row \d+\. (?:The register lists this movement\. )?/,'')}</small>}
          <ActionButton variant="ghost" size="icon" aria-label={'Preview DID '+item.id} onClick={()=>onPreview(item.id)}><Eye size={13}/></ActionButton>
        </div>
      </motion.div>)}
      {!matches.length&&<p className="si-mission-empty">{onlyAvailable&&searchResult.matches.length
        ?'No available missions match. Choose All missions to see why.'
        :from||to?'No missions match these stations and search. Change a station or clear the search.':station&&scope==='start'?'No missions start here. Try Anywhere or another station.':'No matching missions. Try another DID or station.'}</p>}
    </div>
    {record&&<div className="si-mission-glance-info" aria-live="polite">
      <strong>Preview · DID {record.id}</strong>
      <p>{glance.service?glance.service.from+' ↔ '+glance.service.to+' · Dashed Route':glance.reason}</p>
      <details key={record.id}><summary>Mission Notes</summary><p>{record.type} · Workbook Row {record.row}</p>
        {clarification&&<><p>{clarification.note}</p><p>{clarification.sourceDifference}</p><p>Original Workbook: {record.description}</p></>}
        {record.notes&&<p>{record.notes}</p>}
      </details>
      {glance.service&&<ActionButton variant="ghost" size="sm" className="si-mobile-preview" onClick={onShowCanvas}><Eye size={13}/>View Route</ActionButton>}
    </div>}
    </div>
    <footer className="si-mission-submit"><ActionButton type="submit" disabled={!submitIds.length}>{lookupOnly?<Search size={14}/>:<Plus size={14}/>}
      {lookupOnly?'Find matching ASPs':replacing?'Replace Mission':submitIds.length?'Add '+submitIds.length+(submitIds.length===1?' Mission':' Missions'):'Add Missions'}</ActionButton></footer>
  </form>;
}
