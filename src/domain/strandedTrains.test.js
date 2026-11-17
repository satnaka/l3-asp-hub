import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_STRANDED_TRAINS, MAX_TRAIN_ID_LENGTH, interstationSegments, isInterstationPair, isStrandedTrain,
  normaliseStrandedTrains, normaliseTrainId, strandedTrainX} from './strandedTrains.js';
import {STATIONS, stationX} from './network.js';
import {PLANS, PRESETS, evaluate, getEditableTrackBlocks} from '../../tests/fixtures/published-engine.js';
import {evaluateMovement} from './manualMovements.js';
import {normalizeSavedScenarios, saveScenarioRecord, scenarioSnapshot} from './scenarioLibrary.js';

const marker = (extra = {}) => ({id:'train-a', from:'3A1', to:'3A2', track:1, position:0.4, ...extra});

test('marker gaps contain only consecutive station anchors on the chosen track', () => {
  for (const track of [1,2]) {
    const segments = interstationSegments(track);
    assert.equal(segments.length, STATIONS.length - 1);
    assert.equal(segments[0].from, '3A1');
    assert.equal(segments.at(-1).to, '3K1');
    for (const [index,segment] of segments.entries()) {
      assert.equal(segment.track, track);
      assert.equal(segment.start, stationX(segment.from, track));
      assert.equal(segment.end, stationX(segment.to, track));
      assert.ok(segment.end > segment.start);
      if (index) assert.equal(segments[index - 1].to, segment.from);
      assert.equal(isInterstationPair(segment.from, segment.to, track), true);
    }
  }
  assert.deepEqual(interstationSegments(0), []);
  assert.deepEqual(interstationSegments('1'), []);
  assert.equal(isInterstationPair('3A2', '3A1', 1), false);
  assert.equal(isInterstationPair('3A1', '3B1', 1), false);
  assert.equal(strandedTrainX(marker()), stationX('3A1', 1) + (stationX('3A2', 1) - stationX('3A1', 1)) * 0.4);
  assert.equal(strandedTrainX(marker({track:0})), undefined);
});

test('normalization retains precise positions while rejecting malformed, duplicate and excess markers', () => {
  const raw = marker({position:0.375, label:'Unpersisted field'});
  const valid = normaliseStrandedTrains([null, raw, marker({position:0.9}), marker({id:'train-b',track:2})]);
  assert.deepEqual(valid, [marker({position:0.375}), marker({id:'train-b',track:2})]);
  assert.equal(raw.label, 'Unpersisted field');
  valid[0].position = 0.1;
  assert.equal(raw.position, 0.375);
  for (const bad of [
    {id:''}, {id:'bad/id'}, {id:'a'.repeat(101)}, {from:'unknown'}, {from:'3A2',to:'3A1'},
    {to:'3B1'}, {to:'3A1'}, {track:0}, {track:3}, {track:'1'},
    {position:NaN}, {position:Infinity}, {position:-0.01}, {position:1.01}, {position:'0.4'},
  ]) {
    assert.equal(isStrandedTrain(marker(bad)), false);
    assert.deepEqual(normaliseStrandedTrains([marker(bad)]), []);
  }
  assert.deepEqual(normaliseStrandedTrains({}), []);
  assert.deepEqual(normaliseStrandedTrains(undefined), []);
  assert.equal(normaliseStrandedTrains(Array.from({length:MAX_STRANDED_TRAINS + 2}, (_,i) => marker({id:'train-' + i}))).length, MAX_STRANDED_TRAINS);
  assert.equal(isStrandedTrain(marker({position:0})), true);
  assert.equal(isStrandedTrain(marker({position:1})), true);
});

test('optional Train IDs retain case and leading zeros, reject invalid text, and omit blank labels', () => {
  assert.equal(normaliseTrainId('  001Ab-07  '), '001Ab-07');
  assert.equal(normaliseTrainId('T'.repeat(MAX_TRAIN_ID_LENGTH)), 'T'.repeat(MAX_TRAIN_ID_LENGTH));
  assert.deepEqual(normaliseStrandedTrains([marker({trainId:'  001Ab-07  '})]), [marker({trainId:'001Ab-07'})]);
  for (const trainId of [undefined, '', '   ']) {
    assert.equal(normaliseTrainId(trainId), '');
    assert.deepEqual(normaliseStrandedTrains([marker({trainId})]), [marker()]);
    assert.equal(scenarioSnapshot({strandedTrains:[marker({trainId})]}), scenarioSnapshot({strandedTrains:[marker()]}));
  }
  for (const trainId of [null, 7, false, {}, [], 'T'.repeat(MAX_TRAIN_ID_LENGTH + 1),
    '\n001', '001\r', '00\t1', '00\u00001', '00\u007f1', '00\u00851', '00\u20281', '00\u20291']) {
    assert.equal(normaliseTrainId(trainId), null);
    assert.equal(isStrandedTrain(marker({trainId})), false);
    assert.deepEqual(normaliseStrandedTrains([marker({trainId})]), []);
  }
  assert.notEqual(scenarioSnapshot({strandedTrains:[marker({trainId:'001Ab'})]}), scenarioSnapshot({strandedTrains:[marker({trainId:'001ab'})]}));
});

