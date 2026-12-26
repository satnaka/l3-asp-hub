import {Popover, PopoverButton, PopoverPanel} from '@headlessui/react';
import {ChevronDown, Eye} from 'lucide-react';
import {ActionButton} from './ProUI';
import {triggerSummary} from '../domain/scenarioTriggers.js';
import './MissionRouteUsage.css';

export function ConditionAspLookup({matches = [], byArea, related = [], onPreview, loading, error}) {
  const hasMatches = matches.length > 0;
  if (!hasMatches && !related.length) {
    const status = error ? 'Couldn’t check ASP conditions.' : loading ? 'Checking ASP conditions…' : 'No ASP matches these conditions.';
    return <span className="mission-usage-status" role="status">{status}</span>;
  }

  const label = !hasMatches ? 'Related ASPs' : byArea ? 'Suggested by area' : matches.length === 1 ? 'Matching ASP' : 'Matching ASPs';
  return <Popover className="mission-usage">
    <PopoverButton type="button" className="mission-usage-summary">
      <span>{label} · <strong>{hasMatches ? matches[0].name : related.length}</strong>
        {matches.length > 1 && ' +' + (matches.length - 1)}</span>
      <ChevronDown size={12} aria-hidden/>
    </PopoverButton>
    <PopoverPanel anchor="bottom start" className="mission-usage-panel" role="region" aria-label={label} tabIndex={0}>
      {({close}) => <>
        {hasMatches && <ul>
          {matches.map(record => <li key={record.id}>
            <div className="mission-usage-name">
              <strong>{record.name}</strong>
              <small>{record.publishedAt ? 'Published' : 'Unpublished'}</small>
              {onPreview && <ActionButton type="button" size="sm" variant="ghost" aria-label={'Preview ' + record.name}
                onClick={() => {close(); onPreview(record);}}>
                <Eye size={13} aria-hidden/>Preview
              </ActionButton>}
            </div>
          </li>)}
        </ul>}
        {hasMatches && related.length > 0 && <p className="mission-usage-match">Related ASPs</p>}
        {related.length > 0 && <ul>
          {related.map(({record, missing}) => <li key={record.id}>
            <div className="mission-usage-name">
              <strong>{record.name}</strong><small>{record.publishedAt ? 'Published' : 'Unpublished'}</small>
            </div>
            <div className="mission-usage-match">Also requires {triggerSummary(missing)}</div>
          </li>)}
        </ul>}
        {error && <span role="status">Couldn’t refresh ASP conditions.</span>}
      </>}
    </PopoverPanel>
  </Popover>;
}
