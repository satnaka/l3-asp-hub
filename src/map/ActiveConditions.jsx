import React from 'react';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ListFilter } from 'lucide-react';
import { ActionButton } from '../components/ProUI';
import { ResearchContextTray } from '../components/beui/premium/research-sources/research-context-tray';
import { getEditableTrackBlocks } from '../domain/simulatorEngine';
import './active-conditions.css';

export function ActiveConditions({scenario, onChange, readOnly, returnFocus}) {
  const selected = [
    ...scenario.failedPoints.map(id => ({family:'failedPoints', id, title:id, value:id})),
    ...scenario.ra.map(key => ({family:'ra', id:'RA'+key, title:'RA'+key, value:key})),
    ...scenario.tp.map(key => ({family:'tp', id:'TP'+key, title:'TP'+key, value:key})),
    ...getEditableTrackBlocks(scenario).map(({station,track}) => ({
      family:'blockedTracks', id:station+'-'+track, title:station+' PF'+track, station, track,
    })),
  ];
  if (!selected.length) return null;

  return <Popover className="l3-condition-control">{({close}) => {
    function remove(id) {
      const item = selected.find(condition => condition.id === id);
      if (!item || readOnly) return;
      onChange(current => item.family === 'blockedTracks'
        ? {...current, blockedTracks:getEditableTrackBlocks(current).filter(block => block.station !== item.station || block.track !== item.track)}
        : {...current, [item.family]:current[item.family].filter(value => value !== item.value)});
      if (selected.length === 1) close(returnFocus.current);
    }
    function clear() {
      if (readOnly) return;
      onChange(current => ({...current, failedPoints:[], ra:[], tp:[], blockedTracks:[]}));
      close(returnFocus.current);
    }
    return <>
      <PopoverButton as={ActionButton} variant="ghost" size="sm" className="l3-condition-toggle"
        aria-label={'Active conditions, '+selected.length+' selected'}>
        <ListFilter size={14} aria-hidden/><span className="l3-condition-toggle-label">Active conditions</span>
        <span className="l3-condition-count" aria-hidden>{selected.length}</span>
      </PopoverButton>
      <PopoverPanel role="group" aria-label="Active conditions" className="l3-condition-panel">
        <ResearchContextTray selected={selected} onRemove={remove} onClear={clear} disabled={readOnly}/>
      </PopoverPanel>
    </>;
  }}</Popover>;
}
