import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyScenario, evaluate} from './simulatorEngine.js';
import {chooseAspSuggestions, conditionSuggestions, incompleteConditionMatches, matchedAspTrigger, matchingMissionScenarios, matchingMovementLineups, matchingUnpublishedScenarios, missionScenarioMatches, missionSuggestionMovements, startConditionQuery, unpublishedSuggestion, updateSimulationConditions} from './unpublishedSuggestions.js';
import {evaluateMovement} from './manualMovements.js';
import {snapshotDiagramMovements} from './movementEditing.js';
import {movementPreview} from '../map/movementPreview.js';

const mission = id => ({kind:'mission', mission:id});
const shuttle = (from,to,track) => ({kind:'shuttle', from, to, track});
const record = (id,scenario,updatedAt=1) => ({id, name:id, updatedAt, scenario});

test('RA, TP and both use the same saved lineup without adding a trigger or changing the selection', () => {
  const asp = record('05', {blockedTracks:[{station:'3C2',track:2}], alternativeTriggers:[{tp:[6]}, {tp:[7]}],
    movements:[mission(1533),mission(1554)]});
  const original = structuredClone(asp);
  for (const keys of [{ra:[6]}, {tp:[6]}, {ra:[6],tp:[6]}, {tp:[7,6],ra:[6]}]) {
    const incident = {...emptyScenario(),...keys,emptyStart:true};
    const before = structuredClone(incident);
    const assessment = evaluate(incident);
    const {matches,areaTriggers} = conditionSuggestions(incident,[asp],assessment);
    assert.deepEqual(matches,[asp]);
    assert.deepEqual(unpublishedSuggestion(matches[0],incident,assessment).services.map(s=>s.mission),[1533,1554]);
    if (keys.ra) {
      assert.equal(matchedAspTrigger(asp,incident),null);
      assert.deepEqual(areaTriggers.get(asp.id).tp,[6]);
    } else {
      assert.equal(matchedAspTrigger(asp,incident).kind,'alternative');
      assert.equal(areaTriggers,undefined);
    }
    assert.deepEqual(incident,before);
  }
  assert.deepEqual(asp,original);
});

test('exact combined keys beat related areas, and primary and alternative matches stay independent', () => {
  const incident = {ra:[6],tp:[7]};
  const nearby = record('nearby',{tp:[7],movements:[mission(1533)]},10);
  const primary = record('primary',{...incident,movements:[mission(1554)]});
  const alternative = record('alternative',{tp:[4],alternativeTriggers:[incident],movements:[mission(1533)]},2);
  assert.deepEqual(conditionSuggestions(incident,[nearby,primary,alternative]),{matches:[alternative,primary]});
  const compound = record('needs both',{...incident,movements:[mission(1533)]});
  assert.deepEqual(conditionSuggestions({ra:[6]},[compound]).matches,[]);
  assert.deepEqual(conditionSuggestions({blockedTracks:[{station:'3C2',track:1}]},[nearby]).matches,[]);
});

test('RA7 extends through the pocket at P09. Prefer the complete TP8 plan over a partial TP7 lineup', () => {
  const pocket = record('05',{tp:[7],movements:[mission(1533),mission(1554)]});
  const outside = record('07',{tp:[8],movements:[mission(1533),mission(1594)]});
  for (const incident of [{ra:[7]}, {ra:[7],tp:[7]}]) {
    assert.deepEqual(conditionSuggestions(incident,[pocket,outside]).matches,[outside]);
  }
});

