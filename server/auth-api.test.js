import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {handleAuthRequest,hashPassword,SESSION_IDLE,PRESENCE_LIFETIME} from './auth-api.js';
import {verifyPassword,sha256} from './auth-crypto.js';
import {createSqliteD1} from './sqlite-d1.js';

const origin = 'https://l3-asp-hub.pages.dev';
const credentials = () => randomBytes(18).toString('base64url');
async function setup(t) {
  const db = createSqliteD1(),pepper = credentials() + credentials(),password = credentials(),now = Date.now();
  const env = {SCENARIOS_DB:db,AUTH_PEPPER:pepper};
  t.after(()=>db.close());
  await db.prepare(`INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at)
    VALUES('admin-id','admin','Administrator','admin',?,?,?)`).bind(await hashPassword(password,pepper),now,now).run();
  const api = async (method,path,body,options = {}) => {
    const headers = new Headers({Origin:origin,...options.headers});
    if (options.cookie) headers.set('Cookie',options.cookie);
    if (body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
    const response = await handleAuthRequest(new Request(origin + '/api/auth/' + path,{method,headers,
      ...(body !== undefined ? {body:typeof body === 'string' ? body : JSON.stringify(body)} : {})}),env);
    return {status:response.status,data:await response.json(),headers:response.headers,
      cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const login = () => api('POST','login',{username:'admin',password});
  return {db,pepper,password,env,api,login};
}

test('password hashes have independent salts, a separate pepper and constant-time WebCrypto verification',async () => {
  const password = credentials(),pepper = credentials() + credentials();
  const first = await hashPassword(password,pepper),second = await hashPassword(password,pepper);
  assert.notEqual(first,second); assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password,first,pepper),true);
  assert.equal(await verifyPassword(password + 'x',first,pepper),false);
  assert.equal(await verifyPassword(password,first,pepper + 'x'),false);
  assert.equal(await verifyPassword(password,'invalid',pepper),false);
  await assert.rejects(hashPassword('short',pepper));
});

test('public session is anonymous; login sets a secure opaque session and logout revokes it',async t => {
  const {api,login,db,password} = await setup(t);
  assert.deepEqual((await api('GET','session')).data,{user:null,onlineUsers:[],maxUsers:3});
  const signedIn = await login();
  assert.equal(signedIn.status,200); assert.equal(signedIn.data.user.username,'admin');
  assert.equal(signedIn.data.onlineUsers.length,1);
  const cookieHeader = signedIn.headers.get('set-cookie');
  for (const marker of ['__Host-l3_asp_session=','HttpOnly','Secure','SameSite=Lax','Path=/','Max-Age=28800']) assert.ok(cookieHeader.includes(marker));
  assert.equal(cookieHeader.includes(password),false);
  const row = db.sqlite.prepare('SELECT * FROM auth_sessions').get();
  assert.notEqual(row.token_hash,signedIn.cookie.split('=')[1]);
  assert.equal(row.token_hash,await sha256(signedIn.cookie.split('=')[1]));
  const session = await api('GET','session',undefined,{cookie:signedIn.cookie});
  assert.equal(session.data.user.id,'admin-id');
  assert.equal(session.headers.get('cache-control'),'no-store');
  const out = await api('POST','logout',undefined,{cookie:signedIn.cookie});
  assert.equal(out.status,200); assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await api('GET','session',undefined,{cookie:signedIn.cookie})).data.user,null);
  assert.equal((await api('POST','presence',undefined,{cookie:signedIn.cookie})).status,401);
});

test('session rotation invalidates the old browser cookie while retaining separate logins',async t => {
  const {api,login,password} = await setup(t);
  const first = await login(),separate = await login();
  const rotated = await api('POST','login',{username:'admin',password},{cookie:first.cookie});
  assert.notEqual(rotated.cookie,first.cookie);
  assert.equal((await api('GET','session',undefined,{cookie:first.cookie})).data.user,null);
  assert.ok((await api('GET','session',undefined,{cookie:separate.cookie})).data.user);
  assert.equal(rotated.data.onlineUsers.length,1);
});

