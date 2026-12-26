import { MISSIONS } from './catalog.js';
import { AREAS, stationX, pointById } from './network.js';
import { missionClarifications } from './missionClarifications.js';

const west={
  A1R:['3A1',1,[2,1]], A1R2:['3A1',2,[2,1]], A1F:['3A1',1,[4,3]], B2F:['3B2',2,[6,5]],
  D1P:['3D1',2,[8,9,7]], E2viaE3:['3E2',2,[12,13]], E2:['3E2',1,[10,11]], E3:['3E3',2,[12,13]],
  F1W:['3F1',1,[14,15]], F1E:['3F1',2,[16,17]], G1:['3G1',1,[18,23]],
  J1W:['3J1',1,[20,25]], J1E:['3J1',2,[22,27]],
};
const east={
  B2:['3B2',1,[5,6]], D1P1:['3D1',1,[7,9,8]], D1P:['3D1',2,[7,9,8]], E2:['3E2',1,[11,10]],
  E3:['3E3',2,[13,12]], E3P1:['3E3',1,[13,12]], E3viaE2:['3E3',1,[11,10]], F1W:['3F1',1,[15,14]], F1E:['3F1',2,[17,16]],
  G1:['3G1',2,[23,18]], G2viaG1:['3G2',2,[23,18]], J1W:['3J1',1,[25,20]], J1E:['3J1',2,[27,22]],
  K1F:['3K1',2,[29,24]], K1R:['3K1',2,[31,26]],
};
// Explicitly reconstructed endpoint pairs from PDF plans, mission rows with point
// notes, and the taught normal loop. Ambiguous missions stay in the library.
// Repeated endpoint signatures were checked against point-annotated rows
// 23, 27, 31, 33–34, 41–44, 48–53, 56, 60–63, 79, 88 and published
// ASPs 1, 3, 9, 12–17, 20–22. Keep different endpoints even if their
// switching junction is at a neighbouring station (e.g. rows 50–51, 85–86).
const specs=[
  [1533,'A1R2','B2'],[1536,'A1R2','K1F'],[1537,'A1F','K1R'],[1538,'A1F','K1F'],
  [1539,'A1R','K1R'],[1540,'A1F','D1P'],[1541,'A1R','D1P'],[1542,'B2F','D1P1'],
  [1543,'B2F','K1F'],[1544,'B2F','K1R'],[1545,'D1P','E2'],[1546,'D1P','E3viaE2'],
  [1548,'D1P','F1W'],[1551,'D1P','J1W'],[1552,'D1P','J1E'],
  [1553,'D1P','K1F'],[1554,'D1P','K1R'],[1555,'E2','E3'],[1556,'E2','F1W'],
  [1557,'A1R','B2'],[1558,'A1F','E2'],[1559,'A1R','E2'],[1560,'A1F','E3P1'],[1561,'A1R','E3viaE2'],
  [1562,'A1F','E3'],[1563,'A1R','E3'],[1564,'A1F','F1W'],[1565,'A1F','F1E'],
  [1566,'A1R','F1W'],[1567,'A1R','F1E'],[1568,'A1F','G1'],[1569,'A1R2','G1'],
  [1570,'A1F','J1W'],[1571,'A1F','J1E'],[1572,'A1R','J1W'],[1573,'A1R','J1E'],
  [1574,'B2F','E2'],[1575,'B2F','E3viaE2'],[1577,'B2F','F1W'],[1578,'B2F','F1E'],
  [1579,'E2','F1E'],[1580,'E3','F1W'],[1581,'E3','F1E'],[1582,'G1','J1W'],
  [1583,'G1','J1E'],[1584,'G1','K1F'],[1585,'G1','K1R'],[1586,'J1W','K1F'],
  [1588,'B2F','J1W'],[1589,'B2F','J1E'],[1590,'E2','G2viaG1'],[1591,'E2','J1W'],
  [1592,'E2','J1E'],[1593,'E2','K1F'],[1594,'E2','K1R'],[1595,'E2viaE3','K1F'],
  [1596,'E2viaE3','K1R'],[1597,'E3','G1'],[1598,'E3','J1W'],[1599,'E3','J1E'],
  [1605,'E3','K1F'],[1606,'E3','K1R'],[1608,'F1W','J1W'],
  [1609,'F1W','J1E'],[1610,'F1W','K1F'],[1611,'F1W','K1R'],[1615,'F1E','K1F'],
  [1616,'F1E','K1R'],[1617,'J1W','K1F'],[1618,'J1W','K1R'],[1619,'J1E','K1F'],[1620,'J1E','K1R'],
];
// Evidence is directional: published east-end 3G1 point wording conflicts
// with the drawing. The user has resolved the eastern pair for DIDs 1568/1569.
const westEvidence={
  A1R:'Mission Sheet1 rows 23 and 63', A1F:'ASP 01 p. 4 and Sheet1 rows 27 and 60',
  B2F:'Mission Sheet1 rows 34 and 79', D1P:'Mission Sheet1 rows 41, 42 and 44',
  E2:'ASP 09 p. 12, 3E2 point pair', E2viaE3:'Sheet1 rows 85–86 and 88, 3E3 front crossover',
  E3:'ASP 08 p. 11 and Sheet1 row 88', F1W:'ASP 13 p. 16 and Sheet1 row 100',
  F1E:'ASP 12 p. 15 only', G1:'ASP 14–15 pp. 17–18', J1E:'ASP 17 p. 20',
};
const eastEvidence={
  B2:'Mission Sheet1 row 23', D1P:'Mission Sheet1 row 31 and key-area drawing p. 1',
  D1P1:'Sheet1 row 32 and the single pocket junction on the key-area drawing p. 1',
  E2:'ASP 11 p. 14 and Sheet1 row 49', E3viaE2:'Mission Sheet1 rows 50–51',
  E3:'Mission Sheet1 rows 52–53', F1W:'Mission Sheet1 row 56',
  F1E:'ASP 15 p. 18 and Sheet1 row 57', J1W:'ASP 20 p. 23 and Sheet1 row 62',
  J1E:'ASP 21 p. 24 and Sheet1 rows 63 and 79', K1F:'ASP 17 p. 20 and ASP 22 p. 25',
  K1R:'Mission Sheet1 rows 27 and 34',
};
// These are schematic reversal vertices, not measured stopping chainages.
// Existing worked examples fix the buffers at 3A1, 3J1 and 3K1. The other
// buffers illustrate the side of the crossover shown in the source drawings.
export const D1_POCKET_END_X=498;
const pid=n=>'P'+String(n).padStart(2,'0');
const station=(name,track)=>({station:name,x:stationX(name,track),track});
const vertex=(x,track)=>({x,track});
const point=id=>({point:id,x:pointById[id].x,track:pointById[id].track});
const dwell=location=>[location,location];
// Only 1594 has a confirmed Track 2 signal stop past P10 toward 3E1,
// on the 3E2 side of RA8. The midpoint represents the order schematically.
const westSignalStops={
  1594:{
    location:vertex((pointById.P10.x+AREAS.ra.find(area=>area.id===8).end)/2,2),
    source:'User training · DID 1594 · Track 2 signal between P10 and RA8 · 16 December 2026',
  },
};
const westBuffer={
  A1R:vertex(48,2), E2:vertex(744,2), F1W:vertex(1129,2), G1:vertex(1348,1),
  // Same schematic 12-unit rear-turnback stub as F1W; not a stopping clearance.
  J1W:vertex(pointById.P20.x-12,2),
};
const eastBuffer={
  // The user-confirmed 3B2 loop reverses after P05, before TP6 at 3C2.
  // Its schematic vertex stays in that interval; this is not a measured
  // stopping clearance. The former decorative extension crossed into TP6.
  B2:vertex((pointById.P05.x+AREAS.tp.find(area=>area.id===6).start)/2,1),
  E3:vertex(929,1), F1E:vertex(1217,1), J1E:vertex(1689,1), K1R:vertex(1860,2),
};

