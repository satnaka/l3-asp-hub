import {ApiError,allowedKeys,object,validateText} from './scenario-validation.js';
import {base64url,hashPassword,keyedHash,requirePepper,sha256,verifyPassword} from './auth-crypto.js';

export {hashPassword} from './auth-crypto.js';
export const SESSION_LIFETIME = 8 * 60 * 60 * 1000;
export const SESSION_IDLE = 60 * 60 * 1000;
export const PRESENCE_LIFETIME = 60 * 1000;
const LOGIN_WINDOW = 15 * 60 * 1000;
const userColumns = 'id,username,display_name,role,disabled,created_at,updated_at';
const unauthorized = () => new ApiError(401,'login_required','Sign in to change shared scenarios.');
function user(row) {
  return {id:row.id,username:row.username,displayName:row.display_name,role:row.role};
}
function account(row) {
  return {...user(row),disabled:Boolean(row.disabled),createdAt:row.created_at,updatedAt:row.updated_at};
}
function cookieName(request) { return new URL(request.url).protocol === 'https:' ? '__Host-l3_asp_session' : 'l3_asp_dev_session'; }
function cookie(request, token, maxAge = SESSION_LIFETIME / 1000) {
  return `${cookieName(request)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
function sessionToken(request) {
  const prefix = cookieName(request) + '=';
  const values = (request.headers.get('Cookie') || '').split(';').map(value=>value.trim()).filter(value=>value.startsWith(prefix));
  const value = values.length === 1 ? values[0].slice(prefix.length) : '';
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
export function requireSameOrigin(request) {
  const url = new URL(request.url), origin = request.headers.get('Origin');
  if (origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new ApiError(403,'origin_not_allowed','Open this dashboard directly to make changes.');
  }
}
async function getSession(request, env) {
  const token = sessionToken(request);
  if (!token) return null;
  return findActiveSession(env.SCENARIOS_DB,await sha256(token));
}
// Internal server helpers. Session hashes must never enter a client payload.
export {getSession as getOptionalSession};
export async function findActiveSession(db,tokenHash,now = Date.now()) {
  if (typeof tokenHash !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(tokenHash)) return null;
  return db.prepare(`SELECT u.id,u.username,u.display_name,u.role,s.token_hash,s.expires_at,s.last_seen FROM auth_sessions s
    JOIN auth_users u ON u.id=s.user_id AND u.auth_version=s.auth_version
    WHERE s.token_hash=? AND u.disabled=0 AND s.expires_at>? AND s.last_seen>?`)
    .bind(tokenHash,now,now - SESSION_IDLE).first();
}
export async function requireAuth(request, env, role) {
  requirePepper(env);
  const session = await getSession(request,env);
  if (!session) throw unauthorized();
  if (role && session.role !== role) throw new ApiError(403,'admin_required','Only the administrator can manage accounts.');
  return session;
}
async function onlineUsers(db) {
  const now = Date.now();
  const {results} = await db.prepare(`SELECT DISTINCT u.id,u.username,u.display_name,u.role FROM auth_users u
    JOIN auth_sessions s ON s.user_id=u.id AND s.auth_version=u.auth_version
    WHERE u.disabled=0 AND s.expires_at>? AND s.last_seen>? ORDER BY u.created_at,u.id`)
    .bind(now,now - PRESENCE_LIFETIME).all();
  return results.map(user);
}
async function sessionPayload(db, session) { return {user:session ? user(session) : null,onlineUsers:await onlineUsers(db),maxUsers:3}; }
function response(body,status=200,cookieValue) {
  const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie, Origin'});
  if (cookieValue) headers.set('Set-Cookie',cookieValue);
  return new Response(JSON.stringify(body),{status,headers});
}
async function jsonBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) throw new ApiError(415,'json_required','Send account changes as application/json.');
  if (!request.body) throw new ApiError(400,'invalid_json','A JSON body is required.');
  if (Number(request.headers.get('Content-Length')) > 8192) throw new ApiError(413,'body_too_large','Account data is too large.');
  const reader = request.body.getReader(), chunks = []; let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); throw new ApiError(413,'body_too_large','Account data is too large.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const part of chunks) { bytes.set(part,offset); offset += part.byteLength; }
  try { return object(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),'Request'); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(400,'invalid_json','Enter valid account data.'); }
}
function username(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{2,31}$/.test(value.trim())) throw new ApiError(400,'invalid_input','Use 3–32 letters, numbers, dots, dashes or underscores for the username.');
  return value.trim().toLowerCase();
}
function password(value) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) throw new ApiError(400,'invalid_input','Use a password of 12–128 characters.');
  return value;
}
async function cleanup(db) {
  const now = Date.now();
  await db.prepare('DELETE FROM auth_sessions WHERE expires_at<=? OR last_seen<=?').bind(now,now - SESSION_IDLE).run();
  await db.prepare('DELETE FROM auth_login_limits WHERE window_start<=?').bind(now - LOGIN_WINDOW).run();
}
async function throttle(db,request,name,pepper) {
  const now = Date.now();
  // CF-Connecting-IP is supplied by Cloudflare. Local API tests/dev share one
  // bucket when it is absent; forwarded client-provided IP headers are ignored.
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const keys = await Promise.all([keyedHash('ip:' + ip,pepper),keyedHash('user:' + name,pepper)]);
  const rows = [];
  for (const key of keys) rows.push(await db.prepare(`INSERT INTO auth_login_limits(key,window_start,attempts) VALUES(?,?,1)
    ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window_start<=? THEN 1 ELSE attempts+1 END,
    window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END RETURNING attempts`)
    .bind(key,now,now - LOGIN_WINDOW,now - LOGIN_WINDOW).first());
  if (rows[0].attempts > 30 || rows[1].attempts > 8) throw new ApiError(429,'login_throttled','Too many sign-in attempts. Please try again in 15 minutes.');
  return keys[1];
}
async function login(request,env,db) {
  const body = await jsonBody(request); allowedKeys(body,['username','password'],'Request');
  const pepper = requirePepper(env);
  // Malformed or unknown credentials receive the same error as wrong ones.
  const name = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0,128) : '';
  await cleanup(db);
  const limitKey = await throttle(db,request,name,pepper);
  const row = /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(name) ? await db.prepare('SELECT * FROM auth_users WHERE username=?').bind(name).first() : null;
  const supplied = typeof body.password === 'string' && body.password.length <= 128 ? body.password : '';
  const valid = await verifyPassword(supplied,row?.password_hash,pepper);
  if (!valid || !row || row.disabled) throw new ApiError(401,'invalid_credentials','Username or password is incorrect.');
  const token = base64url(crypto.getRandomValues(new Uint8Array(32))), now = Date.now();
  // Rotate this browser's session on every login; retain other active devices.
  const old = sessionToken(request);
  if (old) await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await sha256(old)).run();
  await db.prepare('INSERT INTO auth_sessions(token_hash,user_id,auth_version,created_at,expires_at,last_seen) VALUES(?,?,?,?,?,?)')
    .bind(await sha256(token),row.id,row.auth_version,now,now + SESSION_LIFETIME,now).run();
  // Bound retained device sessions independently from the three account slots.
  const newTokenHash = await sha256(token);
  await db.prepare(`DELETE FROM auth_sessions WHERE user_id=? AND token_hash<>? AND token_hash NOT IN
    (SELECT token_hash FROM auth_sessions WHERE user_id=? AND token_hash<>? ORDER BY created_at DESC,token_hash DESC LIMIT 9)`)
    .bind(row.id,newTokenHash,row.id,newTokenHash).run();
  await db.prepare('DELETE FROM auth_login_limits WHERE key=?').bind(limitKey).run();
  return response(await sessionPayload(db,row),200,cookie(request,token));
}
async function createUser(request,db,pepper) {
  const body = await jsonBody(request); allowedKeys(body,['username','displayName','password'],'Request');
  const name = username(body.username), displayName = validateText(body.displayName,'Display name',60,true);
  const secret = password(body.password), id = crypto.randomUUID(), now = Date.now();
  if ((await db.prepare('SELECT count(*) AS n FROM auth_users').first()).n >= 3) throw new ApiError(409,'account_limit','All three account slots are in use.');
  const passwordHash = await hashPassword(secret,pepper);
  try {
    const row = await db.prepare(`INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at)
      VALUES(?,?,?,'editor',?,?,?) RETURNING ${userColumns}`).bind(id,name,displayName,passwordHash,now,now).first();
    return {user:account(row),maxUsers:3};
  } catch (error) {
    if (String(error?.message).includes('account_limit')) throw new ApiError(409,'account_limit','All three account slots are in use.');
    if (String(error?.message).includes('UNIQUE')) throw new ApiError(409,'username_taken','That username is already in use.');
    throw error;
  }
}
async function updateUser(request,db,id,pepper) {
  const body = await jsonBody(request); allowedKeys(body,['displayName','password','disabled'],'Request');
  if (!Object.keys(body).length) throw new ApiError(400,'invalid_input','Choose an account change.');
  const existing = await db.prepare('SELECT * FROM auth_users WHERE id=?').bind(id).first();
  if (!existing) throw new ApiError(404,'not_found','This account is no longer available.');
  if ('disabled' in body && typeof body.disabled !== 'boolean') throw new ApiError(400,'invalid_input','Disabled must be true or false.');
  if (existing.role === 'admin' && body.disabled === true) throw new ApiError(403,'protected_admin','The administrator account cannot be disabled.');
  // Write only requested fields. A concurrent rename must never restore an old
  // password hash or re-enable an account from a stale pre-update snapshot.
  const assignments = [],values = [];
  if ('displayName' in body) { assignments.push('display_name=?'); values.push(validateText(body.displayName,'Display name',60,true)); }
  if ('password' in body) { assignments.push('password_hash=?'); values.push(await hashPassword(password(body.password),pepper)); }
  if ('disabled' in body) { assignments.push('disabled=?'); values.push(Number(body.disabled)); }
  const revoke = 'password' in body || 'disabled' in body;
  assignments.push('auth_version=auth_version+?','updated_at=?'); values.push(Number(revoke),Date.now(),id);
  const row = await db.prepare(`UPDATE auth_users SET ${assignments.join(',')} WHERE id=? RETURNING ${userColumns}`)
    .bind(...values).first();
  if (!row) throw new ApiError(404,'not_found','This account is no longer available.');
  if (revoke) await db.prepare('DELETE FROM auth_sessions WHERE user_id=?').bind(id).run();
  return {user:account(row),maxUsers:3};
}

export async function handleAuthRequest(request,env) {
  const url = new URL(request.url);
  try {
    if (request.headers.has('Origin') && request.headers.get('Origin') !== url.origin) throw new ApiError(403,'origin_not_allowed','Sign in directly on this dashboard.');
    if (!['GET','HEAD'].includes(request.method)) requireSameOrigin(request);
    const match = /^\/api\/auth\/(session|login|logout|presence|users)(?:\/([A-Za-z0-9_-]{1,100}))?\/?$/.exec(url.pathname);
    if (!match || (match[2] && match[1] !== 'users')) throw new ApiError(404,'not_found','Account action not found.');
    const db = env?.SCENARIOS_DB;
    if (!db) throw new ApiError(503,'auth_unavailable','Sign-in is temporarily unavailable.');
    requirePepper(env);
    const [,action,id] = match;
    if (action === 'session' && request.method === 'GET') return response(await sessionPayload(db,await getSession(request,env)));
    if (action === 'login' && request.method === 'POST') return await login(request,env,db);
    if (action === 'logout' && request.method === 'POST') {
      const token = sessionToken(request);
      if (token) await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await sha256(token)).run();
      return response(await sessionPayload(db,null),200,cookie(request,'',0));
    }
    if (action === 'presence' && request.method === 'POST') {
      const session = await requireAuth(request,env);
      await db.prepare('UPDATE auth_sessions SET last_seen=? WHERE token_hash=?').bind(Date.now(),session.token_hash).run();
      await cleanup(db);
      return response(await sessionPayload(db,session));
    }
    if (action === 'users') {
      await requireAuth(request,env,'admin');
      if (request.method === 'GET' && !id) {
        const {results} = await db.prepare(`SELECT ${userColumns} FROM auth_users ORDER BY created_at,id`).all();
        return response({users:results.map(account),maxUsers:3});
      }
      if (request.method === 'POST' && !id) return response(await createUser(request,db,requirePepper(env)),201);
      if (request.method === 'PATCH' && id) return response(await updateUser(request,db,id,requirePepper(env)));
      if (request.method === 'DELETE' && id) {
        const row = await db.prepare('SELECT role FROM auth_users WHERE id=?').bind(id).first();
        if (!row) throw new ApiError(404,'not_found','This account is no longer available.');
        if (row.role === 'admin') throw new ApiError(403,'protected_admin','The administrator account cannot be deleted.');
        await db.prepare('DELETE FROM auth_users WHERE id=? AND role=\'editor\'').bind(id).run();
        return response({deleted:true,id});
      }
    }
    throw new ApiError(405,'method_not_allowed','This account action is not supported.');
  } catch (error) {
    // Do not clear cookies on a stale heartbeat's 401: its response could arrive
    // after a new login and accidentally erase the newly rotated session.
    if (error instanceof ApiError) return response({error:error.message,code:error.code},error.status);
    console.error(JSON.stringify({event:'auth_api_error',method:request.method,path:url.pathname}));
    return response({error:'Sign-in is temporarily unavailable. Please try again.',code:'auth_unavailable'},503);
  }
}
