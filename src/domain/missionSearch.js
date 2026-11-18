import {MISSIONS} from './catalog.js';
import {missionDescription} from './missionClarifications.js';

// Search the displayed, clarified movement, not superseded workbook wording.
const normalize=value=>String(value??'').toUpperCase()
  .replace(/\bDID\s*(?=\d)/g,'DID ')
  .replace(/\b(?:PL|PF|TRACK)\s*([12])\b/g,'PF$1')
  .replace(/[↔→>·]/g,' ').trim();
const index=MISSIONS.map(record=>{
  const displayed=missionDescription(record).toUpperCase();
  // Read only the two named endpoints, never stations in crossover notes.
  const [departure,arrival]=displayed.split(/\s*(?:\bTO\b|↔|→|>| - )\s*/);
  const description=normalize(displayed);
  return {record,origin:departure.match(/^(3[A-Z]\d)\b/)?.[1],
    destination:arrival?.match(/^(3[A-Z]\d)\b/)?.[1],
    text:normalize(['DID',record.id,record.type,description,record.notes].join(' '))};
});

export function searchMissions(query,scope='start',{from='',to=''}={}) {
  const idText=String(query??'').trim().match(/^(?:(?:MISSION\s+ID|DID|ID)\s*)?(\d+)$/i)?.[1];
  const words=normalize(idText??query).split(/\s+/).filter(word=>word&&!['FROM','TO'].includes(word));
  const station=/^3[A-Z]\d?$/.test(words[0]??'')?words[0]:null;
  const startsAt=entry=>Boolean(station&&entry.origin?.startsWith(station));
  const matches=index.filter(entry=>(!from||entry.origin===from)&&(!to||entry.destination===to)&&
    (!station||scope==='anywhere'||startsAt(entry))&&
    words.every(word=>entry.text.includes(word)));
  // Even a broader search keeps the requested departure station at the top.
  if(station)matches.sort((a,b)=>Number(startsAt(b))-Number(startsAt(a)));
  const records=matches.map(entry=>entry.record);
  const exactId=idText===undefined?null:records.find(record=>String(record.id)===idText)?.id??null;
  return {station,matches:records,exactId};
}
