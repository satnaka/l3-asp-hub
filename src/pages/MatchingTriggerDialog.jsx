import {useState} from 'react';
import {Dialog} from '../Dialog';
import {ActionButton} from '../components/ProUI';
import {normaliseMovements} from '../domain/manualMovements.js';
import {conditionKey, triggerSummary} from '../domain/scenarioTriggers.js';
import {matchedAspTrigger} from '../domain/unpublishedSuggestions.js';

export function MatchingTriggerDialog({matches, trigger, busy, onSave, onCreate, onCancel}) {
  const [initialId] = useState(() => matches.length === 1 ? matches[0].id : null);
  const [chosenId, setChosenId] = useState('');
  const targetId = chosenId || (matches.length === 1 ? initialId : null);
  const target = matches.find(entry => entry.id === targetId);
  const existing = matchedAspTrigger(target, trigger);
  const movements = normaliseMovements(matches[0]?.scenario.movements);
  const missionIds = movements.filter(spec => spec.kind === 'mission').map(spec => spec.mission);
  const shuttles = movements.filter(spec => spec.kind === 'shuttle');
  let action = 'Save trigger';
  if (existing) action = 'View ASP';
  else if (target?.publishedAt) action = 'Continue to TAN';

  return <Dialog title="Save alternative trigger" eyebrow={null} close={onCancel} busy={busy}>
    <form className="dialog-body fields" onSubmit={event => {
      event.preventDefault();
      if (target && !busy && conditionKey(trigger)) onSave(target);
    }}>
      {matches.length === 0 ? <p role="status">The library no longer has an ASP with these movements.</p> :
        matches.length === 1 && target ? <p><strong>{target.name}</strong> already uses these train movements.</p> :
          <label className="form-field">Matching ASP
            <select required className="rounded-lg border border-border bg-card px-3 py-2 text-foreground"
              value={target?.id || ''} disabled={busy} onChange={event => setChosenId(event.target.value)}>
              <option value="" disabled>Choose an ASP</option>
              {matches.map(entry => <option value={entry.id} key={entry.id}>
                {entry.name} · {entry.publishedAt ? 'Published' : 'Unpublished'}
              </option>)}
            </select>
          </label>}
      {movements.length > 0 && <div className="form-field">
        <span>Matching movements</span>
        <div className="subcopy">
          {missionIds.length > 0 && <p>Mission {missionIds.length === 1 ? 'ID' : 'IDs'} {missionIds.join(', ')}</p>}
          {shuttles.map(spec => <p key={spec.from + spec.to + spec.track}>
            Shuttle {spec.from} ↔ {spec.to} · Track {spec.track}
          </p>)}
        </div>
      </div>}
      <div className="form-field"><span>Selected conditions</span><span className="subcopy">{triggerSummary(trigger)}</span></div>
      {existing && <p role="status">These conditions already match {target.name} through {existing.kind === 'primary'
        ? 'its primary trigger' : 'alternative trigger ' + existing.index}.</p>}
      <div className="form-actions flex-wrap">
        <ActionButton type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</ActionButton>
        <ActionButton type="button" variant="outline" disabled={busy} onClick={onCreate}>Save as new scenario</ActionButton>
        <ActionButton type="submit" disabled={!target || busy || !conditionKey(trigger)}>{action}</ActionButton>
      </div>
    </form>
  </Dialog>;
}
