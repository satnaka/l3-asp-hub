import {Building2, CircleDot, Shield, Zap} from 'lucide-react';
import {AREAS, POINTS, STATIONS} from '../domain/network.js';
import {getEditableTrackBlocks} from '../domain/simulatorEngine.js';

const targets = [
  ...POINTS.map(point => ({
    id:'point-'+point.id, label:point.id, group:'Points', icon:CircleDot,
    keywords:['point '+point.number, 'P'+point.number, point.station],
    preview:{type:'point', id:point.id, station:point.station, source:'command'},
  })),
  ...['ra','tp'].flatMap(type => AREAS[type].map(area => ({
    id:type+'-'+area.id, label:type.toUpperCase()+area.id, group:type.toUpperCase()+' Keys',
    icon:type==='ra'?Shield:Zap, keywords:[type+' '+area.id,type+String(area.id).padStart(2,'0')],
    preview:{type, id:area.id, source:'command'},
  }))),
  ...STATIONS.flatMap(station => [1,2].map(track => ({
    id:'platform-'+station+'-'+track, label:station+' PF'+track, group:'Station Platforms', icon:Building2,
    keywords:['platform '+track,'track '+track,'T'+track,'P'+track,'PF '+track],
    preview:{type:'platform', station, track, source:'command'},
  }))),
];

export const commandPreviews = new Map(targets.map(target => [target.id, target.preview]));

export function railwayConditionActions(scenario, onSelect) {
  const blocks = getEditableTrackBlocks(scenario);
  return targets.map(({preview, ...item}) => {
    const {type, id, station, track} = preview;
    let description;
    if (type === 'point') {
      description = (scenario.failedPoints.includes(id)?'Clear failure':'Mark point failed')+' at '+station;
    } else if (type === 'platform') {
      const blocked = blocks.some(block => block.station===station && block.track===track);
      description = (blocked?'Reopen ':'Block ')+station+' Platform '+track;
    } else {
      description = (scenario[type].includes(id)?'Deactivate ':'Activate ')+item.label;
    }
    return {...item, description, onSelect:()=>onSelect(preview)};
  });
}
