import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {handleScenarioRequest} from './scenarios-api.js';
import {createSqliteD1} from './sqlite-d1.js';
import {MISSIONS} from '../src/domain/catalog.js';
import {STATIONS} from '../src/domain/network.js';
import {PLANS} from '../tests/fixtures/published-plans.js';

const origin = 'https://l3-asp-hub.pages.dev';
const pepper = randomBytes(32).toString('base64url');
const sessionCookies = new WeakMap();
const scenario = () => ({failedPoints:['P06'],ra:[],tp:[],blockedTracks:[],plan:null,
  movements:[{kind:'mission',mission:1554},{kind:'shuttle',from:'3A1',to:'3B1',track:1}],
  includeSuggested:false,emptyStart:false,movementsEdited:true});
const draft = (extra = {}) => ({name:'P06 Shared Test',description:'User scenario, separate from ASP plans',scenario:scenario(),...extra});
function context(t) {
  const db = createSqliteD1(); t.after(() => db.close());
  const token = randomBytes(32).toString('base64url'),now = Date.now();
  db.sqlite.prepare("INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at) VALUES('test-editor','test-editor','Test Editor','editor','not-a-login-verifier',?,?)").run(now,now);
  db.sqlite.prepare('INSERT INTO auth_sessions(token_hash,user_id,auth_version,created_at,expires_at,last_seen) VALUES(?,?,1,?,?,?)')
    .run(createHash('sha256').update(token).digest('base64url'),'test-editor',now,now + 1000000,now);
  sessionCookies.set(db,'__Host-l3_asp_session=' + token);
  return db;
}
async function send(db, method, path = '', body, options = {}) {
  const headers = new Headers(options.headers);
  if (!headers.has('Origin')) headers.set('Origin',origin);
  if (!options.anonymous && !headers.has('Cookie')) headers.set('Cookie',sessionCookies.get(db));
  if (body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
  const request = new Request(origin + '/api/scenarios' + path, {method,headers,
    ...(body === undefined ? {} : {body:typeof body === 'string' ? body : JSON.stringify(body)})});
  const response = await handleScenarioRequest(request,{SCENARIOS_DB:db,AUTH_PEPPER:pepper});
  return {status:response.status,headers:response.headers,data:response.status === 204 ? null : await response.json()};
}

test('independent clients see a persisted shared scenario and all edited movements',async t => {
  const db = context(t), start = Date.now();
  const created = await send(db,'POST','',draft());
  assert.equal(created.status,201);
  const entry = created.data.entry;
  assert.equal(entry.revision,1); assert.ok(entry.createdAt >= start); assert.equal(entry.createdAt,entry.updatedAt);
  assert.deepEqual(entry.scenario.movements,scenario().movements);
  assert.equal(entry.scenario.movementsEdited,true);
  const otherClient = await send(db,'GET');
  assert.deepEqual(otherClient.data.items,[entry]);
  assert.equal(otherClient.data.nextCursor,null);
  assert.deepEqual((await send(db,'GET','/' + entry.id)).data.entry,entry);
  assert.equal(otherClient.headers.get('cache-control'),'no-store');
});

test('a saved scenario can hold every distinct mission and shuttle on both tracks', async t => {
  const db = context(t);
  const movements = MISSIONS.map(({id}) => ({kind:'mission', mission:id}));
  for (const [index, from] of STATIONS.entries()) {
    for (const to of STATIONS.slice(index + 1)) {
      for (const track of [1, 2]) movements.push({kind:'shuttle', from, to, track});
    }
  }
  const created = await send(db, 'POST', '', draft({scenario:{...scenario(), movements}}));
  assert.equal(created.status, 201);
  const reloaded = await send(db, 'GET', '/' + created.data.entry.id, undefined, {anonymous:true});
  assert.equal(reloaded.status, 200);
  assert.deepEqual(reloaded.data.entry.scenario.movements, movements);
  const oversized = {...scenario(), movements:[...movements, movements[0]]};
  assert.equal((await send(db, 'POST', '', draft({scenario:oversized}))).status, 400);
});

test('stranded markers persist for other viewers, can be individually removed, and never modify ASP references', async t => {
  const db = context(t), plansBefore = JSON.stringify(PLANS);
  const first = {id:'stranded-first',from:'3A1',to:'3A2',track:1,position:0.23};
  const second = {id:'stranded-second',from:'3F1',to:'3F2',track:2,position:0.71};
  const original = {...scenario(),plan:4,strandedTrains:[first,second]};
  const created = await send(db,'POST','',draft({scenario:original}));
  assert.equal(created.status,201);
  const {id} = created.data.entry;
  const viewed = await send(db,'GET','/' + id,undefined,{anonymous:true});
  assert.deepEqual(viewed.data.entry.scenario.strandedTrains,[first,second]);
  const remaining = {...original,strandedTrains:[second]};
  const removed = await send(db,'PUT','/' + id,{...draft({scenario:remaining}),revision:1});
  assert.equal(removed.status,200);
  assert.deepEqual((await send(db,'GET','/' + id)).data.entry.scenario.strandedTrains,[second]);
  const cleared = await send(db,'PUT','/' + id,{...draft({scenario:{...original,strandedTrains:[]}}),revision:2});
  assert.equal(cleared.status,200);
  assert.equal(cleared.data.entry.scenario.strandedTrains,undefined);
  const history = db.sqlite.prepare('SELECT record_json FROM shared_scenario_versions WHERE scenario_id=? ORDER BY revision').all(id);
  assert.deepEqual(JSON.parse(history[0].record_json).scenario.strandedTrains,[first,second]);
  assert.equal((await send(db,'DELETE','/' + id,{revision:3})).status,200);
  assert.equal((await send(db,'GET','/' + id)).status,404);
  assert.equal(PLANS.length,23);
  assert.equal(JSON.stringify(PLANS),plansBefore);
});

test('adjusting a stranded marker preserves its identity and other markers through an authorized save and reload', async t => {
  const db = context(t);
  const first = {id:'dragged-train',from:'3A1',to:'3A2',track:1,position:0.23};
  const second = {id:'untouched-train',from:'3F1',to:'3F2',track:2,position:0.71};
  const original = {...scenario(),strandedTrains:[first,second]};
  const created = await send(db,'POST','',draft({scenario:original}));
  assert.equal(created.status,201);
  const {id} = created.data.entry;
  const repositioned = {...first,from:'3A2',to:'3B1',position:0.64375};
  const edited = {...original,strandedTrains:[repositioned,second]};
  const payload = {...draft({scenario:edited}),revision:1};
  const unauthorized = await send(db,'PUT','/' + id,payload,{anonymous:true});
  assert.equal(unauthorized.status,401);
  assert.deepEqual((await send(db,'GET','/' + id)).data.entry.scenario,original);
  const updated = await send(db,'PUT','/' + id,payload);
  assert.equal(updated.status,200);
  assert.equal(updated.data.entry.revision,2);
  const reloaded = (await send(db,'GET','/' + id,undefined,{anonymous:true})).data.entry;
  assert.deepEqual(reloaded.scenario.strandedTrains,[repositioned,second]);
  assert.deepEqual(reloaded.scenario.movements,original.movements);
  assert.equal(reloaded.scenario.strandedTrains[0].id,first.id);
  assert.equal(reloaded.scenario.strandedTrains[0].track,first.track);
  const repeated = await send(db,'PUT','/' + id,{...payload,revision:2});
  assert.deepEqual(repeated.data.entry,reloaded);
  const history = db.sqlite.prepare('SELECT record_json FROM shared_scenario_versions WHERE scenario_id=? ORDER BY revision').all(id);
  assert.equal(history.length,2);
  assert.deepEqual(JSON.parse(history[0].record_json).scenario.strandedTrains,[first,second]);
  assert.deepEqual(JSON.parse(history[1].record_json).scenario.strandedTrains,[repositioned,second]);
});

test('Train IDs can be named, edited and cleared without replacing the marker or changing another train', async t => {
  const db = context(t);
  const first = {id:'internal-marker-one',from:'3A1',to:'3A2',track:1,position:0.23};
  const second = {id:'internal-marker-two',from:'3F1',to:'3F2',track:2,position:0.71,trainId:'0002b'};
  const original = {...scenario(),strandedTrains:[first,second]};
  const created = await send(db,'POST','',draft({scenario:original}));
  assert.equal(created.status,201);
  const {id} = created.data.entry;
  const saveLabel = (trainId,revision) => send(db,'PUT','/' + id,{...draft({scenario:{...original,
    strandedTrains:[{...first,trainId},second]}}),revision});
  const named = await saveLabel('  0001Ab  ',1);
  assert.equal(named.status,200);
  assert.deepEqual(named.data.entry.scenario.strandedTrains,[{...first,trainId:'0001Ab'},second]);
  const edited = await saveLabel('0001aB',2);
  assert.equal(edited.status,200);
  const reloaded = (await send(db,'GET','/' + id,undefined,{anonymous:true})).data.entry;
  assert.deepEqual(reloaded.scenario.strandedTrains,[{...first,trainId:'0001aB'},second]);
  assert.equal(reloaded.scenario.strandedTrains[0].id,first.id);
  assert.equal(reloaded.scenario.strandedTrains[0].position,first.position);
  const cleared = await saveLabel('   ',3);
  assert.equal(cleared.status,200);
  assert.deepEqual(cleared.data.entry.scenario,original);
  const unchanged = await send(db,'PUT','/' + id,{...draft({scenario:original}),revision:4});
  assert.deepEqual(unchanged.data.entry,cleared.data.entry);
  const history = db.sqlite.prepare('SELECT record_json FROM shared_scenario_versions WHERE scenario_id=? ORDER BY revision').all(id);
  assert.equal(history.length,4);
  assert.deepEqual(JSON.parse(history[0].record_json).scenario,original);
});

test('simultaneous saves and deletes compare revisions atomically; only one wins',async t => {
  const db = context(t), created = await send(db,'POST','',draft());
  const {id,revision} = created.data.entry;
  const updates = await Promise.all([
    send(db,'PUT','/' + id,{...draft({name:'First User'}),revision}),
    send(db,'PUT','/' + id,{...draft({name:'Second User'}),revision}),
  ]);
  assert.deepEqual(updates.map(r=>r.status).sort(),[200,409]);
  const winner = updates.find(r=>r.status === 200).data.entry;
  assert.equal(winner.revision,2);
  assert.equal((await send(db,'GET','/' + id)).data.entry.name,winner.name);
  assert.equal((await send(db,'DELETE','/' + id,{revision})).status,409);
  assert.equal((await send(db,'DELETE','/' + id,{revision:2})).status,200);
  assert.equal((await send(db,'GET','/' + id)).status,404);
  assert.deepEqual((await send(db,'GET')).data.items,[]);
  const history = db.sqlite.prepare('SELECT operation,record_json FROM shared_scenario_versions WHERE scenario_id=? ORDER BY revision').all(id);
  assert.deepEqual(history.map(item=>item.operation),['create','update','delete']);
  assert.equal(JSON.parse(history[2].record_json).revision,3);
  assert.ok(JSON.parse(history[2].record_json).deletedAt);
  assert.equal((await send(db,'POST','',draft({id}))).status,409);
});

test('saving unchanged content keeps its original revision and last-edited date',async t => {
  const db = context(t), created = await send(db,'POST','',draft());
  const entry = created.data.entry;
  const saved = await send(db,'PUT','/' + entry.id,{...draft(),revision:entry.revision});
  assert.equal(saved.status,200); assert.deepEqual(saved.data.entry,entry);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenario_versions').get().n,1);
});

test('alternative triggers persist without changing primary conditions or movements and support legacy editors', async t => {
  const db = context(t);
  const alt = {failedPoints:['P08','P10'],ra:[1,5],tp:[9],blockedTracks:[{station:'3F1',track:1}]};
  const input = {...scenario(),alternativeTriggers:[{failedPoints:['P06']},alt,
    {...alt,failedPoints:['P10','P08'],ra:[5,1,5]}, {tp:[2]}]};
  const created = await send(db,'POST','',draft({id:'multiple-triggers',scenario:input}));
  assert.equal(created.status,201);
  const saved = created.data.entry;
  assert.deepEqual(saved.scenario,{...scenario(),alternativeTriggers:[alt,{failedPoints:[],ra:[],tp:[2],blockedTracks:[]}]});
  assert.deepEqual((await send(db,'GET','/multiple-triggers',undefined,{anonymous:true})).data.entry,saved);
  assert.equal((await send(db,'POST','',draft({id:saved.id,scenario:input}))).status,200);
  const copied = await send(db,'POST','/multiple-triggers/duplicate',{id:'copy-with-triggers'});
  assert.deepEqual(copied.data.entry.scenario,saved.scenario);

  const legacy = await send(db,'PUT','/multiple-triggers',{...draft(),revision:1});
  assert.deepEqual(legacy.data.entry,saved);
  const cleared = await send(db,'PUT','/multiple-triggers',{...draft({scenario:{...scenario(),alternativeTriggers:[]}}),revision:1});
  assert.equal(cleared.data.entry.revision,2);
  assert.equal(cleared.data.entry.scenario.alternativeTriggers,undefined);
  assert.equal((await send(db,'PUT','/multiple-triggers',{...draft({scenario:input}),revision:1})).status,409);
  assert.deepEqual((await send(db,'GET','/copy-with-triggers')).data.entry.scenario,saved.scenario);
});

test('rejects empty, malformed and noncondition trigger groups before saving', async t => {
  const db = context(t);
  for (const invalid of [null,{},[{}],[{tp:[]}],[{tp:[99]}],[{failedPoints:['P00']}],
    [{ra:['1']}],[{blockedTracks:[{station:'3F1',track:3}]}],[{movements:[],tp:[1]}],
    [{blockedTracks:[{station:'3F1',track:1,extra:true}]}],[{ra:[1],alternativeTriggers:[]}]]) {
    assert.equal((await send(db,'POST','',draft({scenario:{...scenario(),alternativeTriggers:invalid}}))).status,400);
  }
  assert.deepEqual((await send(db,'GET')).data.items,[]);
});

test('one trigger save appends to the addressed record and preserves its original configuration', async t => {
  const db = context(t);
  const configuration = {...scenario(), sourcePlan:4, planTrackOverrides:{4:[]},
    strandedTrains:[{id:'parked',from:'3C2',to:'3D3',track:2,position:.43}],
    alternativeTriggers:[{tp:[3]}]};
  const source = (await send(db,'POST','',draft({id:'asp-a',scenario:configuration}))).data.entry;
  const sameName = (await send(db,'POST','',draft({id:'asp-b',scenario:configuration}))).data.entry;
  const path = '/asp-a/triggers', trigger = {ra:[4,2,4],blockedTracks:[{station:'3F1',track:1}]};
  const group = {failedPoints:[],ra:[2,4],tp:[],blockedTracks:trigger.blockedTracks};
  const body = {trigger,revision:source.revision};
  const result = await send(db,'POST',path,body);
  assert.equal(result.status,200);
  const updated = result.data.entry;
  assert.deepEqual(updated,{...source,revision:source.revision+1,updatedAt:updated.updatedAt,
    scenario:{...source.scenario,alternativeTriggers:[...source.scenario.alternativeTriggers,group]}});
  assert.ok(updated.updatedAt >= source.updatedAt);
  for (const duplicate of [body,{trigger:{failedPoints:['P06']},revision:updated.revision}]) {
    const retry = await send(db,'POST',path,duplicate);
    assert.equal(retry.status,409); assert.equal(retry.data.code,'trigger_exists');
  }
  assert.deepEqual((await send(db,'GET','/asp-a')).data.entry,updated);
  assert.deepEqual((await send(db,'GET','/asp-b')).data.entry,sameName);
  assert.equal((await send(db,'GET')).data.items.length,2);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM shared_scenario_versions WHERE scenario_id='asp-a'").get().n,2);
});

test('concurrent trigger additions preserve the winner and never recreate a missing or deleted target', async t => {
  const db = context(t);
  const {id,revision} = (await send(db,'POST','',draft())).data.entry;
  const path = '/'+id+'/triggers';
  const replies = await Promise.all([2,3].map(key=>send(db,'POST',path,{trigger:{tp:[key]},revision})));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  assert.equal(replies.find(r=>r.status===409).data.code,'revision_conflict');
  const winner = replies.find(r=>r.status===200).data.entry;
  assert.equal(winner.scenario.alternativeTriggers.length,1);
  assert.deepEqual((await send(db,'GET','/'+id)).data.entry,winner);
  assert.equal((await send(db,'DELETE','/'+id,{revision:winner.revision})).status,200);
  for (const target of [path,'/missing-asp/triggers']) {
    const reply = await send(db,'POST',target,{trigger:{ra:[5]},revision:1});
    assert.equal(reply.status,404); assert.equal(reply.data.code,'not_found');
  }
  assert.deepEqual((await send(db,'GET')).data.items,[]);
});

test('adding a trigger requires a valid complete condition group and accepts no replacement scenario data', async t => {
  const db = context(t);
  const entry = (await send(db,'POST','',draft())).data.entry;
  const path = '/'+entry.id+'/triggers', body = {revision:entry.revision,trigger:{tp:[3]}};
  for (const bad of [{...body,name:'New ASP'}, {...body,id:'replacement'}, {...body,scenario:scenario()},
    {...body,trigger:{}}, {...body,trigger:{tp:[99]}},{...body,trigger:{ra:[1],movements:[]}},
    {trigger:{tp:[1]}}]) assert.equal((await send(db,'POST',path,bad)).status,400);
  assert.equal((await send(db,'POST',path,body,{headers:{Origin:'https://riyadh-line3-asp-studio.thrivingrobin.chatgpt.site'}})).status,403);
  assert.deepEqual((await send(db,'GET','/'+entry.id)).data.entry,entry);
});

test('an alternative can be edited in place and removed while preserving the complete ASP', async t => {
  const db = context(t), path = '/target/triggers';
  const config = {...scenario(), sourcePlan:4, planTrackOverrides:{4:[]},
    strandedTrains:[{id:'parked',from:'3C2',to:'3D3',track:2,position:.43}],
    alternativeTriggers:[{ra:[2,1]}, {tp:[4]}]};
  const create = id => send(db,'POST','',draft({id,name:'Same ASP name',scenario:config}));
  const source = (await create('target')).data.entry, sibling = (await create('same-name')).data.entry;
  const original = {ra:[1,2,1]}, replacement = {failedPoints:[],ra:[],tp:[5],blockedTracks:[{station:'3F1',track:1}]};
  const second = source.scenario.alternativeTriggers[1];
  const edit = await send(db,'PUT',path,{original,trigger:replacement,revision:1});
  assert.equal(edit.status,200);
  assert.deepEqual(edit.data.entry,{...source,revision:2,updatedAt:edit.data.entry.updatedAt,
    scenario:{...source.scenario,alternativeTriggers:[replacement,second]}});
  const noChange = await send(db,'PUT',path,{original:replacement,trigger:replacement,revision:2});
  assert.deepEqual(noChange.data,edit.data);
  const remove = await send(db,'DELETE',path,{original:replacement,revision:2});
  assert.equal(remove.status,200);
  assert.deepEqual(remove.data.entry,{...source,revision:3,updatedAt:remove.data.entry.updatedAt,
    scenario:{...source.scenario,alternativeTriggers:[second]}});
  const last = await send(db,'DELETE',path,{original:second,revision:3});
  const primary = {...source.scenario};
  delete primary.alternativeTriggers;
  assert.equal(last.status,200);
  assert.deepEqual(last.data.entry,{...source,revision:4,updatedAt:last.data.entry.updatedAt,scenario:primary});
  assert.deepEqual((await send(db,'GET','/same-name')).data.entry,sibling);
  assert.equal((await send(db,'GET')).data.items.length,2);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM shared_scenario_versions WHERE scenario_id='target'").get().n,4);
});

test('trigger edits and removals reject changes to the primary, duplicates and unknown originals', async t => {
  const db = context(t), path = '/target/triggers';
  const {entry} = (await send(db,'POST','',draft({id:'target',scenario:{...scenario(),alternativeTriggers:[{ra:[3]},{tp:[6]}]}}))).data;
  const original = {ra:[3]}, trigger = {tp:[3]}, primary = {failedPoints:['P06']};
  for (const [method,body,code,status] of [
    ['PUT',{original:primary,trigger},'primary_trigger',400], ['DELETE',{original:primary},'primary_trigger',400],
    ['PUT',{original,trigger:primary},'trigger_exists',409], ['PUT',{original,trigger:{tp:[6]}},'trigger_exists',409],
    ['PUT',{original:{tp:[1]},trigger},'trigger_missing',409], ['DELETE',{original:{tp:[1]}},'trigger_missing',409],
    ['PUT',{original,trigger:{}},'invalid_input',400], ['PUT',{original:{},trigger},'invalid_input',400],
    ['DELETE',{original:{}},'invalid_input',400], ['PUT',{original,trigger,movements:[]},'invalid_input',400],
    ['DELETE',{original,trigger},'invalid_input',400],
  ]) {
    const result = await send(db,method,path,{revision:1,...body});
    assert.equal(result.status,status); assert.equal(result.data.code,code);
  }
  assert.deepEqual((await send(db,'GET','/target')).data.entry,entry);
});

test('concurrent trigger edits and removals cannot affect a replacement or a deleted ASP', async t => {
  const db = context(t), path = '/target/triggers', original = {tp:[1]}, other = {ra:[2]}, trigger = {tp:[2]};
  await send(db,'POST','',draft({id:'target',scenario:{...scenario(),alternativeTriggers:[original,other]}}));
  const responses = await Promise.all([
    send(db,'PUT',path,{revision:1,original,trigger}),send(db,'DELETE',path,{revision:1,original:other}),
  ]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal(responses.find(r=>r.status===409).data.code,'revision_conflict');
  const {entry} = (await send(db,'GET','/target')).data;
  assert.equal(entry.revision,2);
  const remaining = entry.scenario.alternativeTriggers[0];
  for (const method of ['PUT','DELETE']) {
    const change = method==='PUT'?{trigger:{failedPoints:['P12']}}:{};
    const stale = await send(db,method,path,{original:remaining,...change,revision:1});
    assert.equal(stale.status,409); assert.equal(stale.data.code,'revision_conflict');
  }
  await send(db,'DELETE','/target',{revision:2});
  for (const [method,body] of [['PUT',{original,trigger}],['DELETE',{original}]]) {
    const result = await send(db,method,path,{...body,revision:2});
    assert.equal(result.status,404); assert.equal(result.data.code,'not_found');
  }
  assert.deepEqual((await send(db,'GET')).data.items,[]);
});

test('Test 13A migration preserves original movements, discriminates its two triggers and runs only once', async t => {
  const sql = readFileSync(new URL('../migrations/0003_test13a_alternative_trigger.sql',import.meta.url),'utf8');
  const id = 'a99a5194-077f-46e9-9dd5-e74e10f3402f';
  const point = {failedPoints:['P15'],ra:[],tp:[],blockedTracks:[]};
  const platform = {failedPoints:[],ra:[],tp:[],blockedTracks:[{station:'3F1',track:1}]};
  for (const [primary,expected] of [[point,platform], [platform,point], [{...point,ra:[1]},null],
    [{...point,blockedTracks:platform.blockedTracks},null]]) {
    const db = context(t), original = {...scenario(),...primary};
    const initial = (await send(db,'POST','',draft({id,scenario:original}))).data.entry;
    db.sqlite.exec(sql);
    db.sqlite.exec(sql);
    const read = async () => (await send(db,'GET','/'+id)).data.entry;
    const migrated = await read();
    assert.equal(migrated.updatedAt,initial.updatedAt);
    if (!expected) { assert.deepEqual(migrated,initial); continue; }
    assert.deepEqual(migrated.scenario,{...initial.scenario,alternativeTriggers:[expected]});
    assert.equal(migrated.revision,2);
    const cleared = (await send(db,'PUT','/'+id,{...draft({scenario:{...original,alternativeTriggers:[]}}),revision:2})).data.entry;
    assert.equal(cleared.revision,3);
    db.sqlite.exec(sql);
    assert.deepEqual(await read(),cleared);
  }
});

test('ordinary creation retries reuse the retained ID without duplicating or overwriting records',async t => {
  const db = context(t), retained = draft({id:'client-retained-id'});
  const first = await send(db,'POST','',retained);
  const retry = await send(db,'POST','',{...retained,name:'  ' + retained.name + '  '});
  assert.equal(first.status,201); assert.equal(retry.status,200); assert.deepEqual(retry.data,first.data);
  assert.equal((await send(db,'POST','',{...retained,name:'Different Content'})).status,409);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenarios').get().n,1);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenario_versions').get().n,1);
  assert.equal((await send(db,'DELETE','/client-retained-id',{revision:1})).status,200);
  assert.equal((await send(db,'POST','',retained)).status,409);
});

