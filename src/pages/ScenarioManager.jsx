import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, BookOpen, Check, Clock3, Copy, FilePenLine, FolderOpen, Pencil, Plus, Search, ShieldCheck, TrainFront, Trash2 } from 'lucide-react';
import { ActionButton, ScenarioMetrics, SearchInput } from '../components/ProUI';
import { formatScenarioTime } from '../domain/scenarioLibrary.js';
import './ScenarioManager.css';

function searchText(entry) {
  const scenario = entry.scenario;
  const sourcePlan = scenario.sourcePlan ?? scenario.plan;
  return [entry.name, entry.description, sourcePlan == null ? '' : `ASP ${sourcePlan} ASP ${String(sourcePlan).padStart(2, '0')}`,
    ...scenario.failedPoints, ...scenario.ra.map(id => `RA${id}`), ...scenario.tp.map(id => `TP${id}`),
    ...scenario.blockedTracks.map(item => `${item.station} Track ${item.track}`),
    ...(scenario.movements || []).map(item => item.kind === 'mission' ? `DID ${item.mission}` : `${item.from} ${item.to} Track ${item.track} Shuttle`),
  ].join(' ').toLowerCase();
}

function ScenarioSummary({ scenario }) {
  const movements = scenario.movements || [];
  const sourcePlan = scenario.sourcePlan ?? scenario.plan;
  const conditions = [
    scenario.failedPoints.length ? scenario.failedPoints.join(', ') : null,
    scenario.ra.length ? scenario.ra.map(id => `RA${id}`).join(', ') : null,
    scenario.tp.length ? scenario.tp.map(id => `TP${id}`).join(', ') : null,
    scenario.blockedTracks.length ? `${scenario.blockedTracks.length} Blocked ${scenario.blockedTracks.length === 1 ? 'Track' : 'Tracks'}` : null,
  ].filter(Boolean);
  return <div className="scenario-manager-summary">
    {sourcePlan != null && <span className="scenario-manager-plan"><BookOpen size={11} aria-hidden />Based on ASP {String(sourcePlan).padStart(2, '0')}</span>}
    <span><TrainFront size={12} aria-hidden />{movements.length} Selected {movements.length === 1 ? 'Movement' : 'Movements'}</span>
    <span><ShieldCheck size={12} aria-hidden />{conditions.length ? conditions.join(' · ') : 'No Added Restrictions'}</span>
  </div>;
}

function RecordTime({ value }) {
  return value !== null && value !== undefined ? <time dateTime={new Date(value).toISOString()}>{formatScenarioTime(value)}</time> : <span>Not Recorded</span>;
}

