import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, GitBranch, Building2, Shield, Zap } from 'lucide-react';
import { titleCase } from '../titleCase.js';
import { ActionButton, Tip } from './ProUI';
import { MovementControls } from './MovementControls';
import { MissionBrowser } from './MissionBrowser';
import { MovementPanel } from './ShuttlePanel';
import { ShelterIndicators } from './ShelterIndicators';
import { EASE_OUT } from './beui/lib/ease';
import { AREAS, POINTS, STATIONS, stationX } from '../domain/network';
import { getEditableTrackBlocks, toggleTrackBlock } from '../domain/simulatorEngine.js';
import './ScenarioInspector.css';

const tabs = [
  { key: 'failedPoints', label: 'Points', icon: GitBranch, heading: 'Point Failures', description: 'Select a point to model its failure.' },
  { key: 'ra', label: 'RA', icon: Shield, heading: 'Running Authorization', description: 'Activate a key to block automatic movement.' },
  { key: 'tp', label: 'TP', icon: Zap, heading: 'Traction Power', description: 'Select the areas with traction power isolated.' },
  { key: 'blockedTracks', label: 'Stations', icon: Building2, heading: 'Station Track Blockages', description: 'Select a station track to block it, or select both.' },
];
const filters = ['All', 'West', 'Centre', 'East', 'Active'];
const trackKey = ({ station, track }) => station + ':' + track;
const regionAt = x => x < stationX('3D2') ? 'West' : x < stationX('3F2') ? 'Centre' : 'East';

function areaCards(family) {
  return AREAS[family].map(area => {
    const title = family.toUpperCase() + area.id;
    const stations = area.stations;
    const caption = stations.length > 1 ? stations[0] + ' – ' + stations.at(-1) : stations[0] || 'Interstation';
    return {
      id: area.id, value: area.id, title, caption, label: title + ', ' + caption,
      region: regionAt((area.start + area.end) / 2),
    };
  });
}

const cardsByTab = {
  failedPoints: POINTS.map(p => {
    const track = p.track ? 'Track ' + p.track : 'Pocket Track';
    return {
      id: p.id, value: p.id, title: p.id, caption: p.station + (p.track ? ' · T' + p.track : ' Pocket'),
      label: p.id + ', ' + p.station + ', ' + track,
      region: regionAt(p.x), point: p,
    };
  }),
  ra: areaCards('ra'),
  tp: areaCards('tp'),
  blockedTracks: STATIONS.flatMap(station => [2, 1].map(track => ({
    id: trackKey({ station, track }), value: { station, track },
    label: station + ', Track ' + track, region: regionAt(stationX(station, track)),
  }))),
};

function ConditionIcon({ group, point }) {
  if (point) {
    const cy = point.track === 2 ? 5 : point.track === 1 ? 17 : 11;
    const cx = 6 + (cy - 5) / 2;
    return <svg className="si-condition-icon" viewBox="0 0 22 22" fill="none" aria-hidden="true">
      <path d="M2 5h18M6 5l6 12h8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
      <circle className="si-fault-node" cx={cx} cy={cy} r="3.3" stroke="currentColor" strokeWidth="1.6"/>
    </svg>;
  }
  const Icon = group.icon;
  return <Icon className="si-condition-icon" aria-hidden="true" size={16} strokeWidth={1.75}/>;
}

