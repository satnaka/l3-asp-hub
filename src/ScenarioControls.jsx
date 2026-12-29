import React,{useState} from 'react';
import {motion,useReducedMotion} from 'motion/react';
import {EASE_OUT} from './components/beui/lib/ease';
import { CircleDot,Shield,Zap,Waypoints,Check,Plus,X,Search,RotateCcw } from 'lucide-react';
import {POINTS,AREAS,STATIONS,getEditableTrackBlocks,toggleTrackBlock} from './domain/simulatorEngine.js';
import {Dialog} from './Dialog';
import {ActionButton,ChoiceList} from './components/ProUI';
import {ShelterIndicators} from './components/ShelterIndicators';
import './ScenarioControls.css';

const groups=[['failedPoints','Points',CircleDot],['ra','RA',Shield],['tp','TP',Zap],['blockedTracks','Tracks',Waypoints]];
export function Controls({scenario,update,initial='failedPoints',close}) {
 const reduceMotion=useReducedMotion();
 const [tab,setTab]=useState(initial),[search,setSearch]=useState(''),[station,setStation]=useState('3A1'),[track,setTrack]=useState('1');
 const [,groupLabel,GroupIcon]=groups.find(([key])=>key===tab);
 function tabTo(t){setTab(t);setSearch('');}
 const all=tab==='failedPoints'?POINTS.map(p=>({id:p.id,label:p.id,description:p.station+' · Track '+(p.track||'pocket')})):
 tab==='ra'||tab==='tp'?AREAS[tab].map(a=>({id:String(a.id),label:tab.toUpperCase()+a.id,description:a.stations?.join(' · ')||'Interstation'})):[];
 const options=all.filter(x=>(x.label+' '+x.description).toLowerCase().includes(search.trim().toLowerCase()));
 const editableTrackBlocks=getEditableTrackBlocks(scenario);
 const currentSelection=tab==='blockedTracks'?editableTrackBlocks:scenario[tab];
 const selection=currentSelection.map(String);
 function choose(ids){const keep=selection.filter(i=>!options.some(o=>o.id===i));const vals=[...new Set([...keep,...ids])];update(prev=>({...prev,[tab]:tab==='failedPoints'?vals:vals.map(Number)}));}
 function addTrack(){const tracks=track==='both'?[1,2]:[Number(track)];update(s=>tracks.reduce((next,t)=>getEditableTrackBlocks(next).some(k=>k.station===station&&k.track===t)?next:toggleTrackBlock(next,station,t),s));}
 function clearSelection(){update(s=>tab==='blockedTracks'?getEditableTrackBlocks(s).reduce((next,block)=>toggleTrackBlock(next,block.station,block.track),s):({...s,[tab]:[]}));}
 return <Dialog title="Scenario controls" eyebrow="CONFIGURE DISRUPTION" close={close} drawer>
 <div className="drawer-tabs sc-tabs">{groups.map(([key,label,Icon])=><ActionButton variant="plain" key={key} data-condition={key} aria-pressed={tab===key} className={tab===key?'active':''} onClick={()=>tabTo(key)}><Icon className="sc-choice-icon" size={15} aria-hidden/>{label}</ActionButton>)}</div>
 <motion.div key={tab} className="dialog-body drawer-scroll sc-body" data-condition={tab} initial={reduceMotion?false:{opacity:0}} animate={{opacity:1}} transition={{duration:reduceMotion?0:0.16,ease:EASE_OUT}}><h3>{tab==='failedPoints'?'Failed Points':tab==='ra'?'Running Authorization':tab==='tp'?'Traction Power Isolation':'Blocked Tracks'}</h3><p className="subcopy">{tab==='failedPoints'?'Select every unavailable point. You can also click a point on the diagram.':tab==='ra'?'Active RA areas restrict automatic train movement within the drawn limits.':tab==='tp'?'Mark power isolation separately from RA. The boundaries can differ.':'Mark a station and track as blocked. Select both tracks for a two-track blockage.'}</p>
 {tab==='blockedTracks'?<><div className="select-pair"><label>Station<select value={station} onChange={e=>setStation(e.target.value)}>{STATIONS.map(s=><option key={s}>{s}</option>)}</select></label><label>Track<select value={track} onChange={e=>setTrack(e.target.value)}><option value="1">Track 1</option><option value="2">Track 2</option><option value="both">Both tracks</option></select></label></div><ActionButton variant="plain" className="plain-button" onClick={addTrack}><Plus size={15}/>Add blockage</ActionButton><div className="tokens">{editableTrackBlocks.map(k=><ActionButton variant="plain" key={k.station+'-'+k.track} onClick={()=>update(s=>toggleTrackBlock(s,k.station,k.track))}>{k.station} · T{k.track}<X size={12}/></ActionButton>)}</div></>:<><label className="input-wrap spaced"><Search size={15}/><input placeholder="Find a point, area or station…" aria-label="Filter scenario controls" value={search} onChange={e=>setSearch(e.target.value)}/></label>{options.length?<ChoiceList icon={GroupIcon} label={tab==='failedPoints'?'Point selection':'Area selection'} items={options} value={selection.filter(id=>options.some(o=>o.id===id))} onChange={choose}/>:<p className="subcopy">No match for this search.</p>}</>}
 {tab==='tp'&&<ShelterIndicators tp={scenario.tp}/>}
 </motion.div><div className="drawer-foot"><ActionButton variant="plain" className="text-btn" disabled={!currentSelection.length} onClick={clearSelection}><RotateCcw size={14}/>Clear {groupLabel.toLowerCase()}</ActionButton><ActionButton onClick={close}><Check size={16}/>Done</ActionButton></div></Dialog>;
}
