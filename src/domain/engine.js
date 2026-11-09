import {PLANS,MISSIONS} from './catalog.js';
import {STATIONS,POINTS,AREAS,pointById,stationX} from './network.js';
import {loops,shuttle,westShuttle,planShuttles} from './routes.js';
import {missionClarifications} from './missionClarifications.js';

export {PLANS,MISSIONS,STATIONS,POINTS,AREAS};
export const emptyScenario=()=>({failedPoints:[],ra:[],tp:[],blockedTracks:[],plan:null});
const scenario=(patch)=>({...emptyScenario(),...patch});
export const PRESETS=[
  {id:'normal',label:'Normal service',scenario:scenario({})},
  {id:'p03',label:'P03 failure',scenario:scenario({failedPoints:['P03']})},
  {id:'p06',label:'P06 failure',scenario:scenario({failedPoints:['P06']})},
  {id:'p02',label:'P02 rectification',scenario:scenario({failedPoints:['P02'],ra:[1],tp:[1]})},
  {id:'p31',label:'P31 failure',scenario:scenario({failedPoints:['P31']})},
  {id:'dual',label:'P31 failure with western protection',scenario:scenario({failedPoints:['P02','P31'],ra:[1],tp:[1]})},
  {id:'epaf',label:'P31 emergency possession',scenario:scenario({failedPoints:['P02','P31'],ra:[1,17],tp:[1,17]})}
];
const doc=n=>PLANS.find(p=>p.id===n);
const stationRange=(a,b)=>STATIONS.slice(STATIONS.indexOf(a),STATIONS.indexOf(b)+1);
const twoTracks=stations=>stations.flatMap(station=>[1,2].map(track=>({station,track})));
const section=(a,b)=>twoTracks(stationRange(a,b));
const one=(station,track)=>[{station,track}];
// Station-block matches require all stated stations/tracks. Selecting a named
// published plan also models the stated extent where one is unambiguous.
const blockedConditions={
  1:one('3A1',2),2:one('3A1',1),3:section('3A1','3B1'),4:section('3B2','3D3'),
  5:section('3C2','3D3'),6:section('3A1','3D3'),7:section('3D1','3E3'),8:twoTracks(['3D1']),
  9:section('3D2','3E1'),10:[...section('3D2','3E2'),...one('3E3',1)],
  11:twoTracks(['3E3']),12:section('3D1','3E4'),13:section('3E4','3E6'),
  15:twoTracks(['3F2']),16:section('3F2','3J1'),17:section('3F2','3G1'),18:twoTracks(['3E4','3F2']),19:twoTracks(['3H1','3J1']),20:one('3J1',2),
  21:twoTracks(['3K1']),
};
const sameTrack=(a,b)=>a.station===b.station&&Number(a.track)===Number(b.track);
const uniqueTracks=blocks=>[...new Map(blocks.map(block=>[block.station+':'+Number(block.track),
  {station:block.station,track:Number(block.track)}])).values()];

