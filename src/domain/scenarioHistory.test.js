import assert from 'node:assert/strict';
import test from 'node:test';
import {createScenarioHistory, reduceScenarioHistory, scenarioHistoryShortcut, SCENARIO_HISTORY_LIMIT} from './scenarioHistory.js';
import {scenarioSnapshot, saveScenarioRecord} from './scenarioLibrary.js';

const empty = () => ({failedPoints:[], ra:[], tp:[], blockedTracks:[], plan:null, movements:[], strandedTrains:[], includeSuggested:false, emptyStart:true});
const scenario = history => JSON.parse(history.present);
const edit = (history, value) => reduceScenarioHistory(history, {type:'edit', value});
const undo = history => reduceScenarioHistory(history, {type:'undo'});
const redo = history => reduceScenarioHistory(history, {type:'redo'});

test('each scenario action restores all of its fields in one undo and redo step', () => {
  const initial = empty();
  const marker = {id:'marker-a', trainId:'007-A', from:'3A1', to:'3A2', track:1, position:.35};
  const actions = [
    value => ({...value, failedPoints:['P03']}),
    value => ({...value, ra:[1, 2]}),
    value => ({...value, tp:[3]}),
    value => ({...value, blockedTracks:[{station:'3A1', track:1}, {station:'3A1', track:2}]}),
    value => ({...value, movements:[{kind:'mission', mission:1539}, {kind:'shuttle', from:'3A1', to:'3A2', track:2}], includeSuggested:true}),
    value => ({...value, movements:[value.movements[1]], includeSuggested:false, movementsEdited:true}),
    value => ({...value, movements:[{...value.movements[0], to:'3B1'}]}),
    value => ({...value, strandedTrains:[marker]}),
    value => ({...value, strandedTrains:[{...marker, trainId:'008-b', from:'3E6', to:'3F1', track:2, position:.71}]}),
    value => ({...value, strandedTrains:[]}),
  ];
  let history = createScenarioHistory(initial);
  const snapshots = [history.present];
  for (const action of actions) {
    history = edit(history, action);
    snapshots.push(history.present);
  }
  assert.equal(history.past.length, actions.length, 'bulk station and movement changes are single actions');
  for (let i = snapshots.length - 2; i >= 0; i--) {
    history = undo(history);
    assert.equal(history.present, snapshots[i]);
  }
  assert.equal(undo(history), history, 'undo at the starting point is a no-op');
  for (let i = 1; i < snapshots.length; i++) {
    history = redo(history);
    assert.equal(history.present, snapshots[i]);
  }
  assert.equal(redo(history), history, 'redo at the latest edit is a no-op');
  assert.deepEqual(initial, empty());
});

test('an edit after undo creates a new branch and cannot redo the discarded edit', () => {
  let history = createScenarioHistory(empty());
  history = edit(history, value => ({...value, failedPoints:['P01']}));
  const first = history.present;
  history = edit(history, value => ({...value, ra:[1]}));
  history = undo(history);
  assert.equal(history.present, first);
  history = edit(history, value => ({...value, tp:[2]}));
  assert.deepEqual(history.future, []);
  assert.equal(redo(history), history);
  assert.deepEqual(scenario(history).ra, []);
  assert.deepEqual(scenario(history).tp, [2]);
  assert.equal(undo(history).present, first);
});

test('semantic no-ops retain history identity and keep an available redo', () => {
  let history = createScenarioHistory({...empty(), failedPoints:['P02','P01'], ra:[2,1]});
  history = undo(edit(history, value => ({...value, tp:[3]})));
  const reordered = {...scenario(history), failedPoints:['P01','P02','P01'], ra:[1,2]};
  assert.equal(edit(history, reordered), history);
  assert.equal(edit(history, value => value), history);
  assert.equal(history.future.length, 1);
  assert.deepEqual(scenario(redo(history)).tp, [3]);
});

test('history is bounded, retains recent actions, and bounds redo round trips', () => {
  let history = createScenarioHistory(empty());
  for (let i = 1; i <= SCENARIO_HISTORY_LIMIT + 7; i++) {
    history = edit(history, value => ({...value, strandedTrains:[{id:'marker', trainId:String(i), from:'3A1', to:'3A2', track:1, position:.5}]}));
  }
  assert.equal(history.past.length, SCENARIO_HISTORY_LIMIT);
  const latest = history.present;
  for (let i = 0; i < SCENARIO_HISTORY_LIMIT + 1; i++) history = undo(history);
  assert.equal(scenario(history).strandedTrains[0].trainId, '7', 'oldest discarded edits are unreachable');
  assert.equal(history.future.length, SCENARIO_HISTORY_LIMIT);
  for (let i = 0; i < SCENARIO_HISTORY_LIMIT + 1; i++) history = redo(history);
  assert.equal(history.present, latest);
  assert.equal(history.past.length, SCENARIO_HISTORY_LIMIT);
});

