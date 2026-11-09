import { useCallback, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronRight, Route, X } from 'lucide-react';
import { Dialog } from '../Dialog';
import { STATIONS } from '../domain/network';
import { ActionButton } from './ProUI';
import { ShuttlePanel } from './ShuttlePanel';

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

export function MovementControls({movements, onAddMovement, onRemoveMovement, includeSuggested, onIncludeSuggestedChange, onShowCanvas, onBrowseMissions, readOnly = false}) {
  const [mode, setMode] = useState(null);
  // Entering view mode closes this editor rather than reviving it on the next Edit.
  if (readOnly && mode === 'shuttle') setMode(null);
  const shuttleTrigger = useRef(null);
  const hidden = movements.filter(item => !item.service).length;
  const close = useCallback(() => setMode(null), []);

  function openShuttle() {
    if (readOnly) return;
    setMode('shuttle');
    if (window.matchMedia('(max-width:1023px)').matches) onShowCanvas();
  }

  function add(spec) {
    if (readOnly) return;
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
        aria-label={(readOnly?'View':'Manage')+' Selected Movements (' + movements.length + ')'} onClick={() => setMode('selected')}>
        {movements.length} selected{hidden ? ' · ' + hidden + ' hidden' : ''}<ChevronRight size={12} aria-hidden/>
      </ActionButton>}
    </div>
    <div className="si-movement-actions">
      <ActionButton ref={shuttleTrigger} variant="outline" size="sm" disabled={readOnly} aria-haspopup="dialog" aria-expanded={mode==='shuttle'&&!readOnly} onClick={openShuttle}><ArrowLeftRight size={14} aria-hidden/>Add Shuttle Train</ActionButton>
      <ActionButton variant="outline" size="sm" data-open-missions disabled={readOnly} onClick={() => {if(!readOnly)onBrowseMissions();}}><Route size={14} aria-hidden/>Mission ID</ActionButton>
    </div>
    {movements.length > 0 && <label className="si-include">
      <input type="checkbox" checked={includeSuggested} disabled={readOnly} onChange={event => {if(!readOnly)onIncludeSuggestedChange(event.target.checked);}}/>
      Include Suggested Trains
    </label>}
    <ShuttlePanel open={mode==='shuttle'&&!readOnly} triggerRef={shuttleTrigger} onClose={close}>
      <ShuttleForm onAdd={add} onCancel={close}/>
    </ShuttlePanel>
    {mode === 'selected' && <Dialog title="Selected Movements" eyebrow="Movement Preview" close={close}>
      <div className="dialog-body si-movement-list">
        <p>Each movement is previewed individually. Shared-track clearance requires separate review.</p>
        {movements.length ? <ul>{movements.map(item => <li key={item.key}>
          <div><strong>{item.title}</strong><p>{item.service ? 'Shown on the diagram' : item.reason}</p></div>
          <ActionButton variant="ghost" size="icon" className="icon-btn" aria-label={'Remove ' + item.title}
            disabled={readOnly} onClick={() => {if(!readOnly)onRemoveMovement(item.key);}}><X size={15} aria-hidden/></ActionButton>
        </li>)}</ul> : <p>No movements selected.</p>}
        <div className="form-actions"><ActionButton onClick={close}>Done</ActionButton></div>
      </div>
    </Dialog>}
  </section>;
}
