import React,{useState} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { EASE_OUT, SPRING_PRESS } from '../components/beui/lib/ease';
import {titleCase} from '../titleCase';
import { Search, ChevronLeft,ChevronRight,ArrowUpRight,Route,ShieldCheck,FileText,Plus } from 'lucide-react';
import { MISSIONS,AREAS } from '../domain/simulatorEngine.js';
import { ActionButton, ActionLink, SearchInput } from '../components/ProUI';
import { Dialog } from '../Dialog';
const titles={missions:['Mission register','Search mission IDs, endpoints, crossovers and workbook notes.'],areas:['Protection areas','Inspect running authorization and traction power coverage independently.']};
export function PageHead({section,title,description,action}){return <div className="pagehead"><div><div className="eyebrow page-kicker"><i/>{titleCase(section)}</div><h1>{titleCase(title)}</h1><p>{description}</p></div>{action}</div>;}
export function Catalog({page,addArea,initialQuery,openDetail,clearDetail}){
 const reduceMotion=useReducedMotion();
 const entryMotion={initial:reduceMotion?false:{opacity:0},animate:{opacity:1},transition:{...SPRING_PRESS,opacity:{duration:reduceMotion?0:.16,ease:EASE_OUT}}};
 const [q,setQ]=useState(initialQuery||''),[filter,setFilter]=useState('All'),[pn,setPn]=useState(1),[detail,setDetail]=useState(openDetail||null);
 const ism=page==='missions';
 const rows=ism?MISSIONS:[...AREAS.ra.map(a=>({...a,kind:'RA'})),...AREAS.tp.map(a=>({...a,kind:'TP'}))];
 const key=r=>ism?'DID '+r.id:r.kind+r.id;
 const text=r=>ism?[r.type,r.description,r.notes]:[r.stations?.join(' '),r.points?.join(' ')];
 const normalized=q.trim().toLowerCase();const matches=rows.filter(r=>([key(r),String(r.id),...text(r)].join(' ').toLowerCase().includes(normalized))&&(filter==='All'||(ism?r.type:r.kind)===filter));
 const count=Math.max(1,Math.ceil(matches.length/12));const cur=Math.min(pn,count);const slice=matches.slice((cur-1)*12,cur*12);
 function close(){setDetail(null);clearDetail?.();}
 return <><PageHead section="REFERENCE DESK" title={titles[page][0]} description={titles[page][1]} action={<ActionLink variant="plain" className="plain-button" href={ism?'/reference/mission-list.xlsx':'/reference/key-areas.pdf'} target="_blank" rel="noreferrer"><FileText size={16}/>{ism?'Source workbook':'Key-area drawing'}<ArrowUpRight size={14}/></ActionLink>}/>
 <section className="panel catalog"><div className="panel-title"><div className="title-icon">{ism?<Route/>:<ShieldCheck/>}</div><div><h2>{ism?'Mission Catalogue':'RA and TP Atlas'}</h2><p>{rows.length} {ism?'missions':'key areas'} in the project reference</p></div></div>
 <div className="catalog-bar"><SearchInput className="w-[250px] min-w-0 max-w-full" classNames={{field:"h-9 rounded-[7px] bg-card",input:"text-xs"}} leftIcon={<Search size={16}/>} aria-label={'Search '+page} value={q} placeholder={ism?'Search DID, route or point…':'Search key, point or station…'} onChange={value=>{setQ(value);setPn(1);}}/><div className="seg">{[...new Set(['All',...(ism?['MP','LP']:['RA','TP'])])].map(f=><ActionButton variant="plain" key={f} aria-pressed={f===filter} className={f===filter?'selected':''} onClick={()=>{setFilter(f);setPn(1);}}>{f}</ActionButton>)}</div></div>
 <div className="record-head"><span>Reference</span><span>{ism?'Mission Description':'Coverage on the Key-Area Drawing'}</span><span/></div>
 {slice.map(r=><ActionButton variant="plain" {...entryMotion} pressScale={.995} whileHover={undefined} style={{borderRadius:0}} className="record-row" key={key(r)} onClick={()=>setDetail(r)}><span className="code">{key(r)}</span><span><b>{ism?r.description:r.stations?.length?r.stations.join(' · '):'Interstation section'}</b><small>{ism?(r.type+' · Workbook row '+r.row):((r.points||[]).join(' · ')||'No numbered junction shown')}</small></span><ChevronRight size={17}/></ActionButton>)}
 {!matches.length&&<motion.div {...entryMotion} className="empty"><Search/><h3>No Matches</h3><p>Try a different station, keyword or ID.</p><ActionButton variant="plain" className="text-btn" onClick={()=>{setQ('');setFilter('All');}}>Clear filters</ActionButton></motion.div>}
 <div className="pagination"><span>{matches.length} results</span><div><ActionButton variant="plain" className="icon-btn" aria-label="Previous page" disabled={cur===1} onClick={()=>setPn(cur-1)}><ChevronLeft/></ActionButton><span>Page {cur} of {count}</span><ActionButton variant="plain" className="icon-btn" aria-label="Next page" disabled={cur===count} onClick={()=>setPn(cur+1)}><ChevronRight/></ActionButton></div></div></section>
 {detail&&<Dialog title={key(detail)} eyebrow={titles[page][0]} close={close} wide><motion.div key={key(detail)} {...entryMotion} className="dialog-body fields">{ism?<><Field label="Description">{detail.description}</Field><Field label="Additional note">{detail.notes||'No additional note in the source row.'}</Field><Field label="Source">{detail.type} · Mission workbook, Sheet1 row {detail.row}</Field><a className="source-link" href="/reference/mission-list.xlsx">Download mission workbook <ArrowUpRight size={14}/></a></>:<><Field label="Stations in the drawn span">{detail.stations?.join(', ')||'Interstation section'}</Field><Field label="Numbered points">{detail.points?.join(', ')||'None shown'}</Field><p className="notice">The drawing shows schematic coverage. Exact work limits and track-specific clearances need the possession or isolation record.</p><ActionButton onClick={()=>addArea(detail.kind,detail.id)}>Add {key(detail)} to scenario <Plus size={15}/></ActionButton></>}</motion.div></Dialog>}
 </>;
}
function Field({label,children}){return <section className="field"><small className="eyebrow">{titleCase(label)}</small><p>{children}</p></section>;}
