import { STATIONS } from '../domain/network.js';
import { displayStationX } from './geometry.js';

// Seconds after dwell expiry, shared by every platform in this session.
// The full-line design times already include the five-second baseline.
export const DESIGN_DEPARTURE_DELAY=5;
export const MAX_DEPARTURE_DELAY=86400;
export function departureDelaySeconds({departureDelay}={}){
  return Number.isInteger(departureDelay)&&departureDelay>=0&&departureDelay<=MAX_DEPARTURE_DELAY
    ? departureDelay : DESIGN_DEPARTURE_DELAY;
}

// FLOW, Orange Line 3 – Distance Between Stations (user-supplied chart).
// Each station is the start of one interval in diagram order. The schematic's
// pixel spacing and animation clock are unrelated to these reference values.
// Store tenths of a km so adding the intervals hidden in Compact is exact.
const intervals = {
  '3A1':[24,155], '3A2':[32,187], '3B1':[34,210], '3B2':[36,192],
  '3C2':[12,90],  '3D3':[35,173], '3D1':[12,89],  '3D2':[17,139],
  '3E1':[4,55],   '3E2':[7,70],   '3E3':[5,60],   '3E4':[7,72],
  '3E5':[11,90],  '3E6':[5,65],   '3F1':[12,99],  '3F2':[22,155],
  '3G1':[20,123], '3G2':[18,125], '3H1':[35,138], '3J1':[23,146],
  '3J2':[16,113],
};

// Platform Dwells (IMG_1013.heic), in seconds. Each pair is [PF1, PF2].
// These are the reference columns, not a live feed of applied overrides.
const standard={default:30,minimum:21,maximum:60};
const alHokm={default:50,minimum:50,maximum:50};
const naseem={default:40,minimum:28,maximum:180};
const terminal={default:60,minimum:40,maximum:900};
const both=[standard,standard];
export const platformDwells={
  '3A1':[{default:40,minimum:28,maximum:900},terminal],
  '3A2':both, '3B1':both, '3B2':both, '3C2':both,
  '3D3':both, '3D1':both, '3D2':both, '3E1':both,
  '3E2':[alHokm,alHokm],
  '3E3':both, '3E4':both, '3E5':both, '3E6':both,
  '3F1':both, '3F2':both, '3G1':both, '3G2':both, '3H1':both,
  '3J1':[naseem,naseem], '3J2':both,
  '3K1':[terminal,{default:30,minimum:28,maximum:900}],
};

// Normal service visits the 44 platforms in this order. Measuring a journey
// does not route a train, switch a point or modify the selected ASP.
const terminalSeconds={'3A1':120,'3K1':120};
const platforms=[1,2].map(platform=>STATIONS.map((station,index)=>({
  station,index,platform,key:station+'-'+platform,
})));
const loop=[...platforms[0],...platforms[1].slice().reverse()];

// A station-only selection still gives a direct journey in either direction.
// If the two stations coincide, offer the opposite platform for the other end.
export function journeyPlatforms({from,to,fromPlatform,toPlatform}){
  if(!from||!to)return {fromPlatform,toPlatform};
  if(from===to){
    const start=fromPlatform??(toPlatform?3-toPlatform:from==='3A1'?2:1);
    return {fromPlatform:start,toPlatform:toPlatform??3-start};
  }
  const direct=STATIONS.indexOf(from)<STATIONS.indexOf(to)?1:2;
  return {fromPlatform:fromPlatform??direct,toPlatform:toPlatform??direct};
}

function journeyPath(start,end){
  // The separately supplied terminal change measures movement between the
  // two platforms at that terminal, not a round trip over the entire line.
  if(start.station===end.station&&terminalSeconds[start.station])return [start,end];
  const a=loop.indexOf(start),b=loop.indexOf(end);
  return a<b?loop.slice(a,b+1):loop.slice(a).concat(loop.slice(0,b+1));
}