test('RA8 and TP8 show both ASP 07 missions and leave the saved TP8 trigger intact', () => {
  const asp07 = record('07',{tp:[8],movements:[mission(1533),mission(1594)]});
  const asp09 = record('09',{tp:[9],movements:[mission(1541),mission(1606)]});
  const records = [asp07,asp09], before = structuredClone(records);
  for (const incident of [{ra:[8]},{tp:[8]},{ra:[8],tp:[8]}]) {
    const assessment = evaluate(incident);
    const {matches} = conditionSuggestions(incident,records,assessment);
    assert.deepEqual(matches,[asp07]);
    const {services,blocked} = unpublishedSuggestion(matches[0],incident,assessment);
    assert.deepEqual(services.map(route=>route.mission),[1533,1594]);
    assert.deepEqual(blocked,[]);
  }
  for(const point of ['P10','P11']){
    const incident = {ra:[8],tp:[8],failedPoints:[point]};
    const {services,blocked} = unpublishedSuggestion(asp07,incident,evaluate(incident));
    assert.deepEqual(services.map(route=>route.mission),[1533]);
    assert.equal(blocked.length,1);
    assert.ok(blocked[0].reason.includes(point));
  }
  assert.deepEqual(records,before);
});

test('RA9 and TP9 still exclude 1606 from the partial ASP 09 suggestion', () => {
  const asp09 = record('09',{tp:[9],movements:[mission(1541),mission(1606)]});
  const incident = {ra:[9],tp:[9]};
  const {matches} = conditionSuggestions(incident,[asp09]);
  assert.deepEqual(matches,[asp09]);
  const {services,blocked} = unpublishedSuggestion(matches[0],incident);
  assert.deepEqual(services.map(route=>route.mission),[1541]);
  assert.equal(blocked.length,1);
  assert.match(blocked[0].reason,/RA9/);
});

test('screen every mission and shuttle against all selected conditions and ignore unrelated or empty plans', () => {
  const asp = record('active',{tp:[6],movements:[mission(1533),shuttle('3D1','3K1',1)]});
  const unrelated = record('far',{tp:[16],movements:[mission(1533)]});
  const touching = record('touching',{tp:[5],movements:[mission(1533)]});
  const empty = record('empty',{tp:[6],movements:[]});
  assert.deepEqual(conditionSuggestions({ra:[6]},[unrelated,touching,empty,asp]).matches,[asp]);
  for (const incident of [{ra:[6],tp:[1,17]}, {ra:[6],failedPoints:['P05'],blockedTracks:[{station:'3K1',track:1}]}]) {
    assert.deepEqual(conditionSuggestions(incident,[asp]).matches,[]);
  }
  const station = record('station',{blockedTracks:[{station:'3C2',track:2}],movements:[mission(1533)]});
  assert.deepEqual(conditionSuggestions({ra:[6]},[station]).matches,[station]);
  assert.deepEqual(conditionSuggestions({ra:[3]},[station]).matches,[]);
  assert.deepEqual(conditionSuggestions({ra:[99]},[station]).matches,[]);
});

test('the most recent mission or condition lookup drives suggestions when results differ', () => {
  const point = record('point',{failedPoints:['P12']});
  const missionAsp = record('mission',{movements:[mission(1541)]});
  const records = [point, missionAsp];
  const conditions = matchingUnpublishedScenarios({failedPoints:['P12']}, records);
  const missions = matchingMissionScenarios([1541], records);
  assert.deepEqual(chooseAspSuggestions(conditions, missions, true), {matches:[missionAsp], byMission:true, preferred:null});
  assert.deepEqual(chooseAspSuggestions(conditions, missions, false), {matches:[point], byMission:false, preferred:null});
  assert.deepEqual(chooseAspSuggestions([], missions, true), {matches:[missionAsp], byMission:true, preferred:null});
  assert.deepEqual(chooseAspSuggestions(conditions, [], true), {matches:[point], byMission:false, preferred:null});
  assert.deepEqual(chooseAspSuggestions([], missions, false), {matches:[], byMission:false, preferred:null});
});

test('either lookup order prefers the shared ASP and retains all matches for the latest selection', () => {
  const other = record('mission only',{}), joint = record('both',{}), platform = record('platform only',{});
  const conditions = [platform, {...joint}], missions = [other, joint];
  const pickedMission = chooseAspSuggestions(conditions, missions, true);
  assert.deepEqual(pickedMission.matches, [other, joint]);
  assert.equal(pickedMission.byMission, true);
  assert.equal(pickedMission.preferred, joint);
  const pickedTrigger = chooseAspSuggestions(conditions, missions, false);
  assert.equal(pickedTrigger.byMission, false);
  assert.equal(pickedTrigger.matches, conditions);
  assert.equal(pickedTrigger.preferred, conditions[1]);
  assert.equal(pickedMission.preferred.id, pickedTrigger.preferred.id);
});

