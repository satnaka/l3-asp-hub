import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword,sha256} from '../server/auth-crypto.js';
import {SESSION_IDLE} from '../server/auth-api.js';
import {CURSOR_AUTH_MS,CURSOR_SESSION_HEADER} from '../server/cursor-protocol.js';

// These tests use a real workerd process, its SQLite-backed Durable Object,
// D1, and WebSocket upgrade transport. No production bindings or accounts.
const root = fileURLToPath(new URL('../',import.meta.url));
const origin = 'http://cursor-runtime.test';
const pepper = 'local-cursor-integration-test-pepper-only';
const password = 'Local-Cursor-Test-Password';
const modulePaths = [
  'server/auth-api.js','server/auth-crypto.js','server/scenario-validation.js',
  'server/cursor-protocol.js','server/cursor-room.js','server/cursors-api.js',
  'src/domain/catalog.js','src/domain/network.js','src/domain/scenarioTriggers.js','src/domain/strandedTrains.js',
];
const dependencies = modulePaths.map(path=>({type:'ESModule',path:root+path}));
const pagesEntry = `
  import {handleAuthRequest} from '../server/auth-api.js';
  import {handleCursorsRequest} from '../server/cursors-api.js';
  export default {fetch(request,env) {
    return new URL(request.url).pathname.startsWith('/api/auth/')
      ? handleAuthRequest(request,env) : handleCursorsRequest(request,env);
  }};
`;

class Peer {
  constructor(socket) {
    this.socket = socket;
    this.messages = [];
    this.listeners = new Set();
    this.closed = null;
    socket.addEventListener('message',event=>{
      this.messages.push(JSON.parse(event.data));
      for (const listener of this.listeners) listener();
    });
    socket.addEventListener('close',event=>{
      this.closed = {code:event.code,reason:event.reason};
      for (const listener of this.listeners) listener();
    });
    socket.accept();
  }
  async until(read,description,timeout=2500) {
    const immediate = read();
    if (immediate) return immediate;
    return new Promise((resolve,reject)=>{
      const check = ()=>{ const value = read(); if (value) finish(null,value); };
      const timer = setTimeout(()=>finish(new Error('Timed out: '+description)),timeout);
      const finish = (error,value)=>{
        clearTimeout(timer); this.listeners.delete(check);
        if (error) reject(error); else resolve(value);
      };
      this.listeners.add(check);
      check();
    });
  }
  wait(predicate,after=0) { return this.until(()=>this.messages.slice(after).find(predicate),'WebSocket message'); }
  waitClosed() { return this.until(()=>this.closed,'WebSocket close'); }
  send(data) { this.socket.send(typeof data === 'string' ? data : JSON.stringify(data)); }
  close() { if (!this.closed) { try { this.socket.close(1000,'Test finished'); } catch {} } }
}