export function normalizePlanTrackOverrides(raw) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw[4]))return {};
  const selected=blockedConditions[4].filter(block=>raw[4].some(item=>item&&sameTrack(item,block)));
  // Only an actual empty selection means all six limits were cleared. Unknown
  // stored values must not silently clear the documented default restriction.
  if(raw[4].length&&!selected.length)return {};
  return {4:selected.map(block=>({...block}))};
}
const stationMatchIds=[10,4,3,5,9,13,8,11,20,21,1,2];
const equipmentMatchIds=[6,7,12,16,17,18,19,15];
const criticalSourceConflicts={
  '4:1533':'ASP 04 names 3B1 for DID 1533. Workbook row 23 requires P05/P06 at 3B2, inside the modelled gap. The western shuttles are listed separately as temporary missions.',
  '5:1533':'ASP 05 gives different western endpoints on pp. 8 and 28.',
  '9:1594':'ASP 09 gives 3J1 in the service description and 3K1 in the mission instruction.',
  '12:1533':'ASP 12 gives different western endpoints on pp. 15 and 29.',
};
const eastG1Conflict='The 3G1 front crossover needs confirmation. ASP 19 names P18/P22 but P22 is drawn at 3J1.';
export const unresolvedMission={
  1550:eastG1Conflict,1587:eastG1Conflict,1607:eastG1Conflict,
  1529:'Batch 1A only. The train batch is unspecified.',
  1530:'Batch 1A / 2A restriction. The train batch is unspecified.',
  1534:'No crossover pair or full return path is supplied.',
  1547:'The 3E3 front crossover and PL2 endpoint need a confirmed switching path.',
  1549:'The named rear crossover is at 3F2, beyond the 3F1 endpoint.',
  1557:'The 3B2 PL2 endpoint differs from the point-annotated rear-crossover mission 1533.',
  1571:'The named 3A1 front crossover conflicts with the note specifying P02/P01.',
  1576:'The endpoint is printed as E3E. Confirm its identity.',
  1612:'The west-end 3F1 front crossover has differing point pairs in the plan sources.',
  1613:'The eastern endpoint is printed as 3JI. Confirm its identity.',
  1614:'The west-end 3F1 front crossover has differing point pairs in the plan sources.',
};
const affected=(selection,id)=>selection.ra.includes(id)||selection.tp.includes(id);
function normalize(input) {
  const val={...emptyScenario(),...input};
  const failedPoints=[...new Set(val.failedPoints||[])].sort();
  const nums=xs=>[...new Set((xs||[]).map(Number))].sort((a,b)=>a-b);
  return {failedPoints,ra:nums(val.ra),tp:nums(val.tp),blockedTracks:val.blockedTracks||[],plan:val.plan==null?null:Number(val.plan),
    sourcePlan:doc(Number(val.sourcePlan))?.id??null,planTrackOverrides:normalizePlanTrackOverrides(val.planTrackOverrides)};
}
function matchesFor(s) {
  const found=new Map();
  const add=(id,reason)=>{if(!found.has(id))found.set(id,{plan:id,title:doc(id).title,reason});};
  if(s.plan)add(s.plan,'Selected published scenario');
  const has=(station,track)=>s.blockedTracks.some(b=>b.station===station&&Number(b.track)===track);
  for(const n of stationMatchIds)if(blockedConditions[n].every(b=>has(b.station,b.track)))add(n,'Selected station blockage matches the published condition.');
  if(twoTracks(['3B2','3D3']).every(b=>has(b.station,b.track)))add(4,'The selected endpoints match ASP 04. The rectification note additionally names 3C2.');
  for(const n of equipmentMatchIds)if(blockedConditions[n].every(b=>has(b.station,b.track)))add(n,'The selected tracks cover the published affected stations. Confirm the specified equipment failure.');
  if(blockedConditions[17].every(b=>has(b.station,b.track)))add(16,'ASP 16 also lists an ODS2 failure affecting both tracks from 3F2 to 3G1. Verify the failure extent.');
  if(has('3J2',1)&&has('3J2',2))add(21,'Both tracks at 3J2 are blocked.');
  for(const p of s.failedPoints){
    if(['P01','P02'].includes(p))add(1,'The project’s ASP 01 point-failure case uses the other 3A1 crossover. Confirm the actual track restriction.');
    if(['P01','P02','P03','P04'].includes(p))add(3,'ASP 03 lists P01/P02/P03/P04 failure. Confirm the failed position and affected routes.');
    if(['P05','P06'].includes(p))add(4,'The detailed ASP 04 condition includes P05/P06 failures.');
    if(['P26','P31'].includes(p))add(22,'ASP 22 explicitly lists P31 and/or P26 failure.');
  }
  if(!found.size&&s.failedPoints.length===1&&s.failedPoints[0]==='P08'){
    found.set(8,{plan:8,title:doc(8).title,p08PlanningVariant:true,
      reason:'P08 planning comparison. Published ASP 08 assumes both tracks at 3D1 are blocked.'});
  }
  if(affected(s,1))add(2,'The trained west protection variant uses the Track 1 shuttle and a 3B2 turnback.');
  if(affected(s,17))add(21,'The eastern protection reaches 3K1. ASP 21 supplies a 3J1 turnback for comparison.');
  const entries=[...found.values()];
  // Prefer the most complete geographic match over a one-platform subset.
  const preferred=s.plan||(s.failedPoints.some(p=>p==='P05'||p==='P06')?4:null);
  if(preferred||s.blockedTracks.length)entries.sort((a,b)=>{
    if(a.plan===preferred)return -1;
    if(b.plan===preferred)return 1;
    return (blockedConditions[b.plan]?.filter(v=>has(v.station,v.track)).length||0)-
      (blockedConditions[a.plan]?.filter(v=>has(v.station,v.track)).length||0);
  });
  return entries;
}
function conflict(route,s) {
  for(const p of route.points)if(s.failedPoints.includes(p))return {status:'blocked',reason:p+' is required for a crossover.'};
  for(const family of ['ra','tp'])for(const id of s[family]){
    const zone=AREAS[family][id-1];
    if(route.spans.some(r=>r.start<=zone.end&&r.end>=zone.start))return {status:'blocked',reason:family.toUpperCase()+id+(family==='ra'?' blocks automatic movement':' isolates traction power')+' within the route.'};
  }
  for(const b of s.blockedTracks){const x=stationX(b.station,Number(b.track));
    if(route.spans.some(r=>r.track===Number(b.track)&&r.start<=x&&x<=r.end))return {status:'blocked',reason:b.station+' Track '+b.track+' is blocked within the route.'};
  }
  if(s.serviceGap&&route.spans.some(span=>span.start<=stationX(s.serviceGap.to,span.track)&&span.end>=stationX(s.serviceGap.from,span.track))){
    return {status:'blocked',reason:'The route enters the '+(s.serviceGap.assumed?'assumed ASP 04 service gap':'selected blocked section')+' from 3B2 through 3C2 to 3D3.'};
  }
  if(route.animationReason)return {status:'review',reason:route.animationReason};
  for(const p of s.failedPoints.map(id=>pointById[id])){
    if(route.spans.some(r=>r.track===p.track&&r.start<=p.x&&p.x<=r.end))return {status:'review',reason:'The route passes '+p.id+' on Track '+p.track+'. Its usable straight-through position is unconfirmed.'};
  }
  return {status:'candidate',reason:'No intersection with selected faults or protections on the drawing. Verify stopping and route-locking limits.'};
}
export function missionForPlan(id) {
  return loops.get(id);
}
function planServices(p) {
  const routes=[], unresolved=[];
  for(const id of p.missions){
    const issue=criticalSourceConflicts[p.id+':'+id];
    if(issue){unresolved.push({title:'DID '+id,reason:issue});continue;}
    const service=missionForPlan(id,p.id);
    if(!service){unresolved.push({title:'DID '+id,reason:'The mission is listed. Its complete crossover path is unresolved in the supplied records.'});continue;}
    routes.push(service);
  }
  routes.push(...(planShuttles[p.id]||[]));
  return {routes,unresolved};
}
function invalid(s){
  return s.failedPoints.some(id=>!pointById[id])||[...s.ra,...s.tp].some(id=>!Number.isInteger(id)||id<1||id>17)||
    s.blockedTracks.some(b=>!b||!STATIONS.includes(b.station)||![1,2].includes(Number(b.track)))||(s.plan!=null&&!doc(s.plan));
}
const inferredAsp04=(s,referenceId)=>!s.plan&&!s.sourcePlan&&referenceId===4;
function editableBlocks(s,referenceId) {
  return uniqueTracks([...s.blockedTracks,...(inferredAsp04(s,referenceId)?s.planTrackOverrides[4]??blockedConditions[4]:[])]);
}