test('multiple shared ASPs use the same tie break when mission and trigger results arrive in different orders', () => {
  const missions = [record('exact ID',{}), record('same route',{})];
  const conditions = missions.map(entry => ({...entry})).reverse();
  for (const missionLast of [true,false]) {
    assert.equal(chooseAspSuggestions(conditions, missions, missionLast).preferred.id, 'exact ID');
  }
});

test('complete lineup lookup compares all Mission IDs and shuttle tracks independently of entry order', () => {
  const track1 = shuttle('3E4','3E6',1), track2 = shuttle('3E4','3E6',2);
  const movements = [mission(1541),mission(1594),track1,track2];
  const published = {...record('published',{movements}),publishedAt:1};
  const draft = record('draft',{movements:[track2,mission('1594'),shuttle('3E6','3E4','1'),mission('1541')]},2);
  const cases = [draft,
    record('missing track',{movements:[mission(1541),mission(1594),track1]}),
    record('missing mission',{movements:[mission(1541),track1,track2]}),
    record('extra train',{movements:[...movements,mission(1533)]}),
    record('different shuttle endpoint',{movements:[mission(1541),mission(1594),track1,shuttle('3E3','3E6',2)]}),
    published];
  assert.deepEqual(matchingMovementLineups([...movements,mission('1594')],cases),[published,draft]);
});

test('identical mission-only and shuttle-only lineups qualify, but route aliases and empty lists do not', () => {
  const missions = record('ASP 08',{movements:[mission(1541),mission(1594)]});
  const shuttleOnly = record('shuttle',{movements:[shuttle('3B1','3A1',1)]});
  const sameGeometry = record('other Mission ID',{movements:[mission(1586)]});
  const sameShuttle = record('registered shuttle',{movements:[mission(1331)]});
  const records = [shuttleOnly,missions,sameGeometry,sameShuttle,record('empty',{})];
  assert.deepEqual(matchingMovementLineups([mission('1594'),mission(1541)],records),[missions]);
  assert.deepEqual(matchingMovementLineups([mission(1541)],records),[]);
  assert.deepEqual(matchingMovementLineups([shuttle('3A1','3B1',1)],records),[shuttleOnly]);
  assert.deepEqual(matchingMovementLineups([shuttle('3A1','3B1',2)],records),[]);
  assert.deepEqual(matchingMovementLineups([mission(1617)],records),[]);
  assert.deepEqual(matchingMovementLineups([],records),[]);
});

test('mission suggestions rank complete matches first and preserve published order for ties', () => {
  const full = {movements:[mission('1563'), shuttle('3E4','3E6',1), mission(1616)]};
  const published = {...record('published',full,1), publishedAt:10};
  const recent = record('newest',full,7);
  const olderA = record('older-A',full,3);
  const olderB = record('older-B',full,3);
  const single = record('one mission',{movements:[mission(1563)]},9);
  const records = [olderB, single, recent, published, olderA];
  const before = structuredClone(records);
  assert.deepEqual(matchingMissionScenarios([1563],records),[published,single,recent,olderA,olderB]);
  assert.deepEqual(matchingMissionScenarios([1616,'1563'],records),[published,recent,olderA,olderB,single]);
  assert.deepEqual(matchingMissionScenarios([1563,1539],records),[published,single,recent,olderA,olderB]);
  assert.deepEqual(records,before);
});

test('1541 and 1594 find either existing ASP separately or together, excluding other turnbacks', () => {
  const west = record('west',{movements:[mission('1541')]});
  const east = record('east',{movements:[mission(1594)]});
  const both = record('both',{movements:[mission(1541),mission(1594)]});
  const different = record('other turnbacks',{movements:[mission(1540),mission(1593),mission(1596)]});
  const records = [different, east, west, both];
  assert.deepEqual(matchingMissionScenarios([1541],records),[both,west]);
  assert.deepEqual(matchingMissionScenarios([1594],records),[both,east]);
  const exact = id => ({mission:id,saved:mission(id),exact:true});
  assert.deepEqual(missionScenarioMatches([1541,'1594','1541'],records),[
    {record:both,matches:[exact(1541),exact(1594)]},
    {record:east,matches:[exact(1594)]},
    {record:west,matches:[exact(1541)]},
  ]);
});