test('imports preserve original dates, retry idempotently and never overwrite a collision',async t => {
  const db = context(t);
  const legacy = draft({id:'legacy_123-abc',imported:true,createdAt:123000,updatedAt:456000});
  const first = await send(db,'POST','',legacy), retry = await send(db,'POST','',legacy);
  assert.equal(first.status,201); assert.equal(retry.status,200); assert.deepEqual(retry.data,first.data);
  assert.equal(first.data.entry.createdAt,123000); assert.equal(first.data.entry.updatedAt,456000);
  assert.equal((await send(db,'POST','', {...legacy,name:'Not Original'})).status,409);
  const undated = await send(db,'POST','',draft({id:'legacy-no-date',imported:true}));
  assert.equal(undated.data.entry.createdAt,null); assert.equal(undated.data.entry.updatedAt,null);
  assert.equal((await send(db,'POST','',draft({createdAt:1}))).status,400);
  assert.equal((await send(db,'POST','',draft({imported:true,createdAt:4,updatedAt:2}))).status,400);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenarios').get().n,2);
});

test('edited empty train selections and ASP 04 station overrides survive storage',async t => {
  const db = context(t), custom = {...scenario(),sourcePlan:4,movements:[],emptyStart:true,
    planTrackOverrides:{4:[]},blockedTracks:[{station:'3B2',track:2}],ra:[1,5],tp:[2]};
  const result = await send(db,'POST','',draft({scenario:custom}));
  assert.equal(result.status,201); assert.deepEqual(result.data.entry.scenario,custom);
});

