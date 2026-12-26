import { AREAS, POINTS, STATIONS, pointById, stationX } from '../domain/network.js';
import { getEditableTrackBlocks } from '../domain/simulatorEngine.js';
import { assignMovementColors, withMovementColors } from './routeColors.js';
import { trainMarkerCode } from './trainMarkers.js';
import { interstationSegments as sourceInterstationSegments, normaliseStrandedTrains } from '../domain/strandedTrains.js';

import { scheduleTrains } from './trafficAnimation.js';
export { trainPose, routePose } from './trafficAnimation.js';

export const HEIGHT = 294;
export const STATION_BADGE_HEIGHT = 22;
export const railY = track => track === 2 ? 104 : track === 1 ? 192 : 148;
const START = 8, END = 1886, LEFT = 86, RIGHT = 26;
const compactStations = ['3A1','3A2','3B1','3B2','3J1','3J2','3K1'];
export const lines = [
  ['P02','P01'], ['P04','P03'], ['P06','P05'], ['P08','P09','P07'],
  ['P10','P11'], ['P12','P13'], ['P14','P15'], ['P16','P17'],
  ['P18','P23'], ['P20','P25'], ['P22','P27'], ['P24','P29'], ['P26','P31']
];

// Saturated sRGB colors keep the diagram vivid on standard laptop displays.
// The canvas, legends and GIF encoder all consume this same palette.
const sets = {
  light: {
    paper:'#FCFCFB', grid:'#D9DFE6', ink:'#17283C', subtle:'#617182',
    rail:'#4B5563', edge:'#D5DCE2', badge:'#FFFFFF',
    route:'#006ADD', shuttle:'#8A18D8', other:'#007F77',
    amber:'#A35C00', indigo:'#5141D9', green:'#087B43',
    fail:'#D8113B', failBg:'#FFE8EE',
    protected:'#9D5900', zone:'#FFF0CE', strip:'#FFB522',
    train:'#0061C9', train2:'#7620C6', glance:'#B50B9F'
  },
  dark: {
    paper:'#000000', grid:'#292D32', ink:'#E9F0F7', subtle:'#A4B2C2',
    rail:'#677B90', edge:'#444950', badge:'#181A1E',
    route:'#00B7FF', shuttle:'#C56BFF', other:'#00F5C8',
    amber:'#FFD12A', indigo:'#829FFF', green:'#38F477',
    fail:'#FF3657', failBg:'#481725',
    protected:'#FFBF40', zone:'#3D2C0E', strip:'#FFC048',
    train:'#00B7FF', train2:'#C56BFF', glance:'#FF4BD8'
  }
};
export const colorsFor = (theme,routes=[]) => withMovementColors(sets[theme] || sets.light,theme,routes);

// Screening always uses stationX and the original turnout coordinates from the
// reference data. Display anchors also position platform stops in train paths.
const stationAnchors=new Map();
// Keep D1's platform badges, rail dots and train stops together beyond the
// pocket points. A badge-only offset made trains appear to reverse at P07/P08.
for(const track of [1,2])stationAnchors.set('3D1-'+track,pointById.P07.x+26);
// Presentation alignment requested by the user. Operational checks still use
// the original station/point coordinates, not these shared diagram anchors.
for(const station of ['3F1','3J1','3K1'])stationAnchors.set(station+'-2',stationX(station,1));
export const displayStationX=(station,track)=>stationAnchors.get(station+'-'+track)??stationX(station,track);
export const stationLabelX=displayStationX;

// Each central station has two independently selectable platform badges.
// D1's shared display anchor clears the pocket arms without changing source
// infrastructure coordinates or the operational screening footprint.
export const isCentralStation=station=>['3D1','3H1','3J2'].includes(station);
export const stationBadges=station=>isCentralStation(station)
  ?[2,1].map(track=>({tracks:[track],central:true,x:stationLabelX(station,track),offsetX:0,y:track===2?130:166}))
  :[2,1].map(track=>({tracks:[track],x:stationLabelX(station,track),y:track===2?45:249}));