test('verified loop aliases find the same physical route while keeping the selected and stored IDs distinct', () => {
  const alias = {...record('alias',{movements:[mission(1586)]}),publishedAt:10};
  const exact = record('exact',{movements:[mission(1586),mission(1617)]});
  const different = record('other turnback',{movements:[mission(1618)]});
  assert.deepEqual(missionScenarioMatches([1617],[alias,exact,different]),[
    {record:exact,matches:[{mission:1617,saved:mission(1617),exact:true}]},
    {record:alias,matches:[{mission:1617,saved:mission(1586),exact:false}]},
  ]);
});

test('named shuttles recognize reversed manual shuttles on the same track and alternate mission IDs', () => {
  const reverse = shuttle('3B1','3A1',1);
  const manual = record('manual',{movements:[reverse]});
  const otherId = record('registered',{movements:[mission(2226)]});
  const different = record('different track or endpoints',{movements:[shuttle('3B1','3A1',2),shuttle('3B2','3A1',1)]});
  assert.deepEqual(missionScenarioMatches([1331],[different,otherId,manual]),[
    {record:manual,matches:[{mission:1331,saved:reverse,exact:false}]},
    {record:otherId,matches:[{mission:1331,saved:mission(2226),exact:false}]},
  ]);
});

test('untraced missions still match their own ID without treating missing geometry as a common route', () => {
  const exact = record('exact',{movements:[mission(1115)]});
  const unknown = record('different unknown',{movements:[mission(1114)]});
  assert.deepEqual(missionScenarioMatches([1115],[unknown,exact]),[
    {record:exact,matches:[{mission:1115,saved:mission(1115),exact:true}]},
  ]);
});

test('using a saved route alias in a suggestion draws one train with the selected ID and preserves the source', () => {
  const saved = record('east',{movements:[mission(1617),shuttle('3A1','3B1',2)]});
  const before = structuredClone(saved);
  const specs = missionSuggestionMovements(saved.scenario.movements,[1586]);
  const live = {emptyStart:true, movements:[mission(1586)]};
  const assessment = evaluate(live);
  const suggestion = unpublishedSuggestion(saved,live,assessment,specs);
  const diagram = movementPreview({...assessment,...suggestion},[evaluateMovement(mission(1586),live,assessment)],true);
  assert.deepEqual(diagram.services.map(service=>service.mission??service.id),['sh-3A1-3B1-2',1586]);
  assert.deepEqual(saved,before);
});

test('projection retains explicit IDs on a shared route, including reversed shuttles, and unknown exact IDs', () => {
  const manual = shuttle('3B1','3A1',1);
  const saved = [mission(1115),manual,mission(1541),mission(2226)];
  assert.deepEqual(missionSuggestionMovements(saved,[1115,1331,2226,1594]),[
    mission(1115),mission(1331),mission(2226),mission(1541),
  ]);
  assert.deepEqual(missionSuggestionMovements([mission(1617)],[1586,1617]),[mission(1586),mission(1617)]);
  assert.deepEqual(missionSuggestionMovements(saved,[]),saved);
});

test('empty choices, implicit normal service and manual shuttles do not create a mission match', () => {
  const numberedShuttle = {...shuttle('3A1','3A2',1),mission:1539};
  const records = [record('shuttle',{movements:[numberedShuttle]}),record('legacy',{}),
    record('legitimate mission',{movements:[mission(1539)]})];
  assert.deepEqual(matchingMissionScenarios([],records),[]);
  assert.deepEqual(matchingMissionScenarios([1539],records),[records[2]]);
});