test('rejects unknown references, metadata, invalid types and oversized inputs before storing',async t => {
  const db = context(t);
  const badScenarios = [
    {...scenario(),failedPoints:['P99']},{...scenario(),ra:[18]},{...scenario(),tp:['1']},
    {...scenario(),blockedTracks:[{station:'3ZZ',track:1}]}, {...scenario(),plan:24},
    {...scenario(),sourcePlan:99}, {...scenario(),movements:[{kind:'mission',mission:987654}]},
    {...scenario(),movements:[{kind:'shuttle',from:'3A1',to:'3A1',track:1}]},
    {...scenario(),movements:[{kind:'shuttle',from:'3A1',to:'3B1',track:3}]},
    {...scenario(),planTrackOverrides:{4:[{station:'3K1',track:1}]}},
    {...scenario(),planTrackOverrides:{8:[]}}, {...scenario(),movementsEdited:'true'},
    {...scenario(),plans:[]}, {...scenario(),extra:'unsupported'},
  ];
  for (const invalid of badScenarios) assert.equal((await send(db,'POST','',draft({scenario:invalid}))).status,400);
  for (const invalid of [draft({id:'../plans'}),draft({name:' '}),draft({name:'x'.repeat(91)}),
    draft({description:'x'.repeat(601)}),draft({revision:1}),draft({deletedAt:1})]) {
    assert.equal((await send(db,'POST','',invalid)).status,400);
  }
  assert.equal((await send(db,'POST','', '[]')).status,400);
  assert.equal((await send(db,'POST','', '{broken')).status,400);
  assert.equal((await send(db,'POST','',draft(),{headers:{'Content-Type':'text/plain'}})).status,415);
  assert.equal((await send(db,'POST','',draft(),{headers:{'Content-Length':'70000'}})).status,413);
  assert.equal((await send(db,'POST','',JSON.stringify(draft({description:'x'.repeat(65536)})))).status,413);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenarios').get().n,0);
});

