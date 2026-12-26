import { useMemo, useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { FloatingDelayGroup } from '@floating-ui/react';
import { ArrowRight, ArrowDownWideNarrow, BookOpen, BadgeCheck, Ellipsis, Trash2, CloudOff, FilePenLine, LoaderCircle, Plus, RefreshCw, Search, UploadCloud } from 'lucide-react';
import { ActionButton, SearchInput } from '../components/ProUI';
import { ScenarioActionButton } from '../components/ScenarioActionButton';
import { triggerSummary } from '../domain/scenarioTriggers.js';
import { ScenarioRecord } from './ScenarioRecord';
import './ScenarioManager.css';

function searchText(entry) {
  const scenario = entry.scenario;
  return [entry.name, entry.description,
    ...[scenario, ...(scenario.alternativeTriggers || [])].flatMap(group => [
      triggerSummary(group), ...(group.blockedTracks || []).map(item => `${item.station} Track ${item.track}`),
    ]),
    ...(scenario.movements || []).map(item => item.kind === 'mission' ? `Mission ID DID ${item.mission}` : `${item.from} ${item.to} Track ${item.track} Shuttle`),
  ].join(' ').toLowerCase();
}

export function ScenarioManager({ offline, published=false, canManagePublished=false, onPublishedAction, onApprove, onBulkAction, items, activeId, dirty, readOnly=false, onCreate, onLoad, onEdit, onAddTrigger, onManageTrigger, onManageMenuOpenChange, canEdit=false, onRename, onDuplicate, onDelete, onContinue,
  loading=false, error='', busy=false, onRefresh, localCount=0, onImportLocal, importing=false }) {
  const title = published ? 'ASP Library' : 'Unpublished Scenarios';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('edited');
  const active = items.find(item => item.id === activeId);
  const visible = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = items.filter(entry => {
      if (!terms.length) return true;
      const text = searchText(entry);
      return terms.every(term => text.includes(term));
    });
    return matches.sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name, undefined, { numeric:true, sensitivity:'base' })
      : (published && sort === 'edited' ? b.publishedAt - a.publishedAt : ((sort === 'created' ? b.createdAt : b.updatedAt) || 0) - ((sort === 'created' ? a.createdAt : a.updatedAt) || 0))
        || a.name.localeCompare(b.name));
  }, [items, query, sort, published]);
  const withMovements = items.filter(item => item.scenario.movements?.length > 0).length;
  const withProtection = items.filter(({scenario}) => [scenario, ...(scenario.alternativeTriggers || [])]
    .some(group => group.ra?.length || group.tp?.length)).length;
  const working = loading || busy || importing;
  const searching = Boolean(query.trim());
  const syncText = loading ? 'Refreshing scenarios…' : error || (offline ? 'Using the last synced library' : 'Library up to date');

  return <div className="scenario-manager">
    <header className="scenario-manager-head">
      <div>
        <h1>{title}</h1>
        {items.length > 0 && <ul className="sm-stats" aria-label="Library overview">
          <li><strong>{items.length}</strong> {items.length === 1 ? 'scenario' : 'scenarios'}</li>
          <li><strong>{withMovements}</strong> with movements</li>
          <li><strong>{withProtection}</strong> with RA or TP</li>
        </ul>}
      </div>
      {!published && <div className="sm-header-actions">
        {canEdit && items.length > 0 && <Menu>
          <MenuButton as={ActionButton} variant="outline" size="icon" aria-label="Manage all drafts" title="Manage all drafts" disabled={working || !!error}><Ellipsis size={16} aria-hidden/></MenuButton>
          <MenuItems className="sm-menu" anchor="bottom end" modal={false} portal>
            <MenuItem as="button" type="button" className="sm-menu-item" onClick={() => onBulkAction('approve')}><BadgeCheck size={15} aria-hidden/>Approve all drafts</MenuItem>
            <MenuItem as="button" type="button" className="sm-menu-item" data-destructive onClick={() => onBulkAction('delete')}><Trash2 size={15} aria-hidden/>Delete all drafts</MenuItem>
          </MenuItems>
        </Menu>}
        <ScenarioActionButton action="new-scenario" signedIn={canEdit} side="bottom" className="sm-new" size="sm" aria-label="New Scenario" onClick={onCreate}><Plus size={15} aria-hidden/><span>New<span className="sm-new-label"> Scenario</span></span></ScenarioActionButton>
      </div>}
    </header>

    {(active || (dirty && !published)) && <div className="sm-notice sm-current">
      <FilePenLine size={15} aria-hidden/>
      <div><strong>{active?.name || 'New Scenario'}</strong><span>{dirty ? 'Unsaved changes' : 'Open in simulator'}</span></div>
      <ActionButton variant="ghost" size="sm" onClick={onContinue}>{readOnly || !canEdit ? 'View Diagram' : 'Continue Editing'}<ArrowRight size={13} aria-hidden/></ActionButton>
    </div>}
    {canEdit && localCount > 0 && <div className="sm-notice">
      <UploadCloud size={15} aria-hidden/>
      <div><strong>{localCount} local {localCount === 1 ? 'scenario' : 'scenarios'}</strong><span>Saved on this browser</span></div>
      <ActionButton variant="outline" size="sm" onClick={onImportLocal} disabled={working || !!error || !onImportLocal}>{importing ? 'Saving…' : 'Save Online'}</ActionButton>
    </div>}

    <section className="sm-collection" aria-label={title}>
      <div className="sm-toolbar" data-searching={searching || undefined}>
        <SearchInput className="sm-search" classNames={{field:'sm-search-field'}} type="search" aria-label={'Search ' + title} value={query} onChange={setQuery}
          leftIcon={<Search size={15} aria-hidden/>} placeholder="Search scenarios…" title="Search by name, point, station or Mission ID" />
        <div className="sm-tools">
          {searching && <span className="sm-match-count" role="status">{visible.length} of {items.length}</span>}
          <label className="sm-sort"><ArrowDownWideNarrow size={14} aria-hidden/>
            <select aria-label={'Sort ' + title} value={sort} onChange={event => setSort(event.target.value)}>
              <option value="edited">{published ? 'Last published' : 'Last edited'}</option><option value="created">Newest created</option><option value="name">Name A–Z</option>
            </select>
          </label>
          <ActionButton variant="ghost" size="icon" className="sm-refresh" aria-label={error ? 'Retry loading scenarios' : 'Refresh scenarios'}
            title={error ? 'Retry loading scenarios' : 'Refresh scenarios'} disabled={working || !onRefresh} onClick={() => onRefresh()}>
            <RefreshCw size={15} className={loading ? 'sm-spin' : undefined} aria-hidden/>
          </ActionButton>
        </div>
      </div>
      <div role="status" className={error ? 'sm-sync-error' : 'sr-only'}>{error && <CloudOff size={15} aria-hidden/>}{syncText}</div>
      <div aria-busy={loading}>
        {visible.length ? <FloatingDelayGroup delay={{open:150, close:80}}><table className="sm-table" data-published={published || undefined} data-editor={canEdit || canManagePublished || undefined}>
          <caption className="sr-only">{title}. Times are shown in Riyadh time.</caption>
          <thead><tr><th scope="col">Scenario</th><th scope="col">Primary trigger</th><th scope="col">Movements</th><th scope="col">{published ? 'Published' : 'Last edited'} <span className="sm-zone">KSA</span></th>
            {(canEdit || canManagePublished) && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>{visible.map(entry => <ScenarioRecord key={entry.id} entry={entry} active={activeId === entry.id}
            dirty={dirty} readOnly={readOnly} onPublishedAction={canManagePublished?onPublishedAction:null} canEdit={canEdit} busy={working} error={error}
            onLoad={onLoad} onEdit={onEdit} onAddTrigger={onAddTrigger} onManageTrigger={onManageTrigger} onManageMenuOpenChange={onManageMenuOpenChange}
            onApprove={onApprove} onRename={onRename} onDuplicate={onDuplicate} onDelete={onDelete}/>)}</tbody>
        </table></FloatingDelayGroup> : <div className="sm-empty">
          {loading ? <LoaderCircle className="sm-spin" aria-hidden/> : error ? <CloudOff aria-hidden/> : searching ? <Search aria-hidden/> : published ? <BookOpen aria-hidden/> : <FilePenLine aria-hidden/>}
          <h2>{loading ? 'Loading scenarios…' : error ? 'Library unavailable' : searching ? 'No matching scenarios' : published ? 'No published ASPs yet' : 'No unpublished scenarios yet'}</h2>
          {searching && !loading && !error && <ActionButton variant="outline" size="sm" onClick={() => setQuery('')}>Clear Search</ActionButton>}
          {!searching && !loading && !error && <p>{published ? 'Approved scenarios appear here.' : canEdit ? 'Create a scenario and save it here.' : offline ? 'Reconnect to update this library.' : 'Sign in to save a scenario to this library.'}</p>}
        </div>}
      </div>
    </section>
  </div>;
}