// Add space beside the aligned stations without changing infrastructure order.
// The same continuous axis positions rails, trains, points and protection areas.
const clearances=[
  // Separate the 3B2 reversal from the 3C2 isolation boundary and platforms.
  // Stretch the continuous axis so trains and protection shading stay aligned.
  [pointById.P05.x,AREAS.tp.find(area=>area.id===6).start,28],
  [stationX('3F1',1),pointById.P16.x,24],
  [stationX('3J1',1),pointById.P22.x,20],
  [pointById.P24.x,stationX('3K1',1),22],
];
function spanFor(offsets) {
  const position=raw=>raw+offsets.reduce((extra,[from,to,space])=>
    extra+Math.max(0,Math.min(1,(raw-from)/(to-from)))*space,0);
  return (from,to)=>position(to)-position(from);
}
const standardSpan=spanFor(clearances);
// Keep the whole train between RA8 and P10 at 1594's stop even at the smallest compact scale.
const signalClearance=[AREAS.ra.find(area=>area.id===8).end,pointById.P10.x,30];
const signalSpan=spanFor([...clearances,signalClearance]);
// A continuous full line for phone downloads. Shorten the gaps, leaving room
// for the stop at P10 and the larger labels at the closest platform pairs.
const phoneSpan=spanFor([...clearances,signalClearance,
  [stationX('3D3',1),AREAS.ra.find(area=>area.id===8).start,12],
  [stationX('3E2',1),stationX('3E3',1),16],
  [stationX('3E6',1),stationX('3F1',1),6],
]);

