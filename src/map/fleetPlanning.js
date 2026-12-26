import {STATIONS} from '../domain/network.js';
import {fleetSectors} from '../domain/fleetSectors.js';
import {DESIGN_DEPARTURE_DELAY,departureDelaySeconds,journeyMetrics,platformDwells} from './stationMetrics.js';

// Decimal minutes, including default dwell on every platform in each
// direction. The two terminal movements are separate. Retain tenths of a
// second until the fleet requirement has been calculated.
const designMinutes=[56.79,56.74];
const designSeconds=designMinutes.map(m=>Math.round(m*600)/10);

// Starting sketches, not ATS observations. Spread the empty platforms along
// each track rather than leaving a gap at one end. IDs are local marker IDs.
export function fleetTemplate(size){
  const perTrack=size/2;
  return Array.from({length:size},(_,i)=>{
    const offset=Math.floor((i%perTrack)*STATIONS.length/perTrack);
    return {
      id:String(i+1).padStart(2,'0'),track:i<perTrack?1:2,
      position:i<perTrack?offset:STATIONS.length-1-offset,
    };
  });
}

export const servicePeriods={
  offPeak:{label:'Weekday off-peak',size:20},
  peak:{label:'Weekday peak',size:40},
  weekend:{label:'Weekend',size:20},
};

export function fleetProfile(size){
  return {trains:fleetTemplate(size),headwayMinutes:size===40?'3':'6',allowance:'',
    overrides:{},adjusted:false,selectedId:'01'};
}

export function initialPlanner(){
  // Keep independent snapshots even for the two 20-train periods.
  const profiles=Object.fromEntries(Object.entries(servicePeriods).map(([key,{size}])=>[key,fleetProfile(size)]));
  return {enabled:false,period:'offPeak',profiles,trip:{from:'',to:'',departureDelay:DESIGN_DEPARTURE_DELAY}};
}

// Moving onto an occupied platform swaps the two markers. No train can
// disappear under another marker or silently change the fleet total.
export function moveFleetTrain(profile,id,track,position){
  const source=profile.trains.find(t=>t.id===id);
  if(!source||![1,2].includes(track)||!Number.isFinite(position)||position<0||position>STATIONS.length-1)return profile;
  const dest=Math.round(position*100)/100;
  if(source.position===dest&&source.track===track)return profile;
  const occupied=profile.trains.find(t=>t.track===track&&t.position===dest);
  const trains=profile.trains.map(t=>{
    if(t.id===id)return {...t,track,position:dest,assignment:null};
    if(t===occupied)return {...t,track:source.track,position:source.position,assignment:null};
    return t;
  });
  return {...profile,selectedId:id,trains,adjusted:true};
}

export function secondsInput(value,allowZero=false){
  if(!/^\d+$/.test(String(value)))return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=(allowZero?0:1)&&n<=86400?n:null;
}

// Accept either decimal separator and keep the planner's one-second resolution.
export function headwaySeconds(minutes){
  const text=String(minutes).trim().replace(',','.');
  if(!/^(?:\d+\.?\d*|\.\d+)$/.test(text))return null;
  const seconds=Number(text)*60;
  return seconds>=1&&seconds<=86400?Math.round(seconds):null;
}

// The supplied two-minute cross-platform movement excludes BOTH platform
// dwells. At other reversals the controller provides the total terminal time.
function endTiming(station,turnback,mode,edit){
  const known=turnback!==null;
  const dwells=known?platformDwells[station].map((limits,i)=>{
    const key=station+'-'+(i+1);
    const fallback=limits[mode==='custom'?'default':mode];
    const seconds=edit[key]?secondsInput(edit[key]):fallback;
    const invalid=seconds===null||seconds<limits.minimum||seconds>limits.maximum;
    return {key,limits,fallback,seconds,invalid};
  }):[];
  const seconds=known?turnback+dwells.reduce((sum,d)=>sum+d.seconds,0):secondsInput(edit[station],true);
  const minimum=known?turnback+dwells.reduce((sum,d)=>sum+d.limits.minimum,0):0;
  return {station,turnback,dwells,seconds,minimum,invalid:known?dwells.some(d=>d.invalid):!!edit[station]&&seconds===null};
}