test('each incident replaces normal service with matching movements until the final condition is cleared', () => {
  const alternatives = [
    {ra:[6]}, {tp:[6]}, {blockedTracks:[{station:'3C2',track:1}]},
  ];
  const saved = record('western incident', {failedPoints:['P06'], alternativeTriggers:alternatives,
    movements:[mission(1554),shuttle('3A1','3A2',1)]});
  for (const trigger of [{failedPoints:['P06']}, ...alternatives]) {
    const start = {...emptyScenario(),movements:[mission(1539)],movementsEdited:true};
    const active = updateSimulationConditions(start, s => ({...s,...trigger}));
    assert.deepEqual(active.movements,[]);
    assert.ok(!active.movementsEdited);
    const [match] = matchingUnpublishedScenarios(active,[saved]);
    assert.equal(match,saved);
    const {services} = unpublishedSuggestion(match,active,evaluate(active));
    assert.deepEqual(services.map(route => route.mission ?? route.id),[1554,'sh-3A1-3A2-1']);
    const combined = updateSimulationConditions(active, s => ({...s,failedPoints:[...s.failedPoints,'P31']}));
    assert.deepEqual(matchingUnpublishedScenarios(combined,[saved]),[]);
    assert.deepEqual(evaluate(combined).services,[]);
    const clear = updateSimulationConditions(combined, s => ({...s,...emptyScenario()}));
    assert.deepEqual(evaluate(clear).services.map(route => route.mission),[1539]);
  }
});

test('an empty New Scenario stays blank until a selection changes and authored movements survive condition edits', () => {
  const blank = {...emptyScenario(),emptyStart:true,movements:[]};
  const noop = updateSimulationConditions(blank, s => ({...s,tp:[]}));
  assert.deepEqual(evaluate(noop).services,[]);
  const active = updateSimulationConditions(blank, s => ({...s,ra:[6]}));
  const cleared = updateSimulationConditions(active, s => ({...s,ra:[]}));
  assert.deepEqual(evaluate(cleared).services.map(route => route.mission),[1539]);

  const moves = [mission(1554),shuttle('3A1','3A2',1)];
  const authored = {...blank,movements:moves,movementsEdited:true};
  const changed = updateSimulationConditions(authored, s => ({...s,tp:[6]}));
  assert.deepEqual(changed.movements,moves);
  assert.equal(changed.movementsEdited,true);
});

test('a selected shuttle stays alongside the replacement mission and the returning normal service', () => {
  const ownShuttle = shuttle('3A1','3A2',1);
  const start = {...emptyScenario(),emptyStart:true,movementsEdited:true,movements:[mission(1539),ownShuttle]};
  const saved = record('P06 response',{failedPoints:['P06'],movements:[mission(1554)]});
  const active = updateSimulationConditions(start, s => ({...s,failedPoints:['P06']}));
  const clear = updateSimulationConditions(active, s => ({...s,failedPoints:[]}));
  for (const [scenario,expectedMission] of [[active,1554],[clear,1539]]) {
    assert.deepEqual(scenario.movements,[ownShuttle]);
    const assessment = evaluate(scenario);
    const [match] = matchingUnpublishedScenarios(scenario,[saved]);
    const services = match ? unpublishedSuggestion(match,scenario,assessment).services : assessment.services;
    const entries = scenario.movements.map(spec => evaluateMovement(spec,scenario,assessment));
    const preview = movementPreview({...assessment,services},entries,scenario.includeSuggested,scenario.movementsEdited);
    assert.deepEqual(preview.services.map(route => route.mission ?? route.id),[expectedMission,'sh-3A1-3A2-1']);
  }
});

test('the first saved-view click can remove a visible condition or start an independent query', () => {
  const visible = {...emptyScenario(),failedPoints:['P06'],tp:[6],movements:[mission(1554)],movementsEdited:true};
  const remaining = startConditionQuery(visible, s => ({...s,failedPoints:s.failedPoints.includes('P06')?[]:['P06']}));
  assert.deepEqual(remaining.failedPoints,[]);
  assert.deepEqual(remaining.tp,[6]);
  const cleared = startConditionQuery(remaining, s => ({...s,tp:s.tp.includes(6)?[]:[6]}));
  assert.deepEqual(evaluate(cleared).services.map(route => route.mission),[1539]);
  const fresh = startConditionQuery(visible, s => ({...s,ra:[...s.ra,7]}));
  assert.deepEqual(fresh.ra,[7]);
  assert.deepEqual(fresh.failedPoints,[]);
  assert.deepEqual(fresh.tp,[]);
  assert.deepEqual(visible.failedPoints,['P06']);
});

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

