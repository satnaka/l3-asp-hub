import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {handleCursorsRequest} from './cursors-api.js';
import {CursorRoomCore} from './cursor-room.js';
import {sha256} from './auth-crypto.js';
import {createSqliteD1} from './sqlite-d1.js';
import {CURSOR_AUTH_MS,CURSOR_BRIDGE_URL,CURSOR_COLORS,CURSOR_SESSION_HEADER,CURSOR_STALE_MS,parseCursorMessage} from './cursor-protocol.js';

const origin = 'https://l3-asp-hub.pages.dev';
const pointer = (extra = {}) => ({type:'cursor',x:0.25,y:0.7,view:'simulator',visible:true,...extra});

async function fixture(t) {
  const db = createSqliteD1();
  t.after(()=>db.close());
  const now = Date.now(),people = [];
  for (let index = 0; index < 3; index++) {
    const token = randomBytes(32).toString('base64url'),hash = await sha256(token),id = 'user-' + index;
    db.sqlite.prepare(`INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?)`).run(id,'user'+index,'Editor '+index,index === 0 ? 'admin' : 'editor','unused',now+index,now);
    db.sqlite.prepare('INSERT INTO auth_sessions(token_hash,user_id,auth_version,created_at,expires_at,last_seen) VALUES(?,?,1,?,?,?)')
      .run(hash,id,now,now+3600000,now);
    people.push({id,token,hash});
  }
  const sockets = [];
  const ctx = {getWebSockets:()=>sockets,storage:{sql:{}}};
  // The production DO SQL exec is eager, including mutations.
  ctx.storage.sql.exec = (sql,...args) => { const rows = db.sqlite.prepare(sql).all(...args); return {toArray:()=>rows}; };
  const env = {SCENARIOS_DB:db};
  const room = new CursorRoomCore(ctx,env);
  async function connect(person) {
    const identity = person ? await room.identity(person.hash,Date.now()) : null;
    const ws = {messages:[],closed:null,attachment:null,
      send(raw) { this.messages.push(JSON.parse(raw)); },
      close(code,reason) { this.closed = {code,reason}; },
      serializeAttachment(value) { this.attachment = structuredClone(value); },
      deserializeAttachment() { return structuredClone(this.attachment); }};
    const session = {version:1,user:identity?.user ?? null,tokenHash:person?.hash ?? null,
      authUntil:identity?.authUntil ?? 0,authCheckedAt:Date.now(),cursor:null,lastMessageAt:Date.now(),rateStart:Date.now(),rateCount:0,rateDropped:0};
    sockets.push(ws); room.sessions.set(ws,session); room.save(ws,session);
    return ws;
  }
  const send = (ws,data) => room.webSocketMessage(ws,typeof data === 'string' ? data : JSON.stringify(data));
  return {db,people,ctx,env,room,connect,send};
}

test('cursor protocol rejects identity spoofing, binary data, extra keys, oversized input and invalid coordinates',()=>{
  assert.deepEqual(parseCursorMessage(JSON.stringify(pointer())),pointer());
  assert.deepEqual(parseCursorMessage('{"type":"ping"}'),{type:'ping'});
  const invalid = [null,new ArrayBuffer(1),'[]','null','{',JSON.stringify(pointer({user:{id:'admin'}})),
    JSON.stringify(pointer({x:-1})),JSON.stringify(pointer({y:1.1})),JSON.stringify(pointer({x:'0.1'})),
    JSON.stringify(pointer({view:'login'})),JSON.stringify(pointer({visible:1})),JSON.stringify(pointer({x:NaN})),
    JSON.stringify({type:'ping',user:'admin'}),' '.repeat(513)];
  for (const value of invalid) assert.equal(parseCursorMessage(value),null);
});

test('bridge requires same origin, method and upgrade before forwarding, and rebuilds all trusted headers',async t=>{
  const {env,people} = await fixture(t);
  let forwarded = null,roomName = null;
  env.CURSOR_ROOM = {getByName(name) { roomName = name; return {fetch(request) { forwarded = request; return new Response('forwarded'); }}; }};
  const headers = {Origin:origin,Upgrade:'websocket',Cookie:'__Host-l3_asp_session='+people[0].token,
    [CURSOR_SESSION_HEADER]:people[1].hash,'X-L3-Cursor-User':'attacker',Authorization:'spoof'};
  const request = (extra = {},method = 'GET') => new Request(origin+'/api/cursors',{method,headers:{...headers,...extra}});
  assert.equal((await handleCursorsRequest(request(),env)).status,200);
  assert.equal(roomName,'dashboard:'+origin);
  assert.equal(forwarded.url,CURSOR_BRIDGE_URL);
  assert.deepEqual([...forwarded.headers.keys()].sort(),['upgrade',CURSOR_SESSION_HEADER.toLowerCase()].sort());
  assert.equal(forwarded.headers.get(CURSOR_SESSION_HEADER),people[0].hash);
  for (const [extra,method,status] of [[{Origin:'https://evil.example'},'GET',403],[{Origin:''},'GET',403],
    [{'Sec-Fetch-Site':'cross-site'},'GET',403],[{Upgrade:''},'GET',426],[{},'POST',405]]) {
    forwarded = null;
    assert.equal((await handleCursorsRequest(request(extra,method),env)).status,status);
    assert.equal(forwarded,null);
  }
  await handleCursorsRequest(request({Cookie:''}),env);
  assert.equal(forwarded.headers.has(CURSOR_SESSION_HEADER),false);
});

