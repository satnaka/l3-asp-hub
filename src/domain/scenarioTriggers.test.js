import test from 'node:test';
import assert from 'node:assert/strict';
import {conditionKey, newAlternativeAfterSave, normalizeAlternativeTriggers, normalizeTriggerGroup, triggerSummary} from './scenarioTriggers.js';
import {scenarioSnapshot} from './scenarioLibrary.js';

test('trigger groups are sets of conditions; duplicates and a redundant primary collapse on save', () => {
  const primary = {failedPoints:['P16'],movements:[{kind:'mission',mission:1533}]};
  const draft = {ra:[10,2,2], failedPoints:['P17','P06'], blockedTracks:[
    {station:'3F1',track:2}, {station:'3A2',track:2}, {station:'3F1',track:1},
  ]};
  const expected = {failedPoints:['P06','P17'],ra:[2,10],tp:[],blockedTracks:[
    {station:'3A2',track:2},{station:'3F1',track:1},{station:'3F1',track:2},
  ]};
  assert.deepEqual(normalizeTriggerGroup(draft),expected);
  assert.equal(conditionKey({...draft,emptyStart:true}),conditionKey(expected));
  assert.equal(triggerSummary(draft),'P06 · P17 · RA2 · RA10 · 3A2 PF2 · 3F1 PF1 · 3F1 PF2');
  assert.equal(triggerSummary({}),'No conditions');
  const tp = {failedPoints:[],ra:[],tp:[3],blockedTracks:[]};
  assert.deepEqual(normalizeAlternativeTriggers([tp,draft,expected,{failedPoints:['P16']}],primary),[tp,expected]);
});

test('invalid or empty alternatives are discarded as a whole', () => {
  for (const invalid of [null,[],{}, {failedPoints:['P00']}, {tp:[1,18]}, {ra:['1']},
    {failedPoints:['P15'],ra:null}, {failedPoints:['P15'],movements:[]},
    {failedPoints:['P15'],blockedTracks:[{station:'Unknown',track:1}]},
    {ra:[1],blockedTracks:[{station:'3F1',track:3}]},
    {ra:[1],blockedTracks:[{station:'3F1',track:1,extra:true}]}]) {
    assert.equal(normalizeTriggerGroup(invalid),null);
    assert.deepEqual(normalizeAlternativeTriggers([invalid]),[]);
  }
});

test('editor snapshots preserve alternatives through a temporary primary match and canonicalize history', () => {
  const primary = {failedPoints:['P15']};
  const alternate = {ra:[2,1]};
  const draft = {...primary,alternativeTriggers:[alternate]};
  assert.equal(scenarioSnapshot(draft),scenarioSnapshot({...primary,alternativeTriggers:[{ra:[1,2,2]}]}));
  assert.notEqual(scenarioSnapshot(draft),scenarioSnapshot(primary));
  assert.equal(scenarioSnapshot(primary),scenarioSnapshot({...primary,alternativeTriggers:[]}));
  const duringEdit = JSON.parse(scenarioSnapshot({...alternate,alternativeTriggers:[alternate]}));
  assert.deepEqual(duringEdit.alternativeTriggers,[normalizeTriggerGroup(alternate)]);
});

test('a successful save opens the last new alternative and keeps the stored primary available', () => {
  const primary = {failedPoints:['P15'], movements:[{kind:'mission',mission:1616}]};
  const old = {ra:[2,1]};
  const platform = {blockedTracks:[{station:'3F1',track:1}]};
  const baseline = {...primary,alternativeTriggers:[old]};
  const saved = {...primary,alternativeTriggers:[{ra:[1,2]}, {tp:[6]}, platform]};
  const alternative = newAlternativeAfterSave(baseline,saved);
  assert.deepEqual(alternative,normalizeTriggerGroup(platform));
  assert.deepEqual({...saved,...alternative}.failedPoints,[]);
  assert.deepEqual(saved.failedPoints,['P15']);
  assert.equal(newAlternativeAfterSave(saved,saved),undefined);
  assert.equal(newAlternativeAfterSave(baseline,{...primary,alternativeTriggers:[old,{failedPoints:['P15']}]}),undefined);
  assert.deepEqual(newAlternativeAfterSave({},saved),alternative);
});
