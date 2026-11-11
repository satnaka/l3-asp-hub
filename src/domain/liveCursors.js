export const CURSOR_VIEWS = new Set(['simulator', 'saved', 'plans', 'missions', 'areas']);
export const CURSOR_STALE_MS = 15000;

function identity(value) {
  if (!value || typeof value.id !== 'string' || !value.id || value.id.length > 128
    || typeof value.displayName !== 'string' || !value.displayName.trim() || value.displayName.length > 80
    || typeof value.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.color)) return null;
  return {id: value.id, displayName: value.displayName, color: value.color};
}

function cursor(value) {
  const user = identity(value?.user);
  if (!user || !Number.isFinite(value.x) || value.x < 0 || value.x > 1
    || !Number.isFinite(value.y) || value.y < 0 || value.y > 1
    || !CURSOR_VIEWS.has(value.view) || typeof value.visible !== 'boolean'
    || !Number.isFinite(value.updatedAt) || value.updatedAt <= 0) return null;
  return {user, x: value.x, y: value.y, view: value.view, visible: value.visible, updatedAt: value.updatedAt};
}

// Parse only the small public presence protocol. Never retain unknown message fields.
export function parseCursorMessage(raw) {
  if (typeof raw !== 'string' || raw.length > 12000) return null;
  try {
    const value = JSON.parse(raw);
    if (value?.type === 'welcome') {
      const self = value.self === null ? null : identity(value.self);
      return self || value.self === null ? {type: 'welcome', self} : null;
    }
    if (value?.type === 'snapshot' && Array.isArray(value.cursors) && value.cursors.length <= 3) {
      const cursors = value.cursors.map(cursor);
      return cursors.every(Boolean) ? {type: 'snapshot', cursors} : null;
    }
    if (value?.type === 'cursor') {
      const parsed = cursor(value);
      return parsed ? {type: 'cursor', ...parsed} : null;
    }
    if (value?.type === 'leave' && typeof value.userId === 'string' && value.userId.length <= 128) {
      return {type: 'leave', userId: value.userId};
    }
    return null;
  } catch { return null; }
}

export function normalizedPointer(clientX, clientY, width, height) {
  if (![clientX, clientY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  return {x: Math.max(0, Math.min(1, clientX / width)), y: Math.max(0, Math.min(1, clientY / height))};
}

// Use receipt time for expiry: other devices' clocks need not match this browser's clock.
export function updateCursorPeers(previous, message, receivedAt = Date.now()) {
  if (message.type === 'snapshot') return message.cursors.filter(item => item.visible).map(item => ({...item, receivedAt}));
  if (message.type === 'leave') return previous.filter(item => item.user.id !== message.userId);
  if (message.type !== 'cursor') return previous;
  const rest = previous.filter(item => item.user.id !== message.user.id);
  return message.visible ? [...rest, {...message, receivedAt}].slice(-3) : rest;
}

export function visibleCursorPeers(peers, page, selfId, now = Date.now()) {
  return peers.filter(item => item.visible && item.view === page && item.user.id !== selfId && now - item.receivedAt < CURSOR_STALE_MS);
}
