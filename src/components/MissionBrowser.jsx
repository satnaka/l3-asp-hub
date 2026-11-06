import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, Eye, Plus, X} from 'lucide-react';
import {MISSIONS} from '../domain/catalog';
import {missionClarifications, missionDescription} from '../domain/missionClarifications';
import {ActionButton} from './ProUI';
import {Checkbox} from './beui/motion/checkbox';

export function MissionBrowser({titleId,movements,onAdd,onClose,onPreview,glance,onShowCanvas}) {
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState([]);
  const search=useRef(null);
  const added=new Set(movements.filter(item=>item.spec.kind==='mission').map(item=>item.spec.mission));
  const pending=selected.filter(id=>!added.has(id));
  const matches=useMemo(()=>{
    const words=query.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return MISSIONS.filter(item=>words.every(word=>['DID',item.id,item.type,missionDescription(item),item.notes].join(' ').toUpperCase().includes(word)));
  },[query]);
  useEffect(()=>{search.current?.focus();return()=>onPreview(null);},[onPreview]);
  useEffect(()=>{onPreview(query.trim()?matches[0]?.id??null:null);},[query,matches,onPreview]);
  const record=MISSIONS.find(item=>item.id===glance?.spec?.mission);
  const clarification=missionClarifications[record?.id];
  function toggle(id,checked){setSelected(previous=>checked?[...new Set([...previous,id])]:previous.filter(value=>value!==id));onPreview(id);}

  return <form className="si-mission-browser" aria-label="Mission DID Browser" onKeyDown={event=>{
    if(event.key==='Escape'){event.preventDefault();onClose();}
  }} onSubmit={event=>{event.preventDefault();if(pending.length)onAdd(pending.map(mission=>({kind:'mission',mission})));}}>
    <header className="si-head si-mission-head">
      <ActionButton variant="ghost" size="icon" aria-label="Close Mission Browser" onClick={onClose}><ArrowLeft size={16}/></ActionButton>
      <div><h2 id={titleId}>Mission DID</h2><p>Select multiple missions to add together.</p></div>
    </header>
    <div className="si-mission-search">
      <label className="form-field">Search Missions
        <input ref={search} type="search" placeholder="DID, station or crossover" value={query} onChange={event=>setQuery(event.target.value)}/>
      </label>
      <small className="si-mission-count" role="status">{matches.length} matches · {pending.length} selected{added.size?' · '+added.size+' added':''}</small>
      {pending.length>0&&<ul className="si-mission-picks" aria-label="Missions to Add">{pending.map(id=><li key={id}>
        <ActionButton variant="outline" size="sm" aria-label={'Remove DID '+id+' from selection'} onClick={()=>setSelected(ids=>ids.filter(value=>value!==id))}>DID {id}<X size={11}/></ActionButton>
      </li>)}</ul>}
    </div>
    <div className="si-mission-results" role="group" aria-label="Mission Search Results">
      {matches.map(item=><div key={item.id} className="si-mission-option" data-preview={glance?.spec?.mission===item.id||undefined}
        onMouseEnter={()=>onPreview(item.id)} onFocus={()=>onPreview(item.id)}>
        <Checkbox checked={pending.includes(item.id)||added.has(item.id)} disabled={added.has(item.id)}
          aria-label={'DID '+item.id} label={'DID '+item.id+(added.has(item.id)?' · Added':'')}
          description={missionDescription(item)} className="si-mission-choice" onCheckedChange={checked=>toggle(item.id,checked)}/>
        <div className="si-mission-row-meta"><small>{item.type} · Workbook Row {item.row}</small>
          <ActionButton variant="ghost" size="icon" aria-label={'Preview DID '+item.id} onClick={()=>onPreview(item.id)}><Eye size={13}/></ActionButton>
        </div>
      </div>)}
      {!matches.length&&<p className="si-mission-empty">No matching missions. Try another DID or station.</p>}
    </div>
    {record&&<div className="si-mission-glance-info" aria-live="polite">
      <strong>Preview · DID {record.id}</strong>
      <p>{glance.service?glance.service.from+' ↔ '+glance.service.to+' · Dashed Route':glance.reason}</p>
      {clarification?<details><summary>Mission Notes</summary><p>{clarification.note}</p><p>{clarification.sourceDifference}</p><p>Original Workbook: {record.description}</p></details>:
        record.notes&&<details><summary>Mission Notes</summary><p>{record.notes}</p></details>}
      {glance.service&&<ActionButton variant="ghost" size="sm" className="si-mobile-preview" onClick={onShowCanvas}><Eye size={13}/>View Route</ActionButton>}
    </div>}
    <footer className="si-mission-submit"><ActionButton type="submit" disabled={!pending.length}><Plus size={14}/>{pending.length?'Add '+pending.length+(pending.length===1?' Mission':' Missions'):'Add Missions'}</ActionButton></footer>
  </form>;
}
