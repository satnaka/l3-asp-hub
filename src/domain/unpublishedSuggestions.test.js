import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluate} from './simulatorEngine.js';
import {matchingUnpublishedScenarios, unpublishedSuggestion} from './unpublishedSuggestions.js';

const mission = id => ({kind:'mission', mission:id});
const shuttle = (from,to,track) => ({kind:'shuttle', from, to, track});
const record = (id,scenario,updatedAt=1) => ({id, name:id, updatedAt, scenario});

test('diagram conditions match all four sets exactly and offer the latest save first', () => {
  const conditions = {failedPoints:['P10','P17'], ra:[7], tp:[6], blockedTracks:[{station:'3A1',track:1}]};
  const edited = {...conditions, failedPoints:['P17','P10','P10'], movements:[mission(1596)],
    strandedTrains:[{id:'marker', from:'3A1', to:'3A2', track:2, position:.5}]};
  const records = [record('first draft',conditions,20), record('revised draft',edited,40),
    record('different point',{...conditions,failedPoints:['P10']},50),
    record('different RA',{...conditions,ra:[]},50),
    record('different TP',{...conditions,tp:[5,6]},50),
    record('other platform',{...conditions,blockedTracks:[{station:'3A1',track:2}]},50)];
  assert.deepEqual(matchingUnpublishedScenarios(conditions,records).map(r=>r.id),['revised draft','first draft']);
  assert.deepEqual(matchingUnpublishedScenarios({emptyStart:true},[record('blank',{})]),[]);
});

test('explicit station closures at P06 distinguish two otherwise identical saves', () => {
  const base = {failedPoints:['P06']};
  const modified = {...base,blockedTracks:[{station:'3E1',track:2}]};
  const records = [record('point only',base),record('point and platform',modified)];
  assert.deepEqual(matchingUnpublishedScenarios(base,records).map(r=>r.id),['point only']);
  assert.deepEqual(matchingUnpublishedScenarios(modified,records).map(r=>r.id),['point and platform']);
});

test('condition-only rows and records saved with all movements removed do not restore a document plan', () => {
  const scenario = {failedPoints:['P06']};
  const assessment = evaluate(scenario);
  const legacy = unpublishedSuggestion(record('legacy',scenario),scenario,assessment);
  assert.deepEqual(legacy.services,[]);
  const emptied = {...scenario,movementsEdited:true,movements:[]};
  assert.deepEqual(unpublishedSuggestion(record('emptied',emptied),scenario,assessment).services,[]);
});

test('unpublished train choices are checked against live faults, keys and blocked platforms', () => {
  const movements = [mission(1539),shuttle('3A1','3A2',1)];
  const entry = record('chosen trains',{movementsEdited:true,movements});
  const before = structuredClone(entry);
  for (const [live,reason] of [
    [{failedPoints:['P31']},/P31/], [{ra:[1]},/RA1/], [{tp:[1]},/TP1/],
    [{blockedTracks:[{station:'3A1',track:1}]},/3A1 Track 1/],
  ]) {
    const suggestion = unpublishedSuggestion(entry,live,evaluate(live));
    assert.ok(!suggestion.services.some(s=>s.mission===1539));
    assert.ok(suggestion.blocked.some(b=>reason.test(b.reason)));
    assert.equal(suggestion.services.length,live.failedPoints?1:0);
  }
  assert.deepEqual(entry,before);
});

test('a configured incident offers independently screened mission previews without selecting a preset route', () => {
  const scenario = {failedPoints:['P06'],tp:[6]};
  const assessment = evaluate(scenario);
  assert.deepEqual(assessment.services,[]);
  assert.deepEqual(assessment.blockedPlatforms,[]);
  assert.ok(assessment.options.find(item=>item.mission === 1554)?.service);
  const failedMission = assessment.options.find(item=>item.mission === 1533);
  assert.equal(failedMission.status,'blocked');
  assert.match(failedMission.reason,/P06/);
  assert.equal(failedMission.service,undefined);
  assert.equal(assessment.options.find(item=>item.mission === 1576)?.status,'review');
  assert.deepEqual(evaluate({plan:4}).services,[]);
  assert.deepEqual(evaluate({emptyStart:true}).services,[]);
  assert.deepEqual(evaluate({}).services.map(service=>service.mission),[1539]);
});