function compactRanges(scenario,services,serviceGap,blockedPlatforms,areaPreview,strandedTrains,commandPreview) {
  const selected = new Set(serviceGap?['3A1','3A2','3B1','3D1','3K1']:['3A1','3K1']);
  if(serviceGap)for(const station of STATIONS.slice(STATIONS.indexOf(serviceGap.from),STATIONS.indexOf(serviceGap.to)+1))selected.add(station);
  for (const id of scenario.failedPoints || []) if (pointById[id]) selected.add(pointById[id].station);
  for (const block of blockedPlatforms)selected.add(block.station);
  const intervals = [];
  if(commandPreview?.station){
    selected.add(commandPreview.station);
    intervals.push([Math.max(START,commandPreview.location-8),Math.min(END,commandPreview.location+8)]);
  }
  for(const train of strandedTrains){
    selected.add(train.from);selected.add(train.to);
    // Keep a marker's entire interstation gap visible instead of compressing
    // its position into an omitted section. This only changes presentation.
    intervals.push([Math.max(START,displayStationX(train.from,train.track)-8),Math.min(END,displayStationX(train.to,train.track)+8)]);
  }
  if(areaPreview){
    for(const station of areaPreview.stations)selected.add(station);
    intervals.push([Math.max(START,areaPreview.start-8),Math.min(END,areaPreview.end+8)]);
  }
  for(const service of services){
    selected.add(service.from);selected.add(service.to);
    // Keep the intervening stations visible on the western train diagram;
    // both the named service limit and the distinct turning point must be legible.
    if(service.trainMovementNote){
      for(const station of STATIONS.slice(STATIONS.indexOf(service.from),STATIONS.indexOf(service.to)+1))selected.add(station);
    }
    for(const id of service.points||[]){
      const point=pointById[id];if(point)selected.add(point.station);
    }
    // Retain both sides of each crossover and every actual reversal, including
    // a pocket stub or approach beyond the endpoint platform, in compact view.
    for(const vertex of service.waypoints||[]){
      if(Number.isFinite(vertex.x))intervals.push([Math.max(START,vertex.x-4),Math.min(END,vertex.x+4)]);
    }
  }
  const centralFocus=[...selected].some(code=>!compactStations.includes(code));
  if(!centralFocus)for(const station of compactStations)selected.add(station);
  intervals.push([START,serviceGap||!centralFocus?380:145],[centralFocus?1749:1574,END]);
  for (const id of scenario.failedPoints || []) {
    const p=pointById[id];if(p)intervals.push([Math.max(START,p.x-24),Math.min(END,p.x+24)]);
  }
  for (const s of selected) {
    const x=stationX(s,2); if(x) intervals.push([Math.max(START,x-52),Math.min(END,x+52)]);
  }
  for (const k of ['ra','tp']) for (const id of scenario[k] || []) {
    const area=AREAS[k].find(a=>a.id===id);if(area)intervals.push([Math.max(START,area.start-8),Math.min(END,area.end+8)]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);const result=[];
  for (const range of intervals) {
    const prev=result.at(-1);
    if (prev && range[0]-prev[1]<55) prev[1]=Math.max(prev[1],range[1]);
    else result.push([...range]);
  }
  return result;
}

function transform(ranges,scale,condensed,diagramSpan) {
  const left=condensed?60:LEFT,right=condensed?16:RIGHT,gap=condensed?24:48;
  let position=left;const sections=[];const breaks=[];
  for (const [lo,hi] of ranges) {
    if (sections.length) {breaks.push(position+gap/2);position+=gap;}
    sections.push({lo,hi,start:position});position+=diagramSpan(lo,hi)*scale;
  }
  function x(raw) {
    for(let i=0;i<sections.length;i++) {
      const s=sections[i];
      if (raw<s.lo && i) { const p=sections[i-1]; return p.start+diagramSpan(p.lo,p.hi)*scale+gap*(raw-p.hi)/(s.lo-p.hi); }
      if (raw<=s.hi)return s.start+diagramSpan(s.lo,raw)*scale;
    }
    return position+diagramSpan(sections.at(-1).hi,raw)*scale;
  }
  return {x,width:Math.ceil(position+right),condensed,breaks,visible:v=>ranges.some(([a,b])=>a<=v&&v<=b)};
}

function movementFor(service,x) {
  if(service.animation!=='verified'){
    return {path:null,animationReason:service.animationReason||'The source records do not establish this service’s complete approach and turnback.'};
  }
  const steps=service.waypoints;
  if(!Array.isArray(steps)||steps.length<2||steps.some(v=>!Number.isFinite(v.x)||![0,1,2].includes(v.track))){
    return {path:null,animationReason:'The movement is missing a source-coordinate waypoint or track.'};
  }
  const first=steps[0],last=steps.at(-1);
  if(first.x!==last.x||first.track!==last.track){
    return {path:null,animationReason:'The movement has no confirmed return to its starting track and position.'};
  }
  if(steps.every(v=>v.x===first.x&&v.track===first.track)){
    return {path:null,animationReason:'The movement contains no travel between different track positions.'};
  }
  const points=steps.map(v=>[x(v.station?displayStationX(v.station,v.track):v.x),railY(v.track)]);
  return {path:measure(points,steps),animationReason:null};
}

function measure(points,steps) {
  const lengths=[0], pixels=[];
  for(let i=1;i<points.length;i++) {
    const length=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
    const dwell=steps[i].x===steps[i-1].x&&steps[i].track===steps[i-1].track;
    pixels.push(length);lengths.push(lengths.at(-1)+length+(dwell?30:0));
  }
  const total=lengths.at(-1);
  // A queued movement can re-enter at an actual platform or its own departure.
  const platformPhases=[...new Set([0,...steps.flatMap((step,i)=>step.station?[lengths[i]/total%1]:[])])];
  return {points,lengths,pixels,total,platformPhases};
}

// Resolve a drag against the captured display axis, including compressed gaps.
// Only the marker's annotation changes; no operating coordinates or routes do.
const strandedTrainDisplayX=(scene,location)=>{
  const from=displayStationX(location.from,location.track),to=displayStationX(location.to,location.track);
  return scene.x(from+(to-from)*location.position);
};

export function strandedTrainLocationInSegment(scene,segment,renderedX) {
  const valid=normaliseStrandedTrains([{id:'placement-check',from:segment?.from,to:segment?.to,track:segment?.track,position:0}])[0];
  const actual=valid&&scene?.interstationSegments?.find(item=>item.from===valid.from&&item.to===valid.to&&item.track===valid.track);
  if(!actual||typeof scene?.x!=='function'||!Number.isFinite(renderedX))return null;
  const x=Math.max(actual.x1,Math.min(actual.x2,renderedX));
  const from=displayStationX(valid.from,valid.track),to=displayStationX(valid.to,valid.track);
  let position;
  if(x<=actual.x1)position=0;
  else if(x>=actual.x2)position=1;
  else{
    // Invert the monotone axis, including omissions and added crossover space.
    // A screen-space fraction would change the stored location between views.
    let low=from,high=to;
    for(let step=0;step<48;step++){
      const middle=(low+high)/2;
      if(scene.x(middle)<x)low=middle;else high=middle;
    }
    position=((low+high)/2-from)/(to-from);
  }
  return {from:valid.from,to:valid.to,track:valid.track,position};
}

export function strandedTrainLocationAtX(scene,marker,renderedX) {
  const original=normaliseStrandedTrains([marker])[0];
  if(!original||!Number.isFinite(renderedX))return null;
  const segments=(scene?.interstationSegments||[]).filter(segment=>segment.track===original.track&&
    Number.isFinite(segment.x1)&&Number.isFinite(segment.x2)&&segment.x2>segment.x1).sort((a,b)=>a.x1-b.x1);
  if(!segments.length)return null;
  const x=Math.max(segments[0].x1,Math.min(segments.at(-1).x2,renderedX));
  const current=segments.find(segment=>segment.from===original.from&&segment.to===original.to);
  if(current&&typeof scene?.x==='function'&&Math.abs(x-strandedTrainDisplayX(scene,original))<1e-7)return original;
  const segment=current&&x>=current.x1&&x<=current.x2?current:
    segments.find(item=>x>=item.x1&&x<=item.x2);
  if(!segment)return null;
  const location=strandedTrainLocationInSegment(scene,segment,x);
  return location?normaliseStrandedTrains([{...original,...location}])[0]||null:null;
}

// A marker is an annotation: dropping on the other rail changes its location,
// not a train route. Keep the current track at the exact midpoint between rails.
export function strandedTrainLocationAtPoint(scene,marker,renderedX,renderedY) {
  const original=normaliseStrandedTrains([marker])[0];
  if(!original||!Number.isFinite(renderedY))return null;
  const upper=Math.abs(renderedY-railY(2)),lower=Math.abs(renderedY-railY(1));
  const track=upper===lower?original.track:upper<lower?2:1;
  return strandedTrainLocationAtX(scene,{...original,track},renderedX);
}

// Placement uses the plotted service, not a whole-line restriction or a
// transient mission-search preview. Intervals are display coordinates only.
export function strandedTrainOccupiedIntervals(scene,track) {
  if(track!==1&&track!==2)return [];
  const intervals=[],y=railY(track),epsilon=1e-7;
  const add=(a,b)=>{
    if(Number.isFinite(a)&&Number.isFinite(b))intervals.push({start:Math.min(a,b),end:Math.max(a,b)});
  };
  for(const route of scene?.routes||[]){
    if(route.service?.glance)continue;
    const points=route.path?.points;
    if(Array.isArray(points)&&points.length){
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i];
        const aOnRail=Math.abs(a[1]-y)<epsilon,bOnRail=Math.abs(b[1]-y)<epsilon;
        if(aOnRail&&bOnRail)add(a[0],b[0]);
        else{
          // A diagonal crossover only touches this track at its endpoint.
          if(aOnRail)add(a[0],a[0]);
          if(bOnRail)add(b[0],b[0]);
        }
      }
    }else if(typeof scene?.x==='function'){
      for(const span of route.service?.spans||[])if(span.track===track)add(scene.x(span.start),scene.x(span.end));
    }
  }
  intervals.sort((a,b)=>a.start-b.start);
  const merged=[];
  for(const interval of intervals){
    const previous=merged.at(-1);
    if(previous&&interval.start<=previous.end+epsilon)previous.end=Math.max(previous.end,interval.end);
    else merged.push({...interval});
  }
  return merged;
}

