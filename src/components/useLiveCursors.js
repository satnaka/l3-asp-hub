import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {CURSOR_STALE_MS, CURSOR_VIEWS, normalizedPointer, parseCursorMessage, updateCursorPeers} from '../domain/liveCursors.js';

const SEND_INTERVAL = 50;
const PRIVATE_TARGETS = '.account-access-panel, .account-access-layer, [data-cursor-private], input[type="password"]';

export function useLiveCursors(user, page) {
  const [self, setSelf] = useState(null);
  const [peers, setPeers] = useState([]);
  const ownRef = useRef(null);
  const pageRef = useRef(page);
  const pageChanged = useRef(null);
  const userId = user?.id || null;
  const enabled = import.meta.env.DEV || location.hostname.endsWith('.pages.dev');

  useLayoutEffect(() => {
    if (pageRef.current !== page) {
      pageRef.current = page;
      pageChanged.current?.();
    }
  }, [page]);

  useEffect(() => {
    setSelf(null);
    setPeers([]);
    if (!enabled || !('WebSocket' in window)) return;
    let disposed = false, socket = null, authoritativeSelf = null;
    let reconnectTimer = null, sendTimer = null, paintFrame = null, retry = 0, lastSent = 0;
    let pointer = {x: 0, y: 0, visible: false};

    const privatePanelOpen = () => Boolean(document.querySelector('.account-access-panel'));
    const paint = () => {
      paintFrame = null;
      const element = ownRef.current;
      if (!element) return;
      element.style.visibility = authoritativeSelf && pointer.visible ? 'visible' : 'hidden';
      element.style.transform = `translate3d(${pointer.x * innerWidth}px, ${pointer.y * innerHeight}px, 0)`;
      element.dataset.flipX = String(pointer.x > .78);
      element.dataset.flipY = String(pointer.y > .9);
    };
    const paintNextFrame = () => {
      if (paintFrame === null) paintFrame = requestAnimationFrame(paint);
    };
    const send = () => {
      // A heartbeat can flush a pending trailing move before its timeout fires.
      // Cancel that timer as well so it cannot send again after cleanup.
      if (sendTimer !== null) clearTimeout(sendTimer);
      sendTimer = null;
      if (!authoritativeSelf || authoritativeSelf.id !== userId || socket?.readyState !== WebSocket.OPEN) return;
      if (!CURSOR_VIEWS.has(pageRef.current)) return;
      socket.send(JSON.stringify({type: 'cursor', ...pointer, view: pageRef.current}));
      lastSent = performance.now();
    };
    const hide = () => {
      const wasVisible = pointer.visible;
      pointer = {...pointer, visible: false};
      if (sendTimer !== null) { clearTimeout(sendTimer); sendTimer = null; }
      paintNextFrame();
      if (wasVisible) send();
    };
    pageChanged.current = hide;
    const pointerMove = event => {
      if (!authoritativeSelf || event.pointerType === 'touch' || document.visibilityState !== 'visible'
        || privatePanelOpen() || event.target?.closest?.(PRIVATE_TARGETS)) { hide(); return; }
      const point = normalizedPointer(event.clientX, event.clientY, innerWidth, innerHeight);
      if (!point) return;
      pointer = {...point, visible: true};
      paintNextFrame();
      const delay = SEND_INTERVAL - (performance.now() - lastSent);
      if (delay <= 0) { if (sendTimer !== null) clearTimeout(sendTimer); send(); }
      else if (sendTimer === null) sendTimer = setTimeout(send, delay);
    };
    const focusIn = event => { if (privatePanelOpen() || event.target?.closest?.(PRIVATE_TARGETS)) hide(); };
    const scheduleReconnect = () => {
      if (disposed || document.visibilityState !== 'visible' || reconnectTimer !== null) return;
      reconnectTimer = setTimeout(() => { reconnectTimer = null; connect(); }, Math.min(15000, 500 * 2 ** retry++));
    };
    const connect = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      const url = new URL('/api/cursors', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      let next;
      try { next = new WebSocket(url); } catch { scheduleReconnect(); return; }
      socket = next;
      next.onmessage = event => {
        if (disposed || socket !== next) return;
        const message = parseCursorMessage(event.data);
        if (!message) return;
        if (message.type === 'welcome') {
          retry = 0;
          // A stale local session must never publish as the new cookie's user.
          authoritativeSelf = message.self?.id === userId ? message.self : null;
          setSelf(authoritativeSelf);
          if (!authoritativeSelf) hide();
          paintNextFrame();
        } else setPeers(previous => updateCursorPeers(previous, message));
      };
      next.onerror = () => next.close();
      next.onclose = () => {
        if (disposed || socket !== next) return;
        socket = null;
        authoritativeSelf = null;
        pointer = {...pointer, visible: false};
        setSelf(null);
        setPeers([]);
        paintNextFrame();
        scheduleReconnect();
      };
    };
    const closeConnection = () => {
      hide();
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      const previous = socket;
      socket = null;
      previous?.close();
      authoritativeSelf = null;
      setSelf(null);
      setPeers([]);
    };
    const visibilityChanged = () => {
      if (document.visibilityState !== 'visible') closeConnection();
      else if (!socket) connect();
    };
    const heartbeat = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (privatePanelOpen()) hide();
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({type: 'ping'}));
        if (pointer.visible) send();
      }
    }, 5000);
    const expiry = setInterval(() => setPeers(previous => {
      const current = previous.filter(cursor => Date.now() - cursor.receivedAt < CURSOR_STALE_MS);
      return current.length === previous.length ? previous : current;
    }), 1000);
    window.addEventListener('pointermove', pointerMove, {passive: true});
    document.documentElement.addEventListener('pointerleave', hide);
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('visibilitychange', visibilityChanged);
    connect();
    return () => {
      disposed = true;
      hide();
      socket?.close();
      clearTimeout(reconnectTimer);
      clearTimeout(sendTimer);
      if (paintFrame !== null) cancelAnimationFrame(paintFrame);
      clearInterval(heartbeat);
      clearInterval(expiry);
      pageChanged.current = null;
      window.removeEventListener('pointermove', pointerMove);
      document.documentElement.removeEventListener('pointerleave', hide);
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('visibilitychange', visibilityChanged);
      if (ownRef.current) ownRef.current.style.visibility = 'hidden';
    };
  }, [enabled, userId]);

  return {self, peers, ownRef};
}
