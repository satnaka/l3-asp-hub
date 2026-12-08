import { Children, cloneElement, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, BookOpen, ChevronLeft, ChevronRight, FilePenLine, FilePlus2, GitBranch, PanelLeftClose, PanelLeftOpen, PanelRightOpen, PanelsLeftBottom, Route, Shield, Building2, Zap } from 'lucide-react';
import { ActionButton, Tip } from './ProUI';
import { ScenarioActionButton } from './ScenarioActionButton';
import { getEditableTrackBlocks } from '../domain/simulatorEngine.js';
import './StudioPanels.css';

const RAIL = 48;
const LIMITS = { left: { min: 190, max: 360 }, right: { min: 280, max: 460 } };
const STORAGE = 'line3-studio:panel-layout';
const railTabs = [
  { key: 'failedPoints', label: 'Points', Icon: GitBranch, tone: 'danger' },
  { key: 'ra', label: 'RA', Icon: Shield, tone: 'danger' },
  { key: 'tp', label: 'TP', Icon: Zap, tone: 'warning' },
  { key: 'blockedTracks', label: 'Stations', Icon: Building2, tone: 'primary' },
];

function initialExpandedWidths() {
  const short = window.matchMedia('(max-height: 820px)').matches;
  const defaults = { left: short ? 220 : 230, right: short ? 320 : 330 };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE));
    for (const side of ['left', 'right']) {
      const width = saved?.[side];
      if (Number.isFinite(width) && width >= LIMITS[side].min && width <= LIMITS[side].max) defaults[side] = width;
    }
  } catch { /* Local preferences are optional. */ }
  return defaults;
}