export function getEditableTrackBlocks(input={}) {
  const s=normalize(input);
  if(invalid(s))return uniqueTracks(s.blockedTracks.filter(block=>block&&STATIONS.includes(block.station)&&[1,2].includes(Number(block.track))));
  return editableBlocks(s,matchesFor(s)[0]?.plan);
}

export function toggleTrackBlock(input,station,track) {
  const selected={station,track:Number(track)};
  if(!STATIONS.includes(station)||![1,2].includes(selected.track))return input;
  const s=normalize(input),matches=block=>sameTrack(block,selected);
  const raw=s.blockedTracks.filter(block=>!matches(block));
  const inGap=block=>blockedConditions[4].some(limit=>sameTrack(limit,block));
  const endpointOnly=!s.failedPoints.some(point=>point==='P05'||point==='P06');
  if(!invalid(s)&&inferredAsp04(s,matchesFor(s)[0]?.plan)&&blockedConditions[4].some(matches)){
    const defaults=s.planTrackOverrides[4]??blockedConditions[4];
    const effective=endpointOnly?blockedConditions[4].filter(block=>
      defaults.some(limit=>sameTrack(limit,block))||s.blockedTracks.some(limit=>sameTrack(limit,block))):defaults;
    const blocked=s.blockedTracks.some(matches)||effective.some(matches);
    const limits=blocked?effective.filter(block=>!matches(block)):[...effective,selected];
    // Without a failed crossover, changing an endpoint can change the matched
    // plan. Retain every other displayed platform as an explicit selection.
    const blocks=endpointOnly?uniqueTracks([...s.blockedTracks.filter(block=>!inGap(block)),...limits]):raw;
    return {...input,blockedTracks:blocks,planTrackOverrides:normalizePlanTrackOverrides({4:limits})};
  }
  const blocks=s.blockedTracks.some(matches)?raw:[...s.blockedTracks,selected];
  // Keep materialized edits current after the endpoint match disappears, so a
  // later endpoint selection cannot revive already removed platform blocks.
  if(endpointOnly&&!s.plan&&!s.sourcePlan&&inGap(selected)&&Object.hasOwn(s.planTrackOverrides,4)){
    return {...input,blockedTracks:blocks,planTrackOverrides:normalizePlanTrackOverrides({4:blocks.filter(inGap)})};
  }
  return {...input,blockedTracks:blocks};
}