test('session expiration, idle timeout and presence timeout are independently enforced',async t => {
  const {api,login,db} = await setup(t);
  const signedIn = await login(),options = {cookie:signedIn.cookie};
  db.sqlite.prepare('UPDATE auth_sessions SET last_seen=?').run(Date.now() - PRESENCE_LIFETIME - 100);
  let state = (await api('GET','session',undefined,options)).data;
  assert.ok(state.user); assert.deepEqual(state.onlineUsers,[]);
  assert.equal((await api('POST','presence',undefined,options)).data.onlineUsers.length,1);
  db.sqlite.prepare('UPDATE auth_sessions SET last_seen=?').run(Date.now() - SESSION_IDLE - 100);
  assert.equal((await api('POST','presence',undefined,options)).status,401);
  await login();
  db.sqlite.prepare('UPDATE auth_sessions SET expires_at=?').run(Date.now() - 1);
  state = (await api('GET','session',undefined,options)).data;
  assert.equal(state.user,null); assert.deepEqual(state.onlineUsers,[]);
});

test('all account writes require exact same-origin requests, including login and logout',async t => {
  const {api,login,password,env} = await setup(t),signedIn = await login();
  for (const path of ['login','logout','presence','users','users/admin-id']) {
    const result = await api('POST',path,{username:'admin',password},{cookie:signedIn.cookie,headers:{Origin:'https://attacker.example'}});
    assert.equal(result.status,403);
  }
  const missing = await handleAuthRequest(new Request(origin + '/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})}),env);
  assert.equal(missing.status,403);
  assert.equal((await api('POST','presence',undefined,{cookie:signedIn.cookie,headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await api('GET','session',undefined,{headers:{Origin:'https://attacker.example'}})).status,403);
});

test('only admin manages accounts; three accounts are enforced atomically even for concurrent creation',async t => {
  const {api,login,db} = await setup(t),admin = await login(),options = {cookie:admin.cookie};
  const editorPassword = credentials();
  assert.equal((await api('GET','users')).status,401);
  assert.equal((await api('POST','users',{username:'editor',displayName:'Editor One',password:editorPassword})).status,401);
  const editor = await api('POST','users',{username:'Editor',displayName:'Editor One',password:editorPassword},options);
  assert.equal(editor.status,201); assert.equal(editor.data.user.username,'editor');
  const editorLogin = await api('POST','login',{username:'EDITOR',password:editorPassword});
  assert.equal(editorLogin.status,200);
  assert.equal((await api('GET','users',undefined,{cookie:editorLogin.cookie})).status,403);
  assert.equal((await api('DELETE','users/admin-id',undefined,{cookie:editorLogin.cookie})).status,403);
  const results = await Promise.all(['second','third'].map(username=>api('POST','users',{username,displayName:username,password:credentials()},options)));
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM auth_users').get().n,3);
  const list = await api('GET','users',undefined,options);
  assert.equal(list.data.users.length,3);
  assert.ok(list.data.users.every(u=>!('password_hash' in u) && !('password' in u)));
  assert.equal((await api('DELETE','users/admin-id',undefined,options)).status,403);
  assert.equal((await api('PATCH','users/admin-id',{disabled:true},options)).status,403);
});

test('password reset, disable and deletion revoke all editor sessions and update real online tiles',async t => {
  const {api,login} = await setup(t),admin = await login(),options = {cookie:admin.cookie};
  let editorPassword = credentials();
  const editor = (await api('POST','users',{username:'editor',displayName:'Editor',password:editorPassword},options)).data.user;
  let signedIn = await api('POST','login',{username:'editor',password:editorPassword});
  assert.equal(signedIn.data.onlineUsers.length,2);
  const rename = await api('PATCH','users/' + editor.id,{displayName:'Updated Editor'},options);
  assert.equal(rename.data.user.displayName,'Updated Editor');
  assert.equal((await api('GET','session',undefined,{cookie:signedIn.cookie})).data.user.displayName,'Updated Editor');
  editorPassword = credentials();
  assert.equal((await api('PATCH','users/' + editor.id,{password:editorPassword},options)).status,200);
  assert.equal((await api('POST','presence',undefined,{cookie:signedIn.cookie})).status,401);
  signedIn = await api('POST','login',{username:'editor',password:editorPassword});
  assert.equal(signedIn.status,200);
  assert.equal((await api('PATCH','users/' + editor.id,{disabled:true},options)).status,200);
  assert.equal((await api('POST','presence',undefined,{cookie:signedIn.cookie})).status,401);
  assert.equal((await api('POST','login',{username:'editor',password:editorPassword})).status,401);
  assert.equal((await api('GET','session')).data.onlineUsers.length,1);
  await api('PATCH','users/' + editor.id,{disabled:false},options);
  signedIn = await api('POST','login',{username:'editor',password:editorPassword});
  assert.equal((await api('DELETE','users/' + editor.id,undefined,options)).status,200);
  assert.equal((await api('POST','presence',undefined,{cookie:signedIn.cookie})).status,401);
  assert.equal((await api('GET','users',undefined,options)).data.users.length,1);
});

test('admin can rename itself but a password change requires a fresh login',async t => {
  const {api,login} = await setup(t),admin = await login(),options = {cookie:admin.cookie};
  const nextPassword = credentials();
  assert.equal((await api('PATCH','users/admin-id',{displayName:'Admin Name',password:nextPassword},options)).status,200);
  assert.equal((await api('GET','users',undefined,options)).status,401);
  const next = await api('POST','login',{username:'admin',password:nextPassword});
  assert.equal(next.status,200); assert.equal(next.data.user.displayName,'Admin Name');
});

test('a concurrent rename cannot restore an old password or disabled state',async t => {
  const {api,login,db,env,pepper} = await setup(t),admin = await login(),options = {cookie:admin.cookie};
  const oldPassword = credentials(),newPassword = credentials();
  const editor = (await api('POST','users',{username:'editor',displayName:'Before',password:oldPassword},options)).data.user;
  let release,intercept = true;
  const blocked = new Promise(resolve=>{release=resolve;});
  env.SCENARIOS_DB = {prepare(sql) {
    const statement = db.prepare(sql);
    if (sql === 'SELECT * FROM auth_users WHERE id=?' && intercept) {
      intercept = false;
      const originalFirst = statement.first;
      statement.first = async () => { const snapshot = await originalFirst(); await blocked; return snapshot; };
    }
    return statement;
  }};
  const rename = api('PATCH','users/' + editor.id,{displayName:'Renamed'},options);
  // Let the request reach its delayed snapshot before the separate reset.
  while (intercept) await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await api('PATCH','users/' + editor.id,{password:newPassword,disabled:true},options)).status,200);
  release(); assert.equal((await rename).status,200);
  const row = db.sqlite.prepare('SELECT * FROM auth_users WHERE id=?').get(editor.id);
  assert.equal(row.display_name,'Renamed'); assert.equal(row.disabled,1);
  assert.equal(await verifyPassword(newPassword,row.password_hash,pepper),true);
  assert.equal(await verifyPassword(oldPassword,row.password_hash,pepper),false);
});

test('login errors do not identify accounts and repeated attempts are throttled per username and IP',async t => {
  const {api,password} = await setup(t);
  const known = await api('POST','login',{username:'admin',password:'wrong'});
  const unknown = await api('POST','login',{username:'nobody',password:'wrong'});
  assert.equal(known.status,401); assert.deepEqual(known.data,unknown.data);
  for (let i = 0; i < 7; i++) assert.equal((await api('POST','login',{username:'admin',password:'wrong'})).status,401);
  assert.equal((await api('POST','login',{username:'admin',password})).status,429);
  for (let i = 0; i < 21; i++) await api('POST','login',{username:'other-' + i,password:'wrong'});
  assert.equal((await api('POST','login',{username:'new-user',password:'wrong'})).status,429);
});

test('invalid or unsupported account data is rejected; disabled users still occupy a slot',async t => {
  const {api,login,db} = await setup(t),admin = await login(),options = {cookie:admin.cookie};
  for (const body of [
    {username:'x',displayName:'Editor',password:credentials()},
    {username:'editor',displayName:'',password:credentials()},
    {username:'editor',displayName:'Editor',password:'short'},
    {username:'editor',displayName:'Editor',password:credentials(),role:'admin'},
  ]) assert.equal((await api('POST','users',body,options)).status,400);
  for (const username of ['editor-one','editor-two']) {
    const created = await api('POST','users',{username,displayName:username,password:credentials()},options);
    await api('PATCH','users/' + created.data.user.id,{disabled:true},options);
  }
  assert.equal((await api('POST','users',{username:'editor-three',displayName:'Third',password:credentials()},options)).status,409);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM auth_users').get().n,3);
  assert.equal((await api('PATCH','users/admin-id',{role:'editor'},options)).status,400);
  assert.equal((await api('PATCH','users/admin-id',{},options)).status,400);
  assert.equal((await api('POST','login','x'.repeat(8193))).status,413);
  assert.equal((await api('POST','login','{broken')).status,400);
});

test('authentication fails closed when the server secret is missing',async t => {
  const {db} = await setup(t);
  const result = await handleAuthRequest(new Request(origin + '/api/auth/session'),{SCENARIOS_DB:db});
  assert.equal(result.status,503); assert.equal((await result.json()).code,'auth_unavailable');
});