// Measure the choice area after the tab header and filters have taken their space.
// Reserve a pager only on screens that cannot fit the full set of choices.
function useChoiceCapacity(space, tabKey, count) {
  const [capacity, setCapacity] = useState(Infinity);
  useLayoutEffect(() => {
    const host = space.current;
    if (!host) return;
    function measure() {
      if (!host.clientHeight) return;
      const style = getComputedStyle(host);
      const columns = Number(style.getPropertyValue('--si-columns'));
      const row = parseFloat(style.getPropertyValue('--si-row'));
      const gap = parseFloat(style.getPropertyValue('--si-gap'));
      const rows = height => Math.max(1, Math.floor((height + gap) / (row + gap)));
      const allFit = count <= rows(host.clientHeight) * columns;
      setCapacity(allFit ? Infinity : rows(host.clientHeight - 38) * columns);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [space, tabKey, count]);
  return capacity;
}

export function ScenarioInspector({ scenario, assessment, update, resultTitle, onShowCanvas, onPreviewPoint, onPreviewArea,
  movements = [], onAddMovements, onRemoveMovement, onUpdateMovement, includeSuggested, onIncludeSuggestedChange, canQueryMissions = false, missionLookup,
  missionGlance, onPreviewMission, readOnly = false, capturingTrigger = false, requestedTab, requestedMovement, movementTrigger, onMovementRequestHandled, panelCollapsed = false }) {
  const [missionOpen,setMissionOpen]=useState(false);
  const reduceMotion = useReducedMotion();
  const fade = { duration: reduceMotion ? 0 : 0.16, ease: EASE_OUT };
  const [missionReplacement,setMissionReplacement]=useState(null);
  const canModifyMovements = !readOnly && !capturingTrigger;
  if(!canModifyMovements&&missionOpen){setMissionOpen(false);setMissionReplacement(null);}
  const showMissions=missionOpen&&canModifyMovements;
  const inspector=useRef(null);
  const [tabKey, setTabKey] = useState('failedPoints');
  const [filter, setFilter] = useState('All');
  const [choiceAnchor, setChoiceAnchor] = useState(0);
  const baseId = useId();
  const space = useRef(null);
  const tabButtons = useRef([]);
  useEffect(() => {
    if (!requestedTab || !tabs.some(item => item.key === requestedTab.key)) return;
    setTabKey(requestedTab.key);
    setFilter('All');
    setChoiceAnchor(0);
    setMissionOpen(false);
    setMissionReplacement(null);
    onPreviewMission?.(null);
  }, [requestedTab]);
  useEffect(() => {
    if (!requestedMovement) return;
    setMissionReplacement(null);
    onPreviewMission?.(null);
    setMissionOpen(requestedMovement.key === 'mission' && canModifyMovements);
  }, [requestedMovement]);
  useEffect(() => {
    setMissionOpen(false);
    setMissionReplacement(null);
    onPreviewMission?.(null);
    onPreviewPoint?.(null);
    onPreviewArea?.(null);
  }, [panelCollapsed, capturingTrigger]);
  const tab = tabs.find(item => item.key === tabKey);
  const editableTrackBlocks = getEditableTrackBlocks(scenario);
  const selectedFor = key => key === 'blockedTracks' ? editableTrackBlocks : scenario[key];
  const selected = selectedFor(tabKey);
  const itemKey = value => tabKey === 'blockedTracks' ? trackKey(value) : value;
  const selectedIds = new Set(selected.map(itemKey));
  const visible = cardsByTab[tabKey].filter(card => filter === 'All' ||
    (filter === 'Active' ? selectedIds.has(card.id) : card.region === filter));
  const tracks = tabKey === 'blockedTracks';
  const choices = tracks ? STATIONS.map(station => ({
    station, cards: visible.filter(card => card.value.station === station),
  })).filter(group => group.cards.length) : visible;
  const capacity = useChoiceCapacity(space, tabKey, choices.length);
  const pageCount = Math.max(1, Math.ceil(choices.length / capacity));
  const currentPage = Math.min(Math.floor(choiceAnchor / capacity), pageCount - 1);
  const items = pageCount === 1 ? choices : choices.slice(currentPage * capacity, (currentPage + 1) * capacity);

  useEffect(() => () => {onPreviewPoint?.(null);onPreviewArea?.(null);},
    [tabKey, filter, currentPage, capacity, missionOpen, onPreviewPoint, onPreviewArea]);

  function previewCard(card) {
    onPreviewPoint?.(card.point?card.id:null);
    onPreviewArea?.(tabKey==='ra'||tabKey==='tp'?{type:tabKey,id:card.id}:null);
  }
  function clearPreview(){onPreviewPoint?.(null);onPreviewArea?.(null);}

  function changeTab(index) {
    setTabKey(tabs[index].key);
    setFilter('All');
    setChoiceAnchor(0);
  }
  function changeFilter(next) {
    setFilter(next);
    setChoiceAnchor(0);
  }
  function toggle(card) {
    if (readOnly) return;
    // Keep this key in view when a shelter appears and the page capacity changes.
    if (tabKey === 'tp') setChoiceAnchor(choices.indexOf(card));
    if (filter === 'Active') onPreviewPoint?.(null);
    update(previous => {
      if (tabKey === 'blockedTracks') return toggleTrackBlock(previous, card.value.station, card.value.track);
      const current = previous[tabKey];
      const exists = current.some(value => itemKey(value) === card.id);
      const next = exists ? current.filter(value => itemKey(value) !== card.id) : [...current, card.value];
      return { ...previous, [tabKey]: next };
    });
  }
  function keyTab(event, index) {
    const target = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    changeTab(target);
    tabButtons.current[target]?.focus();
  }
  const closeMissions = useCallback(() => {
    setMissionOpen(false);setMissionReplacement(null);onPreviewMission(null);
    if (!panelCollapsed) requestAnimationFrame(()=>inspector.current?.querySelector('[data-open-missions]')?.focus({preventScroll:true}));
  }, [onPreviewMission, panelCollapsed]);

  const missionBrowser = showMissions && <MissionBrowser titleId={baseId+'-mission-title'} scenario={scenario} assessment={assessment} movements={canQueryMissions?movements.filter(entry=>!entry.suggested):movements} replacing={missionReplacement}
    floating={panelCollapsed} canQueryMissions={canQueryMissions} missionLookup={missionLookup} onPreview={onPreviewMission} glance={missionGlance} onClose={closeMissions} onShowCanvas={onShowCanvas}
    onAdd={specs=>{if(!canModifyMovements)return;if(missionReplacement)onUpdateMovement(missionReplacement.key,specs[0]);else onAddMovements(specs);closeMissions();if(window.matchMedia('(max-width:1023px)').matches)onShowCanvas();}}/>;

  return (
    <aside ref={inspector} className="scenario-inspector stage-panel" aria-labelledby={baseId + (showMissions?'-mission-title':'-title')}>
      <div className="si-configuration" data-tab={tabKey} hidden={showMissions}>
      <header className="si-head">
        <div className="si-header-line">
          <h2 id={baseId + '-title'}>{capturingTrigger ? 'Alternative Trigger' : 'Tune the Scenario'}</h2>
          <p>{capturingTrigger ? 'Choose the conditions for this trigger.' : readOnly ? 'View Mode · Open Unpublished Scenarios to Edit.' : 'Choose the conditions that shape the service.'}</p>
        </div>
        <div className="si-tabs" role="tablist" aria-label="Scenario Condition">
          {tabs.map((group, index) => (
            <ActionButton key={group.key} variant="ghost" size="sm" className="si-tab"
              ref={node => { tabButtons.current[index] = node; }}
              data-condition={group.key} role="tab" aria-label={group.label} aria-description={selectedFor(group.key).length + ' selected'} id={baseId + '-tab-' + group.key} aria-selected={tabKey === group.key}
              aria-controls={baseId + '-panel'} tabIndex={tabKey === group.key ? 0 : -1}
              onKeyDown={event => keyTab(event, index)} onClick={() => changeTab(index)}>
              <ConditionIcon group={group}/>
              <span className="si-tab-label">{group.label}
                <motion.span className="si-tab-dot" aria-hidden="true" initial={false}
                  animate={{ opacity: selectedFor(group.key).length > 0 ? 1 : 0 }} transition={fade}/>
              </span>
            </ActionButton>
          ))}
        </div>
      </header>
      <motion.div key={tabKey} id={baseId + '-panel'} role="tabpanel" aria-labelledby={baseId + '-tab-' + tabKey}
        className="si-scroll" initial={reduceMotion ? false : { opacity: 0.6 }} animate={{ opacity: 1 }} transition={fade}>
        <div className="si-intro">
          <div className="si-intro-line"><h3>{tab.heading}</h3><span className="si-count" aria-live="polite">{selected.length} {capturingTrigger ? 'selected' : 'active'}</span></div>
          <p>{tab.description}</p>
        </div>
        <div className="si-filters" role="group" aria-label="Filter by Section">
          {filters.map(name => (
            <ActionButton size="sm" variant="ghost" key={name} className="si-chip"
              aria-pressed={filter === name} onClick={() => changeFilter(name)}>
              {name}
            </ActionButton>
          ))}
        </div>
        <div className="si-choice-space" ref={space} data-condition={tabKey}>
          {items.length ? <motion.div key={filter + ':' + currentPage} className="si-cards" role="group" aria-label={tab.heading}
            initial={reduceMotion ? false : { opacity: 0.6 }} animate={{ opacity: 1 }} transition={fade}>
            {tracks ? items.map(({ station, cards }) => (
              <div className="si-track-pair" key={station} role="group" aria-label={station}>
                <span className="si-station-code">{station}</span>
                {cards.map(card => <ActionButton key={card.id} variant="ghost" size="sm" className="si-track-key"
                  aria-label={card.label} aria-pressed={selectedIds.has(card.id)} title={card.label} disabled={readOnly} onClick={() => toggle(card)}>
                  T{card.value.track}
                </ActionButton>)}
              </div>
            )) : items.map(card => (
              <Tip key={card.id} label={card.label}>
                <ActionButton variant="ghost" size="sm" className="si-choice" pressScale={0.97}
                  aria-label={card.label} aria-pressed={selectedIds.has(card.id)} disabled={readOnly} onClick={() => toggle(card)}
                  onPointerEnter={e => { if (e.pointerType !== 'touch') previewCard(card); }}
                  onPointerLeave={e => { if (!e.currentTarget.matches(':focus-visible')) clearPreview(); }}
                  onFocus={e => { if (e.currentTarget.matches(':focus-visible')) previewCard(card); }}
                  onBlur={clearPreview}>
                  <span className="si-choice-title"><ConditionIcon group={tab} point={card.point}/>{card.title}</span>
                  <span className="si-choice-caption">{card.caption}</span>
                  <motion.span className="si-choice-check" aria-hidden="true" initial={false}
                    animate={{ opacity: selectedIds.has(card.id) ? 1 : 0 }} transition={fade}>
                    <Check size={9} strokeWidth={3}/>
                  </motion.span>
                </ActionButton>
              </Tip>
            ))}
          </motion.div> : <motion.div className="si-empty" initial={reduceMotion ? false : { opacity: 0.6 }} animate={{ opacity: 1 }} transition={fade}>
            <p>No {tab.label.toLowerCase()} selected.</p>
            <ActionButton variant="ghost" size="sm" className="si-show-all" onClick={() => changeFilter('All')}>Show All {tab.label}</ActionButton>
          </motion.div>}
          {pageCount > 1 && <nav className="si-pager" aria-label={tab.label + ' pages'}>
            <ActionButton variant="ghost" size="icon" aria-label="Previous choices" disabled={currentPage === 0}
              onClick={() => setChoiceAnchor((currentPage - 1) * capacity)}><ChevronLeft size={15}/></ActionButton>
            <span aria-live="polite">{currentPage + 1} / {pageCount}</span>
            <ActionButton variant="ghost" size="icon" aria-label="Next choices" disabled={currentPage + 1 === pageCount}
              onClick={() => setChoiceAnchor((currentPage + 1) * capacity)}><ChevronRight size={15}/></ActionButton>
          </nav>}
        </div>
        {tabKey === 'tp' && <ShelterIndicators tp={scenario.tp}/>}
      </motion.div>
      {!capturingTrigger && <MovementControls movements={movements} onAddMovements={onAddMovements} onRemoveMovement={onRemoveMovement} onUpdateMovement={onUpdateMovement}
        requestedMovement={requestedMovement} onMovementRequestHandled={onMovementRequestHandled} movementTrigger={movementTrigger}
        panelCollapsed={panelCollapsed} requestedTab={requestedTab} missionOpen={missionOpen}
        readOnly={readOnly} onBrowseMissions={item=>{if(!readOnly){setMissionReplacement(item || null);setMissionOpen(true);}}}
        includeSuggested={includeSuggested} onIncludeSuggestedChange={onIncludeSuggestedChange} onShowCanvas={onShowCanvas}/>}
      <div className="si-mobile-result">
        {!capturingTrigger && <span aria-live="polite">{titleCase(resultTitle)}</span>}
        <ActionButton size="sm" onClick={onShowCanvas}>{capturingTrigger ? 'Return to Diagram' : 'View Result on Canvas'}</ActionButton>
      </div>
      </div>
      {panelCollapsed ? <MovementPanel open={showMissions} variant="mission" triggerRef={movementTrigger} onClose={closeMissions} titleId={baseId+'-mission-title'}>
        {missionBrowser}
      </MovementPanel> : missionBrowser}
    </aside>
  );
}
