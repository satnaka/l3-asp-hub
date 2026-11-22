import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight, ChevronRight, Pencil, Route, X } from 'lucide-react';
import { Dialog } from '../Dialog';
import { STATIONS } from '../domain/network';
import { shuttleSelections } from '../domain/manualMovements';
import { ActionButton } from './ProUI';
import { ShuttlePanel } from './ShuttlePanel';
import { Checkbox } from './beui/motion/checkbox';
import { EASE_OUT } from './beui/lib/ease';

function ShuttleForm({onAdd, onCancel, initial}) {
  const [from, setFrom] = useState(initial?.from || '');
  const [to, setTo] = useState(initial?.to || '');
  const [track, setTrack] = useState(initial?.track || 1);
  const selections = shuttleSelections(from, to, track);
  const valid = selections.length > 0;

  return <form className="dialog-body si-movement-form" onSubmit={event => {
    event.preventDefault();
    if (valid) onAdd(selections);
  }}>
    <p>{track === 'both' ? 'Add one shuttle on each track. Each reverses at the chosen stations on its own track.' : 'A shuttle reverses at each endpoint on the selected track.'}</p>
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
      <select value={track} onChange={event => setTrack(event.target.value === 'both' ? 'both' : Number(event.target.value))}>
        <option value={1}>Track 1</option><option value={2}>Track 2</option><option value="both">Both Tracks</option>
      </select>
    </label>
    {from && from === to && <p role="status">Choose two different stations.</p>}
    <div className="form-actions">
      <ActionButton variant="outline" type="button" onClick={onCancel}>Cancel</ActionButton>
      <ActionButton type="submit" disabled={!valid}><ArrowLeftRight size={14} aria-hidden/>{initial?'Update Shuttle Train':'Add Shuttle Train'}</ActionButton>
    </div>
  </form>;
}

export function MovementControls({movements, onAddMovements, onRemoveMovement, onUpdateMovement, includeSuggested, onIncludeSuggestedChange, onShowCanvas, onBrowseMissions, requestedMovement, onMovementRequestHandled, movementTrigger, panelCollapsed, requestedTab, missionOpen, readOnly = false}) {
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState(null);
  const [editing, setEditing] = useState(null);
  // Entering view mode closes this editor rather than reviving it on the next Edit.
  if (readOnly && mode === 'shuttle') setMode(null);
  const shuttleTrigger = useRef(null);
  const hidden = movements.filter(item => !item.service).length;
  const close = useCallback(() => {setMode(null);setEditing(null);}, []);

  function openShuttle() {
    if (readOnly) return;
    setEditing(null);
    setMode('shuttle');
    if (window.matchMedia('(max-width:1023px)').matches) onShowCanvas();
  }

  useEffect(() => {
    close();
  }, [panelCollapsed, requestedTab, close]);

  useEffect(() => {
    if (missionOpen) close();
  }, [missionOpen, close]);

  useEffect(() => {
    if (!requestedMovement) return;
    if (requestedMovement.key === 'shuttle') openShuttle();
    else close();
    onMovementRequestHandled?.();
  }, [requestedMovement]);

  function add(specs) {
    if (readOnly) return;
    const entries = editing ? onUpdateMovement(editing.key, specs) : onAddMovements(specs);
    if (!entries?.length || entries.some(entry => !entry.service)) {
      setMode('selected');
      return;
    }
    close();
    if (window.matchMedia('(max-width: 1023px)').matches) onShowCanvas();
  }

  function edit(item) {
    if (readOnly) return;
    if (item.spec.kind === 'mission') {
      close();onBrowseMissions(item);return;
    }
    setEditing(item);setMode('shuttle');
    if (window.matchMedia('(max-width:1023px)').matches) onShowCanvas();
  }

  return <section className="si-movements" aria-label="Train Movements">
    <div className="si-intro-line">
      <h3>Train Movements</h3>
      {movements.length > 0 && <ActionButton type="button" variant="ghost" size="sm" className="si-selected-count"
        aria-label={(readOnly?'View':'Manage')+' Train Movements (' + movements.length + ')'} onClick={() => setMode('selected')}>
        {movements.length} movements{hidden ? ' · ' + hidden + ' hidden' : ''}<ChevronRight size={12} aria-hidden/>
      </ActionButton>}
    </div>
    <div className="si-movement-actions">
      <ActionButton ref={shuttleTrigger} variant="outline" size="sm" disabled={readOnly} aria-haspopup="dialog" aria-expanded={mode==='shuttle'&&!readOnly} onClick={openShuttle}><ArrowLeftRight size={14} aria-hidden/>Add Shuttle Train</ActionButton>
      <ActionButton variant="outline" size="sm" data-open-missions disabled={readOnly} onClick={() => {if(!readOnly)onBrowseMissions();}}><Route size={14} aria-hidden/>Mission ID</ActionButton>
    </div>
    {onIncludeSuggestedChange && movements.some(item=>!item.suggested) && <Checkbox className="si-include [&>button]:size-3.5 [&>span>span]:text-[11px] [&>span>span]:leading-4"
      checked={includeSuggested} disabled={readOnly} label="Include Suggested Trains"
      onCheckedChange={checked => {if(!readOnly)onIncludeSuggestedChange(checked);}}/>}
    <ShuttlePanel open={mode==='shuttle'&&!readOnly} triggerRef={panelCollapsed ? movementTrigger : shuttleTrigger} onClose={close} title={editing?'Edit Shuttle Train':'Add Shuttle Train'}>
      <ShuttleForm key={editing?.key || 'new'} initial={editing?.spec} onAdd={add} onCancel={close}/>
    </ShuttlePanel>
    {mode === 'selected' && <Dialog title="Train Movements" eyebrow="Movement Preview" close={close}>
      <div className="dialog-body si-movement-list">
        <p>Each movement is previewed individually. Shared-track clearance requires separate review.</p>
        {movements.length ? <ul>{movements.map(item => <motion.li key={item.key}
          initial={reduceMotion ? false : {opacity:0}} animate={{opacity:1}}
          transition={{duration:reduceMotion ? 0 : 0.14,ease:EASE_OUT}}>
          <div><strong>{item.title}</strong><p>{item.service ? 'Shown on the diagram' : item.reason}</p></div>
          <div className="si-movement-item-actions">
            <ActionButton variant="ghost" size="icon" className="icon-btn" aria-label={'Edit ' + item.title}
              disabled={readOnly} onClick={() => edit(item)}><Pencil size={15} aria-hidden/></ActionButton>
            <ActionButton variant="ghost" size="icon" className="icon-btn" aria-label={'Remove ' + item.title}
              disabled={readOnly} onClick={() => {if(!readOnly)onRemoveMovement(item.key);}}><X size={15} aria-hidden/></ActionButton>
          </div>
        </motion.li>)}</ul> : <p>No movements selected.</p>}
        <div className="form-actions"><ActionButton onClick={close}>Done</ActionButton></div>
      </div>
    </Dialog>}
  </section>;
}