test('pagination is stable, deleted records stay hidden and limits are bounded',async t => {
  const db = context(t);
  for (const id of ['test-c','test-a','test-b']) assert.equal((await send(db,'POST','',draft({id}))).status,201);
  const first = await send(db,'GET','?limit=2');
  assert.deepEqual(first.data.items.map(item=>item.id),['test-a','test-b']); assert.equal(first.data.nextCursor,'test-b');
  const second = await send(db,'GET','?limit=2&cursor=' + first.data.nextCursor);
  assert.deepEqual(second.data.items.map(item=>item.id),['test-c']); assert.equal(second.data.nextCursor,null);
  assert.equal((await send(db,'GET','?limit=201')).status,400);
  assert.equal((await send(db,'GET','?limit=0')).status,400);
  assert.equal((await send(db,'GET','?cursor=invalid%20id')).status,400);
});

test('CORS permits public reads from approved origins but writes require same-origin login',async t => {
  const db = context(t), mirror = 'https://riyadh-line3-asp-studio.thrivingrobin.chatgpt.site';
  const preflight = await send(db,'OPTIONS','',undefined,{headers:{Origin:mirror}});
  assert.equal(preflight.status,204); assert.equal(preflight.headers.get('access-control-allow-origin'),mirror);
  assert.equal(preflight.headers.get('access-control-allow-methods'),'GET, OPTIONS');
  const local = await send(db,'GET','',undefined,{headers:{Origin:'http://127.0.0.1:5193'}});
  assert.equal(local.status,200);
  const invalid = await send(db,'POST','',draft(),{headers:{Origin:'https://unrelated.example'}});
  assert.equal(invalid.status,403); assert.equal(invalid.headers.get('access-control-allow-origin'),null);
  assert.equal((await send(db,'POST','',draft(),{headers:{Origin:mirror}})).status,403);
  assert.equal((await send(db,'POST','',draft(),{anonymous:true})).status,401);
  assert.equal((await send(db,'GET','',undefined,{anonymous:true})).status,200);
  const alias = 'https://deploy.l3-asp-hub.pages.dev';
  const request = new Request(alias + '/api/scenarios',{headers:{Origin:alias}});
  assert.equal((await handleScenarioRequest(request,{SCENARIOS_DB:db})).status,200);
});

