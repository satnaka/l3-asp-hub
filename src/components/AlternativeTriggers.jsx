import React, { useId, useRef, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { AREAS, POINTS, STATIONS } from '../domain/network.js';
import { conditionKey, normalizeAlternativeTriggers, triggerSummary } from '../domain/scenarioTriggers.js';
import { ActionButton } from './ProUI';
import './AlternativeTriggers.css';

const fields = [
  { key: 'failedPoints', name: 'Failed point', values: POINTS.map(point => point.id), label: value => value },
  { key: 'ra', name: 'RA key', values: AREAS.ra.map(area => area.id), label: value => 'RA' + value },
  { key: 'tp', name: 'TP key', values: AREAS.tp.map(area => area.id), label: value => 'TP' + value },
  { key: 'blockedTracks', name: 'Blocked platform',
    values: STATIONS.flatMap(station => [1, 2].map(track => ({ station, track }))),
    label: value => value.station + ' PF' + value.track },
];

const emptyTrigger = () => ({ failedPoints: [], ra: [], tp: [], blockedTracks: [] });

function TriggerEditor({ initial, index, primary, alternatives, disabled, onApply, onCancel }) {
  const [draft, setDraft] = useState(() => ({ ...emptyTrigger(), ...initial }));
  const [fieldKey, setFieldKey] = useState(() => fields.find(field => initial?.[field.key]?.length)?.key ?? 'failedPoints');
  const field = fields.find(item => item.key === fieldKey);
  const selected = new Set(draft[field.key].map(field.label));
  const key = conditionKey(draft);
  const duplicate = key && (key === conditionKey(primary) || alternatives.some((item, i) => i !== index && conditionKey(item) === key));

  function addCondition(label) {
    const condition = field.values.find(value => field.label(value) === label);
    if (condition === undefined || selected.has(label)) return;
    setDraft(current => ({ ...current, [field.key]: [...current[field.key], condition] }));
  }

  function removeCondition(group, label) {
    setDraft(current => ({ ...current, [group.key]: current[group.key].filter(value => group.label(value) !== label) }));
  }

  return <fieldset className="scenario-trigger-editor" disabled={disabled}>
    <legend>{index === alternatives.length ? 'New Alternative Trigger' : 'Edit Alternative ' + (index + 1)}</legend>
    <div className="scenario-trigger-fields">
      <label>Condition type
        <select autoFocus value={fieldKey} onChange={event => setFieldKey(event.target.value)}>
          {fields.map(item => <option value={item.key} key={item.key}>{item.name}</option>)}
        </select>
      </label>
      <label>Add condition
        <select value="" onChange={event => addCondition(event.target.value)}>
          <option value="" disabled>Choose a condition</option>
          {field.values.map(value => {
            const label = field.label(value);
            return <option key={label} value={label} disabled={selected.has(label)}>{label}</option>;
          })}
        </select>
      </label>
    </div>
    {key && <ul className="scenario-trigger-chips" aria-label="Conditions in this trigger">
      {fields.flatMap(group => draft[group.key].map(value => {
        const label = group.label(value);
        return <li key={group.key + label}>
          <ActionButton type="button" variant="ghost" size="sm" aria-label={'Remove condition ' + label}
            onClick={() => removeCondition(group, label)}>{label}<X size={12} aria-hidden/></ActionButton>
        </li>;
      }))}
    </ul>}
    {duplicate && <p className="scenario-trigger-error" role="status">These conditions already match another trigger.</p>}
    <div className="scenario-trigger-actions">
      <ActionButton type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel Trigger</ActionButton>
      <ActionButton type="button" variant="outline" size="sm" disabled={!key || duplicate}
        onClick={() => onApply(draft)}><Check size={14} aria-hidden/>Apply Trigger</ActionButton>
    </div>
  </fieldset>;
}

export function AlternativeTriggers({ scenario, value = [], onChange, onEditingChange, disabled = false }) {
  const headingId = useId();
  const [editingIndex, setEditingIndex] = useState(null);
  const editing = editingIndex !== null;
  const returnFocus = useRef(null);
  const addButton = useRef(null);

  function openEditor(index, button) {
    returnFocus.current = button;
    setEditingIndex(index);
    onEditingChange?.(true);
  }

  function closeEditor() {
    setEditingIndex(null);
    onEditingChange?.(false);
    requestAnimationFrame(() => {
      const button = returnFocus.current;
      (button?.isConnected ? button : addButton.current)?.focus();
    });
  }

  function apply(draft) {
    const next = value.slice();
    next[editingIndex] = draft;
    onChange(normalizeAlternativeTriggers(next, scenario));
    closeEditor();
  }

  const editor = editing && <TriggerEditor initial={value[editingIndex]} index={editingIndex}
    primary={scenario} alternatives={value} disabled={disabled} onApply={apply} onCancel={closeEditor}/>;

  return <section className="scenario-triggers" aria-labelledby={headingId}>
    <h3 id={headingId}>Scenario Triggers</h3>
    <p className="scenario-trigger-help">Any one trigger can suggest these movements. All conditions in that trigger must match.</p>
    <div className="scenario-trigger-row">
      <div className="scenario-trigger-summary"><span>Primary trigger</span><strong>{triggerSummary(scenario)}</strong></div>
    </div>
    {value.map((trigger, i) => <div className="scenario-trigger-alternative" key={conditionKey(trigger)}>
      {editingIndex === i ? editor : <div className="scenario-trigger-row">
        <div className="scenario-trigger-summary"><span>Alternative {i + 1}</span><strong>{triggerSummary(trigger)}</strong></div>
        <div className="scenario-trigger-tools">
          <ActionButton type="button" variant="ghost" size="icon" disabled={editing || disabled}
            aria-label={'Edit alternative trigger ' + (i + 1)} onClick={event => openEditor(i, event.currentTarget)}>
            <Pencil size={14} aria-hidden/>
          </ActionButton>
          <ActionButton type="button" variant="ghost" size="icon" disabled={editing || disabled}
            aria-label={'Remove alternative trigger ' + (i + 1)} onClick={() => {
              onChange(value.filter((_, index) => index !== i));
              addButton.current?.focus();
            }}><Trash2 size={14} aria-hidden/></ActionButton>
        </div>
      </div>}
    </div>)}
    {editingIndex === value.length && editor}
    <ActionButton ref={addButton} type="button" variant="ghost" size="sm" className="scenario-trigger-add"
      disabled={editing || disabled} onClick={event => openEditor(value.length, event.currentTarget)}>
      <Plus size={14} aria-hidden/>Add Alternative Trigger
    </ActionButton>
  </section>;
}