function westernTurnback(signature,signalStop) {
  const [name,track,ids]=west[signature];
  const switches=ids.map(n=>point(pid(n)));
  if(signature==='D1P'){
    const start=station(name,1);
    const [upper,fork,lower]=switches;
    const end=vertex(D1_POCKET_END_X,0);
    return {depart:[start],arrive:[...dwell(station(name,2)),upper,fork,...dwell(end),fork,lower,...dwell(start)]};
  }
  const start=station(name,track);
  // The user-confirmed 3A1 PF2 departures retain the rear-turnback envelope;
  // only its departure platform and the start of the repeating loop change.
  if(signature==='A1R2')return {
    depart:[start,...dwell(westBuffer.A1R),...switches,station(name,1)],arrive:[start],
  };
  // A western PF2 departure reverses on its platform and crosses to Track 1.
  if(track===2)return {depart:[start,...switches],arrive:dwell(start)};
  const reversal=signalStop??westBuffer[signature]??start;
  const through=reversal.track===2 ?
    [...dwell(reversal),...switches,start] :
    [...switches,...dwell(reversal),...(reversal===start?[]:[start])];
  return {depart:[start],arrive:through};
}

function easternTurnback(signature) {
  const [name,track,ids]=east[signature];
  const switches=ids.map(n=>point(pid(n)));
  if(signature.startsWith('D1P')){
    // ASP 09 (p. 12) shows approach to 3D1 on T1, the same pocket
    // junction in reverse, then the T2 reversal for the return west.
    const [lower,fork,upper]=switches;
    return [...dwell(station(name,1)),lower,fork,...dwell(vertex(D1_POCKET_END_X,0)),
      fork,upper,...dwell(station(name,2))];
  }
  const platform=station(name,track);
  // The taught PF1 approach uses the same existing 3E3 reversal envelope.
  const reversal=(signature==='E3P1'?eastBuffer.E3:eastBuffer[signature])||platform;
  if(switches[0].x<switches[1].x){
    // These eastern crossings face an eastbound train on T1.
    const approach=signature==='K1R'?[station(name,1)]:[];
    return [...approach,...switches,...dwell(reversal),...(reversal===platform?[]:[platform])];
  }
  // All other east-end pairs face the returning train on Track 1.
  return [...(reversal!==platform?[station(name,1)]:[]),...dwell(reversal),...switches,
    ...(track===2?[platform]:[])];
}

