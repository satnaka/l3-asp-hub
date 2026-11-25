import assert from 'node:assert/strict';
import test from 'node:test';
import {aspChanges, conditionLabels} from './aspInsights.js';
import {openAspPreview, changeAspPreview} from './aspPreview.js';
import {matchedAspTrigger, matchingUnpublishedScenarios, unpublishedSuggestion} from './unpublishedSuggestions.js';
import {evaluate} from './simulatorEngine.js';

const mission = mission => ({kind:'mission',mission});
const shuttle = (from,to,track) => ({kind:'shuttle',from,to,track});

test('explain the selected record and keep its original alternative when the preview changes', () => {
  const record = {id:'a',name:'ASP A',scenario:{failedPoints:['P15'],alternativeTriggers:[
    {ra:[1]}, {blockedTracks:[{station:'3F1',track:1}]}
  ],movements:[mission(1563),mission(1616)]}};
  const incident = {blockedTracks:[{station:'3F1',track:1}]};
  const second = {id:'b',name:'ASP B',scenario:incident};
  assert.equal(matchingUnpublishedScenarios(incident,[record,second]).length,2);
  assert.equal(matchedAspTrigger(second,incident).kind,'primary');
  const match = matchedAspTrigger(record,incident);
  assert.equal(match.kind,'alternative');
  assert.equal(match.index,2);
  assert.deepEqual(conditionLabels(match.group),['3F1 PF1 out of service']);
  const preview = changeAspPreview(openAspPreview(record,incident),{type:'edit',value:s=>({...s,ra:[3]})});
  assert.deepEqual(preview.matchedTrigger,match);
  assert.deepEqual(aspChanges(JSON.parse(preview.original),JSON.parse(preview.history.present)),{
    added:['RA3 active'],removed:[],changed:[],
  });
  assert.equal(matchedAspTrigger(record,{...incident,ra:[3]}),null);
});

test('show added and removed conditions, individual mission IDs and shuttle tracks', () => {
  const original = {failedPoints:['P02'],blockedTracks:[{station:'3E2',track:1}],tp:[5],ra:[6],
    movements:[mission(1554),shuttle('3A1','3A2',1)]};
  const current = {failedPoints:['P12'],blockedTracks:[{station:'3E2',track:2}],ra:[6],
    movements:[mission(1563),shuttle('3A1','3A2',2)]};
  assert.deepEqual(aspChanges(original,current),{
    added:['P12 failed','3E2 PF2 out of service','Mission ID 1563','3A1 ↔ 3A2 shuttle · Track 2'],
    removed:['P02 failed','3E2 PF1 out of service','TP5 active','Mission ID 1554','3A1 ↔ 3A2 shuttle · Track 1'],
    changed:[],
  });
  assert.deepEqual(aspChanges(original,{...original,movements:[shuttle('3A2','3A1',1),mission(1554)]}),{
    added:[],removed:[],changed:['3A1 ↔ 3A2 shuttle · Track 1 → 3A2 ↔ 3A1 shuttle · Track 1',
      'Movement order · 3A2 ↔ 3A1 shuttle · Track 1, Mission ID 1554'],
  });
});

test('describe changes to the same stranded train without classifying it as a new train', () => {
  const marker={id:'a',trainId:'T07',from:'3A1',to:'3A2',track:1,position:.25};
  const next={...marker,track:2,position:.8};
  assert.deepEqual(aspChanges({strandedTrains:[marker]},{strandedTrains:[next]}),{
    added:[],removed:[],changed:['T07 · 3A1–3A2 · Track 1 · 25% → T07 · 3A1–3A2 · Track 2 · 80%'],
  });
});

test('matched trigger and per-movement reason agree with the services the simulator draws', () => {
  const incident={failedPoints:['P02']};
  const record={scenario:{...incident,movements:[mission(1539),shuttle('3E4','3E6',2)]}};
  assert.deepEqual(conditionLabels(matchedAspTrigger(record,incident).group),['P02 failed']);
  const {services,blocked}=unpublishedSuggestion(record,incident,evaluate(incident));
  assert.equal(services.length,1);
  assert.equal(services[0].from,'3E4');
  assert.equal(blocked.length,1);
  assert.equal(blocked[0].title,'DID 1539');
  assert.match(blocked[0].reason,/P02/);
});