test('three users receive distinct stable colors and public cursor messages never contain auth metadata',async t=>{
  const {connect,people,room,send,db} = await fixture(t);
  const sockets = await Promise.all(people.map(connect));
  const colors = sockets.map(ws=>room.sessions.get(ws).user.color);
  assert.equal(new Set(colors).size,3);
  assert.ok(colors.every(color=>CURSOR_COLORS.includes(color)));
  await send(sockets[0],pointer());
  const update = sockets[1].messages.at(-1);
  assert.equal(update.type,'cursor');
  assert.deepEqual(Object.keys(update.user).sort(),['color','displayName','id']);
  assert.equal(JSON.stringify(update).includes(people[0].hash),false);
  assert.equal(JSON.stringify(update).includes('token'),false);
  assert.equal(JSON.stringify(update).includes('auth'),false);
  db.sqlite.prepare('DELETE FROM auth_users WHERE id=?').run(people[1].id);
  assert.equal((await room.identity(people[2].hash,Date.now())).user.color,colors[2]);
});

test('anonymous sockets can receive and ping but cannot publish or impersonate authenticated cursors',async t=>{
  const {connect,people,send} = await fixture(t);
  const editor = await connect(people[0]),viewer = await connect();
  await send(editor,pointer());
  assert.equal(viewer.messages.at(-1).user.id,people[0].id);
  await send(viewer,{type:'ping'});
  assert.deepEqual(viewer.messages.at(-1),{type:'pong'});
  await send(viewer,pointer());
  assert.equal(viewer.closed.code,1008);
});

test('same-account sockets deduplicate and closing/hiding one preserves the other visible cursor',async t=>{
  const {connect,people,send,room} = await fixture(t);
  const first = await connect(people[0]),second = await connect(people[0]),viewer = await connect();
  await send(first,pointer({x:0.1}));
  room.sessions.get(first).cursor.movementAt = Date.now()-100;
  await send(second,pointer({x:0.9}));
  assert.equal(room.current(people[0].id).x,0.9);
  await send(first,pointer({x:0.1}));
  assert.equal(room.current(people[0].id).x,0.9,'An idle-tab heartbeat must not take ownership');
  await send(second,pointer({visible:false}));
  assert.equal(viewer.messages.at(-1).x,0.1);
  room.webSocketClose(second);
  assert.equal(viewer.messages.at(-1).type,'cursor');
  room.webSocketClose(first);
  assert.deepEqual(viewer.messages.at(-1),{type:'leave',userId:people[0].id});
});

test('stale cursors clear, hibernation restores only live attachments, and pointer history is not stored in SQL',async t=>{
  const {connect,people,send,room,ctx,env,db} = await fixture(t);
  const editor = await connect(people[0]),viewer = await connect();
  await send(editor,pointer());
  const awakened = new CursorRoomCore(ctx,env);
  assert.equal(awakened.current(people[0].id).x,0.25);
  awakened.sessions.get(editor).cursor.updatedAt = Date.now()-CURSOR_STALE_MS-1;
  await awakened.webSocketMessage(viewer,'{"type":"ping"}');
  assert.equal(awakened.current(people[0].id),undefined);
  assert.ok(viewer.messages.some(message=>message.type==='leave'));
  awakened.drop(editor);
  assert.equal(new CursorRoomCore(ctx,env).sessions.has(editor),false);
  assert.deepEqual(db.sqlite.prepare('PRAGMA table_info(cursor_colors)').all().map(row=>row.name),['user_id','slot']);
});

test('logout, disabled account, auth-version changes and session expiration revoke existing sockets',async t=>{
  for (const change of ['logout','disabled','version','expired','idle']) {
    await t.test(change,async sub=>{
      const {connect,people,send,room,db} = await fixture(sub);
      const editor = await connect(people[1]),viewer = await connect();
      await send(editor,pointer());
      if (change === 'logout') db.sqlite.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(people[1].hash);
      if (change === 'disabled') db.sqlite.prepare('UPDATE auth_users SET disabled=1 WHERE id=?').run(people[1].id);
      if (change === 'version') db.sqlite.prepare('UPDATE auth_users SET auth_version=auth_version+1 WHERE id=?').run(people[1].id);
      if (change === 'expired') db.sqlite.prepare('UPDATE auth_sessions SET expires_at=0 WHERE token_hash=?').run(people[1].hash);
      if (change === 'idle') db.sqlite.prepare('UPDATE auth_sessions SET last_seen=0 WHERE token_hash=?').run(people[1].hash);
      room.sessions.get(editor).authCheckedAt = Date.now()-CURSOR_AUTH_MS-1;
      await send(viewer,{type:'ping'});
      assert.equal(editor.closed.code,1008);
      assert.equal(room.current(people[1].id),undefined);
      assert.ok(viewer.messages.some(message=>message.type==='leave'));
    });
  }
});

test('rate limits bound broadcast work and abusive sockets close',async t=>{
  const {connect,people,send,room} = await fixture(t);
  const editor = await connect(people[0]),viewer = await connect();
  for (let i=0;i<95;i++) await send(editor,pointer());
  assert.ok(viewer.messages.filter(message=>message.type==='cursor').length<=30);
  assert.equal(editor.closed.code,1008);
  assert.equal(room.sessions.has(editor),false);
});

test('a failed send cannot resurrect a departed cursor after the leave event',async t=>{
  const {connect,people,send,room} = await fixture(t);
  const editor = await connect(people[0]),viewer = await connect();
  editor.send = () => { throw new Error('Disconnected'); };
  await send(editor,pointer());
  assert.equal(viewer.messages[0].type,'cursor');
  assert.deepEqual(viewer.messages.at(-1),{type:'leave',userId:people[0].id});
  assert.equal(room.current(people[0].id),undefined);
});
