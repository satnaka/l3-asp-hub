import {scenarioSnapshot} from './scenarioLibrary.js';

export const SCENARIO_HISTORY_LIMIT = 100;

// Keep serialized snapshots so later edits cannot mutate a previous step.
// History belongs to the working scenario, not a saved library record.
export function createScenarioHistory(scenario, limit = SCENARIO_HISTORY_LIMIT) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('History limit must be a positive integer.');
  return {past:[], present:scenarioSnapshot(scenario), future:[], limit};
}

export function reduceScenarioHistory(history, action, normalize = value => value) {
  if (action.type === 'undo') {
    if (!history.past.length) return history;
    return {...history, past:history.past.slice(0, -1), present:history.past.at(-1), future:[history.present, ...history.future]};
  }
  if (action.type === 'redo') {
    if (!history.future.length) return history;
    return {...history, past:[...history.past, history.present].slice(-history.limit), present:history.future[0], future:history.future.slice(1)};
  }
  if (!['edit', 'replace', 'reset'].includes(action.type)) return history;
  const value = typeof action.value === 'function' ? action.value(JSON.parse(history.present)) : action.value;
  const next = normalize(value);
  if (action.type === 'reset') return createScenarioHistory(next, history.limit);
  const present = scenarioSnapshot(next);
  if (present === history.present) return history;
  // A save acknowledgement updates the current value without becoming an edit.
  if (action.type === 'replace') return {...history, present};
  return {...history, past:[...history.past, history.present].slice(-history.limit), present, future:[]};
}

const nativeEditingSelector = 'input,textarea,select,[role="textbox"],[contenteditable]:not([contenteditable="false"]),[role="dialog"],[role="alertdialog"],dialog';

export function scenarioHistoryShortcut(event, {dialogOpen = false} = {}) {
  if (event.defaultPrevented || event.isComposing || event.altKey || dialogOpen || !(event.ctrlKey || event.metaKey)) return null;
  const path = event.composedPath?.() || [event.target];
  if (path.some(target => target?.isContentEditable || target?.closest?.(nativeEditingSelector))) return null;
  const key = event.key?.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';
  return null;
}
