import { BookOpen, CloudOff, Copy, FilePenLine, FilePlus2, LoaderCircle, RotateCcw } from 'lucide-react';
import { formatScenarioTime } from '../domain/scenarioLibrary';
import { ActionButton } from './ProUI';
import { ScenarioActionButton } from './ScenarioActionButton';
import './SceneLibrary.css';

export function SceneLibrary({ offline, activeSaved, previewTitle, workingTitle, dirty, canManage=false, canSave=false, savedCount=0, onNew, onResumeDraft, onSaveCopy, onManage, onPublished, publishedCount=0,
  libraryLoading=false, libraryError='' }) {
  return (
    <aside className="scene-library" aria-label="Workspace">
      <div className="scene-library-header">
        <div className="scene-library-heading">
          <h2>Workspace</h2>
          <p>{offline?'Offline · Preview and export only.':canManage?'Create and manage your scenarios.':'Explore scenarios. Sign in to save.'}</p>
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
          <span className={!previewTitle&&dirty?'scene-unsaved':''}>{previewTitle?'Preview only':dirty?'Unsaved Changes':activeSaved?(offline?'Offline copy':'All Changes Saved'):'Not Saved Yet'}</span>
          {!previewTitle&&activeSaved&&<small>Last Edited · {formatScenarioTime(activeSaved.updatedAt)}</small>}
          {activeSaved&&canSave&&<ActionButton variant="ghost" size="sm" onClick={onSaveCopy}><Copy size={12} aria-hidden/>Save As Copy</ActionButton>}
        </div>
        <ActionButton variant="outline" className="scene-manager-link" onClick={onManage}><FilePenLine size={14} aria-hidden/><span className="scene-manager-label">Unpublished Scenarios</span><span className="scene-manager-count">{libraryLoading?'…':savedCount}</span></ActionButton>
        <ActionButton variant="outline" className="scene-manager-link" onClick={onPublished}><BookOpen size={14} aria-hidden/><span className="scene-manager-label">ASP Library</span><span className="scene-manager-count">{libraryLoading?'…':publishedCount}</span></ActionButton>
        {(libraryLoading||libraryError)&&<p className={'scene-library-sync'+(libraryError?' is-error':'')} role="status">
          {libraryLoading?<LoaderCircle size={11} aria-hidden/>:<CloudOff size={11} aria-hidden/>}
          {libraryLoading?'Syncing scenarios…':libraryError}
        </p>}
      </div>
      <section className="scene-reference-heading" aria-labelledby="shuttle-bus-asp"><h2 id="shuttle-bus-asp">Shuttle Bus ASP</h2></section>
    </aside>
  );
}
