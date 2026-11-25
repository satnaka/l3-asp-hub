import { useEffect, useState } from 'react';
import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, safePolygon, shift, size,
  useClick, useDismiss, useFloating, useHover, useInteractions, useMergeRefs, useRole,
} from '@floating-ui/react';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { ActionButton } from './ProUI';
import { normalizeAlternativeTriggers, triggerSummary } from '../domain/scenarioTriggers.js';
import './AlternativeTriggerMenu.css';

export function AlternativeTriggerMenu({ entry, compact=false, disabled, onManage, onMenuOpenChange, buttonRef }) {
  const [open, setOpen] = useState(false);
  const { refs, context, floatingStyles } = useFloating({
    open, onOpenChange:setOpen, placement:'bottom-start', whileElementsMounted:autoUpdate,
    middleware:[offset(5), flip({padding:8}), shift({padding:8}), size({
      padding:8, apply({ availableHeight, elements }) {
        elements.floating.style.setProperty('--trigger-menu-space', Math.max(0, availableHeight) + 'px');
      },
    })],
  });
  const setReference = useMergeRefs([refs.setReference, buttonRef]);
  const hover = useHover(context, { enabled:compact && !disabled && !onMenuOpenChange, mouseOnly:true, delay:{open:150,close:80}, handleClose:safePolygon() });
  const click = useClick(context, { enabled:!disabled });
  const dismiss = useDismiss(context);
  const role = useRole(context, {role:'dialog'});
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, click, dismiss, role]);
  const alternatives = normalizeAlternativeTriggers(entry.scenario.alternativeTriggers, entry.scenario);
  const visible = open && !disabled && alternatives.length > 0;
  useEffect(() => {
    if (!visible || !onMenuOpenChange) return;
    onMenuOpenChange(true, entry.id);
    return () => onMenuOpenChange(false, entry.id);
  }, [visible, entry.id, onMenuOpenChange]);
  if (!alternatives.length) return null;

  function choose(group, action) {
    refs.domReference.current?.focus({preventScroll:true});
    setOpen(false);
    onManage(group, action);
  }
  return <>
    <ActionButton ref={setReference} type="button" size="sm" variant="ghost" disabled={disabled}
      className={compact ? 'sm-alternatives sm-manage-triggers' : 'l3-preview-action'}
      aria-label={'Manage alternative triggers for ' + entry.name} data-tour="manage-trigger" data-tour-entry={entry.id}
      {...getReferenceProps()}>
      {compact ? '+' + alternatives.length : 'Manage triggers'}<ChevronDown size={12} aria-hidden/>
    </ActionButton>
    {visible && <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
        <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()}
          className="alternative-trigger-menu" aria-label={'Alternative triggers for ' + entry.name} tabIndex={-1}
          data-tour="choose-alternative" data-tour-entry={entry.id}>
          <h3>Alternative triggers</h3>
          <ul>{alternatives.map(group => {
            const summary = triggerSummary(group);
            return <li key={summary}>
              <span>{summary}</span>
              <ActionButton variant="ghost" size="sm" aria-label={'Edit trigger ' + summary} onClick={() => choose(group, 'edit')}>
                <Pencil size={13} aria-hidden/>Edit
              </ActionButton>
              <ActionButton variant="ghost" size="sm" className="trigger-remove" aria-label={'Remove trigger ' + summary} onClick={() => choose(group, 'remove')}>
                <Trash2 size={13} aria-hidden/>Remove
              </ActionButton>
            </li>;
          })}</ul>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}
