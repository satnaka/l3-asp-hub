import { AREAS, POINTS, STATIONS, pointById, stationX } from '../domain/network.js';

export const HEIGHT = 294;
export const railY = track => track === 2 ? 104 : track === 1 ? 192 : 148;
const START = 8, END = 1886, LEFT = 86, RIGHT = 26;
const compactStations = ['3A1','3A2','3B1','3B2','3J1','3J2','3K1'];
export const lines = [
  ['P02','P01'], ['P04','P03'], ['P06','P05'], ['P08','P09','P07'],
  ['P10','P11'], ['P12','P13'], ['P14','P15'], ['P16','P17'],
  ['P18','P23'], ['P20','P25'], ['P22','P27'], ['P24','P29'], ['P26','P31']
];

const sets = {
  light: {paper:'#FCFCFB', grid:'#D9DFE6', ink:'#17283C', subtle:'#617182', rail:'#9CAABA', edge:'#D5DCE2', badge:'#FFFFFF', route:'#216FC4', shuttle:'#9053C8', other:'#087D87',amber:'#9A6114',indigo:'#5D55B5',green:'#287147', fail:'#C72943', failBg:'#FBE8EC', protected:'#D5984A', zone:'#FBF0D9', strip:'#E3AC60', train:'#155197', train2:'#6B34A0'},
  dark: {paper:'#000000',grid:'#292D32',ink:'#E9F0F7',subtle:'#A4B2C2',rail:'#677B90',edge:'#444950',badge:'#181A1E',route:'#66AAEF',shuttle:'#C095EF',other:'#72D1CA',amber:'#F7BF6C',indigo:'#ABA7FF',green:'#85D6A7',fail:'#FF7988',failBg:'#482933',protected:'#D6A362',zone:'#3D3428',strip:'#B99662',train:'#367FC9',train2:'#8955B9'}
};
export const colorsFor = theme => sets[theme] || sets.light;

// These are drawing anchors only. Screening retains stationX and the source
// turnout coordinates. Keep the 3D1 platform/point glyphs concentric, and place
// the two platforms at 3F1 and 3K1 on shared columns between their crossovers.
const stationAnchors=new Map();
for(const p of POINTS){
  if(p.track&&Math.abs(stationX(p.station,p.track)-p.x)<=2)stationAnchors.set(p.station+'-'+p.track,p.x);
}
for(const station of ['3F1','3K1']){
  const center=(stationX(station,1)+stationX(station,2))/2;
  for(const track of [1,2])stationAnchors.set(station+'-'+track,center);
}
export const displayStationX=(station,track)=>stationAnchors.get(station+'-'+track)??stationX(station,track);

// The requested 3J1 T2 / 3J2 T1 label alignment is deliberately separate from
// platform positions. Leader lines retain each label's connection to its station.
const labelGap=condensed=>condensed?42:54;
export function stationLabelX(scene,station,track){
  if(track===2&&scene.stations.includes('3J1')&&scene.stations.includes('3J2')){
    const column=scene.x(displayStationX('3J2',1));
    if(station==='3J1')return column;
    if(station==='3J2')return column+labelGap(scene.condensed);
  }
  return scene.x(displayStationX(station,track));
}

