import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {handleScenarioRequest} from './scenarios-api.js';
import {createSqliteD1} from './sqlite-d1.js';
import {PLANS} from '../src/domain/catalog.js';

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

test('stranded markers persist for other viewers, can be individually removed, and never modify ASP references', async t => {
  const db = context(t), plansBefore = JSON.stringify(PLANS);
  const first = {id:'stranded-first',from:'3A1',to:'3A2',track:1,position:0.23};
  const second = {id:'stranded-second',from:'3F1',to:'3F2',track:2,position:0.71};
  const original = {...scenario(),plan:4,strandedTrains:[first,second]};
  const created = await send(db,'POST','',draft({scenario:original}),{anonymous:true});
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
  const created = await send(db,'POST','',draft({scenario:original}),{anonymous:true});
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
    {...scenario(),movements:Array(257).fill({kind:'mission',mission:1554})},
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
  assert.equal((await send(db,'POST','',draft(),{anonymous:true})).status,201);
  assert.equal((await send(db,'GET','',undefined,{anonymous:true})).status,200);
  const alias = 'https://deploy.l3-asp-hub.pages.dev';
  const request = new Request(alias + '/api/scenarios',{headers:{Origin:alias}});
  assert.equal((await handleScenarioRequest(request,{SCENARIOS_DB:db})).status,200);
});

test('anonymous clients can publish independent copies but cannot rename, replace or delete saved records',async t => {
  const db = context(t), created = await send(db,'POST','',draft());
  const id = created.data.entry.id;
  for (const [method,path,body] of [
    ['PUT','/' + id,{...draft({name:'Unauthorized'}),revision:1}],['DELETE','/' + id,{revision:1}],
  ]) {
    const result = await send(db,method,path,body,{anonymous:true});
    assert.equal(result.status,401); assert.equal(result.data.code,'login_required');
  }
  assert.equal((await send(db,'POST','',draft({name:'Anonymous Copy'}),{anonymous:true})).status,201);
  assert.equal((await send(db,'POST','',draft({imported:true}),{anonymous:true})).status,201);
  assert.equal((await send(db,'POST','',draft({id}),{anonymous:true})).status,200);
  assert.equal((await send(db,'POST','',draft({id,name:'Replacement Attempt'}),{anonymous:true})).status,409);
  assert.deepEqual((await send(db,'GET','/' + id,undefined,{anonymous:true})).data,created.data);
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