test('opening or creating a workspace resets both directions, even for the same scenario', () => {
  let history = createScenarioHistory(empty(), 3);
  history = edit(history, value => ({...value, failedPoints:['P01']}));
  history = undo(edit(history, value => ({...value, ra:[1]})));
  const reopened = reduceScenarioHistory(history, {type:'reset', value:scenario(history)});
  assert.equal(reopened.present, history.present);
  assert.deepEqual(reopened.past, []);
  assert.deepEqual(reopened.future, []);
  assert.equal(reopened.limit, 3);
  const fresh = reduceScenarioHistory(history, {type:'reset', value:empty()});
  assert.equal(fresh.present, scenarioSnapshot(empty()));
  assert.equal(undo(fresh), fresh);
  assert.equal(redo(fresh), fresh);
});

test('saved acknowledgement keeps local history, and undo only changes the draft snapshot', () => {
  let history = edit(createScenarioHistory(empty()), value => ({...value, failedPoints:['P03']}));
  const saved = saveScenarioRecord([], {name:'Draft', scenario:scenario(history), now:100, newId:'saved-a'});
  const savedBefore = structuredClone(saved);
  const baseline = scenarioSnapshot(saved.entry.scenario);
  history = reduceScenarioHistory(history, {type:'replace', value:saved.entry.scenario});
  assert.equal(history.past.length, 1);
  assert.equal(history.present, baseline, 'saved current state is clean');
  history = undo(history);
  assert.notEqual(history.present, baseline, 'undo is dirty relative to the saved baseline');
  assert.deepEqual(saved, savedBefore, 'history never mutates the saved record');
  history = redo(history);
  assert.equal(history.present, baseline, 'redo to the saved state is clean again');
});

test('snapshot storage isolates supplied values and functional update arguments', () => {
  const initial = empty();
  let history = createScenarioHistory(initial);
  initial.failedPoints.push('P31');
  assert.deepEqual(scenario(history).failedPoints, []);
  history = edit(history, value => {
    value.failedPoints.push('P02');
    return value;
  });
  assert.deepEqual(scenario(history).failedPoints, ['P02']);
  assert.deepEqual(scenario(undo(history)).failedPoints, []);
  const normalized = reduceScenarioHistory(history, {type:'edit', value:{...scenario(history), failedPoints:['bad']}},
    value => ({...value, failedPoints:value.failedPoints.filter(point => point === 'P02')}));
  assert.deepEqual(scenario(normalized).failedPoints, [], 'the same normalizer is applied before recording an edit');
});

test('history shortcuts support platform conventions without claiming unrelated keys', () => {
  const event = {key:'z', ctrlKey:true, target:null};
  assert.equal(scenarioHistoryShortcut(event), 'undo');
  assert.equal(scenarioHistoryShortcut({...event, ctrlKey:false, metaKey:true}), 'undo');
  assert.equal(scenarioHistoryShortcut({...event, shiftKey:true}), 'redo');
  assert.equal(scenarioHistoryShortcut({...event, ctrlKey:false, metaKey:true, key:'Z', shiftKey:true}), 'redo');
  assert.equal(scenarioHistoryShortcut({...event, key:'y'}), 'redo');
  for (const overrides of [{ctrlKey:false}, {key:'s'}, {altKey:true}, {defaultPrevented:true}, {isComposing:true}, {key:'y', shiftKey:true}]) {
    assert.equal(scenarioHistoryShortcut({...event, ...overrides}), null);
  }
});

test('history shortcuts leave native editing, dialogs and composed input events alone', () => {
  const event = {key:'z', ctrlKey:true};
  assert.equal(scenarioHistoryShortcut(event, {dialogOpen:true}), null);
  for (const selector of ['input', 'textarea', 'select', '[role="textbox"]', '[role="dialog"]', '[role="alertdialog"]', 'dialog']) {
    const target = {closest:selectors => selectors.split(',').includes(selector) ? target : null};
    assert.equal(scenarioHistoryShortcut({...event, target}), null, selector);
  }
  assert.equal(scenarioHistoryShortcut({...event, target:{isContentEditable:true}}), null);
  assert.equal(scenarioHistoryShortcut({...event, target:{}, composedPath:() => [{isContentEditable:true}, {}]}), null);
  assert.equal(scenarioHistoryShortcut({...event, target:{closest:() => null}}), 'undo');
});