test('live cursor bridge and room operate through real workerd WebSockets', {timeout:45_000}, async t=>{
  const d1Databases = {SCENARIOS_DB:'live-cursor-runtime-tests'};
  const common = {compatibilityDate:'2026-11-10',d1Databases};
  const mf = new Miniflare(convertV4MiniflareOptions({workers:[
    {...common,name:'pages',bindings:{AUTH_PEPPER:pepper},
      modules:[{type:'ESModule',path:root+'tests/.runtime-entry.js',contents:pagesEntry},...dependencies],
      durableObjects:{CURSOR_ROOM:{className:'CursorRoom',scriptName:'cursors',useSQLite:true}}},
    {...common,name:'cursors',
      modules:[{type:'ESModule',path:root+'workers/live-cursors.js'},...dependencies],
      durableObjects:{CURSOR_ROOM:{className:'CursorRoom',useSQLite:true}}},
  ]}));
  const peers = [];
  t.after(async()=>{ for (const peer of peers) peer.close(); await mf.dispose(); });
  const db = await mf.getD1Database('SCENARIOS_DB','pages');
  const migration = await readFile(root+'migrations/0002_editor_accounts.sql','utf8');
  // D1 exec accepts one SQL statement per line, including trigger bodies.
  const statements = migration.replace(/^--.*$/gm,'').trim().split(/;\s*(?=(?:CREATE|$))/).filter(Boolean);
  for (const sql of statements) await db.prepare(sql).run();
  const now = Date.now(), passwordHash = await hashPassword(password,pepper);
  for (const [id,name,role,index] of [['admin-test','QA Admin','admin',0],['editor-test','QA Editor','editor',1]]) {
    await db.prepare('INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
      .bind(id,id,name,role,passwordHash,now+index,now+index).run();
  }
  const request = (path,options={})=>mf.dispatchFetch(origin+path,options);
  async function login(username) {
    const response = await request('/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});
    assert.equal(response.status,200);
    const cookie = response.headers.get('Set-Cookie').split(';')[0];
    return {cookie,user:(await response.json()).user,tokenHash:await sha256(cookie.split('=')[1])};
  }
  async function connect(session,extraHeaders={}) {
    const response = await request('/api/cursors',{headers:{Origin:origin,Upgrade:'websocket',...(session ? {Cookie:session.cookie}:{}),...extraHeaders}});
    assert.equal(response.status,101);
    const peer = new Peer(response.webSocket); peers.push(peer);
    peer.welcome = await peer.wait(message=>message.type==='welcome');
    peer.snapshot = await peer.wait(message=>message.type==='snapshot');
    return peer;
  }
  const admin = await login('admin-test'), editor = await login('editor-test');
  const cursor = (x,y,visible=true)=>({type:'cursor',x,y,visible,view:'simulator'});

  await t.test('rejects cross-origin upgrades and keeps the public Worker closed',async()=>{
    for (const headers of [{Upgrade:'websocket'},{Origin:'https://other.test',Upgrade:'websocket'},{Origin:origin,Upgrade:'websocket','Sec-Fetch-Site':'cross-site'}]) {
      assert.equal((await request('/api/cursors',{headers})).status,403);
    }
    assert.equal((await request('/api/cursors',{headers:{Origin:origin}})).status,426);
    assert.equal((await request('/api/cursors',{method:'POST',headers:{Origin:origin}})).status,405);
    const worker = await mf.getWorker('cursors');
    assert.equal((await worker.fetch('https://cursor.internal/connect',{headers:{Upgrade:'websocket',[CURSOR_SESSION_HEADER]:admin.tokenHash}})).status,404);
    const forged = await connect(null,{[CURSOR_SESSION_HEADER]:admin.tokenHash,'X-User-Id':admin.user.id});
    assert.equal(forged.welcome.self,null);
    forged.close(); await forged.waitClosed();
  });

  await t.test('shares distinct named cursors, snapshots, hides, and same-account disconnects',async()=>{
    const alice = await connect(admin), bob = await connect(editor), viewer = await connect();
    assert.equal(alice.welcome.self.displayName,'QA Admin');
    assert.equal(bob.welcome.self.displayName,'QA Editor');
    assert.notEqual(alice.welcome.self.color,bob.welcome.self.color);
    assert.equal(viewer.welcome.self,null);
    alice.send(cursor(.2,.3)); bob.send(cursor(.7,.4));
    const a = await viewer.wait(m=>m.type==='cursor' && m.user.id===admin.user.id);
    const b = await viewer.wait(m=>m.type==='cursor' && m.user.id===editor.user.id);
    assert.deepEqual([a.x,a.y,b.x,b.y],[.2,.3,.7,.4]);
    for (const payload of [a,b]) {
      assert.deepEqual(Object.keys(payload.user).sort(),['color','displayName','id']);
      assert.ok(!JSON.stringify(payload).includes('token'));
    }
    const returning = await connect();
    assert.deepEqual(returning.snapshot.cursors.map(c=>c.user.id).sort(),[admin.user.id,editor.user.id].sort());
    const secondTab = await connect(admin);
    secondTab.send(cursor(.9,.6));
    await viewer.wait(m=>m.type==='cursor' && m.user.id===admin.user.id && m.x===.9);
    const beforeClose = viewer.messages.length;
    secondTab.close(); await secondTab.waitClosed();
    await viewer.wait(m=>m.type==='cursor' && m.user.id===admin.user.id && m.x===.2,beforeClose);
    assert.equal(viewer.messages.slice(beforeClose).some(m=>m.type==='leave' && m.userId===admin.user.id),false);
    const beforeHide = viewer.messages.length;
    bob.send(cursor(.7,.4,false));
    await viewer.wait(m=>m.type==='leave' && m.userId===editor.user.id,beforeHide);
    const fresh = await connect();
    assert.deepEqual(fresh.snapshot.cursors.map(c=>c.user.id),[admin.user.id]);
    await mf.unsafeEvictDurableObject('cursors','CursorRoom',{name:'dashboard:'+origin,webSockets:'hibernate'});
    const beforeWake = viewer.messages.length;
    alice.send(cursor(.25,.35));
    const restored = await viewer.wait(m=>m.type==='cursor' && m.user.id===admin.user.id && m.x===.25,beforeWake);
    assert.equal(restored.user.color,alice.welcome.self.color);
    for (const peer of [alice,bob,viewer,returning,fresh]) peer.close();
    await Promise.all([alice,bob,viewer,returning,fresh].map(peer=>peer.waitClosed()));
  });

  await t.test('anonymous sockets cannot publish and payloads cannot spoof identity',async()=>{
    const viewer = await connect();
    viewer.send(cursor(.1,.1));
    assert.equal((await viewer.waitClosed()).code,1008);
    for (const data of [{...cursor(.1,.1),user:{id:'fake',displayName:'Fake'}},cursor(2,.1),'x'.repeat(513)]) {
      const peer = await connect(admin);
      peer.send(data);
      assert.equal((await peer.waitClosed()).code,1008);
    }
    const snapshot = await connect();
    assert.equal(snapshot.snapshot.cursors.length,0);
    snapshot.close(); await snapshot.waitClosed();
  });

  await t.test('absolute/idle expiry and revoked sessions stop publishing on existing sockets',async()=>{
    const revoked = await login('admin-test'), changed = await login('editor-test');
    const expired = await login('admin-test'), idle = await login('admin-test');
    const expiry = Date.now()+900;
    await db.prepare('UPDATE auth_sessions SET expires_at=? WHERE token_hash=?').bind(expiry,expired.tokenHash).run();
    await db.prepare('UPDATE auth_sessions SET last_seen=? WHERE token_hash=?').bind(expiry-SESSION_IDLE,idle.tokenHash).run();
    const revokedPeer = await connect(revoked), changedPeer = await connect(changed);
    const expiredPeer = await connect(expired), idlePeer = await connect(idle), observer = await connect();
    revokedPeer.send(cursor(.31,.32)); changedPeer.send(cursor(.41,.42));
    await observer.wait(m=>m.type==='cursor' && m.user.id===admin.user.id);
    await observer.wait(m=>m.type==='cursor' && m.user.id===editor.user.id);
    const revokeAt = Date.now();
    await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(revoked.tokenHash).run();
    await db.prepare('UPDATE auth_users SET auth_version=auth_version+1 WHERE id=?').bind(editor.user.id).run();
    await delay(Math.max(0,expiry-Date.now()+100));
    expiredPeer.send(cursor(.5,.5)); idlePeer.send(cursor(.6,.6));
    assert.equal((await expiredPeer.waitClosed()).code,1008);
    assert.equal((await idlePeer.waitClosed()).code,1008);
    await delay(Math.max(0,CURSOR_AUTH_MS+150-(Date.now()-revokeAt)));
    const beforeRevokedSend = observer.messages.length;
    revokedPeer.send(cursor(.81,.82)); changedPeer.send(cursor(.91,.92));
    assert.equal((await revokedPeer.waitClosed()).code,1008);
    assert.equal((await changedPeer.waitClosed()).code,1008);
    assert.equal(observer.messages.slice(beforeRevokedSend).some(m=>m.type==='cursor' && [admin.user.id,editor.user.id].includes(m.user.id)),false);
    const reconnected = await connect(revoked);
    assert.equal(reconnected.welcome.self,null);
    assert.equal(reconnected.snapshot.cursors.length,0);
    reconnected.close(); observer.close();
  });
});