test('anonymous clients can read but cannot create, import, duplicate, rename, replace or delete saved records',async t => {
  const db = context(t), plansBefore = JSON.stringify(PLANS), created = await send(db,'POST','',draft());
  const id = created.data.entry.id;
  const before = db.sqlite.prepare('SELECT * FROM shared_scenarios').all();
  for (const [method,path,body] of [
    ['POST','',draft({name:'Anonymous Copy'})],
    ['POST','',draft({imported:true})],
    ['POST','',draft({id})],
    ['POST','',draft({id,name:'Replacement Attempt'})],
    ['POST','/' + id + '/duplicate',{id:'anonymous-duplicate'}],
    ['POST','/' + id + '/triggers',{trigger:{tp:[3]},revision:1}],
    ['PUT','/' + id + '/triggers',{original:{tp:[3]},trigger:{ra:[2]},revision:1}],
    ['DELETE','/' + id + '/triggers',{original:{tp:[3]},revision:1}],
    ['PUT','/' + id,{...draft({name:'Unauthorized'}),revision:1}],['DELETE','/' + id,{revision:1}],
  ]) {
    const result = await send(db,method,path,body,{anonymous:true});
    assert.equal(result.status,401); assert.equal(result.data.code,'login_required');
  }
  assert.deepEqual((await send(db,'GET','/' + id,undefined,{anonymous:true})).data,created.data);
  assert.deepEqual((await send(db,'GET','',undefined,{anonymous:true})).data.items,[created.data.entry]);
  assert.deepEqual(db.sqlite.prepare('SELECT * FROM shared_scenarios').all(),before);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenario_versions').get().n,1);
  assert.equal(PLANS.length,23); assert.equal(JSON.stringify(PLANS),plansBefore);
});