// Headway is measured between successive departures in the same direction.
// The round trip returns to the original platform. Animation time and the
// number of moving icons on screen have no bearing on fleet requirements.
export function sectorTiming(sector,profile,trip={}){
  const edit=profile.overrides[sector.key]??{};
  const target=headwaySeconds(edit.headwayMinutes||profile.headwayMinutes);
  const extra=edit.allowance||profile.allowance;
  const mode=trip.includeDwell?(trip.profile??'default'):'default';
  const shuttleTrack=sector.tracks.length===1?sector.tracks[0]:undefined;
  const out=journeyMetrics(sector.from,sector.to,mode,trip.custom,shuttleTrack);
  const back=journeyMetrics(sector.to,sector.from,mode,trip.custom,shuttleTrack);
  const ends=[sector.from,sector.to].map((station,i)=>endTiming(station,sector.turnbacks[i],mode,edit));
  // Only a full run on both tracks has a supplied design time. Back out the
  // default terminal dwell before adding the two terminal totals below.
  // Short sectors still use their own section data, without prorating.
  const fullLine=!sector.partial&&ends.every(end=>end.turnback!==null);
  const design=fullLine?designMinutes:null;
  // Count departures on both legs and once more for each modelled
  // platform-to-platform terminal change. No allowance for a signal stop.
  const departures=sector.partial?0:out.sections+back.sections+ends.filter(end=>end.turnback!==null).length;
  const delay=departureDelaySeconds(trip);
  const includedDelay=fullLine?DESIGN_DEPARTURE_DELAY:0;
  const delayAdjustment=departures*(delay-includedDelay);
  const base=fullLine?[out,back].reduce((total,leg,i)=>{
    const delta=leg.dwellSeconds-leg.dwell.default;
    return total+designSeconds[i]+delta-ends.reduce((sum,end)=>sum+end.dwells[i].limits.default,0);
  },0):out.seconds+back.seconds;
  const recovery=secondsInput(extra,true);
  const missing=ends.some(end=>end.seconds===null)||(!fullLine&&recovery===null);
  const invalid=ends.some(end=>end.invalid)||!!extra&&recovery===null;
  const terminal=ends.reduce((total,end)=>total+(end.seconds??0),0);
  // A measured full cycle replaces the model. Validate its lower bound
  // without either the design allowance or the user's adjustable delay.
  const minCycle=sector.partial?1:Math.ceil(base-departures*includedDelay+ends.reduce((sum,end)=>sum+end.minimum,0));
  let cycle=null;
  if(edit.cycle){
    const entered=secondsInput(edit.cycle);
    if(entered&&entered>=minCycle)cycle=entered;
  }else if(!sector.partial&&!invalid)cycle=Math.round((base+terminal+delayAdjustment+(recovery??0))*10)/10;
  const provisional=missing&&!edit.cycle&&cycle!==null;
  const required=cycle&&target?Math.ceil(cycle/target):null;
  const available=sector.trainIds.length;
  return {target,cycle,base,ends,design,minCycle,terminal,provisional,available,required,
    departures,delay,delayAdjustment:edit.cycle?0:delayAdjustment,
    balance:required===null?null:available-required,
    gap:cycle&&available?cycle/available:null};
}

// Compare demand with the scheduled fleet, independent of marker placement.
// Each sector needs a whole number of trains. Round before summing.
function fleetTotals(sectors,size){
  if(!sectors.length||sectors.some(s=>s.required===null))return null;
  const required=sectors.reduce((total,s)=>total+s.required,0);
  return {required,balance:size-required,provisional:sectors.some(s=>s.provisional)};
}

export function planFleet(profile,services,blocks,areas,trip,positions=true){
  if(!positions){
    const {sectors}=fleetSectors(services,[]);
    const estimates=sectors.map(s=>({...s,...sectorTiming(s,profile,trip),available:null,balance:null}));
    return {sectors:estimates,totals:fleetTotals(estimates,profile.trains.length)};
  }
  const excluded=profile.trains.filter(t=>t.excluded).map(t=>t.id);
  const allocation=fleetSectors(services,profile.trains.filter(t=>!t.excluded),blocks,areas);
  const {sectors,eligibleById}=allocation;
  // An assignment at a shared terminal is valid only for the same set of
  // eligible routes. Never count a marker twice, even between two shuttles.
  const ambiguous=allocation.ambiguous.filter(id=>{
    const train=profile.trains.find(t=>t.id===id);
    const choice=train.assignment;
    if(!choice || choice.scope!==assignmentScope(eligibleById[id]))return true;
    const selected=sectors.find(s=>s.key===choice.key&&eligibleById[id].includes(s.key));
    if(!selected)return true;
    selected.trainIds.push(id);
    return false;
  });
  const review=[...ambiguous,...allocation.blocked,...allocation.unassigned,...excluded];
  return {...allocation,excluded,ambiguous,review,
    sectors:sectors.map(s=>({...s,...sectorTiming(s,profile,trip)}))};
}

export const assignmentScope=keys=>JSON.stringify([...keys].sort());
