import React from 'react';
import { Popover, PopoverButton, PopoverGroup, PopoverPanel } from '@headlessui/react';
import { ChevronDown } from 'lucide-react';
import { ActionButton } from '../components/ProUI';
import { conditionLabels } from '../domain/aspInsights.js';
import { triggerSummary } from '../domain/scenarioTriggers.js';
import { describeMissionMatch } from '../components/MissionRouteUsage.jsx';
import './aspInsights.css';

function Insight({label, children}) {
  return <Popover>
    <PopoverButton as={ActionButton} size="sm" variant="ghost" className="l3-insight-toggle">
      {label}<ChevronDown size={11} aria-hidden/>
    </PopoverButton>
    <PopoverPanel anchor="bottom" className="l3-insight-panel" aria-label={label} role="region" tabIndex={0}>
      {children}
    </PopoverPanel>
  </Popover>;
}

function DetailList({title, entries}) {
  if (!entries.length) return null;
  return <section><h3>{title}</h3><ul>{entries.map((entry,index)=><li key={index}>{entry}</li>)}</ul></section>;
}

export function AspInsights({trigger, areaTrigger, scenario, matchedMissionRoutes = [], unavailable, changes, originalIncident}) {
  const matchedByMission = matchedMissionRoutes.length > 0;
  if (!trigger && !areaTrigger && !matchedByMission && !changes) return null;
  return <PopoverGroup className="l3-insights">
    {(matchedByMission || trigger || areaTrigger)&&<Insight label="Why this ASP?">
      {areaTrigger&&<>
        <DetailList title="Selected conditions" entries={conditionLabels(scenario)}/>
        <section><h3>Suggested by area</h3>
          <p>The saved trigger ({triggerSummary(areaTrigger)}) overlaps the selected area.</p>
        </section>
      </>}
      {matchedByMission&&<DetailList title="Matching missions and routes" entries={matchedMissionRoutes.map(describeMissionMatch)}/>}
      {trigger&&<DetailList title={(originalIncident ? 'Originally matched ' : 'Matched ') + (trigger.kind === 'primary' ? 'primary trigger' : 'alternative trigger ' + trigger.index)}
            entries={conditionLabels(trigger.group)}/>}
      {unavailable.length>0&&<section><h3>Unavailable movements</h3><ul>
        {unavailable.map(({title,reason})=><li key={title}><strong>{title}</strong> · {reason}</li>)}
      </ul></section>}
    </Insight>}
    {changes&&<Insight label="Show changes">
      <DetailList title="Added" entries={changes.added}/>
      <DetailList title="Removed" entries={changes.removed}/>
      <DetailList title="Changed" entries={changes.changed}/>
      {!changes.added.length&&!changes.removed.length&&!changes.changed.length&&<p>No changes from the original ASP.</p>}
    </Insight>}
  </PopoverGroup>;
}
