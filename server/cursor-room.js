import {findActiveSession,SESSION_IDLE} from './auth-api.js';
import {
  CURSOR_AUTH_MS,CURSOR_BRIDGE_URL,CURSOR_COLORS,CURSOR_MAX_ACCOUNT_CONNECTIONS,
  CURSOR_MAX_CONNECTIONS,CURSOR_SESSION_HEADER,CURSOR_STALE_MS,latestCursors,parseCursorMessage,
} from './cursor-protocol.js';

// The only durable records are account color slots. Pointer data lives solely in
// live WebSocket attachments and disappears when the connection closes.
export class CursorRoomCore {
  constructor(ctx,env) {
    this.ctx = ctx;
    this.env = env;
    this.sessions = new Map();
    this.checks = new Map();
    this.pendingConnections = 0;
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS cursor_colors (user_id TEXT PRIMARY KEY, slot INTEGER NOT NULL UNIQUE CHECK(slot BETWEEN 0 AND 2))');
    for (const ws of ctx.getWebSockets()) {
      const session = ws.deserializeAttachment();
      if (session?.version === 1 && !session.closed) this.sessions.set(ws,session);
    }
  }

  save(ws,session) { if (!session.closed) ws.serializeAttachment(session); }

  send(ws,data) {
    try { ws.send(JSON.stringify(data)); return true; }
    catch { return false; }
  }

  broadcast(data) {
    const failed = [];
    for (const ws of this.sessions.keys()) if (!this.send(ws,data)) failed.push(ws);
    // Finish the update before announcing departures, so a failed connection's
    // older cursor cannot arrive after its leave notification.
    for (const ws of failed) this.drop(ws);
  }

  current(userId,now = Date.now()) {
    return latestCursors(this.sessions.values(),now).find(cursor=>cursor.user.id === userId);
  }

  announce(userId,now = Date.now()) {
    const cursor = this.current(userId,now);
    this.broadcast(cursor ? {type:'cursor',...cursor} : {type:'leave',userId});
  }

  drop(ws,code = 1000,reason = 'Connection closed') {
    const session = this.sessions.get(ws);
    if (!session) return;
    session.closed = true;
    session.cursor = null;
    this.sessions.delete(ws);
    // A closing socket can be returned by getWebSockets until the peer replies.
    // Persist a tombstone so a hibernation wake cannot resurrect its identity.
    try { ws.serializeAttachment({version:1,closed:true}); ws.close(code,reason); } catch { /* Already disconnected. */ }
    if (session.user) this.announce(session.user.id);
  }

  colorFor(userId,roster) {
    const sql = this.ctx.storage.sql;
    const ids = new Set(roster.map(row=>row.id));
    let assigned = sql.exec('SELECT user_id,slot FROM cursor_colors').toArray();
    for (const row of assigned) if (!ids.has(row.user_id)) sql.exec('DELETE FROM cursor_colors WHERE user_id=?',row.user_id);
    assigned = assigned.filter(row=>ids.has(row.user_id));
    for (const row of roster) {
      if (assigned.some(entry=>entry.user_id === row.id)) continue;
      const slot = CURSOR_COLORS.findIndex((_,index)=>!assigned.some(entry=>entry.slot === index));
      if (slot === -1) throw new Error('Account color limit');
      sql.exec('INSERT INTO cursor_colors(user_id,slot) VALUES(?,?)',row.id,slot);
      assigned.push({user_id:row.id,slot});
    }
    const slot = assigned.find(row=>row.user_id === userId)?.slot;
    if (slot === undefined) throw new Error('Account unavailable');
    return CURSOR_COLORS[slot];
  }

  async identity(tokenHash,now) {
    const row = await findActiveSession(this.env.SCENARIOS_DB,tokenHash,now);
    if (!row) return null;
    const {results} = await this.env.SCENARIOS_DB.prepare('SELECT id FROM auth_users ORDER BY created_at,id').all();
    return {
      user:{id:row.id,displayName:row.display_name,color:this.colorFor(row.id,results)},
      authUntil:Math.min(row.expires_at,row.last_seen + SESSION_IDLE),
    };
  }