test('incomplete condition hints choose the nearest single saved group and distinguish both platforms', () => {
  const pf1 = {station:'3A1',track:1}, pf2 = {station:'3A1',track:2};
  const selected = {failedPoints:['P12','P12'],blockedTracks:[pf1]};
  const primary = {...selected,ra:[3],tp:[1]};
  const near = {...record('near',{...primary,alternativeTriggers:[{failedPoints:['P12'],blockedTracks:[pf2,pf1]}]}),publishedAt:1};
  const far = record('far',primary,3);
  const exact = record('exact',{...primary,alternativeTriggers:[selected]});
  const split = record('split',{failedPoints:['P12'],alternativeTriggers:[{blockedTracks:[pf1]}]});
  const invalid = record('invalid',{alternativeTriggers:[{...primary,unknown:['P05']}]});
  assert.deepEqual(incompleteConditionMatches(selected,[exact,invalid,far,split,near]),[
    {record:near,kind:'alternative',index:1,missing:{failedPoints:[],ra:[],tp:[],blockedTracks:[pf2]}},
    {record:far,kind:'primary',index:0,missing:{failedPoints:[],ra:[3],tp:[1],blockedTracks:[]}},
  ]);
  assert.deepEqual(incompleteConditionMatches({...selected,tp:[3]},[near,far]),[]);
  assert.deepEqual(incompleteConditionMatches({movements:[mission(1541)]},[near]),[]);
  assert.deepEqual(matchingUnpublishedScenarios(selected,[near,far]),[]);
});

test('Test 13A suggests its saved movements for either single trigger and keeps the selected incident intact', () => {
  const point = {failedPoints:['P15']};
  const platform = {blockedTracks:[{station:'3F1', track:1}]};
  const movements = [mission(1563), mission(1616), shuttle('3E4','3E6',1), shuttle('3E4','3E6',2)];
  const original = {...record('editable-record', {...point, movements, alternativeTriggers:[platform]}), name:'Test 13A'};
  for (const live of [point, platform]) {
    const before = structuredClone(live);
    assert.deepEqual(matchingUnpublishedScenarios(live,[original]),[original]);
    const {services,blocked} = unpublishedSuggestion(original,live,evaluate(live));
    assert.deepEqual(services.map(service=>service.mission??service.id),[1563,1616,'sh-3E4-3E6-1','sh-3E4-3E6-2']);
    assert.deepEqual(blocked,[]);
    assert.deepEqual(live,before);
  }
  for (const live of [{...point,...platform}, {...platform,tp:[1]}, {...platform,ra:[1]},
    {...platform,failedPoints:['P17']}, {blockedTracks:[{station:'3F1',track:2}]}]) {
    assert.deepEqual(matchingUnpublishedScenarios(live,[original]),[]);
  }
  const copy = {...structuredClone(original), id:'another-id', name:'Renamed copy'};
  assert.deepEqual(matchingUnpublishedScenarios(platform,[copy]),[copy]);
  const removed = {...original,scenario:{...original.scenario,alternativeTriggers:[]}};
  assert.deepEqual(matchingUnpublishedScenarios(platform,[removed]),[]);
  assert.deepEqual(matchingUnpublishedScenarios(point,[removed]),[removed]);
});