function compactRanges(scenario,services,serviceGap,blockedPlatforms) {
  const selected = new Set(serviceGap?['3A1','3A2','3B1','3D1','3K1']:['3A1','3K1']);
  if(serviceGap)for(const station of STATIONS.slice(STATIONS.indexOf(serviceGap.from),STATIONS.indexOf(serviceGap.to)+1))selected.add(station);
  for (const id of scenario.failedPoints || []) if (pointById[id]) selected.add(pointById[id].station);
  for (const block of blockedPlatforms)selected.add(block.station);
  const intervals = [];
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
  if(selected.has('3J1'))selected.add('3J2');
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

function transform(ranges,scale,condensed) {
  const left=condensed?60:LEFT,right=condensed?16:RIGHT,gap=condensed?24:48;
  let position=left;const sections=[];const breaks=[];
  for (const [lo,hi] of ranges) {
    if (sections.length) {breaks.push(position+gap/2);position+=gap;}
    sections.push({lo,hi,start:position});position+=(hi-lo)*scale;
  }
  function x(raw) {
    for(let i=0;i<sections.length;i++) {
      const s=sections[i];
      if (raw<s.lo && i) { const p=sections[i-1]; return p.start+(p.hi-p.lo)*scale+gap*(raw-p.hi)/(s.lo-p.hi); }
      if (raw<=s.hi)return s.start+(raw-s.lo)*scale;
    }
    return position+(raw-sections.at(-1).hi)*scale;
  }
  return {x,width:Math.ceil(position+right),condensed,breaks,visible:v=>ranges.some(([a,b])=>a<=v&&v<=b)};
}

function spaceEasternLabels(axis,stations){
  if(!['3J1','3J2','3K1'].every(code=>stations.includes(code)))return axis;
  const start=axis.x(displayStationX('3J2',1)),end=axis.x(displayStationX('3K1',2));
  const extra=Math.max(0,2*labelGap(axis.condensed)-(end-start));
  if(!extra)return axis;
  const spread=p=>p<=start?p:p>=end?p+extra:p+extra*(p-start)/(end-start);
  return {...axis,x:raw=>spread(axis.x(raw)),width:Math.ceil(axis.width+extra),breaks:axis.breaks.map(spread)};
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
  return {points,lengths,pixels,total:lengths.at(-1)};
}

export function trainPose(path, phase) {
  const pos=((phase%1+1)%1)*path.total;let i=1;
  while(i<path.lengths.length-1&&pos>=path.lengths[i])i++;
  const a=path.points[i-1],b=path.points[i],d=path.pixels[i-1];
  const u=d?(pos-path.lengths[i-1])/d:0;
  const prev=path.points[Math.max(0,i-2)];
  return {x:a[0]+(b[0]-a[0])*u,y:a[1]+(b[1]-a[1])*u,
    angle:Math.atan2(d?b[1]-a[1]:a[1]-prev[1],d?b[0]-a[0]:a[0]-prev[0])*180/Math.PI};
}

export function buildScene(scenario={},result={},view='compact',availableWidth,fitOverview=false) {
  const services=Array.isArray(result.services)?result.services:[];
  const serviceGap=result.serviceGap||null;
  const blocked=[...(scenario.blockedTracks||[]),...(result.blockedPlatforms||[])];
  const ranges=view==='full'?[[START,END]]:compactRanges(scenario,services,serviceGap,blocked);
  // Fit the focus stations before scaling the labels. The export keeps its native source scale.
  const rangeLength=ranges.reduce((total,[a,b])=>total+b-a,0);
  const condensed=fitOverview&&view==='compact'&&availableWidth<690;
  const horizontalSpace=availableWidth-(condensed?76:LEFT+RIGHT)-(ranges.length-1)*(condensed?24:48);
  const scale=availableWidth&&view==='compact'?Math.max(condensed?.48:.78,Math.min(1.27,horizontalSpace/rangeLength)):1.27;
  const initialAxis=transform(ranges,scale,condensed);
  const stations=STATIONS.filter(code=>initialAxis.visible(stationX(code,2)));
  const axis=spaceEasternLabels(initialAxis,stations);
  const pts=POINTS.filter(p=>axis.visible(p.x));
  const usedColors=new Set();
  const routes=services.map((service,i)=>{
    const movement=movementFor(service,axis.x);
    let color=service.kind==='shuttle'?'shuttle':usedColors.has('route')?'other':'route';
    if(service.manualSelection) {
      const choices=service.kind==='shuttle'?['shuttle','amber','other','indigo','green','route']:['route','other','amber','indigo','green','shuttle'];
      color=choices.find(option=>!usedColors.has(option)) || choices[i%choices.length];
    }
    usedColors.add(color);
    return {service,color,...movement};
  });
  const moving=routes.filter(r=>r.path);
  const max=Math.max(1,...moving.map(r=>r.path.total));
  const pathCounts=new Map();
  for(const route of moving){
    route.repeats=Math.min(6,Math.max(1,Math.round(max/route.path.total)));
    // Distinct DIDs can trace exactly the same path. Stagger their preview icons.
    const key=JSON.stringify(route.path.points);
    const count=pathCounts.get(key)||0;
    route.phaseOffset=result.manualPreview?(count*0.382)%1:0;
    pathCounts.set(key,count+1);
  }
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
      alerts.push({kind:'platform',station,track,x:stationLabelX({...axis,stations},station,track),y:track===2?45:249});
    }
  }
  for(const p of pts)if((scenario.failedPoints||[]).includes(p.id))alerts.push({kind:'point',id:p.id,x:axis.x(p.x),y:railY(p.track)});
  return {...axis,points:pts,stations,routes,areas,serviceGap,scenario,view,alerts,outages,cycleSeconds:view==='full'?32:20};
}

export const routePose = (route,phase) => trainPose(route.path,phase*route.repeats+route.phaseOffset);
export const trainColor = (route,colors) => route.color==='shuttle'?colors.train2:route.color==='route'?colors.train:colors[route.color];
export const svgPath = coords => coords.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