  async authorize(ws,now) {
    const session = this.sessions.get(ws);
    if (!session || session.closed) return false;
    if (!session.user) return true;
    // Enforce the known absolute/idle expiry even between database checks.
    if (now >= session.authUntil) { this.drop(ws,1008,'Session expired'); return false; }
    if (now - session.authCheckedAt < CURSOR_AUTH_MS) return true;
    if (this.checks.has(ws)) return this.checks.get(ws);
    const checking = (async () => {
      try {
        const identity = await this.identity(session.tokenHash,now);
        if (!this.sessions.has(ws)) return false;
        if (!identity || identity.user.id !== session.user.id) { this.drop(ws,1008,'Sign in again'); return false; }
        const changed = JSON.stringify(session.user) !== JSON.stringify(identity.user);
        session.user = identity.user;
        session.authUntil = identity.authUntil;
        session.authCheckedAt = now;
        this.save(ws,session);
        if (changed) {
          if (!this.send(ws,{type:'welcome',self:session.user})) { this.drop(ws); return false; }
          this.announce(session.user.id,now);
        }
        return true;
      } catch {
        this.drop(ws,1011,'Live cursors temporarily unavailable');
        return false;
      } finally { this.checks.delete(ws); }
    })();
    this.checks.set(ws,checking);
    return checking;
  }

  async sweep(now = Date.now()) {
    await Promise.all([...this.sessions.keys()].map(ws=>this.authorize(ws,now)));
    const expired = new Set();
    for (const [ws,session] of this.sessions) {
      if (session.cursor && now - session.cursor.updatedAt >= CURSOR_STALE_MS) {
        expired.add(session.user.id);
        session.cursor = null;
        this.save(ws,session);
      }
      // Healthy clients send a ping every five seconds. Bound disconnected or
      // abandoned receivers without a continuously running timer/alarm.
      if (now - session.lastMessageAt > 90_000) this.drop(ws,1001,'Inactive connection');
    }
    for (const id of expired) this.announce(id,now);
  }

  async fetch(request) {
    if (request.url !== CURSOR_BRIDGE_URL || request.method !== 'GET') return new Response('Not found',{status:404});
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required',{status:426});
    if (!this.env.SCENARIOS_DB) return new Response('Unavailable',{status:503});
    if (this.sessions.size + this.pendingConnections >= CURSOR_MAX_CONNECTIONS) return new Response('Room full',{status:429});
    this.pendingConnections++;
    try {
      const now = Date.now(),tokenHash = request.headers.get(CURSOR_SESSION_HEADER);
      const identity = tokenHash ? await this.identity(tokenHash,now) : null;
      if (tokenHash && !identity) return new Response('Session expired',{status:401});
      await this.sweep(now);
      if (identity && [...this.sessions.values()].filter(session=>session.user?.id === identity.user.id).length >= CURSOR_MAX_ACCOUNT_CONNECTIONS) {
        return new Response('Too many connections',{status:429});
      }
      const [client,server] = Object.values(new WebSocketPair());
      const session = {version:1,user:identity?.user ?? null,tokenHash:identity ? tokenHash : null,
        authUntil:identity?.authUntil ?? 0,authCheckedAt:now,cursor:null,lastMessageAt:now,
        rateStart:now,rateCount:0,rateDropped:0};
      this.ctx.acceptWebSocket(server);
      this.sessions.set(server,session);
      this.save(server,session);
      if (!this.send(server,{type:'welcome',self:session.user}) ||
          !this.send(server,{type:'snapshot',cursors:latestCursors(this.sessions.values(),now)})) this.drop(server);
      return new Response(null,{status:101,webSocket:client});
    } catch {
      return new Response('Live cursors temporarily unavailable',{status:503});
    } finally { this.pendingConnections--; }
  }

  async webSocketMessage(ws,raw) {
    const session = this.sessions.get(ws);
    if (!session || session.closed) return;
    const message = parseCursorMessage(raw);
    if (!message) { this.drop(ws,1008,'Invalid cursor message'); return; }
    const now = Date.now();
    if (now - session.rateStart >= 1000) { session.rateStart = now; session.rateCount = 0; session.rateDropped = 0; }
    session.rateCount++;
    if (session.rateCount > 30) {
      session.rateDropped++;
      this.save(ws,session);
      if (session.rateDropped > 60) this.drop(ws,1008,'Message rate exceeded');
      return;
    }
    session.lastMessageAt = now;
    this.save(ws,session);
    if (message.type === 'cursor' && !session.user) { this.drop(ws,1008,'Sign in to share a cursor'); return; }
    await this.sweep(now);
    if (!this.sessions.has(ws)) return;
    if (message.type === 'ping') { if (!this.send(ws,{type:'pong'})) this.drop(ws); return; }
    const previous = session.cursor;
    const unchanged = previous?.visible && previous.x === message.x && previous.y === message.y && previous.view === message.view;
    session.cursor = {x:message.x,y:message.y,view:message.view,visible:message.visible,updatedAt:now,
      movementAt:unchanged ? (previous.movementAt ?? previous.updatedAt) : now};
    this.save(ws,session);
    this.announce(session.user.id,now);
  }

  webSocketClose(ws) { this.drop(ws); }
  webSocketError(ws) { this.drop(ws,1011,'Connection error'); }
}