function routeRestrictions(s, referenceId) {
  // An editable copy owns its selected restrictions. The source plan is only
  // provenance; matching that document again must not restore removed limits.
  if(s.sourcePlan&&!s.plan)return {...s,serviceGap:null};
  if(inferredAsp04(s,referenceId)&&Object.hasOwn(s.planTrackOverrides,4)){
    return {...s,blockedTracks:editableBlocks(s,referenceId),serviceGap:null};
  }
  // ASP 04 includes 3C2 between its named endpoints. Model the interval independently
  // of the user's track toggles, including when every suggested service is excluded.
  const serviceGap=referenceId===4?{
    from:'3B2',to:'3D3',tracks:[1,2],
    assumed:!blockedConditions[4].every(({station,track})=>
      s.blockedTracks.some(selected=>selected.station===station&&Number(selected.track)===track)),
  }:null;
  return {...s,serviceGap,
    failedPoints:s.plan===22?[...new Set([...s.failedPoints,'P31','P26'])]:s.failedPoints,
    blockedTracks:[...s.blockedTracks,...(s.plan&&s.plan!==4?blockedConditions[s.plan]||[]:[])]};
}

export function getPlanRestrictions(id) {
  if(!doc(id))throw new Error('Choose a documented ASP plan.');
  const limits=routeRestrictions(normalize({plan:id}),id);
  // ASP 04 models an interval rather than individual platform selections, and
  // ASP 23 models a whole-line suspension. Make those existing limits editable.
  const blockedTracks=id===23?twoTracks(STATIONS):id===4?blockedConditions[4]:limits.blockedTracks;
  return {failedPoints:[...limits.failedPoints],blockedTracks:blockedTracks.map(block=>({...block}))};
}