test('every scenario write requires a current enabled editor session',async t => {
  for (const [label,options,invalidate] of [
    ['signed out',{anonymous:true},()=>{}],
    ['invalid cookie',{headers:{Cookie:'__Host-l3_asp_session=invalid'}},()=>{}],
    ['expired session',{},db=>db.sqlite.prepare('UPDATE auth_sessions SET expires_at=0').run()],
    ['disabled account',{},db=>db.sqlite.prepare("UPDATE auth_users SET disabled=1 WHERE id='test-editor'").run()],
  ]) {
    const db = context(t), created = await send(db,'POST','',draft());
    const id = created.data.entry.id;
    const before = db.sqlite.prepare('SELECT * FROM shared_scenarios').all();
    invalidate(db);
    for (const [method,path,body] of [
      ['POST','',draft({id:'denied-save'})],
      ['POST','',draft({id:'denied-import',imported:true})],
      ['POST','/' + id + '/duplicate',{id:'denied-copy'}],
      ['POST','/' + id + '/triggers',{trigger:{tp:[3]},revision:1}],
      ['PUT','/' + id + '/triggers',{original:{tp:[3]},trigger:{ra:[2]},revision:1}],
      ['DELETE','/' + id + '/triggers',{original:{tp:[3]},revision:1}],
      ['PUT','/' + id,{...draft({name:'Denied Update'}),revision:1}],
      ['DELETE','/' + id,{revision:1}],
    ]) {
      const denied = await send(db,method,path,body,options);
      assert.equal(denied.status,401,label); assert.equal(denied.data.code,'login_required',label);
    }
    assert.deepEqual(db.sqlite.prepare('SELECT * FROM shared_scenarios').all(),before,label);
    assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenario_versions').get().n,1,label);
  }
});

test('an editor duplicates the latest source into an independent record and retries without extra copies',async t => {
  const db = context(t), plansBefore = JSON.stringify(PLANS);
  const created = await send(db,'POST','',draft({id:'duplicate-source'}));
  const latest = await send(db,'PUT','/duplicate-source',{...draft({name:'Latest Scenario',description:'Latest Notes',
    scenario:{...scenario(),ra:[3],strandedTrains:[{id:'marker-1',trainId:'T07',from:'3C2',to:'3D3',track:2,position:.43}]}}),revision:1});
  assert.equal(latest.status,200);
  const first = await send(db,'POST','/duplicate-source/duplicate',{id:'retained-copy'});
  assert.equal(first.status,201);
  const copy = first.data.entry;
  assert.equal(copy.id,'retained-copy'); assert.notEqual(copy.id,created.data.entry.id);
  assert.equal(copy.name,'Latest Scenario Copy'); assert.equal(copy.description,latest.data.entry.description);
  assert.deepEqual(copy.scenario,latest.data.entry.scenario);
  assert.equal(copy.revision,1); assert.equal(copy.createdAt,copy.updatedAt);
  const retry = await send(db,'POST','/duplicate-source/duplicate',{id:'retained-copy'});
  assert.equal(retry.status,200); assert.deepEqual(retry.data,first.data);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenarios').get().n,2);
  assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM shared_scenario_versions WHERE scenario_id='retained-copy'").get().n,1);
  assert.equal((await send(db,'PUT','/retained-copy',{name:'Changed Copy',description:'',scenario:scenario(),revision:1})).status,200);
  assert.deepEqual((await send(db,'GET','/duplicate-source')).data,latest.data);
  const automaticId = await send(db,'POST','/duplicate-source/duplicate',{});
  assert.equal(automaticId.status,201);
  assert.notEqual(automaticId.data.entry.id,copy.id);
  assert.equal(JSON.stringify(PLANS),plansBefore);
});

