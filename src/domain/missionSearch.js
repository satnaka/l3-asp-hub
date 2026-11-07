import {MISSIONS} from './catalog.js';
import {missionDescription} from './missionClarifications.js';

// Search the displayed, clarified movement, not superseded workbook wording.
const normalize=value=>String(value??'').toUpperCase()
  .replace(/\bDID\s*(?=\d)/g,'DID ')
  .replace(/\b(?:PL|PF|TRACK)\s*([12])\b/g,'PF$1')
  .replace(/[↔→>·]/g,' ').trim();
const index=MISSIONS.map(record=>{
  const description=normalize(missionDescription(record));
  return {record,origin:description.match(/^(3[A-Z]\d)\b/)?.[1],
    text:normalize(['DID',record.id,record.type,description,record.notes].join(' '))};
});

export function searchMissions(query,scope='start') {
  const words=normalize(query).split(/\s+/).filter(word=>word&&!['FROM','TO'].includes(word));
  const station=/^3[A-Z]\d?$/.test(words[0]??'')?words[0]:null;
  const startsAt=entry=>Boolean(station&&entry.origin?.startsWith(station));
  const matches=index.filter(entry=>(!station||scope==='anywhere'||startsAt(entry))&&
    words.every(word=>entry.text.includes(word)));
  // Even a broader search keeps the requested departure station at the top.
  if(station)matches.sort((a,b)=>Number(startsAt(b))-Number(startsAt(a)));
  return {station,matches:matches.map(entry=>entry.record)};
}
