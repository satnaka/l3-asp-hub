import React,{useState} from 'react';
import {titleCase} from '../titleCase';
import { Search, ChevronLeft,ChevronRight,ArrowUpRight,BookOpen,Route,ShieldCheck,FileText,FolderOpen,Bookmark,Trash2,Plus,Play } from 'lucide-react';
import { PLANS,MISSIONS,AREAS } from '../domain/engine.js';
import { ActionButton } from '../components/ProUI';
import { Dialog } from '../Dialog';
const pad=n=>String(n).padStart(2,'0');
const titles={plans:['Plan library','Published alternative service plans from the Line 3 work instruction.'],missions:['Mission register','Search mission IDs, endpoints, crossovers and workbook notes.'],areas:['Protection areas','Inspect running authorization and traction power coverage independently.']};
export function PageHead({section,title,description,action}){return <div className="pagehead"><div><div className="eyebrow page-kicker"><i/>{titleCase(section)}</div><h1>{titleCase(title)}</h1><p>{description}</p></div>{action}</div>;}
export function Catalog({page,loadPlan,addArea,initialQuery,openDetail,clearDetail}){
 const [q,setQ]=useState(initialQuery||''),[filter,setFilter]=useState('All'),[pn,setPn]=useState(1),[detail,setDetail]=useState(openDetail||null);
 const iss=page==='plans',ism=page==='missions';
 const rows=iss?PLANS:ism?MISSIONS:[...AREAS.ra.map(a=>({...a,kind:'RA'})),...AREAS.tp.map(a=>({...a,kind:'TP'}))];
 const key=r=>iss?'ASP '+pad(r.id):ism?'DID '+r.id:r.kind+r.id;
 const text=r=>iss?[r.title,r.failure,r.service,r.mission]:ism?[r.type,r.description,r.notes]:[r.stations?.join(' '),r.points?.join(' ')];
 const normalized=q.trim().toLowerCase();const matches=rows.filter(r=>([key(r),String(r.id),...text(r)].join(' ').toLowerCase().includes(normalized))&&(filter==='All'||(ism?r.type:r.kind)===filter));
 const count=Math.max(1,Math.ceil(matches.length/12));const cur=Math.min(pn,count);const slice=matches.slice((cur-1)*12,cur*12);
 function close(){setDetail(null);clearDetail?.();}
 return <><PageHead section="REFERENCE DESK" title={titles[page][0]} description={titles[page][1]} action={<a className="plain-button" href={iss?'/reference/asp.pdf':ism?'/reference/mission-list.xlsx':'/reference/key-areas.pdf'} target="_blank" rel="noreferrer"><FileText size={16}/>{iss?'ASP work instruction':ism?'Source workbook':'Key-area drawing'}<ArrowUpRight size={14}/></a>}/>
 <section className="panel catalog"><div className="panel-title"><div className="title-icon">{iss?<BookOpen/>:ism?<Route/>:<ShieldCheck/>}</div><div><h2>{iss?'Published Plans':ism?'Mission Catalogue':'RA and TP Atlas'}</h2><p>{rows.length} {iss?'plans':ism?'missions':'key areas'} in the project reference</p></div></div>
 <div className="catalog-bar"><label className="input-wrap"><Search size={16}/><input aria-label={'Search '+page} value={q} placeholder={iss?'Search plan, station or failure…':ism?'Search DID, route or point…':'Search key, point or station…'} onChange={e=>{setQ(e.target.value);setPn(1);}}/></label>{!iss&&<div className="seg">{[...new Set(['All',...(ism?['MP','LP']:['RA','TP'])])].map(f=><button key={f} aria-pressed={f===filter} className={f===filter?'selected':''} onClick={()=>{setFilter(f);setPn(1);}}>{f}</button>)}</div>}</div>
 <div className="record-head"><span>Reference</span><span>{iss?'Failure or Service Condition':ism?'Mission Description':'Coverage on the Key-Area Drawing'}</span><span/></div>
 {slice.map(r=><button className="record-row" key={key(r)} onClick={()=>setDetail(r)}><span className={'code '+(iss?'orange':'')}>{key(r)}</span><span><b>{iss?titleCase(r.title||r.failure):ism?r.description:r.stations?.length?r.stations.join(' · '):'Interstation section'}</b><small>{iss?r.failure:ism?(r.type+' · Workbook row '+r.row):((r.points||[]).join(' · ')||'No numbered junction shown')}</small></span><ChevronRight size={17}/></button>)}
 {!matches.length&&<div className="empty"><Search/><h3>No Matches</h3><p>Try a different station, keyword or ID.</p><button className="text-btn" onClick={()=>{setQ('');setFilter('All');}}>Clear filters</button></div>}
 <div className="pagination"><span>{matches.length} results</span><div><button className="icon-btn" aria-label="Previous page" disabled={cur===1} onClick={()=>setPn(cur-1)}><ChevronLeft/></button><span>Page {cur} of {count}</span><button className="icon-btn" aria-label="Next page" disabled={cur===count} onClick={()=>setPn(cur+1)}><ChevronRight/></button></div></div></section>
 {detail&&<Dialog title={key(detail)} eyebrow={titles[page][0]} close={close} wide><div className="dialog-body fields">{iss?<><Field label="Published condition">{detail.failure}</Field><Field label="Service pattern">{detail.service}</Field><Field label="Mission assignment">{detail.mission}</Field>{detail.caveats?.map((v,i)=><div className="notice" key={i}>{v}</div>)}<a className="source-link" href={'/reference/asp.pdf#page='+detail.page} target="_blank" rel="noreferrer">OPE-IN-00598 A01 · p. {detail.page} · appendix p. {detail.appendix}<ArrowUpRight size={14}/></a><ActionButton onClick={()=>loadPlan(detail.id)}>Load plan in simulator <ChevronRight size={15}/></ActionButton></>:ism?<><Field label="Description">{detail.description}</Field><Field label="Additional note">{detail.notes||'No additional note in the source row.'}</Field><Field label="Source">{detail.type} · Mission workbook, Sheet1 row {detail.row}</Field><a className="source-link" href="/reference/mission-list.xlsx">Download mission workbook <ArrowUpRight size={14}/></a></>:<><Field label="Stations in the drawn span">{detail.stations?.join(', ')||'Interstation section'}</Field><Field label="Numbered points">{detail.points?.join(', ')||'None shown'}</Field><p className="notice">The drawing shows schematic coverage. Exact work limits and track-specific clearances need the possession or isolation record.</p><ActionButton onClick={()=>addArea(detail.kind,detail.id)}>Add {key(detail)} to scenario <Plus size={15}/></ActionButton></>}</div></Dialog>}
 </>;
}
function Field({label,children}){return <section className="field"><small className="eyebrow">{titleCase(label)}</small><p>{children}</p></section>;}
export function Saved({items,onLoad,onDelete,onCreate}) {
 return <>
   <PageHead section="WORKSPACE" title="Saved Scenarios" description="Scenarios saved in this browser, ready to reopen and adjust."
     action={<ActionButton onClick={onCreate}><Plus size={16}/>New Scenario</ActionButton>}/>
   <section className="panel">
     <div className="panel-title"><div className="title-icon"><Bookmark/></div><div><h2>Your Scenarios</h2><p>{items.length} saved locally</p></div></div>
     {items.length?items.map(s=><div className="saved-row" key={s.id}>
       <Bookmark size={18}/><div><b>{s.name}</b><small>{s.scenario.failedPoints.length} failed points · {s.scenario.ra.length} RA · {s.scenario.tp.length} TP · {new Date(s.when).toLocaleDateString()}</small></div>
       <ActionButton variant="outline" onClick={()=>onLoad(s)}><Play size={14}/>Open</ActionButton>
       <ActionButton variant="ghost" size="icon" aria-label={'Delete '+s.name} onClick={()=>onDelete(s)}><Trash2 size={16}/></ActionButton>
     </div>):<div className="empty"><FolderOpen/><h3>No Saved Scenarios Yet</h3><p>Configure the simulator and choose Save to keep a copy here.</p><button className="text-btn" onClick={onCreate}>Open a New Scenario<ChevronRight size={14}/></button></div>}
   </section>
 </>;
}
