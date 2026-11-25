import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, CloudOff, Copy, FilePenLine, FilePlus2, LoaderCircle, RotateCcw, Trash2 } from 'lucide-react';
import { PRESETS } from '../domain/simulatorEngine.js';
import { formatScenarioTime } from '../domain/scenarioLibrary';
import { titleCase } from '../titleCase.js';
import { ActionButton } from './ProUI';
import { ScenarioActionButton } from './ScenarioActionButton';
import { SharedLayoutBg } from './beui/motion/shared-layout-bg';
import { EASE_OUT } from './beui/lib/ease';
import './SceneLibrary.css';

const categories = ['All', 'Failures', 'Protection'];

const details = {
  normal: { title: 'Normal service', description: 'Full-line loop · DID 1539' },
  p03: { title: 'P03 failure', description: 'Point failure at 3A1' },
  p06: { title: 'P06 failure', description: 'Point failure at 3B2' },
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

export function SceneLibrary({ presets=PRESETS, activeId, activeSaved, previewTitle, workingTitle, dirty, canManage=false, canSave=false, savedCount=0, onSelect, onNew, onResumeDraft, onSaveCopy, onManage,
  onDeletePreset, hiddenPresetCount=0, onRestorePresets, libraryLoading=false, libraryError='' }) {
  const [category, setCategory] = useState('All');
  const reduceMotion = useReducedMotion();
  const fade = { duration: reduceMotion ? 0 : 0.16, ease: EASE_OUT };
  const entries = presets.map(entry=>({...entry,kind:'preset'}));
  const visible = entries.filter(entry => matchesCategory(entry, category));

  return (
    <aside className="scene-library" aria-label="Workspace">
      <div className="scene-library-header">
        <div className="scene-library-heading">
          <h2>Workspace</h2>
          <p>{canManage?'Create and manage your scenarios.':'Explore scenarios. Sign in to save.'}</p>
        </div>
        <div className="scene-library-actions" role="group" aria-label="Scenario Actions">
          <ScenarioActionButton action="new-scenario" signedIn={canManage} variant="outline" className="scene-library-action" onClick={onNew}>
            <FilePlus2 size={14} aria-hidden /> New Scenario
          </ScenarioActionButton>
          {onResumeDraft&&<ActionButton variant="outline" className="scene-library-action" onClick={onResumeDraft}>
            <RotateCcw size={14} aria-hidden /> Resume Draft
          </ActionButton>}
        </div>
        <div className="scene-working-copy" aria-label="Current Scenario">
          <strong>{previewTitle || workingTitle || activeSaved?.name || 'New Scenario'}</strong>
          <span className={!previewTitle&&dirty?'scene-unsaved':''}>{previewTitle?'Preview only':dirty?'Unsaved Changes':activeSaved?'All Changes Saved':'Not Saved Yet'}</span>
          {!previewTitle&&activeSaved&&<small>Last Edited · {formatScenarioTime(activeSaved.updatedAt)}</small>}
          {activeSaved&&canSave&&<ActionButton variant="ghost" size="sm" onClick={onSaveCopy}><Copy size={12} aria-hidden/>Save As Copy</ActionButton>}
        </div>
        <ActionButton variant="outline" className="scene-manager-link" onClick={onManage}><FilePenLine size={14} aria-hidden/><span className="scene-manager-label">Unpublished Scenarios</span><span className="scene-manager-count">{libraryLoading?'…':savedCount}</span></ActionButton>
        {(libraryLoading||libraryError)&&<p className={'scene-library-sync'+(libraryError?' is-error':'')} role="status">
          {libraryLoading?<LoaderCircle size={11} aria-hidden/>:<CloudOff size={11} aria-hidden/>}
          {libraryLoading?'Syncing Unpublished Library…':'Unpublished Library Unavailable'}
        </p>}
      </div>
      <div className="scene-reference-heading"><h2>Quick Scenarios</h2><p>Built-in starting conditions.</p></div>
      <div className="scene-library-filters" role="group" aria-label="Scenario Categories">
        {categories.map(name => (
          <ActionButton key={name} variant="ghost" className="scene-library-filter"
            aria-pressed={name === category} onClick={() => setCategory(name)}>
            {name}
          </ActionButton>
        ))}
      </div>
      <div className="scene-library-scroll">
        <SharedLayoutBg key={category} as="ul" inset={0} className="scene-library-list" aria-label={category + ' Scenarios'}
          pillClassName="scene-library-hover">
          {visible.map((entry, index) => {
            const selected = entry.id === activeId;
            const { title, description } = details[entry.id] || { title: entry.label };
            return (
              <motion.li key={entry.kind+'-'+entry.id} data-scenario-id={entry.id} data-scenario-kind={entry.kind}
                initial={reduceMotion ? false : { opacity: 0.6 }} animate={{ opacity: 1 }}
                transition={{ ...fade, delay: reduceMotion ? 0 : Math.min(index * 0.015, 0.075) }}>
                <ActionButton variant="ghost" className="scene-library-card" aria-pressed={selected}
                  aria-label={'Load ' + titleCase(entry.label)} onClick={() => onSelect(entry.id)}>
                  <TerminalThumbnail scenario={entry.scenario} />
                  <span className="scene-library-copy">
                    <span className="scene-library-title">{titleCase(title)}<motion.span className="scene-library-selected-icon" aria-hidden="true"
                      initial={false} animate={{ opacity: selected ? 1 : 0 }} transition={fade}><Check size={12}/></motion.span></span>
                    {description && <span className="scene-library-description">{description}</span>}
                  </span>
                </ActionButton>
                {canManage&&<ActionButton variant="ghost" size="icon" className="scene-library-delete"
                  aria-label={'Delete '+titleCase(entry.label)} onClick={()=>onDeletePreset(entry)}>
                  <Trash2 size={13} aria-hidden/>
                </ActionButton>}
              </motion.li>
            );
          })}
        </SharedLayoutBg>
        {!visible.length&&<p className="scene-library-empty">No scenarios in this category.</p>}
        {canManage&&hiddenPresetCount>0&&<ActionButton variant="ghost" size="sm" className="scene-library-restore" onClick={onRestorePresets}>
          <RotateCcw size={13} aria-hidden/>Restore Built-In Scenarios
        </ActionButton>}
      </div>
    </aside>
  );
}
