import { Fragment, useId, useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import {
  autoUpdate, flip, FloatingPortal, offset, safePolygon, shift, size,
  useClick, useDelayGroup, useDismiss, useFloating, useFocus, useHover, useInteractions, useRole,
} from '@floating-ui/react';
import { BadgeCheck, ChevronRight, Copy, Ellipsis, FilePenLine, Pencil, Plus, Trash2 } from 'lucide-react';
import { ActionButton } from '../components/ProUI';
import { ScenarioActionButton } from '../components/ScenarioActionButton';
import { AlternativeTriggerMenu } from '../components/AlternativeTriggerMenu';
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

function MovementDetails({ missions, shuttles }) {
  return <dl className="sm-detail-group">
    {missions.length > 0 && <><dt>Mission IDs</dt><dd>{missions.map(item => item.mission).join(', ')}</dd></>}
    {shuttles.length > 0 && <><dt>Shuttles</dt><dd><ul>{shuttles.map(item =>
      <li key={item.from + '-' + item.to + '-' + item.track}>{item.from} ↔ {item.to} · Track {item.track}</li>
    )}</ul></dd></>}
  </dl>;
}

function SummaryTooltip({ className, ariaLabel, details, children }) {
  const [open, setOpen] = useState(false);
  const { refs, context, floatingStyles } = useFloating({
    open, onOpenChange:setOpen, placement:'top-start', whileElementsMounted:autoUpdate,
    middleware:[offset(5), flip({padding:8}), shift({padding:8}), size({
      padding:8,
      apply({availableHeight, elements}) {
        elements.floating.style.setProperty('--sm-tooltip-space', Math.max(0, availableHeight) + 'px');
      },
    })],
  });
  const { delay } = useDelayGroup(context);
  const hover = useHover(context, {mouseOnly:true, delay, handleClose:safePolygon()});
  const focus = useFocus(context);
  const click = useClick(context, {ignoreMouse:true});
  const dismiss = useDismiss(context);
  const role = useRole(context, {role:'tooltip'});
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, click, dismiss, role]);

  function scrollDetails(event) {
    const tip = refs.floating.current;
    if (!tip || tip.scrollHeight <= tip.clientHeight) return;
    const step = {ArrowDown:32, ArrowUp:-32, PageDown:tip.clientHeight, PageUp:-tip.clientHeight}[event.key];
    if (step !== undefined) { event.preventDefault(); tip.scrollTop += step; }
  }
  return <>
    <button ref={refs.setReference} type="button" className={className} aria-label={ariaLabel}
      {...getReferenceProps({onKeyDown:scrollDetails})}>{children}</button>
    {open && <FloatingPortal>
      <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} className="sm-summary-tooltip">
        {details}
      </div>
    </FloatingPortal>}
  </>;
}

function MovementSummary({ missions, shuttles }) {
  const counts = [];
  if (missions.length) counts.push(`${missions.length} mission${missions.length === 1 ? '' : 's'}`);
  if (shuttles.length) counts.push(`${shuttles.length} shuttle${shuttles.length === 1 ? '' : 's'}`);
  return <SummaryTooltip className="sm-movement-hint" details={<MovementDetails missions={missions} shuttles={shuttles}/>}>
    {counts.join(' · ')}
  </SummaryTooltip>;
}

function AlternativeBadge({ alternatives }) {
  const count = alternatives.length;
  return <SummaryTooltip className="sm-alternatives" ariaLabel={`${count} alternative trigger${count === 1 ? '' : 's'}`}
    details={<dl className="sm-detail-group">{alternatives.map((summary, index) => <Fragment key={summary}>
      <dt>Alternative {index + 1}</dt><dd>{summary}</dd>
    </Fragment>)}</dl>}>
    +{count}
  </SummaryTooltip>;
}

export function ScenarioRecord({ entry, active, dirty, readOnly, canEdit, busy, error,
  onPublishedAction, onLoad, onEdit, onAddTrigger, onManageTrigger, onManageMenuOpenChange, onRename, onDuplicate, onDelete, onApprove }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const { name, scenario } = entry;
  const primary = triggerSummary(scenario);
  const alternatives = (scenario.alternativeTriggers || []).map(triggerSummary);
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
      <td className="sm-trigger"><div className="sm-trigger-controls">
        <span className="sm-trigger-primary" title={primary}>{primary}</span>
        {alternatives.length > 0 && (canEdit
          ? <AlternativeTriggerMenu entry={entry} compact disabled={actionsDisabled} onManage={(group, action) => onManageTrigger(entry, group, action)}
              onMenuOpenChange={onManageMenuOpenChange}/>
          : <AlternativeBadge alternatives={alternatives}/>)}
        {canEdit && <ScenarioActionButton action="add-trigger" variant="ghost" size="sm" className="sm-add-trigger" aria-label={'Add trigger to ' + name}
          disabled={actionsDisabled} onClick={() => onAddTrigger(entry)}><Plus size={13} aria-hidden/>Add trigger</ScenarioActionButton>}
      </div>
      </td>
      <td className="sm-movements">{movements.length ? <MovementSummary missions={missions} shuttles={shuttles} /> : 'None'}</td>
      <td className="sm-edited"><RecordTime value={entry.publishedAt ?? entry.updatedAt} compact /></td>
      {(canEdit || onPublishedAction) && <td className="sm-actions">
        <Menu>
          <MenuButton as={ActionButton} className="sm-more" variant="ghost" size="icon"
            aria-label={'More actions for ' + name} disabled={actionsDisabled}>
            <Ellipsis size={17} aria-hidden />
          </MenuButton>
          <MenuItems className="sm-menu" anchor="bottom end" modal={false} portal>
            {(onPublishedAction ? [[FilePenLine, 'Edit', item=>onPublishedAction('edit',item)], [Trash2, 'Delete', item=>onPublishedAction('delete',item)]] : [[FilePenLine, 'Edit', onEdit], [Pencil, 'Rename', onRename],
              [Copy, 'Duplicate', onDuplicate], [BadgeCheck, 'Approve and publish', onApprove], [Trash2, 'Delete', onDelete]]).map(([Icon, label, action]) =>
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
      <td colSpan={canEdit || onPublishedAction ? 5 : 4}>
        <div className="sm-details-grid" id={detailsId} role="region" aria-label={'Details for ' + name}>
          <dl className="sm-detail-group">
            <dt>Primary trigger</dt><dd>{primary}</dd>
            {alternatives.length > 0 && <><dt>Alternative triggers</dt><dd>
              <ul>{alternatives.map(summary => <li key={summary}>{summary}</li>)}</ul>
            </dd></>}
          </dl>
          {movements.length > 0 && <MovementDetails missions={missions} shuttles={shuttles}/>}
          <dl className="sm-detail-group">
            {entry.publishedAt && <><dt>Approved by</dt><dd>{entry.approvedBy}</dd><dt>Published</dt><dd><RecordTime value={entry.publishedAt}/></dd></>}
            <dt>Created</dt><dd><RecordTime value={entry.createdAt} /></dd>
            <dt>Last edited</dt><dd><RecordTime value={entry.updatedAt} /></dd>
          </dl>
          {entry.description && <dl className="sm-detail-group sm-notes"><dt>Notes</dt><dd>{entry.description}</dd></dl>}
        </div>
      </td>
    </tr>}
  </>;
}
