import {Popover, PopoverButton, PopoverPanel} from '@headlessui/react';
import {ChevronDown, Eye} from 'lucide-react';
import {ActionButton} from './ProUI';
import './MissionRouteUsage.css';

export function describeMissionMatch({mission, saved, exact}) {
  const selected = 'Mission ID ' + mission;
  if (exact) return selected;
  if (saved.kind === 'mission') return selected + ' · same route as Mission ID ' + saved.mission;
  return selected + ' · same route as ' + saved.from + ' ↔ ' + saved.to + ' shuttle on Track ' + saved.track;
}

export function MissionRouteUsage({results = [], missionIds = [], loading, error, excludingCurrent = false, onPreview}) {
  if (!missionIds.length) return null;
  const routes = missionIds.length === 1 ? 'this route' : 'these routes';
  if (!results.length) {
    const status = error ? 'Couldn’t check ASP route usage.' : loading ? 'Checking ASP route usage…'
      : (excludingCurrent ? 'No other saved ASP uses ' : 'No saved ASP uses ') + routes + '.';
    return <span className="mission-usage-status" role="status">{status}</span>;
  }
  const first = results[0];
  return <Popover className="mission-usage">
    <PopoverButton type="button" className="mission-usage-summary">
      <span>{first.matches.length === 1 ? 'Route used in ' : 'Routes used in '}<strong>{first.record.name}</strong>{results.length > 1 && ' · ' + (results.length - 1) + ' more'}</span>
      <ChevronDown aria-hidden="true" size={12}/>
    </PopoverButton>
    <PopoverPanel anchor="bottom start" className="mission-usage-panel" aria-label="ASPs using selected routes" role="region" tabIndex={0}>
      {({close})=><>
      <ul>{results.map(({record, matches}) => <li key={record.id}>
        <div className="mission-usage-name"><strong>{record.name}</strong><small>{record.publishedAt ? 'Published' : 'Unpublished'}</small>
          {onPreview&&<ActionButton type="button" size="sm" variant="ghost" aria-label={'Preview '+record.name}
            onClick={()=>{close();onPreview(record);}}><Eye size={13} aria-hidden/>Preview</ActionButton>}
        </div>
        {matches.map(match => <div key={match.mission} className="mission-usage-match">{describeMissionMatch(match)}</div>)}
      </li>)}</ul>
      {error && <span role="status">Couldn’t refresh ASP route usage.</span>}
      </>}
    </PopoverPanel>
  </Popover>;
}
