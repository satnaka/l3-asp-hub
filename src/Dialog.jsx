import React from 'react';
import {titleCase} from './titleCase';
import { X } from 'lucide-react';
import { ActionButton, PanelDialog, PanelDialogTitle } from './components/ProUI';

export function Dialog({ title, eyebrow, close, children, wide = false, drawer = false, layerClassName = '' }) {
  const panel = ['studio-dialog', wide && 'wide', drawer && 'drawer'].filter(Boolean).join(' ');
  return (
    <PanelDialog open className={'studio-dialog-layer '+layerClassName} onOpenChange={open => { if (!open) close(); }}
      backdropClassName="studio-dialog-backdrop"
      viewportClassName={drawer ? 'studio-drawer-viewport' : undefined}
      panelClassName={panel}>
      <header className="dialog-head">
        <div>
          <small className="eyebrow">{titleCase(eyebrow || 'Line 3 Studio')}</small>
          <PanelDialogTitle as="h2">{titleCase(title)}</PanelDialogTitle>
        </div>
        <ActionButton variant="ghost" size="icon" className="icon-btn" aria-label="Close dialog" onClick={close}>
          <X size={18} aria-hidden />
        </ActionButton>
      </header>
      {children}
    </PanelDialog>
  );
}