export function checkSelectedMovement(route, input, assessment) {
  const s=normalize(input);
  if(invalid(s))return {status:'review',reason:'Check the unrecognized scenario inputs before previewing this movement.'};
  if(assessment.status==='suspended')return {status:'blocked',reason:assessment.summary};
  const referenceId=assessment.matches[0]?.plan;
  const checked=conflict(route,routeRestrictions(s,referenceId));
  if(checked.status!=='candidate')return checked;
  const sourceIssue=criticalSourceConflicts[referenceId+':'+route.mission];
  if(sourceIssue)return {status:'review',reason:sourceIssue};
  return checked;
}
function result() {return {aspNumber:null,aspModified:false,status:'review',title:'Route review required',summary:'Review the selected incident against the source records.',services:[],matches:[],blocked:[],checks:[],sources:[],options:[]};}
const clear=()=>({...result(),status:'normal',title:'Normal service',summary:'DID 1539 runs the full line using the rear crossovers at both terminals.',services:[loops.get(1539)],sources:['User training · normal loop','Mission list · Sheet1 row 29']});
const titleFor=r=>r.mission?'DID '+r.mission:r.label;
export function evaluate(input={}) {
  const s=normalize(input),out=result();
  if(invalid(s)){out.summary='Unrecognized point, key, track or plan. Check the scenario selection.';return out;}
  if(!s.plan&&!s.failedPoints.length&&!s.ra.length&&!s.tp.length&&!s.blockedTracks.length)return clear();
  out.matches=matchesFor(s);
  const fullBlock=STATIONS.every(station=>[1,2].every(track=>s.blockedTracks.some(b=>b.station===station&&Number(b.track)===track)));
  if(fullBlock&&s.plan!==23)return {...out,status:'suspended',title:'All station tracks blocked',summary:'Both tracks are blocked at every station. No mainline service clears the selected restrictions.',services:[],checks:['ASP 23 concerns a line-wide signalling failure. Verify the cause separately.'],sources:['ASP 23 · pp. 26, 32']};
  if(s.plan===23){return {...out,aspNumber:23,status:'suspended',title:'Entire line blocked',summary:'ASP 23 lists no mainline train or shuttle service during an entire-line signalling blockage.',sources:['ASP 23 · pp. 26, 32']};}
  const eastKeys=affected(s,17),west=affected(s,1);
  const easternBlock=s.plan===21||['3K1','3J2'].some(station=>[1,2].every(track=>s.blockedTracks.some(b=>b.station===station&&Number(b.track)===track)));
  const east=eastKeys||easternBlock;
  const rear=s.plan===22||s.failedPoints.some(p=>['P26','P31'].includes(p));
  const allowVariant=![4,8].includes(out.matches[0]?.plan)&&(!s.plan||[1,2,3,21,22].includes(s.plan));
  let routes=[], reference=null, modified=false;
  if((west||eastKeys)&&allowVariant){
    modified=true;
    out.aspNumber=west?2:21;
    out.aspModified=true;
    const mission=west?(east?1589:rear?1543:1544):1573;
    routes=west?[westShuttle,loops.get(mission)]:[loops.get(mission)];
    out.title=west&&east?'Two protected terminal areas':west?'Modified ASP 02':'Eastern short turnback';
    out.summary=west&&east?'Test the Track 1 shuttle and a 3B2–3J1 turnback outside the two protected areas.':
      west?'Test the temporary Track 1 shuttle with the eastern loop from 3B2 PF2.':'Test the short turnback at 3J1 before the eastern protection.';
    if(west)out.checks.push('Confirm the 3A2 stopping limit and separation of the two services at 3B2.');
    if(east)out.checks.push('Confirm the reversal beyond 3J1 PF1 clears the approved eastern limits. The drawing has no stopping chainage.');
    if(west&&rear&&!east)out.checks.push('DID 1543 requires both P29 and P24 to remain available at 3K1.');
    out.sources.push(...(west?['ASP 02 · pp. 5, 27','Project training · modified ASP 02']:[]),...(east?['ASP 21 · pp. 24, 32']:[]));
  } else if(out.matches.length){
    reference=doc(s.plan||out.matches[0].plan);
    out.aspNumber=reference.id;
    out.p08PlanningVariant=out.matches[0].p08PlanningVariant===true;
    out.aspModified=out.p08PlanningVariant;
    const r=planServices(reference);routes=r.routes;out.blocked.push(...r.unresolved);out.checks.push(...reference.caveats);
    out.title='ASP '+String(reference.id).padStart(2,'0')+' · '+reference.title;
    out.summary=reference.service;out.sources.push('ASP '+reference.id+' · pp. '+reference.page+', '+reference.appendix);
    if([7,11].includes(reference.id)){
      out.aspModified=true;
      out.title='ASP '+String(reference.id).padStart(2,'0')+' with Modification';
      out.summary=reference.service.replace('Point 14 & Point 15','Point 16 & Point 17')+' DID 1616: '+missionClarifications[1616].note;
      out.checks.push(missionClarifications[1616].sourceDifference);
      out.sources.push(missionClarifications[1616].source);
    }
    if(reference.id===19){
      out.aspModified=true;
      out.title='ASP 19 with Modification';
      out.summary='Short Turnback: '+missionClarifications[1569].note;
      out.checks.push(missionClarifications[1569].sourceDifference);
      out.sources.push(missionClarifications[1569].source);
    }
    if(reference.id===22){
      out.aspModified=true;
      out.title='ASP 22 with Modification';
      out.summary='Train Movement: '+missionClarifications[1536].note;
      out.checks.push(missionClarifications[1536].sourceDifference);
      out.sources.push(missionClarifications[1536].source);
    }
  }
  if(reference&&equipmentMatchIds.includes(reference.id)&&!s.plan)out.checks.push('Station selections establish only the geographic overlap. Confirm the equipment-specific failure in the source condition.');
  if(s.ra.length||s.tp.length||s.failedPoints.length||s.blockedTracks.length)out.sources.push('RA and TP key areas · p. 1');
  const filtering=routeRestrictions(s,reference?.id);
  const serviceGap=filtering.serviceGap;
  out.blockedPlatforms=filtering.blockedTracks;
  if(inferredAsp04(s,reference?.id)&&Object.hasOwn(s.planTrackOverrides,4)&&
      !blockedConditions[4].every(block=>filtering.blockedTracks.some(selected=>sameTrack(block,selected)))){
    out.aspModified=true;out.title='ASP 04 with Modification';
  }
  // Explicitly choosing an equipment failure describes its listed service only.
  // Do not generate unrelated alternatives before its full equipment limits are known.
  const pool=s.plan&&!modified?routes:Array.from(loops.values());
  const options=pool.map(route=>({mission:route.mission,from:route.from,to:route.to,label:route.label,...conflict(route,filtering),route}));
  const coverage=o=>STATIONS.indexOf(o.to)-STATIONS.indexOf(o.from);
  const normalPoints=new Set(loops.get(1539).points);
  const commonPoints=o=>o.route.points.filter(p=>normalPoints.has(p)).length;
  options.sort((a,b)=>coverage(b)-coverage(a)||commonPoints(b)-commonPoints(a));
  out.options=options.map(({route,...option})=>{
    if(option.status!=='candidate')return option;
    return {...option,service:route};
  });
  // Preserve additional round-trip catalogue entries as review-only until their
  // full path is traced. Depot, test and non-revenue entries belong in the library.
  if(!s.plan){
    const known=new Set(out.options.map(o=>o.mission));
    out.options.push(...MISSIONS.filter(m=>m.id>=1529&&m.id<=1620&&!known.has(m.id)&&/CROSSOVER|COSTOVER|REVRT|REVERT|POCKET TRACK/i.test(m.description)&&!/^CENTRAL STABLING/i.test(m.description))
      .map(m=>({mission:m.id,label:m.description,status:'review',reason:'Workbook row '+m.row+'. '+(unresolvedMission[m.id]||'Full approach, crossover and reversal geometry requires confirmation.')})));
  }
  if(!reference&&!modified){
    const first=options.find(x=>x.status==='candidate');
    if(first){
      routes=[first.route];
      const isNormal=first.mission===1539;
      out.title=isNormal?'Suggested Normal Loop':'Suggested Option';
      out.summary=isNormal?'DID 1539 uses neither the selected equipment nor its track. Confirm interlocking and protection before retaining the normal service.':'A workbook route avoids the selected constraints on the schematic. No published ASP exactly matches this combination.';
      if(isNormal)out.sources.push('User training · normal loop');
    }
    else {out.summary='No fully traced route clears all selected constraints. Review the mission library and the actual blocked limits.';}
  }
  for(const route of routes){
    const check=conflict(route,filtering);
    if(check.status==='candidate')out.services.push(route);
    else {
      out.blocked.push({title:titleFor(route),reason:check.reason});
      if(reference)out.aspModified=true;
    }
  }
  // Retain the published eastern turnback whenever a central shuttle can run.
  // If neither shuttle clears a P08 planning scenario, search only the line
  // east of P08. This keeps the complete east loop separate from DID 1533.
  if(out.p08PlanningVariant&&!out.services.some(r=>r.kind==='shuttle')){
    const eastern=options.find(o=>o.status==='candidate'&&o.route.spans.every(span=>span.start>pointById.P08.x));
    if(eastern&&eastern.mission!==1606){
      out.services=out.services.filter(route=>route.mission!==1606);
      out.services.push(eastern.route);
      out.checks.push('With both central shuttles excluded, DID '+eastern.mission+' is the screened eastern alternative to DID 1606.');
    }
  }
  if(serviceGap&&out.services.length){
    out.serviceGap=serviceGap;
    out.checks.push(serviceGap.assumed?'ASP 04 assumes a service gap on both tracks at 3B2, 3C2 and 3D3. Confirm its actual limits.':'Both tracks at 3B2, 3C2 and 3D3 are selected as blocked.');
  }
  // If a second fault invalidates the only published trip, surface one
  // independently screened workbook alternative without combining unrelated routes.
  if(!s.plan&&!modified&&!out.p08PlanningVariant&&!out.services.length&&reference&&s.failedPoints.length+s.ra.length+s.tp.length+s.blockedTracks.length>1){
    const alternate=options.find(o=>o.status==='candidate');
    if(alternate){
      out.aspModified=true;
      routes=[alternate.route];
      out.services=routes;
      out.title='Modified route · DID '+alternate.mission;
      out.summary='The published route conflicts with the combined conditions. The suggested workbook route avoids the selected limits on the schematic.';
    }
  }
  for(const id of [1539,...(west?[1537,1544]:[]),...(rear||east?[1536,1543]:[]),...(west&&east?[1573]:[])]){
    if(out.services.some(r=>r.mission===id)||out.blocked.some(b=>b.title==='DID '+id))continue;
    const check=conflict(loops.get(id),filtering);
    if(check.status!=='candidate')out.blocked.push({title:'DID '+id,reason:check.reason});
  }
  if(!out.services.length) {
    out.status='review';out.summary='The selected conditions leave no confirmed service in this pattern. '+(reference?'Check its source routes and the conflicts below.':'Review route and possession limits.');
  } else {
    out.status='candidate';
    if(routes.length>out.services.length)out.summary='Only part of the selected service pattern clears the entered conditions. Review excluded services separately.';
  }
  if(s.failedPoints.length)out.checks.push('A failed point does not establish an RA, TP isolation or a complete track blockage. Confirm the actual failure limits.');
  if(out.services.length)out.checks.push('Confirm turnout availability, stopping clearance and interlocking before operational use.');
  if(reference?.id===8){
    if(out.aspModified)out.title='ASP 08 with Modification';
    if(out.p08PlanningVariant){
      const movements=out.services.map(r=>r.mission?'DID '+r.mission:r.label);
      out.summary='Planning comparison for P08. Published ASP 08 assumes both tracks at 3D1 are blocked. '+
        (movements.length?'Suggested movements include '+movements.join(', ')+'.':'No movement clears the selected restrictions.');
    }
    const proposal=shuttle('3D2','3E3',2);
    const screened=conflict(proposal,filtering);
    out.shuttleProposal={service:proposal,...screened};
    if(screened.status==='candidate'){
      out.shuttleProposal.reason='Separate Track 2 proposal for review. Its 3E3 PF2 endpoint shares the published eastern turnback with DID 1606. Separation and stopping limits require confirmation.';
    }
    const base=loops.get(1533);
    const western={...base,trainMovementNote:'The train turns back at 3B2 via P05 → P06.',
      geometrySources:[...base.geometrySources,'ASP 08 · p. 11 Traffic Controller note and route diagram',
        'ASP 08 · p. 29 service wording and route diagram','Mission list · Sheet1 row 23 · DID 1533'],
    };
    out.services=out.services.map(route=>route.mission===1533?western:route);
    out.options=out.options.map(o=>o.mission===1533&&o.status==='candidate'?{...o,service:western}:o);
    if(out.services.includes(western)){
      out.summary+=' '+western.trainMovementNote;
      out.checks.push('ASP 08 p. 11’s Traffic Controller note and mission workbook row 23 place the train turnback at 3B2. The service wording on pp. 11 and 29 names 3B1. Confirm the passenger-service limit.');
    }
  }
  for(const service of out.services){
    if(service.row)out.sources.push('Mission list · Sheet1 row '+service.row+' · DID '+service.mission);
    if(service.geometrySources)out.sources.push(...service.geometrySources);
  }
  out.sources=[...new Set(out.sources)];out.checks=[...new Set(out.checks)];
  return out;
}
