// X positions are schematic coordinates read from RA and TP KEY AREAS.pdf p. 1.
// They describe the order and overlap of features, never physical stopping distances.
export const STATIONS = [
  '3A1','3A2','3B1','3B2','3C2','3D3','3D1','3D2','3E1','3E2','3E3',
  '3E4','3E5','3E6','3F1','3F2','3G1','3G2','3H1','3J1','3J2','3K1',
];
const centers = [102,176,248,321,394,468,594,658,730,822,879,968,1041,1114,1165,1240,1408,1480,1549,1632,1727,1815];
export function stationX(station, track) {
  if (track === 1) {
    const lower = {'3F1':1181,'3J1':1649,'3K1':1800};
    if (lower[station]) return lower[station];
  }
  return centers[STATIONS.indexOf(station)];
}
const raBounds = [[12,144],[144,214],[214,279],[279,342],[294,411],[369,488],[439,574],[493,747],[703,896],[852,1058],[1010,1257],[1212,1269],[1265,1512],[1509,1566],[1525,1694],[1687,1759],[1701,1882]];
const tpEdges = [13,144,214,279,297,369,439,493,703,852,1010,1212,1269,1509,1525,1686,1759,1882];
const tpBounds = tpEdges.slice(1).map((end,i)=>[tpEdges[i],end]);
const definitions = [
  ['3A1',[[1,1,85],[2,2,71],[3,1,118],[4,2,130]]],
  ['3B2',[[5,1,360],[6,2,345]]],
  ['3D1',[[7,1,592],[8,2,592],[9,0,545]]],
  ['3E2',[[10,2,781],[11,1,796]]],['3E3',[[12,2,904],[13,1,917]]],
  ['3F1',[[14,2,1141],[15,1,1155],[16,2,1190],[17,1,1205]]],
  ['3G1',[[18,2,1372],[23,1,1360]]],['3F2',[[19,1,1273],[21,1,1334]]],
  ['3J1',[[20,2,1606],[22,2,1663],[25,1,1619],[27,1,1677]]],
  ['3K1',[[24,2,1789],[26,2,1839],[29,1,1777],[31,1,1828]]],
];
function keysAt(x,bounds) {
  return bounds.flatMap(([a,b],i)=>a<=x&&x<=b?[i+1]:[]);
}
export const POINTS=definitions.flatMap(([station,raw])=>raw.map(([number,track,x])=>({
  id:'P'+String(number).padStart(2,'0'),number,station,track,x,ra:keysAt(x,raBounds),tp:keysAt(x,tpBounds)
}))).sort((a,b)=>a.number-b.number);
function areas(bounds) {
  return bounds.map(([start,end],i)=>({
    id:i+1,start,end,
    stations:STATIONS.filter(s=>[1,2].some(t=>start<=stationX(s,t)&&stationX(s,t)<=end)),
    points:POINTS.filter(p=>p.x>=start&&p.x<=end).map(p=>p.id)
  }));
}
export const AREAS={ra:areas(raBounds),tp:areas(tpBounds)};
export const pointById=Object.fromEntries(POINTS.map(p=>[p.id,p]));