export function strandedTrainPlacement(scene,marker) {
  const location=normaliseStrandedTrains([{...marker,id:marker?.id??'placement-check'}])[0];
  const segment=location&&scene?.interstationSegments?.find(item=>item.from===location.from&&item.to===location.to&&item.track===location.track);
  if(!segment||typeof scene?.x!=='function'||!Number.isFinite(segment.x1)||!Number.isFinite(segment.x2)||segment.x2<=segment.x1)
    return {allowed:false,reason:'Choose a valid position between adjacent stations.'};
  const x=strandedTrainDisplayX(scene,location);
  const occupied=strandedTrainOccupiedIntervals(scene,location.track).some(interval=>x>=interval.start-1e-7&&x<=interval.end+1e-7);
  return occupied?{allowed:false,reason:'This section of Track '+location.track+' already has a Mission ID or shuttle movement.'}:
    {allowed:true,reason:''};
}

// The full-line download uses tighter spacing than the interactive Full Line view.
export function buildGifScene(scenario,result,view) {
  if(view!=='compact'&&view!=='full')throw new RangeError('Unknown GIF format');
  return buildScene(scenario,result,view==='full'?'full-gif':view);
}

export function buildScene(scenario={},result={},view='compact',availableWidth,fitOverview=false,previewArea=null) {
  const services=Array.isArray(result.services)?result.services:[];
  const serviceGap=result.serviceGap||null;
  const blocked=[...getEditableTrackBlocks(scenario),...(result.blockedPlatforms||[])];
  const area=previewArea&&AREAS[previewArea.type]?.find(item=>item.id===previewArea.id);
  const areaPreview=area?{...area,type:previewArea.type}:null;
  let commandPreview=null;
  if(previewArea?.source==='command'){
    const {type,id,station,track}=previewArea;
    const location=area?(area.start+area.end)/2:
      type==='point'?pointById[id]?.x:type==='platform'?displayStationX(station,track):null;
    if(Number.isFinite(location))commandPreview={...previewArea,location};
  }
  const stranded=normaliseStrandedTrains(scenario.strandedTrains);
  const phone=view==='full-gif',full=phone||view==='full';
  const ranges=full?[[START,END]]:compactRanges(scenario,services,serviceGap,blocked,areaPreview,stranded,commandPreview);
  const diagramSpan=phone?phoneSpan:view==='compact'&&services.some(service=>service.mission===1594)?signalSpan:standardSpan;
  const rangeLength=ranges.reduce((total,[a,b])=>total+diagramSpan(a,b),0);
  const condensed=phone||(fitOverview&&view==='compact'&&availableWidth<690);
  const horizontalSpace=availableWidth-(condensed?76:LEFT+RIGHT)-(ranges.length-1)*(condensed?24:48);
  const scale=phone ? .72 : availableWidth&&view==='compact'
    ? Math.max(condensed ? .48 : .78,Math.min(1.27,horizontalSpace/rangeLength)) : 1.27;
  const axis=transform(ranges,scale,condensed,diagramSpan);
  const pts=POINTS.filter(p=>axis.visible(p.x));
  const stations=STATIONS.filter(code=>axis.visible(stationX(code,2)));
  const interstationSegments=[2,1].flatMap(track=>sourceInterstationSegments(track).map(segment=>({
    from:segment.from,to:segment.to,track,
    x1:axis.x(displayStationX(segment.from,track)),x2:axis.x(displayStationX(segment.to,track)),y:railY(track),
    visible:stations.includes(segment.from)&&stations.includes(segment.to),
  })));
  const strandedTrains=stranded.map(train=>{
    const segment=interstationSegments.find(item=>item.from===train.from&&item.to===train.to&&item.track===train.track);
    const pose={x:strandedTrainDisplayX(axis,train),y:segment.y,angle:0};
    return {...train,...pose,pose};
  });
  const movementColors=assignMovementColors(services);
  const routes=services.map((service,i)=>{
    const movement=movementFor(service,axis.x);
    return {service,color:movementColors[i],...movement};
  });
  const moving=routes.filter(r=>r.path&&!r.service.glance);
  // Search previews and reordered selections must not renumber the same set of trains.
  const markerOrder=moving.map(route=>route.service.id).sort();
  const markerCodes=new Map(markerOrder.map((id,index)=>[id,trainMarkerCode(index)]));
  for(const route of moving)route.markerCode=markerCodes.get(route.service.id);
  const playbackWindows=scheduleTrains(moving);
  const areas=[];
  for(const type of ['ra','tp']) for(const id of scenario[type]||[]) {
    const a=AREAS[type].find(area=>area.id===id);if(a)areas.push({...a,type});
  }
  const outages=new Set();
  const alerts=[];
  for(const station of stations)for(const track of [2,1]){
    const raw=stationX(station,track);
    const outside=serviceGap&&serviceGap.tracks.includes(track)&&stationX(serviceGap.from,track)<=raw&&raw<=stationX(serviceGap.to,track);
    const unavailable=blocked.some(b=>b.station===station&&(Number(b.track)===track||b.track==='both'||b.track===0));
    if(result.status==='suspended'||outside||unavailable||areas.some(a=>a.start<=raw&&raw<=a.end)){
      outages.add(station+'-'+track);
    }
  }
  for(const station of stations)for(const badge of stationBadges(station)){
    const affected=badge.tracks.filter(track=>outages.has(station+'-'+track));
    if(affected.length)alerts.push({kind:'platform',station,track:badge.tracks.length===1?badge.tracks[0]:null,
      x:axis.x(badge.x)+(badge.offsetX||0),y:badge.y});
  }
  for(const p of pts)if((scenario.failedPoints||[]).includes(p.id))alerts.push({kind:'point',id:p.id,x:axis.x(p.x),y:railY(p.track)});
  for(const train of strandedTrains)alerts.push({kind:'stranded-train',id:train.id,x:train.x,y:train.y});
  return {...axis,points:pts,stations,routes,areas,areaPreview,commandPreview,serviceGap,scenario,view,phone,alerts,outages,strandedTrains,interstationSegments,cycleSeconds:(full?32:20)*playbackWindows};
}

export const trainColor = (route,colors) => colors[route.color];
export const svgPath = coords => coords.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
