import assert from 'node:assert/strict';
import test from 'node:test';
import {openAspPreview, changeAspPreview, aspPreviewTitle} from './aspPreview.js';
import {editScenarioMovement} from './movementEditing.js';
import {movementKey} from './manualMovements.js';
import {emptyScenario} from './simulatorEngine.js';

const movements = [
  {kind:'mission', mission:1561}, {kind:'mission', mission:1611},
  {kind:'shuttle', from:'3E4', to:'3E6', track:1},
  {kind:'shuttle', from:'3E4', to:'3E6', track:2},
];
const source = {name:'Test P12', scenario:{...emptyScenario(), failedPoints:['P12'], movements}};

test('preview uses the selected incident and copies every library movement', () => {
  const alternative = {...emptyScenario(), blockedTracks:[{station:'3E3', track:1}]};
  const preview = openAspPreview(source, alternative);
  const scenario = JSON.parse(preview.history.present);
  assert.deepEqual(scenario.failedPoints, []);
  assert.deepEqual(scenario.blockedTracks, alternative.blockedTracks);
  assert.deepEqual(scenario.movements, source.scenario.movements);
  assert.equal(aspPreviewTitle(preview), 'TEST P12');
});

test('modifying a suggested movement, undoing and redoing affects only the preview', () => {
  const original = structuredClone(source);
  const incident = {...emptyScenario(), failedPoints:['P12']};
  const preview = openAspPreview(source, incident);
  const modified = changeAspPreview(preview, {type:'edit', value:scenario => {
    const entries = scenario.movements.map(spec => ({key:movementKey(spec), spec}));
    return editScenarioMovement(scenario, entries, movementKey(movements[0]));
  }});
  assert.equal(aspPreviewTitle(modified), 'TEST P12 WITH MODIFICATION');
  assert.deepEqual(JSON.parse(modified.history.present).movements, movements.slice(1));
  const undone = changeAspPreview(modified, {type:'undo'});
  assert.equal(undone.history.present, preview.original);
  assert.equal(aspPreviewTitle(undone), 'TEST P12');
  assert.equal(changeAspPreview(undone, {type:'redo'}).history.present, modified.history.present);
  assert.deepEqual(source, original);
  assert.deepEqual(incident, {...emptyScenario(), failedPoints:['P12']});
});