export function ScenarioManager({ items, activeId, dirty, readOnly=false, onCreate, onLoad, onRename, onDuplicate, onDelete, onPlans, onContinue }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('edited');
  const active = items.find(item => item.id === activeId);
  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = items.filter(item => terms.every(term => searchText(item).includes(term)));
    return matches.slice().sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      : ((sort === 'created' ? b.createdAt : b.updatedAt) || 0) - ((sort === 'created' ? a.createdAt : a.updatedAt) || 0)
        || a.name.localeCompare(b.name));
  }, [items, query, sort]);
  const withMovements = items.filter(item => item.scenario.movements?.length > 0).length;
  const withProtection = items.filter(item => item.scenario.ra.length + item.scenario.tp.length > 0).length;

  return <div className="scenario-manager">
    <header className="scenario-manager-head">
      <div>
        <div className="scenario-manager-kicker"><FolderOpen size={14} aria-hidden />Scenario Manager</div>
        <h1>My Scenarios</h1>
        <p>Start blank with New Scenario, or create an editable copy from the ASP Plan Library.</p>
      </div>
      <div className="scenario-manager-head-actions">
        <ActionButton variant="outline" onClick={onPlans}><BookOpen size={15} aria-hidden />ASP Plan Library <span className="scenario-manager-count">23</span><ArrowUpRight size={14} aria-hidden /></ActionButton>
        <ActionButton className="scenario-manager-primary" onClick={onCreate}><Plus size={16} aria-hidden />New Scenario</ActionButton>
      </div>
    </header>

    <div className="scenario-manager-scope"><span><FolderOpen size={13} aria-hidden />Saved on This Browser and Device</span><span><Clock3 size={13} aria-hidden />All Times: Riyadh (KSA)</span></div>

    {(active || dirty) && <section className="scenario-manager-editing" aria-label="Current Scenario">
      <div className="scenario-manager-editing-icon"><FilePenLine size={18} aria-hidden /></div>
      <div><strong>{active?.name || 'New Scenario'}</strong><p>{dirty ? 'Unsaved changes in the simulator.' : 'Open in the simulator. All changes saved.'}</p></div>
      <ActionButton variant="outline" onClick={onContinue}><ArrowLeft size={14} aria-hidden />{readOnly?'View Diagram':'Continue Editing'}</ActionButton>
    </section>}

    {items.length > 0 && <ScenarioMetrics title="Library Overview" className="scenario-manager-metrics" metrics={[
      { id: 'saved', label: 'Saved Scenarios', value: items.length },
      { id: 'movements', label: 'With Added Movements', value: withMovements },
      { id: 'protection', label: 'With RA or TP', value: withProtection },
    ]} />}

    <section className="scenario-manager-collection" aria-label="My Scenario Library">
      <div className="scenario-manager-toolbar">
        <SearchInput aria-label="Search My Scenarios" type="search" value={query} onChange={setQuery} leftIcon={<Search size={15} aria-hidden />} placeholder="Search name, point, station, or mission…" className="scenario-manager-search" />
        <label className="scenario-manager-sort">Sort By<select value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort My Scenarios"><option value="edited">Last Edited</option><option value="created">Newest Created</option><option value="name">Name A–Z</option></select></label>
      </div>
      <div className="scenario-manager-results" role="status">{visible.length} {visible.length === 1 ? 'Scenario' : 'Scenarios'}{query.trim() ? ` Matching “${query.trim()}”` : ''}</div>
      {visible.length ? <ul className="scenario-manager-list">
        {visible.map(entry => {
          const editing = activeId === entry.id;
          return <li key={entry.id}>
            <article className="scenario-manager-record" data-editing={editing || undefined} aria-label={entry.name}>
              <div className="scenario-manager-record-content">
                <div className="scenario-manager-record-title"><h2>{entry.name}</h2>{editing && <span className={'scenario-manager-status' + (dirty ? ' is-dirty' : '')}>{dirty ? <Pencil size={11} aria-hidden /> : <Check size={11} aria-hidden />}{dirty ? 'Unsaved Changes' : readOnly?'Viewing':'Editing'}</span>}</div>
                {entry.description && <p className="scenario-manager-description">{entry.description}</p>}
                <ScenarioSummary scenario={entry.scenario} />
              </div>
              <dl className="scenario-manager-times">
                <div><dt>Last Edited</dt><dd><RecordTime value={entry.updatedAt} /></dd></div>
                <div><dt>Created</dt><dd><RecordTime value={entry.createdAt} /></dd></div>
              </dl>
              <div className="scenario-manager-record-actions" role="group" aria-label={'Actions for ' + entry.name}>
                <ActionButton className="scenario-manager-edit" variant="outline" aria-label={'Open ' + entry.name} onClick={() => onLoad(entry)}><FolderOpen size={14} aria-hidden />Open</ActionButton>
                <ActionButton variant="ghost" aria-label={'Rename ' + entry.name} onClick={() => onRename(entry)}><Pencil size={14} aria-hidden />Rename</ActionButton>
                <ActionButton variant="ghost" aria-label={'Duplicate ' + entry.name} onClick={() => onDuplicate(entry)}><Copy size={14} aria-hidden />Duplicate</ActionButton>
                <ActionButton variant="ghost" size="icon" className="scenario-manager-delete" aria-label={'Delete ' + entry.name} onClick={() => onDelete(entry)}><Trash2 size={15} aria-hidden /></ActionButton>
              </div>
            </article>
          </li>;
        })}
      </ul> : <div className="scenario-manager-empty">
        <span>{items.length ? <Search size={26} aria-hidden /> : <FolderOpen size={28} aria-hidden />}</span>
        <h2>{items.length ? 'No Matching Scenarios' : 'Your Own Scenario Library'}</h2>
        <p>{items.length ? 'Try another name, point, station, or mission ID.' : 'New Scenario starts with an empty diagram. To start from a documented plan, open the ASP Plan Library and create an editable copy. Save and manage your own scenarios here.'}</p>
        {items.length ? <ActionButton variant="outline" onClick={() => setQuery('')}>Clear Search</ActionButton> : <ActionButton className="scenario-manager-primary" onClick={onCreate}><Plus size={15} aria-hidden />Create Your First Scenario</ActionButton>}
      </div>}
    </section>
  </div>;
}