test('duplicate requests reject missing or deleted sources and never overwrite a target',async t => {
  const db = context(t);
  assert.equal((await send(db,'POST','/missing-source/duplicate',{id:'new-copy'})).status,404);
  const created = await send(db,'POST','',draft({id:'deleted-source'}));
  await send(db,'DELETE','/deleted-source',{revision:1});
  assert.equal((await send(db,'POST','/deleted-source/duplicate',{id:'new-copy'})).status,404);
  assert.deepEqual((await send(db,'GET')).data.items,[]);
  const source = await send(db,'POST','',draft({id:'live-source'}));
  assert.equal((await send(db,'POST','/live-source/duplicate',{id:'live-source'})).status,409);
  assert.deepEqual((await send(db,'GET','/live-source')).data,source.data);
  assert.equal((await send(db,'POST','/live-source/duplicate',{id:created.data.entry.id})).status,409);
});

test('duplicating a maximum-length name keeps the Copy suffix and cannot target the source ID',async t => {
  const db = context(t), name = 'A'.repeat(90);
  const created = await send(db,'POST','',draft({id:'long-name-source',name}));
  assert.equal(created.status,201);
  const rejected = await send(db,'POST','/long-name-source/duplicate',{id:'long-name-source'});
  assert.equal(rejected.status,409);
  assert.deepEqual((await send(db,'GET','/long-name-source')).data,created.data);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenario_versions').get().n,1);
  const duplicated = await send(db,'POST','/long-name-source/duplicate',{id:'long-name-copy'});
  assert.equal(duplicated.status,201);
  assert.equal(duplicated.data.entry.name,'A'.repeat(85) + ' Copy');
  assert.equal(duplicated.data.entry.name.length,90);
  assert.notEqual(duplicated.data.entry.id,created.data.entry.id);
  assert.deepEqual(duplicated.data.entry.scenario,created.data.entry.scenario);
  const retried = await send(db,'POST','/long-name-source/duplicate',{id:'long-name-copy'});
  assert.equal(retried.status,200); assert.deepEqual(retried.data,duplicated.data);
});

test('duplicate requests reject cross-origin writes and client-supplied source content',async t => {
  const db = context(t), created = await send(db,'POST','',draft({id:'protected-source'}));
  const path = '/protected-source/duplicate';
  for (const origin of ['https://unrelated.example','https://riyadh-line3-asp-studio.thrivingrobin.chatgpt.site']) {
    assert.equal((await send(db,'POST',path,{id:'new-copy'},{headers:{Origin:origin}})).status,403);
  }
  for (const body of [{id:'bad/id'},{id:'new-copy',name:'Injected'},
    {id:'new-copy',scenario:scenario()},{id:'new-copy',description:'Injected'},
    {id:'new-copy',createdAt:1},{id:'new-copy',revision:1}]) {
    assert.equal((await send(db,'POST',path,body)).status,400);
  }
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM shared_scenarios').get().n,1);
  assert.deepEqual((await send(db,'GET','/protected-source')).data,created.data);
});

test('documented plans remain exactly unchanged through CRUD and cannot be overwritten',async t => {
  const db = context(t), plansBefore = JSON.stringify(PLANS);
  assert.equal(PLANS.length,23);
  const created = await send(db,'POST','',draft({scenario:{...scenario(),plan:4}}));
  const {id} = created.data.entry;
  assert.equal((await send(db,'PUT','/' + id,{...draft({scenario:{...scenario(),plan:8}}),revision:1})).status,200);
  assert.equal((await send(db,'DELETE','/' + id,{revision:2})).status,200);
  assert.equal((await send(db,'POST','',draft({plans:[{id:4,title:'Changed'}]}))).status,400);
  assert.equal(JSON.stringify(PLANS),plansBefore);
});

test('missing storage returns an actionable error without pretending a draft was saved',async () => {
  const request = new Request(origin + '/api/scenarios',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft())});
  const result = await handleScenarioRequest(request,{});
  assert.equal(result.status,503); assert.equal((await result.json()).code,'library_unavailable');
});

test('approval moves the reviewed revision to the public ASP Library with its triggers and movements', async t => {
  const db = context(t);
  const {entry:draftEntry} = (await send(db,'POST','',draft({id:'approval',scenario:{...scenario(),alternativeTriggers:[{ra:[3]}]}}))).data;
  const path = '/' + draftEntry.id;
  assert.equal((await send(db,'POST',path+'/approve',{revision:1},{anonymous:true})).status,401);
  assert.equal((await send(db,'POST',path+'/approve',{revision:2})).status,409);
  const {entry} = (await send(db,'POST',path+'/approve',{revision:1})).data;
  assert.ok(entry.publishedAt >= draftEntry.createdAt);
  assert.deepEqual(entry,{...draftEntry,revision:2,publishedAt:entry.publishedAt,approvedBy:'Test Editor'});
  assert.deepEqual((await send(db,'GET')).data.items,[]);
  for (const scope of ['published','all']) assert.deepEqual((await send(db,'GET','?scope='+scope,undefined,{anonymous:true})).data.items,[entry]);
  assert.deepEqual((await send(db,'GET',path)).data.entry,entry);
  for (const [method,suffix,body] of [
    ['PUT','',{...draft(),revision:2}], ['DELETE','',{revision:2}], ['POST','/approve',{revision:2}],
    ['POST','/triggers',{revision:2,trigger:{ra:[4]}}], ['DELETE','/triggers',{revision:2,original:{ra:[3]}}],
  ]) assert.equal((await send(db,method,path+suffix,body)).status,409);
});

