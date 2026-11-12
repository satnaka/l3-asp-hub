import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, CircleAlert, Download } from 'lucide-react';
import { ActionButton } from './ProUI';
import './NotificationIsland.css';

const Notifications = createContext(null);
export const useNotifications = () => useContext(Notifications);

export function NotificationProvider({children}) {
  const [notice, setNotice] = useState(null);
  const [job, setJob] = useState(null);
  const reducedMotion = useReducedMotion();
  const actions = useMemo(() => ({
    notify(text, kind = 'success') { setNotice({text, kind}); },
    beginExport(controller, label) {
      setNotice(null);
      setJob({controller, text: 'Preparing ' + label, percent: 0});
    },
    updateExport(controller, fraction) {
      const percent = Math.round(100 * fraction);
      setJob(previous => previous?.controller === controller && percent !== previous.percent
        ? {...previous, percent} : previous);
    },
    endExport(controller) {
      setJob(previous => previous?.controller === controller ? null : previous);
    },
  }), []);
  const busy = Boolean(job);
  useEffect(() => {
    if (!notice || busy) return;
    const timer = window.setTimeout(() => setNotice(null), notice.kind === 'error' ? 5000 : 3000);
    return () => window.clearTimeout(timer);
  }, [notice, busy]);

  const current = job || notice;
  const Icon = busy ? Download : notice?.kind === 'error' ? CircleAlert : Check;
  return <Notifications.Provider value={actions}>
    {children}
    {createPortal(<div className="notification-slot">
      <span className="sr-only" role="status" aria-atomic="true">{current?.text}</span>
      <AnimatePresence>
        {current && <motion.div key="island" className="notification-island"
          data-kind={busy ? 'progress' : notice.kind}
          layout={reducedMotion ? false : 'size'}
          initial={{opacity:0, y:reducedMotion ? 0 : -7}}
          animate={{opacity:1, y:0}} exit={{opacity:0, y:reducedMotion ? 0 : -5}}
          transition={{duration:reducedMotion ? 0 : 0.18, layout:{type:'spring',stiffness:450,damping:40}}}>
          <Icon size={16} className="notification-icon" aria-hidden="true"/>
          <span className="notification-text" aria-hidden="true">{current.text}</span>
          {job && <>
            <span className="notification-percent" role="progressbar" aria-label="GIF export progress"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.percent}>{job.percent}%</span>
            <ActionButton variant="plain" type="button" className="notification-cancel" onClick={() => job.controller.abort()}>Cancel</ActionButton>
          </>}
        </motion.div>}
      </AnimatePresence>
    </div>, document.body)}
  </Notifications.Provider>;
}
