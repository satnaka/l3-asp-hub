import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { ActionButton } from '../components/ProUI';

const storageKey = 'line3-asp-duration-v1';
const idle = { elapsedMs: 0, startedAt: null, firstStartedAt: null, endedAt: null, stopped: false };
const riyadhTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Riyadh', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const riyadhDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Riyadh', day: '2-digit', month: 'short', year: 'numeric',
});
const isTimestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;

export function resetAspTimer() {
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // The timer can still run in memory when browser storage is unavailable.
  }
}

function restore(scenarioKey) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(storageKey));
    if (saved?.scenarioKey === scenarioKey &&
        Number.isSafeInteger(saved.elapsedMs) && saved.elapsedMs >= 0 &&
        (saved.startedAt === null || isTimestamp(saved.startedAt))) {
      // Older timers only stored the current run's start and accumulated duration.
      const firstStartedAt = isTimestamp(saved.firstStartedAt) ? saved.firstStartedAt :
        saved.elapsedMs === 0 ? saved.startedAt : null;
      return { elapsedMs: saved.elapsedMs, startedAt: saved.startedAt, firstStartedAt,
        endedAt: isTimestamp(saved.endedAt) ? saved.endedAt : null, stopped: saved.stopped === true };
    }
  } catch {
    // A missing or unreadable session starts idle.
  }
  return idle;
}

function elapsedAt(timer, now) {
  return timer.elapsedMs + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
}

function formatDuration(seconds) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

function Timestamp({label, value}) {
  return <div>
    <dt>{label}</dt>
    <dd>{value === null ? 'Unavailable' : <time dateTime={new Date(value).toISOString()}>
      {riyadhDate.format(value)} · {riyadhTime.format(value)}
    </time>}</dd>
  </div>;
}

export function AspTimer({ scenarioKey }) {
  const [timer, setTimer] = useState(() => restore(scenarioKey));
  const [now, setNow] = useState(Date.now);
  const actionRef = useRef(null);
  const running = timer.startedAt !== null;
  const hasRun = running || timer.endedAt !== null || timer.elapsedMs > 0;
  const action = running ? 'Pause' : hasRun && !timer.stopped ? 'Resume' : 'Start';

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({ scenarioKey, ...timer }));
    } catch {
      // Storage is optional.
    }
  }, [scenarioKey, timer]);

  useEffect(() => {
    let timeout;
    function tick() {
      clearTimeout(timeout);
      const time = Date.now();
      setNow(time);
      const untilClockTick = 1000 - time % 1000;
      const untilDurationTick = running ? 1000 - elapsedAt(timer, time) % 1000 : Infinity;
      timeout = setTimeout(tick, Math.min(untilClockTick, untilDurationTick));
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [running, timer]);

  function finish(stopped) {
    const time = Date.now();
    setNow(time);
    setTimer({ ...timer, elapsedMs: elapsedAt(timer, time), startedAt: null, endedAt: time, stopped });
    if (stopped) actionRef.current?.focus();
  }

  function start() {
    const time = Date.now();
    setNow(time);
    if (action === 'Resume') {
      setTimer({ ...timer, startedAt: time, endedAt: null });
    } else {
      setTimer({ ...idle, firstStartedAt: time, startedAt: time });
    }
  }

  return (
    <div className="l3-asp-timer" role="group" aria-label="ASP Timer" data-running={running}>
      <div className="l3-timer-strip">
        <div className="l3-riyadh-clock" aria-label="Riyadh Time (KSA)" aria-live="off">
          <span>KSA</span><time dateTime={new Date(now).toISOString()}>{riyadhTime.format(now)}</time>
        </div>
        <span className="l3-timer-divider" aria-hidden="true" />
        <span className="l3-timer-readout" role="timer" aria-label="Elapsed ASP Duration" aria-live="off">
          {formatDuration(Math.floor(elapsedAt(timer, now) / 1000))}
        </span>
        <div className="l3-timer-controls">
          <ActionButton ref={actionRef} type="button" size="icon" variant="secondary" className="l3-timer-action"
            aria-label={action + ' ASP Timer'} onClick={running ? () => finish(false) : start}>
            {running ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          </ActionButton>
          {hasRun && !timer.stopped && <ActionButton type="button" size="icon" variant="ghost"
            className="l3-timer-stop" aria-label="Stop ASP Timer" onClick={() => finish(true)}>
            <Square size={13} aria-hidden="true" />
          </ActionButton>}
          {timer.stopped && hasRun && <ActionButton type="button" size="icon" variant="ghost" className="l3-timer-reset"
            aria-label="Reset ASP Timer"
            onClick={() => { setTimer(idle); actionRef.current?.focus(); }}>
            <RotateCcw size={13} aria-hidden="true" />
          </ActionButton>}
        </div>
      </div>
      {!running && hasRun && <dl className="l3-timer-range" aria-label="Session Times in Riyadh">
        <Timestamp label="Started" value={timer.firstStartedAt}/>
        <Timestamp label={timer.stopped ? 'Ended' : 'Paused'} value={timer.endedAt}/>
      </dl>}
    </div>
  );
}
