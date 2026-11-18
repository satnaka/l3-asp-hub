import { useId, useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ChevronRight, Copy, Ellipsis, FilePenLine, Pencil, Trash2 } from 'lucide-react';
import { ActionButton } from '../components/ProUI';
import { formatScenarioTime } from '../domain/scenarioLibrary.js';
import { triggerSummary } from '../domain/scenarioTriggers.js';

const shortTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function RecordTime({ value, compact = false }) {
  if (value == null) return 'Not recorded';
  const full = formatScenarioTime(value);
  return <time dateTime={new Date(value).toISOString()} title={full}>
    {compact ? shortTime.format(value) : full}
  </time>;
}

function MovementSummary({ missions, shuttles }) {
  const counts = [];
  if (missions.length) counts.push(`${missions.length} mission${missions.length === 1 ? '' : 's'}`);
  if (shuttles.length) counts.push(`${shuttles.length} shuttle${shuttles.length === 1 ? '' : 's'}`);
  return counts.join(' · ') || 'None';
}

export function ScenarioRecord({ entry, active, dirty, readOnly, canEdit, busy, error,
  onLoad, onEdit, onRename, onDuplicate, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const { name, scenario } = entry;
  const primary = triggerSummary(scenario);
  const alternatives = scenario.alternativeTriggers || [];
  const movements = scenario.movements || [];
  const missions = movements.filter(item => item.kind === 'mission');
  const shuttles = movements.filter(item => item.kind === 'shuttle');
  const actionsDisabled = busy || Boolean(error);

  return <>
    <tr className="sm-row" data-active={active || undefined} data-expanded={expanded || undefined}>
      <th className="sm-name" scope="row">
        <div className="sm-identity">
          <ActionButton className="sm-expand" variant="ghost" size="icon"
            aria-label={`${expanded ? 'Hide' : 'Show'} details for ${name}`} aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined} onClick={() => setExpanded(!expanded)}>
            <ChevronRight size={14} aria-hidden />
          </ActionButton>
          <ActionButton className="sm-open" variant="ghost" size="sm" aria-label={'Open ' + name} title={name}
            disabled={busy} onClick={() => onLoad(entry)}>{name}</ActionButton>
          {active && <span className="sm-state" data-dirty={dirty || undefined}>
            {dirty ? 'Unsaved' : readOnly || !canEdit ? 'Viewing' : 'Editing'}
          </span>}
        </div>
      </th>
      <td className="sm-trigger"><span title={primary}>{primary}</span>
        {alternatives.length > 0 && <small className="sm-alternatives" aria-label={`${alternatives.length} alternative triggers`}>+{alternatives.length}</small>}
      </td>
      <td className="sm-movements"><MovementSummary missions={missions} shuttles={shuttles} /></td>
      <td className="sm-edited"><RecordTime value={entry.updatedAt} compact /></td>
      {canEdit && <td className="sm-actions">
        <Menu>
          <MenuButton as={ActionButton} className="sm-more" variant="ghost" size="icon"
            aria-label={'More actions for ' + name} disabled={actionsDisabled}>
            <Ellipsis size={17} aria-hidden />
          </MenuButton>
          <MenuItems className="sm-menu" anchor="bottom end" modal={false} portal>
            {[[FilePenLine, 'Edit', onEdit], [Pencil, 'Rename', onRename],
              [Copy, 'Duplicate', onDuplicate], [Trash2, 'Delete', onDelete]].map(([Icon, label, action]) =>
              <MenuItem key={label} as="button" type="button" className="sm-menu-item"
                data-destructive={label === 'Delete' || undefined} aria-label={label + ' ' + name}
                disabled={actionsDisabled} onClick={() => action(entry)}>
                <Icon size={15} aria-hidden />{label}
              </MenuItem>)}
          </MenuItems>
        </Menu>
      </td>}
    </tr>
    {expanded && <tr className="sm-details">
      <td colSpan={canEdit ? 5 : 4}>
        <div className="sm-details-grid" id={detailsId} role="region" aria-label={'Details for ' + name}>
          <dl className="sm-detail-group">
            <dt>Primary trigger</dt><dd>{primary}</dd>
            {alternatives.length > 0 && <><dt>Alternative triggers</dt><dd>
              <ul>{alternatives.map(group => {
                const summary = triggerSummary(group);
                return <li key={summary}>{summary}</li>;
              })}</ul>
            </dd></>}
          </dl>
          {(missions.length + shuttles.length > 0) && <dl className="sm-detail-group">
            {missions.length > 0 && <><dt>Mission IDs</dt><dd>{missions.map(item => item.mission).join(', ')}</dd></>}
            {shuttles.length > 0 && <><dt>Shuttles</dt><dd><ul>{shuttles.map(item =>
              <li key={item.from + '-' + item.to + '-' + item.track}>{item.from} ↔ {item.to} · Track {item.track}</li>
            )}</ul></dd></>}
          </dl>}
          <dl className="sm-detail-group">
            <dt>Created</dt><dd><RecordTime value={entry.createdAt} /></dd>
            <dt>Last edited</dt><dd><RecordTime value={entry.updatedAt} /></dd>
          </dl>
          {entry.description && <dl className="sm-detail-group sm-notes"><dt>Notes</dt><dd>{entry.description}</dd></dl>}
        </div>
      </td>
    </tr>}
  </>;
}