test('matching alternatives on unrelated scenarios uses complete groups, without combining them', () => {
  const first = {failedPoints:['P31','P02'], ra:[1], tp:[2,3], blockedTracks:[{station:'3K1',track:2}]};
  const second = {failedPoints:['P05'],ra:[4]};
  const saved = record('any-scenario',{failedPoints:['P17'],alternativeTriggers:[first,second]},30);
  const latest = record('newer-scenario',first,40);
  assert.deepEqual(matchingUnpublishedScenarios({...first,tp:[3,2]},[saved,latest]),[latest,saved]);
  assert.deepEqual(matchingUnpublishedScenarios(second,[saved]),[saved]);
  for (const live of [{failedPoints:['P05']}, {...first,ra:[4]}, {...second,tp:[2,3]}, {...first,blockedTracks:[]}, {}]) {
    assert.deepEqual(matchingUnpublishedScenarios(live,[saved]),[]);
  }
  const malformed = record('old draft',{alternativeTriggers:[{...second,failedPoint:['P17']}]});
  assert.deepEqual(matchingUnpublishedScenarios(second,[malformed]),[]);
});

test('a match on an alternative still screens saved movements against its live restrictions', () => {
  const active = {failedPoints:['P31']};
  const saved = record('turnback scenario',{failedPoints:['P14'],alternativeTriggers:[active],movements:[
    mission(1539),shuttle('3A1','3A2',1),
  ]});
  assert.deepEqual(matchingUnpublishedScenarios(active,[saved]),[saved]);
  const {services, blocked} = unpublishedSuggestion(saved,active,evaluate(active));
  assert.deepEqual(services.map(service=>service.id),['sh-3A1-3A2-1']);
  assert.match(blocked[0].reason,/P31/);
});

test('condition-only rows and records saved with all movements removed do not restore a document plan', () => {
  const scenario = {failedPoints:['P06']};
  const assessment = evaluate(scenario);
  const legacy = unpublishedSuggestion(record('legacy',scenario),scenario,assessment);
  assert.deepEqual(legacy.services,[]);
  const emptied = {...scenario,movementsEdited:true,movements:[]};
  assert.deepEqual(unpublishedSuggestion(record('emptied',emptied),scenario,assessment).services,[]);
});

test('saving mixed suggested and selected movements restores their diagram order without the source scenario', () => {
  const incident = {failedPoints:['P06']};
  const track1 = shuttle('3A1','3B1',1);
  const track2 = shuttle('3A1','3B1',2);
  const source = record('suggestion', {...incident, movements:[mission(1554),track1,track2]});
  const assessment = evaluate(incident);
  const suggestion = unpublishedSuggestion(source,incident,assessment);
  const reversedTrack1 = shuttle('3B1','3A1',1);
  const blocked = mission(1533);
  const selected = [blocked,mission(1616),reversedTrack1];
  const entries = selected.map(spec => evaluateMovement(spec,incident,assessment));
  assert.equal(entries[0].status,'blocked');
  const before = movementPreview({...assessment,services:suggestion.services},entries,true);
  const stored = snapshotDiagramMovements(selected,before.services);
  assert.deepEqual(stored,[mission(1554),track2,mission(1616),reversedTrack1,blocked]);

  const reopened = JSON.parse(JSON.stringify({...incident,movements:stored,movementsEdited:true,includeSuggested:false}));
  const freshAssessment = evaluate(reopened);
  assert.deepEqual(freshAssessment.services,[]);
  const reopenedEntries = reopened.movements.map(spec => evaluateMovement(spec,reopened,freshAssessment));
  const after = movementPreview(freshAssessment,reopenedEntries,reopened.includeSuggested,reopened.movementsEdited);
  assert.deepEqual(after.services.map(route => route.id),before.services.map(route => route.id));
  assert.equal(reopenedEntries.at(-1).status,'blocked');
});

test('a saved movement list excludes hover previews and keeps one shuttle per track and endpoint pair', () => {
  const track1 = shuttle('3A1','3B1',1);
  const reversedTrack1 = shuttle('3B1','3A1',1);
  const track2 = shuttle('3A1','3B1',2);
  const routes = [track1,track2,track1].map(spec => evaluateMovement(spec).service);
  const glance = {...evaluateMovement(mission(1539)).service,glance:true};
  assert.deepEqual(snapshotDiagramMovements([reversedTrack1],[glance,...routes]),[reversedTrack1,track2]);
  assert.deepEqual(snapshotDiagramMovements([],[glance]),[]);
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