/** Keep dragging in CSS rather than re-rendering the animated diagram per pixel. */
export function StudioPanels({ library, inspector, children, mobilePane, onNew, onManage, onPublished, scenario = {} }) {
  const [layout, setLayout] = useState({ left: RAIL, right: RAIL });
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const [requestedTab, setRequestedTab] = useState(null);
  const [requestedMovement, setRequestedMovement] = useState(null);
  const movementTrigger = useRef(null);
  const host = useRef(null);
  const current = useRef(layout);
  const expanded = useRef(null);
  if (expanded.current === null) expanded.current = initialExpandedWidths();
  const drag = useRef(null);
  const frame = useRef(null);
  const id = useId();
  const bothCollapsed = layout.left === RAIL && layout.right === RAIL;
  const canvas = Children.only(children);
  const conditionCounts = {
    failedPoints: scenario.failedPoints?.length || 0,
    ra: scenario.ra?.length || 0,
    tp: scenario.tp?.length || 0,
    blockedTracks: new Set(getEditableTrackBlocks(scenario).map(block => block.station)).size,
  };
  const conditionLabels = {
    failedPoints: count => `${count} Failed ${count === 1 ? 'Point' : 'Points'}`,
    ra: count => `${count} RA ${count === 1 ? 'Key' : 'Keys'} Activated`,
    tp: count => `${count} TP ${count === 1 ? 'Key' : 'Keys'} Activated`,
    blockedTracks: count => `${count} Unique ${count === 1 ? 'Station' : 'Stations'} Blocked`,
  };

  function paint(next) {
    current.current = next;
    const element = host.current;
    if (!element) return;
    for (const side of ['left', 'right']) {
      element.style.setProperty('--studio-' + side + '-width', next[side] + 'px');
      element.dataset[side + 'Collapsed'] = String(next[side] === RAIL);
    }
  }

  function commit(next) {
    paint(next);
    for (const side of ['left', 'right']) if (next[side] > RAIL) expanded.current[side] = next[side];
    setLayout(next);
    // Remember expanded widths, but always start a new visit with icon rails.
    try { localStorage.setItem(STORAGE, JSON.stringify(expanded.current)); } catch { /* Private browsing can disable storage. */ }
  }

  function fittedWidth(side, width, otherWidth = current.current[side === 'left' ? 'right' : 'left']) {
    if (width < 125) return RAIL;
    const element = host.current;
    const gap = element ? parseFloat(getComputedStyle(element).columnGap) || 0 : 12;
    const available = element ? element.clientWidth - otherWidth - gap * 2 - 320 : LIMITS[side].max;
    return Math.round(Math.max(LIMITS[side].min, Math.min(width, LIMITS[side].max, available)));
  }

  function toggle(side) {
    const width = current.current[side];
    commit({ ...current.current, [side]: width === RAIL ? fittedWidth(side, expanded.current[side]) : RAIL });
    requestAnimationFrame(() => host.current?.querySelector('.studio-' + side + '-pane ' + (width === RAIL ? '.studio-pane-collapse' : '.studio-icon-rail button'))?.focus({ preventScroll: true }));
  }

  function maximize() {
    if (bothCollapsed) {
      const left = fittedWidth('left', expanded.current.left, expanded.current.right);
      const right = fittedWidth('right', expanded.current.right, left);
      commit({ left, right });
    } else commit({ left: RAIL, right: RAIL });
  }

  function startDrag(event, side) {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    const element = host.current;
    const scale = element.getBoundingClientRect().width / element.offsetWidth || 1;
    const widths = Object.fromEntries(['left', 'right'].map(name => {
      const width = element.querySelector('.studio-' + name + '-pane').getBoundingClientRect().width / scale;
      return [name, width < RAIL + 0.5 ? RAIL : width];
    }));
    const otherSide = side === 'left' ? 'right' : 'left';
    const otherTarget = current.current[otherSide];
    const otherWidth = Math.max(widths[otherSide], otherTarget);
    const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
    const max = Math.max(LIMITS[side].min, Math.min(LIMITS[side].max, element.clientWidth - otherWidth - gap * 2 - 320));
    drag.current = { side, otherSide, otherTarget, pointer: event.pointerId, x: event.clientX, width: widths[side], scale, max, pending: widths };
    element.dataset.resizing = 'true';
    element.dataset.resizeSide = side;
    // Freeze an in-progress expand/collapse animation at its rendered size.
    paint(widths);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragLayout(clientX) {
    const { side, x, width, scale, max } = drag.current;
    const delta = (clientX - x) / scale * (side === 'left' ? 1 : -1);
    return { ...current.current, [side]: Math.max(RAIL, Math.min(width + delta, max)) };
  }

  function moveDrag(event) {
    if (!drag.current || drag.current.pointer !== event.pointerId) return;
    drag.current.pending = dragLayout(event.clientX);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (drag.current) paint(drag.current.pending);
    });
  }

  function finishDrag(next) {
    const { side, otherSide, otherTarget, max } = drag.current;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    paint(next);
    const width = next[side] < (RAIL + LIMITS[side].min) / 2
      ? RAIL : Math.round(Math.max(LIMITS[side].min, Math.min(next[side], max)));
    // Apply the last pointer position before restoring the gentle snap transition.
    const element = host.current;
    void element.offsetWidth;
    drag.current = null;
    element.dataset.resizing = 'false';
    delete element.dataset.resizeSide;
    commit({ ...next, [side]: width, [otherSide]: otherTarget });
  }

  function endDrag(event) {
    if (!drag.current || drag.current.pointer !== event.pointerId) return;
    finishDrag(dragLayout(event.clientX));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function cancelDrag() {
    if (!drag.current) return;
    finishDrag(drag.current.pending);
  }

  function resizeKey(event, side) {
    let width = current.current[side];
    if (event.key === 'Home') width = RAIL;
    else if (event.key === 'End') width = fittedWidth(side, expanded.current[side]);
    else if (event.key === 'Enter') { event.preventDefault(); toggle(side); return; }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const direction = (event.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1);
      width = direction < 0 && width <= LIMITS[side].min ? RAIL : fittedWidth(side, (width === RAIL ? LIMITS[side].min : width) + direction * (event.shiftKey ? 40 : 20));
    } else return;
    event.preventDefault();
    commit({ ...current.current, [side]: width });
  }

  function openInspector(key) {
    if (current.current.right === RAIL) commit({ ...current.current, right: fittedWidth('right', expanded.current.right) });
    setRequestedTab({ key, nonce: Date.now() });
  }

  function openMovement(key, event) {
    if (inspector.props.readOnly || inspector.props.capturingTrigger) return;
    movementTrigger.current = event.currentTarget;
    setRequestedMovement({ key });
  }

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const change = () => setDesktop(media.matches);
    media.addEventListener('change', change);
    return () => { media.removeEventListener('change', change); if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, []);

  useEffect(() => {
    const element = host.current;
    const observer = new ResizeObserver(() => {
      if (!window.matchMedia('(min-width: 1024px)').matches || drag.current) return;
      const previous = current.current;
      const left = previous.left === RAIL ? RAIL : fittedWidth('left', previous.left, previous.right);
      const right = previous.right === RAIL ? RAIL : fittedWidth('right', previous.right, left);
      if (left !== previous.left || right !== previous.right) commit({ left, right });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function separator(side) {
    return <div className={'studio-pane-resizer studio-pane-resizer-' + side} role="separator" tabIndex={0}
      aria-label={'Resize ' + (side === 'left' ? 'Workspace' : 'Tune the Scenario')}
      aria-orientation="vertical" aria-valuemin={RAIL} aria-valuemax={LIMITS[side].max} aria-valuenow={layout[side]}
      aria-valuetext={layout[side] === RAIL ? 'Collapsed to Icons' : layout[side] + ' Pixels'}
      aria-controls={id + '-' + side} onPointerDown={event => startDrag(event, side)} onPointerMove={moveDrag}
      onPointerUp={endDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag} onKeyDown={event => resizeKey(event, side)} onDoubleClick={() => toggle(side)}>
      <span aria-hidden="true" />
    </div>;
  }

  return <div ref={host} className="studio-columns studio-resizable" data-pane={mobilePane}
    data-left-collapsed={layout.left === RAIL} data-right-collapsed={layout.right === RAIL}
    style={{ '--studio-left-width': layout.left + 'px', '--studio-right-width': layout.right + 'px' }}>
    <div className="library-slot studio-side-pane studio-left-pane" id={id + '-left'}>
      <div className="studio-pane-content">{library}</div>
      <nav className="studio-icon-rail" aria-label="Workspace Shortcuts">
        <ActionButton variant="ghost" size="icon" className="studio-pane-icon" aria-label="Expand Workspace" aria-expanded={false} aria-controls={id + '-left'} onClick={() => toggle('left')}><PanelLeftOpen size={17} aria-hidden/></ActionButton>
        <span className="studio-rail-divider" />
        <ScenarioActionButton action="new-scenario" signedIn={library.props.canManage} side="right" variant="ghost" size="icon" className="studio-pane-icon" aria-label="New Scenario" onClick={onNew}><FilePlus2 size={17} aria-hidden/></ScenarioActionButton>
        <ActionButton variant="ghost" size="icon" className="studio-pane-icon" aria-label="Unpublished Scenarios" onClick={onManage}><FilePenLine size={17} aria-hidden/></ActionButton>
        <ActionButton variant="ghost" size="icon" className="studio-pane-icon" aria-label="ASP Library" title="ASP Library" onClick={onPublished}><BookOpen size={17} aria-hidden/></ActionButton>
      </nav>
      <ActionButton variant="ghost" size="icon" className="studio-pane-collapse" aria-label="Collapse Workspace" aria-expanded={true} aria-controls={id + '-left'} onClick={() => toggle('left')}><ChevronLeft size={15} aria-hidden/></ActionButton>
      {separator('left')}
    </div>
    <div className="studio-canvas-slot">
      {canvas}
      <ActionButton variant="ghost" size="icon" className="studio-maximize-canvas" aria-label={bothCollapsed ? 'Restore Side Panels' : 'Maximize Canvas'} aria-pressed={bothCollapsed} onClick={maximize}>
        {bothCollapsed ? <PanelsLeftBottom size={16} aria-hidden/> : <PanelLeftClose size={16} aria-hidden/>}
      </ActionButton>
    </div>
    <div className="inspector-slot studio-side-pane studio-right-pane" id={id + '-right'}>
      <div className="studio-pane-content">{cloneElement(inspector, { requestedTab, requestedMovement, movementTrigger, onMovementRequestHandled: () => setRequestedMovement(null), panelCollapsed: desktop && layout.right === RAIL })}</div>
      <nav className="studio-icon-rail" aria-label="Scenario Controls">
        <ActionButton variant="ghost" size="icon" className="studio-pane-icon" aria-label="Expand Tune the Scenario" aria-expanded={false} aria-controls={id + '-right'} onClick={() => toggle('right')}><PanelRightOpen size={17} aria-hidden/></ActionButton>
        <span className="studio-rail-divider" />
        {railTabs.map(({ key, label, Icon, tone }) => {
          const count = conditionCounts[key];
          const accessibleLabel = 'Open ' + label + (count ? ', ' + conditionLabels[key](count) : '');
          return <ActionButton key={key} variant="ghost" size="icon" className="studio-pane-icon" data-tone={tone} aria-label={accessibleLabel} title={accessibleLabel} onClick={() => openInspector(key)}>
            <Icon size={17} aria-hidden/>
            {count > 0 && <span className="studio-rail-count" aria-hidden="true">{count}</span>}
          </ActionButton>;
        })}
        {!inspector.props.capturingTrigger && <>
          <span className="studio-rail-divider" />
          <Tip label="Add Shuttle Train" side="left"><ActionButton variant="ghost" size="icon" className="studio-pane-icon" data-tone="violet" aria-label="Add Shuttle Train" aria-haspopup="dialog" disabled={inspector.props.readOnly} onClick={event => openMovement('shuttle', event)}><ArrowLeftRight size={17} aria-hidden/></ActionButton></Tip>
          <Tip label="Mission ID" side="left"><ActionButton variant="ghost" size="icon" className="studio-pane-icon" aria-label="Mission ID" aria-haspopup="dialog" disabled={inspector.props.readOnly} onClick={event => openMovement('mission', event)}><Route size={17} aria-hidden/></ActionButton></Tip>
        </>}
      </nav>
      <ActionButton variant="ghost" size="icon" className="studio-pane-collapse" aria-label="Collapse Tune the Scenario" aria-expanded={true} aria-controls={id + '-right'} onClick={() => toggle('right')}><ChevronRight size={15} aria-hidden/></ActionButton>
      {separator('right')}
    </div>
  </div>;
}
