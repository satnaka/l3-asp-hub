export const CURSOR_COLORS = ['#00B8FF','#FF4B91','#FFB800'];
export const CURSOR_VIEWS = new Set(['simulator','saved','plans','missions','areas']);
export const CURSOR_STALE_MS = 12_000;
export const CURSOR_AUTH_MS = 15_000;
export const CURSOR_MAX_MESSAGE_BYTES = 512;
export const CURSOR_MAX_CONNECTIONS = 96;
export const CURSOR_MAX_ACCOUNT_CONNECTIONS = 10;
export const CURSOR_BRIDGE_URL = 'https://cursor.internal/connect';
export const CURSOR_SESSION_HEADER = 'X-L3-Cursor-Session';

export function parseCursorMessage(raw) {
  if (typeof raw !== 'string' || raw.length > CURSOR_MAX_MESSAGE_BYTES) return null;
  if (new TextEncoder().encode(raw).byteLength > CURSOR_MAX_MESSAGE_BYTES) return null;
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (data.type === 'ping') return Object.keys(data).length === 1 ? {type:'ping'} : null;
  if (data.type !== 'cursor' || Object.keys(data).some(key=>!['type','x','y','view','visible'].includes(key))) return null;
  if (typeof data.visible !== 'boolean' || !CURSOR_VIEWS.has(data.view)) return null;
  if (![data.x,data.y].every(value=>typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)) return null;
  return {type:'cursor',x:data.x,y:data.y,view:data.view,visible:data.visible};
}

export function publicCursor(session) {
  const {id,displayName,color} = session.user;
  const {x,y,view,visible,updatedAt} = session.cursor;
  return {user:{id,displayName,color},x,y,view,visible,updatedAt};
}

export function latestCursors(sessions,now = Date.now()) {
  const latest = new Map();
  for (const session of sessions) {
    if (session.closed || !session.user || !session.cursor?.visible || now - session.cursor.updatedAt >= CURSOR_STALE_MS) continue;
    const previous = latest.get(session.user.id);
    // An idle tab's keepalive must not steal the account cursor from the tab
    // where that person most recently moved. Both still expire by updatedAt.
    const activity = session.cursor.movementAt ?? session.cursor.updatedAt;
    const previousActivity = previous?.cursor.movementAt ?? previous?.cursor.updatedAt;
    if (!previous || previousActivity <= activity) latest.set(session.user.id,session);
  }
  return [...latest.values()].map(publicCursor);
}
