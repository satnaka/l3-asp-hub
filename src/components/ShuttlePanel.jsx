import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight, GripHorizontal, X } from 'lucide-react';
import { EASE_DRAWER } from './beui/lib/ease';
import { ActionButton } from './ProUI';
import './ShuttlePanel.css';

/** Nonmodal slide-out: the canvas and collapsed rail remain available. */
export function MovementPanel({ open, triggerRef, onClose, children, titleId, descriptionId, variant = 'shuttle' }) {
  const panel = useRef(null);
  const manualPosition = useRef(null);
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
  }

  function finishMove(cancel = false) {
    if (!drag.current) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const position = cancel ? drag.current.origin : drag.current.pending;
    const pointer = drag.current.pointer;
    drag.current = null;
    manualPosition.current = position;
    paintPosition(position);
    setPlacement(previous => ({ ...previous, ...position }));
    if (panel.current) {
      delete panel.current.dataset.dragging;
      if (panel.current.hasPointerCapture(pointer)) panel.current.releasePointerCapture(pointer);
    }
  }

  function startMove(event) {
    const handle = event.target.closest('[data-movement-drag-handle]');
    if (event.button !== 0 || !handle || event.target.closest('button, input, select, a') || drag.current) return;
    event.preventDefault();
    const host = panel.current;
    const origin = manualPosition.current || { left: placement.left, top: placement.top };
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, origin, pending: origin,
      width: host.offsetWidth, height: host.offsetHeight };
    host.dataset.dragging = 'true';
    host.setPointerCapture(event.pointerId);
    handle.focus({ preventScroll: true });
  }

  function move(event) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    current.pending = constrain({ left: current.origin.left + event.clientX - current.x,
      top: current.origin.top + event.clientY - current.y }, current.width, current.height);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (drag.current) paintPosition(drag.current.pending);
    });
  }

  function moveKey(event) {
    if (!event.target.matches('[data-movement-drag-handle]')) return;
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 20;
    const origin = manualPosition.current || placement;
    const position = constrain({ left: origin.left + delta[0] * step, top: origin.top + delta[1] * step }, panel.current.offsetWidth, panel.current.offsetHeight);
    manualPosition.current = position;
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
      const height = panel.current?.offsetHeight || 320;
      const position = constrain(manualPosition.current || { left: window.innerWidth - anchored.right - anchored.width,
        top: window.innerHeight - anchored.bottom - height }, anchored.width, height);
      if (manualPosition.current) manualPosition.current = position;
      const next = { mobile, width: anchored.width, ...position };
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
      style={{ left: placement.left, top: placement.top, width: placement.width }}
      onPointerDown={startMove} onPointerMove={move} onPointerUp={event => { if (drag.current?.pointer === event.pointerId) { move(event); finishMove(); } }}
      onPointerCancel={() => finishMove(true)} onLostPointerCapture={() => finishMove(true)} onKeyDown={moveKey}
      onKeyDownCapture={event => { if (event.key === 'Escape' && drag.current) { event.preventDefault(); event.stopPropagation(); finishMove(true); } }}
      initial={reduceMotion ? false : { opacity: 0, x: placement.mobile ? 0 : 30, y: 20 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: reduceMotion || placement.mobile ? 0 : 20, y: reduceMotion ? 0 : 16, pointerEvents: 'none' }}
      transition={{ duration: reduceMotion ? 0 : .24, ease: EASE_DRAWER }}>
      {children}
    </motion.section>}
  </AnimatePresence>, document.body);
}

export function ShuttlePanel({ open, triggerRef, onClose, children, title = 'Add Shuttle Train' }) {
  const titleId = useId();
  return <MovementPanel open={open} triggerRef={triggerRef} onClose={onClose} titleId={titleId} descriptionId={titleId + '-description'}>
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