// Build the exact horizontal envelope of the closed route on each track.
// The two pocket branches use the same off-mainline infrastructure as its stub.
function footprint(waypoints) {
  const at={0:[],1:[],2:[]};
  for(const v of waypoints)at[v.track].push(v.x);
  for(let i=1;i<waypoints.length;i++){
    const a=waypoints[i-1],b=waypoints[i];
    if(a.track===0||b.track===0)at[0].push(a.x,b.x);
  }
  return [1,2,0].filter(track=>at[track].length).map(track=>({
    track,start:Math.min(...at[track]),end:Math.max(...at[track]),
  }));
}

const holdReasons={
  1542:'Sheet1 row 32 names the eastern 3D1 PL1 endpoint. The traced east-end pocket pattern returns via PF2; its full reversal for this PL1 mission needs confirmation.',
  1575:'Sheet1 row 65 names the 3E3 front crossover for a 3E3 PL1 endpoint. The corresponding point-annotated row 50 instead names P11/P10 at 3E2.',
};
export function loop(id,westId,eastId) {
  const [from,,wp]=west[westId], [to,toTrack,ep]=east[eastId];
  const westPoints=wp.map(pid),eastPoints=ep.map(pid),points=[...westPoints,...eastPoints];
  const signal=westSignalStops[id];
  const westPath=westernTurnback(westId,signal?.location);
  // The confirmed PF1 loops pass their PF2 platform before returning via the rear crossover.
  const arrival=[1558,1560].includes(id)?[station('3A2',2),...westPath.arrive]:
    [1557,1559,1586,1590,1611,1617,1618].includes(id)?[station(from,2),...westPath.arrive]:westPath.arrive;
  const waypoints=[...westPath.depart,...easternTurnback(eastId),...arrival];
  const fromTrack=westPath.depart[0].track;
  const record=MISSIONS.find(m=>m.id===id);
  const heading=record?.description.match(/^(3[A-Z][0-9]) (P[LF][12]) TO (3[A-Z][0-9]) (P[LF][12])\b/i);
  const worked=[1536,1537,1539,1543,1544,1573,1589].includes(id);
  const clarification=missionClarifications[id];
  const label=clarification?.label ?? (worked||!heading ? from+' PF'+fromTrack+' ↔ '+to+' PF'+toTrack :
    heading[1].toUpperCase()+' '+heading[2].toUpperCase()+' ↔ '+heading[3].toUpperCase()+' '+heading[4].toUpperCase());
  const animationReason=holdReasons[id];
  const geometrySources=clarification?[clarification.source]:[westEvidence[westId],eastEvidence[eastId]];
  if(signal)geometrySources.push(signal.source);
  return {id:'did-'+id,mission:id,label,kind:'loop',from,to,fromTrack,toTrack,westPoints,eastPoints,points,
    detail:westId==='D1P'?'3D1 PF2 → P08 → P09 → pocket reversal → P09 → P07 → 3D1 PF1 · '+to+' via '+eastPoints.join(' → '):from+' via '+westPoints.join(' → ')+' · '+to+' via '+eastPoints.join(' → '),
    ...(animationReason?{animation:'schematic',animationReason}:{animation:'verified',waypoints}),
    spans:footprint(waypoints),row:record?.row,
    geometrySources,
  };
}
export const loops=new Map(specs.map(s=>[s[0],loop(...s)]));
export function shuttle(from,to,track) {
  const start=station(from,track),end=station(to,track);
  const waypoints=[start,...dwell(end),...dwell(start)];
  return {id:'sh-'+from+'-'+to+'-'+track,mission:null,from,to,fromTrack:track,toTrack:track,kind:'shuttle',
    label:from+' ↔ '+to+' · Track '+track,detail:'Reverse at both ends on Track '+track+'. No crossover is used.',
    points:[],westPoints:[],eastPoints:[],animation:'verified',waypoints,spans:footprint(waypoints),
  };
}