// The chart gives one reference value per section, shared by both directions.
// Turnback movement has a known duration but no supplied track length.
function pathTotals(path,profile,custom,delay,alreadyMoving=false) {
  let tenths=0,seconds=0,delaySeconds=0;
  const stops=[];
  const dwell={minimum:0,default:0,maximum:0,custom:0};
  for(let i=1;i<path.length;i++){
    const prev=path[i-1],next=path[i];
    // Each leg starts at a platform, including a change at a terminal.
    // A recorded first movement has already consumed the origin delay.
    if(i>1||!alreadyMoving)delaySeconds+=delay??0;
    if(prev.platform!==next.platform){
      seconds+=terminalSeconds[next.station];
    }else{
      const [distance,time]=intervals[STATIONS[Math.min(prev.index,next.index)]];
      tenths+=distance;
      seconds+=time;
    }
    // Only intermediate platforms contribute dwell. No delay or dwell
    // follows the final arrival, even if that platform is a terminal.
    if(profile && i<path.length-1){
      const {station,platform,key}=next;
      const limits=platformDwells[station][platform-1];
      const override=custom?.[key]??custom?.[station];
      const adjusted=Number.isInteger(override) && override>=limits.minimum && override<=limits.maximum
        ? override : limits.default;
      const dwellSeconds=profile==='custom'?adjusted:limits[profile];
      const arrivalSeconds=seconds+delaySeconds+dwell[profile];
      stops.push({station,platform,key,arrivalSeconds,dwellSeconds,limits,
        departureSeconds:arrivalSeconds+dwellSeconds+(delay??0)});
      for(const setting of Object.keys(limits))dwell[setting]+=limits[setting];
      dwell.custom+=adjusted;
    }
  }
  const total=seconds+delaySeconds+(profile?dwell[profile]:0);
  const metrics={km:tenths?(tenths/10).toFixed(1):null,minutes:(total/60).toFixed(2),seconds:total};
  if(delay!==undefined)metrics.delaySeconds=delaySeconds;
  if(!profile)return metrics;
  return {...metrics,profile,runningSeconds:seconds,dwellSeconds:dwell[profile],dwell,stops};
}

function sectionTotals(a,b,profile,custom,{delay,platform=a<b?1:2,alreadyMoving}={}){
  // A shuttle can return on the same track. Respect that platform's
  // dwell overrides without routing the return leg around the normal loop.
  const track=platforms[platform-1];
  const path=a<b?track.slice(a,b+1):track.slice(b,a+1).reverse();
  return pathTotals(path,profile,custom,delay,alreadyMoving);
}

export function platformJourney(trip){
  const {fromPlatform,toPlatform}=journeyPlatforms(trip);
  const start=platforms[fromPlatform-1]?.[STATIONS.indexOf(trip.from)];
  const end=platforms[toPlatform-1]?.[STATIONS.indexOf(trip.to)];
  if(!start||!end||start===end)return null;
  const path=journeyPath(start,end);
  const profile=trip.includeDwell?(trip.profile??'default'):undefined;
  const delay=departureDelaySeconds(trip);
  const alreadyMoving=trip.includeDwell&&trip.startEvent==='moving';
  const turnbacks=path.slice(1).filter((stop,i)=>stop.platform!==path[i].platform).map(stop=>stop.station);
  return {
    ...pathTotals(path,profile,trip.custom,delay,alreadyMoving),
    fromPlatform,toPlatform,turnbacks,sections:path.length-1,
    turnbackSeconds:turnbacks.reduce((sum,station)=>sum+terminalSeconds[station],0),
    next:{to:path[1].station,platform:path[1].platform,...pathTotals(path.slice(0,2),undefined,undefined,delay,alreadyMoving)},
  };
}

export function formatTravelTime(seconds) {
  return Math.floor(seconds/60)+' min '+seconds%60+' sec';
}

const riyadhClock=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Riyadh',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit',
});
export function departureNow(now=Date.now()){
  return riyadhClock.format(now);
}

// A departure is a fixed Riyadh wall-clock reading, independent of the
// user's local time zone, the ASP timer and the animation speed.
export function arrivalClock(departure,elapsed){
  if(!departure)return '';
  const [hh,mm,ss=0]=departure.split(':').map(Number);
  const total=hh*3600+mm*60+ss+elapsed;
  const time=[Math.floor(total/3600)%24,Math.floor(total/60)%60,total%60]
    .map(value=>String(value).padStart(2,'0')).join(':');
  const days=Math.floor(total/86400);
  return time+(days?' +'+days+'d':'');
}

// Undelayed section reference. Fleet applies delay once for the complete
// cycle, with a separate adjustment for times that already include it.
export function journeyMetrics(from,to,profile,custom,platform) {
  const start=STATIONS.indexOf(from),end=STATIONS.indexOf(to);
  if(start<0||end<0||start===end) return null;
  const next=start+Math.sign(end-start);
  return {
    ...sectionTotals(start,end,profile,custom,{platform}),
    sections:Math.abs(end-start),
    next:{to:STATIONS[next],...sectionTotals(start,next)},
  };
}

export function stationMetrics(scene,width,profile,custom,platform=1,delay,movingFrom) {
  const stations=scene.stations.map(code=>({
    code, index:STATIONS.indexOf(code),
    x:scene.x(displayStationX(code,1))*(width/scene.width),
  }));
  return stations.slice(1).map((end,i)=>{
    const start=stations[i];
    const [a,b]=platform===2?[end,start]:[start,end];
    const totals=sectionTotals(a.index,b.index,profile,custom,{delay,alreadyMoving:movingFrom===a.code});
    return {from:start.code,to:end.code,left:start.x,right:end.x,...totals,skipped:end.index-start.index-1};
  });
}
