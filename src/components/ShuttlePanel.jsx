import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight, GripHorizontal, X } from 'lucide-react';
import { EASE_DRAWER } from './beui/lib/ease';
import { ActionButton } from './ProUI';
import './ShuttlePanel.css';

/** Nonmodal slide-out: the canvas and collapsed rail remain available. */
export function MovementPanel({ open, triggerRef, onClose, children, titleId, descriptionId, variant = 'shuttle', resizeLabel }) {
  const panel = useRef(null);
  const manualPosition = useRef(null);
  const manualSize = useRef(null);
  const drag = useRef(null);
  const frame = useRef(null);
  const reduceMotion = useReducedMotion();
  const [placement, setPlacement] = useState({ mobile: false, left: 12, top: 12, width: 320 });

  function constrain(position, width, height) {
    return {
      left: Math.max(8, Math.min(position.left, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(position.top, window.innerHeight - height - 8)),
    };
  }

  function paintPosition(position) {
    if (!panel.current) return;
    panel.current.style.left = position.left + 'px';
    panel.current.style.top = position.top + 'px';
    if (position.width !== undefined) panel.current.style.width = position.width + 'px';
    if (position.height !== undefined) panel.current.style.height = position.height + 'px';
  }

  function resizedBox(origin, edge, dx, dy) {
    const minWidth = Math.min(variant === 'mission' ? 300 : 280, window.innerWidth - 16);
    const minHeight = Math.min(variant === 'mission' ? 300 : 220, window.innerHeight - 16);
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    let { left, top, width, height } = origin;
    let right = left + width, bottom = top + height;
    if (edge.includes('w')) left = clamp(left + dx, 8, right - minWidth);
    if (edge.includes('e')) right = clamp(right + dx, left + minWidth, window.innerWidth - 8);
    if (edge.includes('n')) top = clamp(top + dy, 8, bottom - minHeight);
    if (edge.includes('s')) bottom = clamp(bottom + dy, top + minHeight, window.innerHeight - 8);
    return { left, top, width: right - left, height: bottom - top };
  }

  function finishMove(cancel = false) {
    if (!drag.current) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const position = cancel ? drag.current.origin : drag.current.pending;
    const pointer = drag.current.pointer;
    const resizing = drag.current.edge;
    drag.current = null;
    manualPosition.current = { left: position.left, top: position.top };
    if (resizing) manualSize.current = { width: position.width, height: position.height };
    paintPosition(position);
    setPlacement(previous => ({ ...previous, ...position }));
    if (panel.current) {
      delete panel.current.dataset.dragging;
      delete panel.current.dataset.resizing;
      if (panel.current.hasPointerCapture(pointer)) panel.current.releasePointerCapture(pointer);
    }
  }

  function startMove(event) {
    const resizeHandle = event.target.closest('[data-popup-resize]');
    const handle = event.target.closest('[data-movement-drag-handle]');
    if (event.button !== 0 || drag.current || (!resizeHandle && (!handle || event.target.closest('button, input, select, a')))) return;
    event.preventDefault();
    const host = panel.current;
    const position = manualPosition.current || { left: placement.left, top: placement.top };
    const origin = resizeHandle ? { ...position, width: host.offsetWidth, height: host.offsetHeight } : position;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, origin, pending: origin,
      edge: resizeHandle?.dataset.popupResize, width: host.offsetWidth, height: host.offsetHeight };
    if (resizeHandle) { host.dataset.resizing = 'true'; host.dataset.resized = 'true'; }
    else host.dataset.dragging = 'true';
    host.setPointerCapture(event.pointerId);
    (resizeHandle ? host.querySelector('.si-popup-resize-corner') : handle)?.focus({ preventScroll: true });
  }

  function move(event) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    current.pending = current.edge
      ? resizedBox(current.origin, current.edge, event.clientX - current.x, event.clientY - current.y)
      : constrain({ left: current.origin.left + event.clientX - current.x,
        top: current.origin.top + event.clientY - current.y }, current.width, current.height);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (drag.current) paintPosition(drag.current.pending);
    });
  }

  function moveKey(event) {
    const resizeHandle = event.target.matches('[data-popup-resize]');
    if (!resizeHandle && !event.target.matches('[data-movement-drag-handle]')) return;
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 20;
    const origin = manualPosition.current || placement;
    const position = resizeHandle
      ? resizedBox({ ...origin, width: panel.current.offsetWidth, height: panel.current.offsetHeight }, 'se', delta[0] * step, delta[1] * step)
      : constrain({ left: origin.left + delta[0] * step, top: origin.top + delta[1] * step }, panel.current.offsetWidth, panel.current.offsetHeight);
    manualPosition.current = { left: position.left, top: position.top };
    if (resizeHandle) manualSize.current = { width: position.width, height: position.height };
    setPlacement(previous => ({ ...previous, ...position }));
  }

  useLayoutEffect(() => {
    if (!open) return;
    manualPosition.current = null;
    const rail = triggerRef.current?.closest('.studio-icon-rail');
    const anchor = rail || triggerRef.current?.closest('.scenario-inspector');
    function measure() {
      if (drag.current) return;
      const mobile = window.matchMedia('(max-width:1023px)').matches;
      const bounds = anchor?.getBoundingClientRect();
      const right = rail && bounds?.width ? Math.max(12, window.innerWidth - bounds.left + 10) : 12;
      const anchored = rail && bounds?.width
        ? { mobile, right, bottom: Math.max(12, window.innerHeight - bounds.bottom), width: Math.min(340, window.innerWidth - right - 12) }
        : mobile || !bounds?.width
        ? { mobile, right: 12, bottom: 12, width: Math.min(340, window.innerWidth - 24) }
        : { mobile, right: Math.max(8, window.innerWidth - bounds.right + 8),
          bottom: Math.max(8, window.innerHeight - bounds.bottom + 8), width: Math.min(360, bounds.width - 16) };
      const width = Math.min(manualSize.current?.width || anchored.width, window.innerWidth - 16);
      const height = Math.min(manualSize.current?.height || panel.current?.offsetHeight || 320, window.innerHeight - 16);
      const position = constrain(manualPosition.current || { left: window.innerWidth - anchored.right - width,
        top: window.innerHeight - anchored.bottom - height }, width, height);
      if (manualPosition.current) manualPosition.current = position;
      const next = { mobile, width, height: manualSize.current ? height : undefined, ...position };
      setPlacement(previous => Object.keys(next).every(key => previous[key] === next[key]) ? previous : next);
    }
    measure();
    const observer = new ResizeObserver(measure);
    if (anchor) observer.observe(anchor);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer.disconnect();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      drag.current = null;
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const host = panel.current;
    const trigger = triggerRef.current;
    const focus = requestAnimationFrame(() => (host?.querySelector('input[type="search"]') || host?.querySelector('select'))?.focus({ preventScroll: true }));
    function escape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      if (drag.current) { finishMove(true); return; }
      onClose();
    }
    document.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener('keydown', escape);
      // Do not pull focus away from a diagram control the user already selected.
      if (!host?.contains(document.activeElement) && document.activeElement !== document.body) return;
      const target = trigger?.getClientRects().length && !trigger.disabled
        ? trigger : document.querySelector('.mobile-panes [aria-pressed="true"]');
      target?.focus({ preventScroll: true });
    };
  }, [open, onClose, triggerRef]);

  return createPortal(<AnimatePresence>
    {open && <motion.section key={variant} ref={panel} className={'si-shuttle-panel si-movement-panel-' + variant}
      role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={descriptionId}
      style={{ left: placement.left, top: placement.top, width: placement.width, height: placement.height }}
      data-resized={placement.height !== undefined || undefined}
      onPointerDown={startMove} onPointerMove={move} onPointerUp={event => { if (drag.current?.pointer === event.pointerId) { move(event); finishMove(); } }}
      onPointerCancel={() => finishMove(true)} onLostPointerCapture={() => finishMove(true)} onKeyDown={moveKey}
      onKeyDownCapture={event => { if (event.key === 'Escape' && drag.current) { event.preventDefault(); event.stopPropagation(); finishMove(true); } }}
      initial={reduceMotion ? false : { opacity: 0, x: placement.mobile ? 0 : 30, y: 20 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: reduceMotion || placement.mobile ? 0 : 20, y: reduceMotion ? 0 : 16, pointerEvents: 'none' }}
      transition={{ duration: reduceMotion ? 0 : .24, ease: EASE_DRAWER }}>
      {children}
      {['n', 'e', 's', 'w', 'nw', 'ne', 'sw'].map(edge => <span key={edge} className={'si-popup-resize si-popup-resize-' + edge} data-popup-resize={edge} aria-hidden="true"/>)}
      <button type="button" className="si-popup-resize si-popup-resize-se si-popup-resize-corner" data-popup-resize="se"
        aria-label={'Resize ' + (resizeLabel || (variant === 'mission' ? 'Mission ID' : 'Add Shuttle Train')) + ' Popup'}
        aria-description="Drag a corner or edge to resize, or use the arrow keys.">
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true"><path d="m3 10 7-7M7 10l3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
      </button>
    </motion.section>}
  </AnimatePresence>, document.body);
}

export function ShuttlePanel({ open, triggerRef, onClose, children, title = 'Add Shuttle Train' }) {
  const titleId = useId();
  return <MovementPanel open={open} triggerRef={triggerRef} onClose={onClose} titleId={titleId} descriptionId={titleId + '-description'} resizeLabel={title}>
      <header className="si-shuttle-panel-head" data-movement-drag-handle tabIndex={0} role="group"
        aria-label={'Move ' + title + ' Popup'} aria-description="Drag to move, or use the arrow keys.">
        <div><span><ArrowLeftRight size={14} aria-hidden/>Train Movement</span><h2 id={titleId}>{title}</h2></div>
        <GripHorizontal className="si-popup-grip" size={16} aria-hidden/>
        <ActionButton variant="ghost" size="icon" aria-label={'Close ' + title} onClick={onClose}><X size={16} aria-hidden/></ActionButton>
      </header>
      <div className="si-shuttle-panel-body">
        <p id={titleId + '-description'}>Choose the stations and track. The diagram stays interactive.</p>
        {children}
      </div>
  </MovementPanel>;
}