test('saved markers reload independently, count as an edit, and can be removed without affecting other trains', () => {
  const first = marker(), second = marker({id:'train-b',track:2,position:0.8});
  const scenario = {failedPoints:['P06'],strandedTrains:[first,second]};
  const saved = saveScenarioRecord([], {name:'Stranded Train',scenario,now:1000,newId:'saved'});
  const reload = normalizeSavedScenarios(JSON.parse(JSON.stringify(saved.items)), item => ({...item,
    strandedTrains:normaliseStrandedTrains(item.strandedTrains)}));
  assert.deepEqual(reload[0].scenario.strandedTrains, [first,second]);
  assert.notEqual(scenarioSnapshot(scenario), scenarioSnapshot({...scenario,strandedTrains:[]}));
  assert.notEqual(scenarioSnapshot(scenario), scenarioSnapshot({...scenario,strandedTrains:[marker({position:0.6}),second]}));
  const removed = saveScenarioRecord(reload, {id:'saved',name:'Stranded Train',
    scenario:{...reload[0].scenario,strandedTrains:[second]},now:2000});
  assert.deepEqual(removed.entry.scenario.strandedTrains, [second]);
  assert.deepEqual(reload[0].scenario.strandedTrains, [first,second]);
  removed.entry.scenario.strandedTrains[0].position = 0.2;
  assert.equal(reload[0].scenario.strandedTrains[1].position, 0.8);
  assert.equal(scenarioSnapshot({failedPoints:[]}), scenarioSnapshot({failedPoints:[],strandedTrains:[]}));
});

test('an adjusted marker keeps its changed track, ID and precise position when saved and reloaded', () => {
  const first = marker({trainId:'001Ab'}), other = marker({id:'train-b',track:2,position:0.8});
  const original = {strandedTrains:[first,other]};
  const saved = saveScenarioRecord([], {name:'Adjust Position',scenario:original,now:1000,newId:'adjust'});
  const adjusted = {...first,from:'3A2',to:'3B1',track:2,position:0.64375};
  const scenario = {...original,strandedTrains:normaliseStrandedTrains([adjusted,other])};
  assert.notEqual(scenarioSnapshot(scenario),scenarioSnapshot(original));
  const update = saveScenarioRecord(saved.items, {id:'adjust',name:'Adjust Position',scenario,now:2000});
  const reload = normalizeSavedScenarios(JSON.parse(JSON.stringify(update.items)), item => ({...item,
    strandedTrains:normaliseStrandedTrains(item.strandedTrains)}));
  assert.deepEqual(reload[0].scenario.strandedTrains,[adjusted,other]);
  assert.equal(reload[0].scenario.strandedTrains[0].id,first.id);
  assert.equal(reload[0].scenario.strandedTrains[0].track,2);
  assert.deepEqual(saved.entry.scenario.strandedTrains,[first,other]);
  assert.equal(reload[0].createdAt,1000);
  assert.equal(reload[0].updatedAt,2000);
});

test('visual markers do not change routing, blocked tracks, mission eligibility or any of the 23 ASP plans', () => {
  const before = JSON.stringify(PLANS), markers = [marker(),marker({id:'train-b',from:'3F1',to:'3F2',track:2})];
  assert.equal(PLANS.length, 23);
  for (const scenario of [...PLANS.map(plan => ({plan:plan.id})), ...PRESETS.map(preset => preset.scenario)]) {
    const marked = {...scenario,strandedTrains:markers};
    assert.deepEqual(evaluate(marked), evaluate(scenario));
    assert.deepEqual(getEditableTrackBlocks(marked), getEditableTrackBlocks(scenario));
  }
  for (const spec of [{kind:'mission',mission:1539},{kind:'shuttle',from:'3A1',to:'3B1',track:1}]) {
    assert.deepEqual(evaluateMovement(spec, {strandedTrains:markers}), evaluateMovement(spec, {}));
  }
  assert.equal(JSON.stringify(PLANS), before);
});
