import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight, X } from 'lucide-react';
import { EASE_DRAWER } from './beui/lib/ease';
import { ActionButton } from './ProUI';
import './ShuttlePanel.css';

export function ShuttlePanel({ open, triggerRef, onClose, children, title = 'Add Shuttle Train' }) {
  const panel = useRef(null);
  const titleId = useId();
  const reduceMotion = useReducedMotion();
  const [placement, setPlacement] = useState({ mobile: false, right: 12, bottom: 12, width: 320 });

  useLayoutEffect(() => {
    if (!open) return;
    const inspector = triggerRef.current?.closest('.scenario-inspector');
    function measure() {
      const mobile = window.matchMedia('(max-width:1023px)').matches;
      const bounds = inspector?.getBoundingClientRect();
      const next = mobile || !bounds?.width
        ? { mobile, right: 12, bottom: 12, width: Math.min(340, window.innerWidth - 24) }
        : { mobile, right: Math.max(8, window.innerWidth - bounds.right + 8),
          bottom: Math.max(8, window.innerHeight - bounds.bottom + 8), width: Math.min(360, bounds.width - 16) };
      setPlacement(previous => Object.keys(next).every(key => previous[key] === next[key]) ? previous : next);
    }
    measure();
    const observer = new ResizeObserver(measure);
    if (inspector) observer.observe(inspector);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const host = panel.current;
    const focus = requestAnimationFrame(() => host?.querySelector('select')?.focus({ preventScroll: true }));
    function escape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      onClose();
    }
    document.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener('keydown', escape);
      // Do not pull focus away from a diagram control the user already selected.
      if (!host?.contains(document.activeElement) && document.activeElement !== document.body) return;
      const trigger = triggerRef.current;
      const target = trigger?.getClientRects().length && !trigger.disabled
        ? trigger : document.querySelector('.mobile-panes [aria-pressed="true"]');
      target?.focus({ preventScroll: true });
    };
  }, [open, onClose, triggerRef]);

  return createPortal(<AnimatePresence>
    {open && <motion.section key="shuttle-panel" ref={panel} className="si-shuttle-panel"
      role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={titleId + '-description'}
      style={{ right: placement.right, bottom: placement.bottom, width: placement.width }}
      initial={reduceMotion ? false : { opacity: 0, x: placement.mobile ? 0 : 30, y: 20 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: reduceMotion || placement.mobile ? 0 : 20, y: reduceMotion ? 0 : 16, pointerEvents: 'none' }}
      transition={{ duration: reduceMotion ? 0 : .24, ease: EASE_DRAWER }}>
      <header className="si-shuttle-panel-head">
        <div><span><ArrowLeftRight size={14} aria-hidden/>Train Movement</span><h2 id={titleId}>{title}</h2></div>
        <ActionButton variant="ghost" size="icon" aria-label={'Close ' + title} onClick={onClose}><X size={16} aria-hidden/></ActionButton>
      </header>
      <div className="si-shuttle-panel-body">
        <p id={titleId + '-description'}>Choose the stations and track. The diagram stays interactive.</p>
        {children}
      </div>
    </motion.section>}
  </AnimatePresence>, document.body);
}
