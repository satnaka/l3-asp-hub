import { useState } from 'react';
import { ArrowLeftRight, ChevronRight, Route, X } from 'lucide-react';
import { Dialog } from '../Dialog';
import { MISSIONS } from '../domain/catalog';
import { STATIONS } from '../domain/network';
import { ActionButton } from './ProUI';

function ShuttleForm({onAdd, onCancel}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [track, setTrack] = useState(1);
  const valid = from && to && from !== to;

  return <form className="dialog-body si-movement-form" onSubmit={event => {
    event.preventDefault();
    if (valid) onAdd({ kind: 'shuttle', from, to, track });
  }}>
    <p>A shuttle reverses at each endpoint on the selected track.</p>
    <div className="si-station-fields">
      <label className="form-field">From Station
        <select value={from} required onChange={event => setFrom(event.target.value)}>
          <option value="">Choose Station</option>
          {STATIONS.map(station => <option key={station}>{station}</option>)}
        </select>
      </label>
      <label className="form-field">To Station
        <select value={to} required onChange={event => setTo(event.target.value)}>
          <option value="">Choose Station</option>
          {STATIONS.map(station => <option key={station}>{station}</option>)}
        </select>
      </label>
    </div>
    <label className="form-field">Shuttle Track
      <select value={track} onChange={event => setTrack(Number(event.target.value))}>
        <option value={1}>Track 1</option><option value={2}>Track 2</option>
      </select>
    </label>
    {from && from === to && <p role="status">Choose two different stations.</p>}
    <div className="form-actions">
      <ActionButton variant="outline" type="button" onClick={onCancel}>Cancel</ActionButton>
      <ActionButton type="submit" disabled={!valid}><ArrowLeftRight size={14} aria-hidden/>Add Shuttle Train</ActionButton>
    </div>
  </form>;
}

function MissionForm({onAdd, onCancel}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const words = query.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const matches = MISSIONS.filter(mission => {
    const text = ['DID', mission.id, mission.type, mission.description, mission.notes].join(' ').toUpperCase();
    return words.every(word => text.includes(word));
  });
  const mission = matches.find(item => String(item.id) === selected) || (matches.length === 1 ? matches[0] : null);

  return <form className="dialog-body si-movement-form" onSubmit={event => {
    event.preventDefault();
    if (mission) onAdd({ kind: 'mission', mission: mission.id });
  }}>
    <label className="form-field">Search Missions
      <input type="search" placeholder="DID, station or crossover" value={query}
        onChange={event => { setQuery(event.target.value); setSelected(''); }}/>
    </label>
    <label className="form-field">Mission DID
      <select value={mission?.id ?? ''} disabled={!matches.length} onChange={event => setSelected(event.target.value)}>
        <option value="">{matches.length ? 'Choose a Mission' : 'No Matching Missions'}</option>
        {matches.map(item => <option key={item.id} value={item.id}>DID {item.id} · {item.type} · {item.description}</option>)}
      </select>
    </label>
    <small className="si-mission-count" role="status">{matches.length} {matches.length === 1 ? 'mission' : 'missions'} in the register{words.length ? ' match your search' : ''}.</small>
    {mission && <div className="si-mission-source">
      <strong>DID {mission.id} · {mission.type}</strong>
      <p>{mission.description}</p>
      {mission.notes && <p>{mission.notes}</p>}
      <small>Mission workbook · Sheet1 row {mission.row}</small>
    </div>}
    <div className="form-actions">
      <ActionButton variant="outline" type="button" onClick={onCancel}>Cancel</ActionButton>
      <ActionButton type="submit" disabled={!mission}><Route size={14} aria-hidden/>Show Mission</ActionButton>
    </div>
  </form>;
}

export function MovementControls({movements, onAddMovement, onRemoveMovement, includeSuggested, onIncludeSuggestedChange, onShowCanvas}) {
  const [mode, setMode] = useState(null);
  const hidden = movements.filter(item => !item.service).length;
  const close = () => setMode(null);

  function add(spec) {
    const entry = onAddMovement(spec);
    if (!entry?.service) {
      setMode('selected');
      return;
    }
    close();
    if (window.matchMedia('(max-width: 1023px)').matches) onShowCanvas();
  }

  return <section className="si-movements" aria-label="Train Movements">
    <div className="si-intro-line">
      <h3>Train Movements</h3>
      {movements.length > 0 && <ActionButton type="button" variant="ghost" size="sm" className="si-selected-count"
        aria-label={'Manage Selected Movements (' + movements.length + ')'} onClick={() => setMode('selected')}>
        {movements.length} selected{hidden ? ' · ' + hidden + ' hidden' : ''}<ChevronRight size={12} aria-hidden/>
      </ActionButton>}
    </div>
    <div className="si-movement-actions">
      <ActionButton variant="outline" size="sm" onClick={() => setMode('shuttle')}><ArrowLeftRight size={14} aria-hidden/>Add Shuttle Train</ActionButton>
      <ActionButton variant="outline" size="sm" onClick={() => setMode('mission')}><Route size={14} aria-hidden/>Mission DID</ActionButton>
    </div>
    {movements.length > 0 && <label className="si-include">
      <input type="checkbox" checked={includeSuggested} onChange={event => onIncludeSuggestedChange(event.target.checked)}/>
      Include Suggested Trains
    </label>}
    {mode && <Dialog title={{shuttle:'Add Shuttle Train',mission:'Mission DID',selected:'Selected Movements'}[mode]}
      eyebrow="Movement Preview" close={close}>
      {mode === 'shuttle' && <ShuttleForm onAdd={add} onCancel={close}/>}
      {mode === 'mission' && <MissionForm onAdd={add} onCancel={close}/>}
      {mode === 'selected' && <div className="dialog-body si-movement-list">
        <p>Each movement is previewed individually. Shared-track clearance requires separate review.</p>
        {movements.length ? <ul>{movements.map(item => <li key={item.key}>
          <div><strong>{item.title}</strong><p>{item.service ? 'Shown on the diagram' : item.reason}</p></div>
          <ActionButton variant="ghost" size="icon" className="icon-btn" aria-label={'Remove ' + item.title}
            onClick={() => onRemoveMovement(item.key)}><X size={15} aria-hidden/></ActionButton>
        </li>)}</ul> : <p>No movements selected.</p>}
        <div className="form-actions"><ActionButton onClick={close}>Done</ActionButton></div>
      </div>}
    </Dialog>}
  </section>;
}
