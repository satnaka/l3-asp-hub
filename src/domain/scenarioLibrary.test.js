import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeSavedScenarios, scenarioSnapshot, scenarioRecordRevision, assertScenarioRevision,
  saveScenarioRecord, duplicateScenarioRecord, formatScenarioTime} from './scenarioLibrary.js';

const configuration = () => ({failedPoints:['P06'], ra:[2,1], tp:[], blockedTracks:[], plan:null,
  movements:[{kind:'shuttle',from:'3A2',to:'3B2',track:1},{kind:'mission',mission:1544}],
  includeSuggested:false, emptyStart:true});
const record = () => ({id:'existing', name:'Morning Scenario', description:'Initial note',
  createdAt:1000, updatedAt:2000, scenario:configuration()});

test('legacy saved scenarios keep their identity, configuration and known history without invented dates', () => {
  const raw = [{id:'old',name:'  Legacy  ',when:1700000000000,scenario:{plan:4}},
    {id:'unknown',name:'Unknown History',when:'invalid',scenario:{}},
    {id:'new',name:'Current',createdAt:1000,updatedAt:3000,when:500,description:' Notes ',scenario:{}},
    {id:'old',name:'Duplicate ID',scenario:{}},null,{id:'bad',name:'   '}];
  let calls = 0;
  const migrated = normalizeSavedScenarios(raw, scenario => {calls++;return {...scenario,normalized:true};});
  assert.equal(calls,3);
  assert.deepEqual(migrated.map(item => item.id),['old','unknown','new']);
  assert.equal(migrated[0].name,'Legacy');
  assert.equal(migrated[0].createdAt,1700000000000);
  assert.equal(migrated[0].updatedAt,1700000000000);
  assert.equal(migrated[0].scenario.plan,4);
  assert.equal(migrated[1].createdAt,null);
  assert.equal(migrated[1].updatedAt,null);
  assert.equal(migrated[2].createdAt,1000);
  assert.equal(migrated[2].updatedAt,3000);
  assert.equal(migrated[2].description,'Notes');
  assert.deepEqual(raw[0].scenario,{plan:4});
  assert.deepEqual(normalizeSavedScenarios({}, scenario => scenario),[]);
});

test('editing updates the same scenario and preserves creation history and unrelated records', () => {
  const original = record(), other = {...record(),id:'other'};
  const changed = {...configuration(),failedPoints:['P08']};
  const saved = saveScenarioRecord([original,other],{id:original.id,name:'Renamed',description:'Changed',scenario:changed,now:4000});
  assert.equal(saved.items.length,2);
  assert.equal(saved.entry.id,original.id);
  assert.equal(saved.entry.createdAt,1000);
  assert.equal(saved.entry.updatedAt,4000);
  assert.equal(saved.entry.name,'Renamed');
  assert.equal(saved.entry.description,'Changed');
  assert.strictEqual(saved.items[1],other);
  assert.equal(original.name,'Morning Scenario');
  assert.deepEqual(original.scenario.failedPoints,['P06']);
  changed.failedPoints.push('P31');
  assert.deepEqual(saved.entry.scenario.failedPoints,['P08']);
});

test('saving unchanged content preserves the last actual edit time', () => {
  const original = record(), items = [original];
  const result = saveScenarioRecord(items,{id:original.id,name:original.name,description:original.description,
    scenario:{...configuration(),ra:[1,2]},now:9000});
  assert.strictEqual(result.items,items);
  assert.strictEqual(result.entry,original);
  assert.equal(result.entry.updatedAt,2000);
});

test('new records and duplicates get independent IDs, timestamps and configuration', () => {
  const original = record();
  const result = duplicateScenarioRecord([original],original.id,{now:6000,newId:()=>'copy'});
  assert.equal(result.items.length,2);
  assert.equal(result.entry.id,'copy');
  assert.equal(result.entry.name,'Morning Scenario Copy');
  assert.equal(result.entry.description,original.description);
  assert.equal(result.entry.createdAt,6000);
  assert.equal(result.entry.updatedAt,6000);
  result.entry.scenario.movements[0].from='3A1';
  assert.equal(original.scenario.movements[0].from,'3A2');
  const fresh=saveScenarioRecord([], {name:'New',scenario:configuration(),now:7000,newId:'new'});
  assert.equal(fresh.entry.createdAt,7000);
  assert.equal(fresh.entry.updatedAt,7000);
});

