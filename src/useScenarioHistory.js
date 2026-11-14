import {useCallback, useMemo, useReducer} from 'react';
import {createScenarioHistory, reduceScenarioHistory} from './domain/scenarioHistory';

export function useScenarioHistory(initialScenario, normalize) {
  const [history, dispatch] = useReducer(
    (previous, action) => reduceScenarioHistory(previous, action, normalize),
    initialScenario,
    initial => createScenarioHistory(normalize(typeof initial === 'function' ? initial() : initial)),
  );
  const scenario = useMemo(() => JSON.parse(history.present), [history.present]);
  const edit = useCallback(value => dispatch({type:'edit', value}), []);
  const replace = useCallback(value => dispatch({type:'replace', value}), []);
  const reset = useCallback(value => dispatch({type:'reset', value}), []);
  const undo = useCallback(() => dispatch({type:'undo'}), []);
  const redo = useCallback(() => dispatch({type:'redo'}), []);
  return {scenario, edit, replace, reset, undo, redo, canUndo:history.past.length > 0, canRedo:history.future.length > 0};
}
