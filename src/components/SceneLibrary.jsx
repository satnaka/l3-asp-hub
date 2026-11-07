import { useState } from 'react';
import { Bookmark, Check, FilePlus2, RotateCcw, Trash2 } from 'lucide-react';
import { PRESETS } from '../domain/engine';
import { titleCase } from '../titleCase.js';
import { ActionButton } from './ProUI';
import { SharedLayoutBg } from './beui/motion/shared-layout-bg';
import './SceneLibrary.css';

const categories = ['All', 'Failures', 'Protection'];

const details = {
  normal: { title: 'Normal service', description: 'Full-line loop · DID 1539' },
  p03: { title: 'P03 failure', description: 'Point failure at 3A1' },
  p06: { title: 'P06 failure', description: 'ASP 04 · 3B2 crossover' },
  p02: { title: 'P02 rectification', description: '3A1 with RA1 and TP1 active' },
  p31: { title: 'P31 failure', description: 'Point failure at 3K1' },
  dual: { title: 'Western protection', description: 'P31 failure with RA1 and TP1' },
  epaf: { title: 'P31 possession', description: 'EPAF with both ends protected' },
};

function matchesCategory(preset, category) {
  const protectedArea = preset.scenario.ra.length + preset.scenario.tp.length > 0;
  if (category === 'Protection') return protectedArea;
  if (category === 'Failures') return preset.scenario.failedPoints.length > 0;
  return true;
}

const terminalPoints = {
  P02: [8, 23],
  P03: [19, 37],
  P31: [65, 37],
};

function TerminalThumbnail({ scenario }) {
  if (scenario.failedPoints.includes('P06')) {
    return <svg aria-hidden="true" viewBox="0 0 76 56" className="scene-library-thumbnail">
      <text x="30" y="13" textAnchor="middle" className="scene-mini-stations">3B2</text>
      <path d="M3 23h70 M3 37h70 M39 23l9 14" className="scene-mini-tracks" fill="none" />
      <g transform="translate(39 23)" className="scene-mini-failure"><circle r="4" /><path d="M-1.2-1.2l2.4 2.4 M1.2-1.2l-2.4 2.4" /></g>
    </svg>;
  }
  const protectedWest = scenario.ra.includes(1) || scenario.tp.includes(1);
  const protectedEast = scenario.ra.includes(17) || scenario.tp.includes(17);
  return (
    <svg aria-hidden="true" viewBox="0 0 76 56" className="scene-library-thumbnail">
      {protectedWest && <rect className="scene-mini-zone" x="3" y="17" width="23" height="27" rx="4" />}
      {protectedEast && <rect className="scene-mini-zone" x="53" y="17" width="20" height="27" rx="4" />}
      <g className="scene-mini-stations" textAnchor="middle">
        <text x="16" y="12">3A1</text><text x="62" y="12">3K1</text>
      </g>
      <g className="scene-mini-tracks" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 23h70 M3 37h70" />
        <path d="M8 23l5 14 M23 23l-4 14 M60 23l-4 14 M69 23l-4 14" />
      </g>
      {scenario.failedPoints.filter(id => terminalPoints[id]).map(id => {
        const [x, y] = terminalPoints[id];
        return <g key={id} transform={`translate(${x} ${y})`} className="scene-mini-failure">
          <circle r="4" /><path d="M-1.2-1.2l2.4 2.4 M1.2-1.2l-2.4 2.4" />
        </g>;
      })}
    </svg>
  );
}

export function SceneLibrary({ presets=PRESETS, saved=[], activeId, activeSavedId, onSelect, onLoadSaved, onNew, onSave,
  onDeletePreset, onDeleteSaved, hiddenPresetCount=0, onRestorePresets }) {
  const [category, setCategory] = useState('All');
  const entries = [
    ...saved.map(entry=>({...entry,kind:'saved',label:entry.name})),
    ...presets.map(entry=>({...entry,kind:'preset'})),
  ];
  const visible = entries.filter(entry => matchesCategory(entry, category));

  return (
    <aside className="scene-library" aria-label="Scenario Library">
      <div className="scene-library-header">
        <div className="scene-library-heading">
          <h2>Scenario Library</h2>
          <p>Starting conditions for Line 3.</p>
        </div>
        <div className="scene-library-actions" role="group" aria-label="Scenario Actions">
          <ActionButton variant="outline" className="scene-library-action" onClick={onNew}>
            <FilePlus2 size={14} aria-hidden /> New Scenario
          </ActionButton>
          <ActionButton variant="outline" className="scene-library-action" onClick={onSave}>
            <Bookmark size={14} aria-hidden /> Save
          </ActionButton>
        </div>
      </div>
      <div className="scene-library-filters" role="group" aria-label="Scenario Categories">
        {categories.map(name => (
          <ActionButton key={name} variant="ghost" className="scene-library-filter"
            aria-pressed={name === category} onClick={() => setCategory(name)}>
            {name}
          </ActionButton>
        ))}
      </div>
      <div className="scene-library-scroll">
        <SharedLayoutBg as="ul" inset={0} className="scene-library-list" aria-label={category + ' Scenarios'}
          pillClassName="scene-library-hover">
          {visible.map(entry => {
            const isSaved=entry.kind==='saved';
            const selected = entry.id === (isSaved?activeSavedId:activeId);
            const { title, description } = isSaved
              ? {title:entry.name,description:'Saved Scenario · '+(entry.scenario.failedPoints.join(', ')||'Custom Configuration')}
              : details[entry.id] || { title: entry.label };
            return (
              <li key={entry.kind+'-'+entry.id} data-scenario-id={entry.id} data-scenario-kind={entry.kind}>
                <ActionButton variant="ghost" className="scene-library-card" aria-pressed={selected}
                  aria-label={(isSaved?'Load Saved Scenario ':'Load ') + titleCase(entry.label)} onClick={() => isSaved?onLoadSaved(entry):onSelect(entry.id)}>
                  <TerminalThumbnail scenario={entry.scenario} />
                  <span className="scene-library-copy">
                    <span className="scene-library-title">{titleCase(title)}{selected && <Check size={12} aria-hidden />}</span>
                    {description && <span className="scene-library-description">{description}</span>}
                  </span>
                </ActionButton>
                <ActionButton variant="ghost" size="icon" className="scene-library-delete"
                  aria-label={'Delete '+titleCase(entry.label)} onClick={()=>isSaved?onDeleteSaved(entry):onDeletePreset(entry)}>
                  <Trash2 size={13} aria-hidden/>
                </ActionButton>
              </li>
            );
          })}
        </SharedLayoutBg>
        {!visible.length&&<p className="scene-library-empty">No scenarios in this category.</p>}
        {hiddenPresetCount>0&&<ActionButton variant="ghost" size="sm" className="scene-library-restore" onClick={onRestorePresets}>
          <RotateCcw size={13} aria-hidden/>Restore Built-In Scenarios
        </ActionButton>}
      </div>
    </aside>
  );
}