test('dirty comparison includes suggested trains, movement order and shuttle departure direction', () => {
  const base=configuration();
  assert.equal(scenarioSnapshot(base),scenarioSnapshot({...base,ra:[1,2,1]}));
  assert.notEqual(scenarioSnapshot(base),scenarioSnapshot({...base,includeSuggested:true}));
  assert.notEqual(scenarioSnapshot(base),scenarioSnapshot({...base,movements:[...base.movements].reverse()}));
  const reversed=structuredClone(base);
  [reversed.movements[0].from,reversed.movements[0].to]=[reversed.movements[0].to,reversed.movements[0].from];
  assert.notEqual(scenarioSnapshot(base),scenarioSnapshot(reversed));
  assert.notEqual(scenarioSnapshot(base),scenarioSnapshot({...base,emptyStart:false}));
  assert.equal(scenarioSnapshot({...base,blockedTracks:[{station:'3A1',track:1}]}),
    scenarioSnapshot({...base,blockedTracks:[{track:1,station:'3A1'}]}));
});

test('stale IDs and invalid save inputs cannot silently overwrite or duplicate a record', () => {
  const items=[record()], args={name:'Name',scenario:configuration(),now:8000,newId:'new'};
  assert.throws(()=>saveScenarioRecord(items,{...args,id:'deleted'}),/no longer/);
  assert.throws(()=>saveScenarioRecord(items,{...args,newId:'existing'}),/unique/);
  assert.throws(()=>saveScenarioRecord(items,{...args,name:' '}),/name/);
  assert.throws(()=>saveScenarioRecord(items,{...args,now:Infinity}),/time/);
  assert.throws(()=>duplicateScenarioRecord(items,'deleted',{now:8000,newId:'new'}),/no longer/);
});

test('last edited display always uses Riyadh time and handles unavailable history', () => {
  const value=Date.UTC(2026,10,9,10,15,30);
  assert.match(formatScenarioTime(value),/09 Nov 2026/);
  assert.match(formatScenarioTime(value),/13:15:30 KSA$/);
  assert.equal(formatScenarioTime(null),'Not Recorded');
  assert.equal(formatScenarioTime(NaN),'Not Recorded');
});

test('revision guard allows an unchanged record but rejects edits or deletion in another tab', () => {
  const loaded=record(), revision=scenarioRecordRevision(loaded);
  const unchanged=structuredClone(loaded);
  unchanged.scenario.ra.reverse();
  assert.strictEqual(assertScenarioRevision([unchanged],loaded.id,revision),unchanged);
  assert.equal(scenarioRecordRevision(null),null);
  assert.equal(scenarioRecordRevision(undefined),null);
  for(const change of [
    {name:'Renamed Elsewhere'}, {description:'New Context'}, {createdAt:500}, {updatedAt:5000},
    {scenario:{...configuration(),includeSuggested:true}},
    {scenario:{...configuration(),movements:[...configuration().movements].reverse()}},
  ]){
    const external={...loaded,...change};
    assert.throws(()=>assertScenarioRevision([external],loaded.id,revision),
      /changed in another tab\. Reopen it or save your changes as a copy/);
  }
  assert.throws(()=>assertScenarioRevision([],loaded.id,revision),/changed in another tab/);
  assert.throws(()=>assertScenarioRevision([],loaded.id,null),/changed in another tab/);
  assert.equal(loaded.updatedAt,2000);
  assert.equal(loaded.name,'Morning Scenario');
});

test('revision guard permits editing one record after an unrelated record changes', () => {
  const loaded=record(), revision=scenarioRecordRevision(loaded);
  const other={...record(),id:'other',name:'Changed Elsewhere',updatedAt:10000};
  assert.strictEqual(assertScenarioRevision([other,loaded],loaded.id,revision),loaded);
  const saved=saveScenarioRecord([other,loaded],{id:loaded.id,name:'Local Edit',description:loaded.description,
    scenario:loaded.scenario,now:11000});
  assert.strictEqual(saved.items[0],other);
  assert.notEqual(scenarioRecordRevision(saved.entry),revision);
});