test('bulk draft actions require a session and an unchanged snapshot, and preserve published ASPs', async t => {
  const db = context(t);
  const summary = async () => (await send(db,'GET','?scope=draft-summary')).data;
  const create = id => send(db,'POST','',draft({id}));
  await create('first');
  const before = await summary();
  await create('second');
  assert.equal((await send(db,'POST','?bulk=approve',before)).status,409);
  const reviewed = await summary();
  for (const action of ['approve','delete']) assert.equal((await send(db,'POST','?bulk='+action,reviewed,{anonymous:true})).status,401);
  await send(db,'PUT','/first',{...draft({name:'Revised'}),revision:1});
  assert.equal((await send(db,'POST','?bulk=delete',reviewed)).status,409);
  assert.equal((await summary()).count,2);
  assert.deepEqual((await send(db,'POST','?bulk=approve',await summary())).data,{count:2});
  const published = (await send(db,'GET','?scope=published')).data.items;
  assert.equal(published.length,2);
  await create('third'); await create('fourth');
  const current = await summary();
  assert.deepEqual((await send(db,'POST','?bulk=delete',current)).data,{count:2});
  assert.equal((await summary()).count,0);
  assert.equal((await send(db,'GET','/third')).status,404);
  assert.deepEqual((await send(db,'GET','?scope=all')).data.items,published);
  await create('fifth');
  assert.equal((await send(db,'POST','?bulk=delete',current)).status,409);
  assert.equal((await summary()).count,1);
});

test('published TAN is scoped to one revision, session and action and requires verification plus a cooling-off period', async t => {
  const db=context(t);
  const path='/protected';
  await send(db,'POST','',draft({id:'protected'}));
  await send(db,'POST',path+'/approve',{revision:1});
  const tanPath=path+'/tan', write=path+'/published';
  const issue=async(action,revision=2)=>(await send(db,'POST',tanPath,{step:'request',action,revision})).data;
  const verify=c=>send(db,'POST',tanPath,{step:'verify',tan:c.tan,code:c.code});
  const ready=c=>db.sqlite.prepare('UPDATE scenario_tans SET expires_at=? WHERE id=?').run(Date.now()-5,c.tan);
  const edit=c=>send(db,'POST',tanPath,{step:'edit',tan:c.tan});
  const remove=(c,revision=2)=>send(db,'DELETE',write,{revision,tan:c.tan});
  assert.equal((await send(db,'POST',tanPath,{step:'request',action:'edit',revision:2},{anonymous:true})).status,401);
  const cancelled=await issue('delete');
  assert.match(cancelled.code,/^\d{6}$/);
  assert.ok(cancelled.expiresAt-cancelled.serverTime<=30000);
  assert.equal((await verify(cancelled)).status,200);
  assert.equal((await remove(cancelled)).status,409);
  await send(db,'DELETE',tanPath,{tan:cancelled.tan});
  assert.equal((await remove(cancelled)).status,409);
  const expired=await issue('delete'); ready(expired);
  assert.equal((await verify(expired)).status,409);
  assert.equal((await remove(expired)).status,409);
  const c=await issue('edit');
  const other=randomBytes(32).toString('base64url');
  db.sqlite.prepare('INSERT INTO auth_sessions(token_hash,user_id,auth_version,created_at,expires_at,last_seen) VALUES(?,?,1,?,?,?)')
    .run(createHash('sha256').update(other).digest('base64url'),'test-editor',Date.now(),Date.now()+60000,Date.now());
  assert.equal((await send(db,'POST',tanPath,{step:'verify',tan:c.tan,code:c.code},{headers:{Cookie:'__Host-l3_asp_session='+other}})).status,409);
  const changes={...draft({name:'Updated published ASP'}),revision:2,tan:c.tan};
  assert.equal((await verify(c)).status,200);
  assert.equal((await edit(c)).status,409);
  ready(c);
  assert.equal((await remove(c)).status,409);
  assert.equal((await send(db,'PUT',write,changes)).status,409);
  assert.equal((await edit(c)).status,200);
  const updated=await send(db,'PUT',write,changes);
  assert.equal(updated.status,200);
  assert.equal(updated.data.entry.name,changes.name);
  assert.ok(updated.data.entry.publishedAt);
  assert.equal(updated.data.entry.revision,3);
  assert.equal((await send(db,'PUT',write,{...changes,revision:3})).status,409);
  const deletion=await issue('delete',3);
  assert.equal((await verify(deletion)).status,200);
  ready(deletion);
  assert.equal((await edit(deletion)).status,409);
  assert.equal((await remove(deletion,3)).status,200);
  assert.equal((await send(db,'GET',path)).status,404);
});

test('adding conditions to a published ASP needs an active edit TAN and preserves the stored lineup and primary', async t => {
  const db = context(t), id = 'existing-asp', path = '/' + id;
  const original = {...scenario(), alternativeTriggers:[{ra:[2]}]};
  await send(db, 'POST', '', draft({id, scenario:original}));
  const {entry} = (await send(db, 'POST', path + '/approve', {revision:1})).data;
  const trigger = {failedPoints:['P12'], ra:[], tp:[], blockedTracks:[]};
  const add = (body,options) => send(db, 'POST', path + '/triggers', {revision:entry.revision, trigger, ...body}, options);
  const {tan,code} = (await send(db, 'POST', path + '/tan', {step:'request', action:'edit', revision:entry.revision})).data;

  assert.equal((await add({tan},{anonymous:true})).status,401);
  assert.equal((await add({})).status,409);
  await send(db, 'POST', path + '/tan', {step:'verify', tan, code});
  assert.equal((await add({tan})).status,409);
  db.sqlite.prepare('UPDATE scenario_tans SET expires_at=? WHERE id=?').run(Date.now()-1,tan);
  assert.equal((await send(db, 'POST', path + '/tan', {step:'edit', tan})).status,200);
  assert.equal((await add({tan,trigger:{ra:[2]}})).data.code,'trigger_exists');
  const saved = await add({tan});
  assert.equal(saved.status,200);
  assert.deepEqual(saved.data.entry,{...entry,updatedAt:saved.data.entry.updatedAt,revision:entry.revision+1,
    scenario:{...entry.scenario,alternativeTriggers:[...entry.scenario.alternativeTriggers,trigger]}});
  assert.deepEqual((await send(db, 'GET', '?scope=all')).data.items,[saved.data.entry]);
  assert.equal((await add({tan,revision:saved.data.entry.revision,trigger:{tp:[3]}})).status,409);
});
